import type { Disposable } from "./types";
import type { TabActivityBinder, TabIconBinder } from "./tab-adornment";

// `ctx.agents` — host-computed coding-agent activity and resume-identity
// observability. See RFC 0018 (docs/proposals/0018-ctx-agents-surface.md).
// Detection is fully sealed inside the host implementation — there is no
// registration API for detectors or resume-hint resolvers. Extensions only
// ever read this surface.

/**
 * What an agent is currently doing — classified by the host from OSC/output
 * signals for a terminal-kind session, or reported directly by the protocol
 * for a chat-kind one. `"none"` means no agent activity has been observed
 * (including plain, non-agent shells). `"idle"` means the agent finished its
 * last turn and is waiting for the next input — this is purely a fact about
 * the agent itself, independent of whether anyone is looking at the
 * terminal; see {@link AgentInfo.needsAttention} for the separate "has a
 * human seen this" signal (an earlier design conflated the two into a
 * `"waiting"`/`"done"` split on `activity` itself — dropped once it turned
 * out to carry no information `needsAttention` didn't already have).
 * `"dead"` is distinct from a merely `stale` restored state — see
 * {@link AgentInfo.stale} — and means the terminal's backend was confirmed
 * gone (no daemon to reattach to) after an unclean shutdown; nothing will
 * arrive to resolve this on its own.
 *
 * `"blocked"` (chat-kind only) is a turn suspended **awaiting a user
 * answer** — either {@link AgentSessionHandle.onPermission} (the agent wants
 * permission to run a tool) or {@link AgentSessionHandle.onElicitation} (the
 * agent is asking a structured question). Both are concrete and
 * protocol-reported, not the inferred "no output for a while" guess `"idle"`
 * is, and they deliberately share one value: nothing a consumer renders would
 * differ between them, and the user learns which it is on opening the tab. It
 * does not repeat the earlier `"waiting"` mistake: unlike a merely-idle
 * agent, it stays `"blocked"` even while its own session is the one on
 * screen, since "the agent needs you to answer something" is worth showing
 * regardless of whether you are already looking — where `needsAttention`
 * exists to be suppressed exactly then.
 *
 * @category Core Types
 * @public
 * @beta
 */
export type AgentActivity =
  | "none"
  | "working"
  | "blocked"
  | "idle"
  | "error"
  | "dead";

/**
 * Which kind of **Agent Session** an {@link AgentInfo} describes (RFC 0038):
 *
 * - `"terminal"` — the agent runs in a PTY and draws its own TUI; Silo
 *   *infers* what it is doing from OSC/output signals, and its identity comes
 *   from detection (ADR 0028).
 * - `"chat"` — the agent is an Agent Client Protocol child speaking structured
 *   JSON-RPC over piped stdio; it *reports* what it is doing and declares its
 *   identity at `initialize`, and Silo renders the conversation.
 *
 * `ctx.agents` reports **one shape regardless of kind** — the promise is
 * observation parity, not capability parity. Most consumers never need to
 * branch on this; use {@link AgentsService.reveal} to bring a session into
 * view without knowing which kind it is.
 *
 * @category Core Types
 * @public
 * @beta
 */
export type AgentSessionKind = "terminal" | "chat";

/**
 * Live agent-activity and resume-identity state for one **Agent Session**
 * (RFC 0038), computed once by the host and shared across every subscriber —
 * never recomputed per-extension. Returned by {@link AgentsService.getState}
 * and {@link AgentsService.getByTerminalId}; delivered to
 * {@link AgentsService.subscribe} listeners on every change.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentInfo {
  /**
   * Stable id for this Agent Session — the key {@link AgentsService.reveal},
   * {@link AgentsService.resume}, and {@link AgentsService.acknowledge} take.
   * For a Terminal session this is the terminal record id; for a Chat session
   * it is the session handle's id. Prefer this over
   * {@link AgentInfo.terminalId} for anything that should not care which kind
   * of session it is.
   */
  readonly id: string;
  /**
   * The terminal record id backing this session, when there is one — the same
   * id {@link AgentsService.getByTerminalId} and `ctx.terminals` take.
   * Present for every `kind: "terminal"` session; absent for a `kind: "chat"`
   * session, which has no PTY. A consumer that needs a terminal-tab id should
   * check {@link AgentInfo.kind} first, or use {@link AgentsService.reveal}.
   */
  readonly terminalId?: string;
  /** The workspace this session belongs to. */
  readonly workspaceId: string;
  /**
   * Where this session is currently working — an absolute path, or `undefined`
   * while it is not yet known.
   *
   * Host-computed for both kinds, which is the point: a Terminal session fills
   * it from the working directory of its foreground process, and a Chat session
   * from the **working checkout** the host derives for it. A consumer that
   * wants to show "where is this agent" reads this one field and does not care
   * which kind it got.
   *
   * For a Chat session this is *not* simply the `cwd` the session was started
   * with. That value is fixed at `session/new` — the Agent Client Protocol has
   * no working-directory-change notification — but agents relocate anyway, most
   * commonly by creating a git worktree and moving into it. The host reports
   * the session's start directory until it has evidence the agent has moved,
   * and every moved-to directory is confirmed to be a real checkout before it
   * is reported here.
   */
  readonly cwd?: string;
  /**
   * The session's display label — host-computed, the same string for either
   * kind, and the one a consumer should render. A status row, a navigator row
   * and the session's own dock tab all showing this field is what keeps them
   * from drifting.
   *
   * It is a three-step fallback, and the two kinds are exact parallels:
   *
   * | step               | Terminal                            | Chat                              |
   * | ------------------ | ----------------------------------- | --------------------------------- |
   * | the agent's words  | the OSC window title                | `session_info_update.title`       |
   * | the user's name    | `TerminalRecord.customName`   | *(no rename gesture yet)*         |
   * | fallback           | the terminal's derived name         | declared agent name → profile label |
   *
   * The user's name wins where they set one; otherwise the agent's own words
   * win, with agent **status markers stripped** (Claude's spinner, Cursor's
   * trailing ` - Working …`) — the status is already structured state on this
   * same record, so repeating it in the label is noise.
   *
   * Not every agent volunteers a title, and whether a given one does is its
   * own choice — and its adapter's, version to version. A session that never
   * gets one sits on the fallback, exactly as a terminal tab does for a CLI
   * that writes no OSC title. Silo does not paper over that by inventing a
   * summary from the first prompt.
   */
  readonly title: string;
  /**
   * Which kind of Agent Session this is — `"terminal"` or `"chat"`. See
   * {@link AgentSessionKind}. `ctx.agents` reports the same fields for both;
   * this exists for the rare consumer that genuinely needs a PTY tab id or a
   * transcript panel.
   *
   * (This field was the vestigial `TerminalKind` before RFC 0038 — always
   * `"shell"` and read by nothing — and carries the session discriminator
   * now.)
   */
  readonly kind: AgentSessionKind;
  /**
   * Whether this terminal currently hosts an agent — true if it was created
   * as one, or an agent-specific signal was observed in it (e.g. typing
   * `claude` into a plain shell).
   */
  readonly isAgent: boolean;
  /** Current classified activity. */
  readonly activity: AgentActivity;
  /**
   * Sticky "finished, go look" flag: set when the agent goes idle in a
   * terminal that wasn't the active one at that moment, and cleared only by
   * {@link AgentsService.acknowledge}. Never set at all if the terminal
   * *was* already active the instant the agent went idle — being watched
   * live counts as already seen, no acknowledgment needed.
   */
  readonly needsAttention: boolean;
  /** ISO timestamp of when `needsAttention` was set; undefined when not pending. */
  readonly attentionSince?: string;
  /** ISO timestamp of when the current `"working"` phase started; undefined otherwise. */
  readonly workingSince?: string;
  /**
   * ISO timestamp of when this session last **stopped** — undefined only
   * while a turn is running ({@link AgentInfo.workingSince} is the live field
   * then) and for a session never yet observed stopped at all.
   *
   * The counterpart to {@link AgentInfo.attentionSince}, and deliberately not
   * the same thing. `attentionSince` answers "is there something unread
   * here", so {@link AgentsService.acknowledge} clears it; this answers "how
   * long ago did this stop", which looking at the session does not change. A
   * settled, already-seen session has only this left to date it by — which is
   * what makes a "finished 3h ago" row possible.
   *
   * Persisted and restored for both session kinds, so it survives a restart
   * and an extension reload rather than restarting from whenever the reader
   * first observed the session.
   *
   * **Treat it as a lower bound, not a precise turn boundary.** Silo stamps
   * the exact moment where it observes one, but a session whose stop it never
   * saw — restored from a record written before this field existed, or one
   * that was mid-turn when the app exited — is dated from the last moment the
   * host saw it alive. That is an estimate: the session stopped at or after
   * it. Such a row is indistinguishable from an exact one, and
   * {@link AgentInfo.stale} does **not** mark it — `stale` is scoped to a
   * restored `working`/`needsAttention` duration, so a settled row carrying an
   * estimate still reports `stale: false`. The estimate is replaced by an
   * exact stamp the next time the session runs and stops.
   *
   * So: fine to render as an age or sort on; don't build on it as the precise
   * instant a turn ended.
   */
  readonly idleSince?: string;
  /**
   * Soft, time-gap-based, **self-clearing** signal: this restored `working`/
   * `needsAttention` duration followed a gap long enough that it can't be
   * fully trusted — the agent may have finished without it being observed.
   * The next live signal clears it automatically. Distinct from
   * `activity === "dead"`, which is a hard, structural, non-self-resolving
   * fact — see {@link AgentActivity}.
   */
  readonly stale: boolean;
  /**
   * Exact session identifier for the agent running in this terminal, when one
   * could be determined. Present only when an opt-in `SessionStart` hook has
   * reported it (see the Settings → Agents page); absent otherwise — Silo
   * never *infers* a session id by directory/recency, since that can silently
   * resolve to the wrong session. Populated live once the hook fires (not
   * deferred to death), then persisted, so a consumer reacting to
   * `activity === "dead"` can read it back.
   */
  readonly sessionId?: string;
  /**
   * A ready-to-show (and copy/paste) resume hint. Either an exact
   * `"claude --resume 01abc..."` (when {@link AgentInfo.sessionId} was
   * resolved via a hook) or an honest, session-id-less
   * `"was running claude in ~/foo"` note (when it wasn't). Attached the first
   * time the terminal's agent is detected and persisted, so it is available
   * both live and at `activity === "dead"`.
   */
  readonly resumeCommand?: string;
  /**
   * Whether this session can be resumed **through Silo** — i.e. whether
   * {@link AgentsService.resume} will do something for this id.
   *
   * - Terminal session: `true` once an exact session id was resolved (a
   *   Settings → Agents hook, or an agent's native session file), which is
   *   also when {@link AgentInfo.resumeCommand} becomes exact rather than an
   *   honest note. `resume()` is still a no-op for a Terminal session in this
   *   release — the user runs `resumeCommand` themselves; the flag is the
   *   forward-looking capability signal RFC 0038 replaces the shell-string
   *   `resumeCommand` contract with.
   * - Chat session: `true` when the agent advertises **either**
   *   `sessionCapabilities.resume` or `agentCapabilities.loadSession` (RFC
   *   0042) — the two are distinct capabilities (see {@link ChatResumeState})
   *   but either is enough for {@link AgentsService.resume} to bring the
   *   conversation back.
   */
  readonly canResume: boolean;
  /**
   * Human-readable agent name, e.g. `"Claude Code"` or `"Codex CLI"`. Tells
   * you *which* agent CLI is running in this terminal, independent of
   * whether an exact session id was ever resolved — populated as soon as a
   * known agent leader is detected at all (same moment
   * {@link AgentInfo.resumeCommand} is first attached), not deferred until
   * {@link AgentInfo.sessionId} is available.
   */
  readonly agentName?: string;
  /**
   * Stable catalog key for the agent, e.g. `"claude"` or `"codex"` — unlike
   * {@link AgentInfo.agentName} (a display string meant for showing to the
   * user), this is meant for an extension's own code to switch or compare
   * on, and won't change if the display name is ever reworded. Populated at
   * the same moment and lifecycle as `agentName`.
   */
  readonly agentId?: string;
  /**
   * For a `kind: "chat"` session, where it stands in **Chat session
   * resurrection** (RFC 0042) — absent for a `kind: "terminal"` session, which
   * has no such lifecycle. See {@link ChatResumeState}.
   */
  readonly chatResumeState?: ChatResumeState;
}

/**
 * Where a **Chat** Agent Session stands in Chat session resurrection (RFC
 * 0042) — bringing its transcript, and the ability to keep talking, back after
 * its process died with the app.
 *
 * - `"dormant"` — known only from persistence: the conversation exists and its
 *   panel is recorded, but nothing has connected to it this run and no agent
 *   process is alive. This is what a Chat session in a workspace you have not
 *   visited since launching looks like — listing it is the point, and opening
 *   it is what starts the reconnect. Its `activity` is always `"idle"`.
 * - `"live"` — an ordinary, uninterrupted connection (a plain `session/new`
 *   this run; never went through the resume machinery).
 * - `"resuming"` — a restore is in flight: `session/resume` or `session/load`
 *   is being probed and called.
 * - `"resumed"` — reconnected: `session/resume` (no replay, the transcript
 *   comes from the **transcript journal**) or `session/load` (replay,
 *   reconciled against the journal) succeeded.
 * - `"journal-only"` — the agent could do neither; the transcript is the
 *   journal alone and the session cannot be prompted in place — the panel's
 *   own "Continue in a new session" action is the way forward.
 * - `"unavailable"` — no session id and no journal; nothing to show.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export type ChatResumeState =
  | "dormant"
  | "live"
  | "resuming"
  | "resumed"
  | "journal-only"
  | "unavailable";

/**
 * A Catalog Agent's brand mark — SVG path data plus the two theme-dependent
 * hexes. Consumed by {@link AgentIconGlyph}; a single hex cannot have enough
 * contrast against both a light and a dark tab strip, so `"color"` mode picks
 * `hexLight` / `hexDark` by the host's active base.
 *
 * @category Consumer Services
 * @public
 */
export interface AgentIcon {
  /** Display name, for the glyph's accessible label. */
  title: string;
  /** The brand's color against a light background, no leading `#`. */
  hexLight: string;
  /** The brand's color against a dark background, no leading `#`. */
  hexDark: string;
  /** SVG path data, `viewBox="0 0 24 24"`. */
  path: string;
  /** Set when the source path assumes `fill-rule: evenodd`; omit for the SVG
   *  default (`nonzero`). */
  fillRule?: "evenodd";
  /** A second path (same viewBox) layered on {@link AgentIcon.path} at 40%
   *  opacity, for a genuinely duotone mark (OpenCode's frame + inner panel). */
  accentPath?: string;
  /** `fill-rule` for {@link AgentIcon.accentPath}, independent of `fillRule`. */
  accentFillRule?: "evenodd";
}

/**
 * How {@link AgentIconGlyph} renders: `"none"` draws nothing, `"color"` tints
 * with the brand hex, `"monotone"` inherits `currentColor`.
 *
 * @category Consumer Services
 * @public
 */
export type AgentIconMode = "none" | "color" | "monotone";

/**
 * One Catalog Agent as an extension may read it through
 * {@link AgentsService.catalog}. Read-only — detection stays sealed (ADR 0028)
 * and there is no way to register into the catalog.
 *
 * @category Consumer Services
 * @public
 */
export interface CatalogAgentSummary {
  readonly id: string;
  readonly displayName: string;
  readonly icon?: AgentIcon;
}

/**
 * One **Agent Profile** as an extension may read it through
 * {@link AgentProfilesService.list} — a named recipe for starting a coding
 * agent in a terminal, defined by the user on Settings → Agents → Profiles.
 * Deliberately a summary, never the host's own profile record: the command
 * line, its config directory, and every other launch detail stay host-owned
 * (RFC 0033).
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentProfileSummary {
  /** Stable id — pass it to {@link AgentProfilesService.launch}. */
  readonly id: string;
  /** The user's own name for this profile, e.g. `"Claude (work)"`. Show this;
   *  never show or parse the id. */
  readonly label: string;
  /** True for the single profile marked default, which is what `launch()`
   *  starts when no `profileId` is given. False for every profile when the
   *  user has not chosen one. */
  readonly isDefault: boolean;
  /**
   * Whether this profile's agent can be given an **opening prompt**. A static
   * fact about the agent, not about any particular launch — so a picker can
   * grey out or annotate a profile up front instead of discovering
   * `"agent-takes-none"` after the user has already typed one.
   */
  readonly acceptsPrompt: boolean;
  /**
   * Which **interface** this profile starts the agent through — the profile's
   * `launch` arm, expressed in the same {@link AgentSessionKind} vocabulary
   * `AgentInfo.kind` uses (RFC 0038):
   *
   * - `"terminal"` — {@link AgentProfilesService.launch} runs it in a PTY and
   *   the agent draws its own TUI.
   * - `"chat"` — {@link AgentSessionsService.connect} speaks the Agent Client
   *   Protocol to it and *you* render the conversation.
   *
   * The two are driven through different services, so a picker must filter on
   * this rather than offer every profile to both: `launch()`ing a Chat profile
   * and `connect()`ing a Terminal profile both fail, and the user should never
   * be offered a profile that cannot work in the surface they are looking at.
   */
  readonly interface: AgentSessionKind;
  /**
   * The catalog agent this profile resolves to, if any — the same id
   * {@link AgentsService.catalog} keys on, and the same resolution
   * {@link AgentSessionHandle.agentId} reports once a Chat session is live
   * (the profile's explicit assertion, or an auto-detect match from its
   * command line). Look up {@link CatalogAgentSummary.icon} with it to show
   * a profile's brand mark in a picker *before* connecting — `undefined`
   * when the profile resolves to no known agent.
   */
  readonly agentId?: string;
}

/**
 * Why an opening prompt could not be delivered. Silo refuses rather than
 * approximating: a prompt it cannot quote exactly is never typed, and no agent
 * is started without the prompt the caller asked for.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export type PromptRefusal =
  /** The profile matches no agent Silo knows, so there is no way to tell how
   *  its CLI takes a prompt. The user can fix this by setting the agent on the
   *  profile. */
  | "no-agent"
  /** The profile's agent has no way to accept an opening prompt while staying
   *  interactive. Check {@link AgentProfileSummary.acceptsPrompt} first to
   *  avoid offering a prompt for such a profile at all. */
  | "agent-takes-none"
  /** Silo has no exact quoting rule for the shell this terminal would run and
   *  will not guess one. bash, zsh, and fish are supported. */
  | "unsupported-shell"
  /**
   * The prompt exceeds Silo's 2 KiB limit — roughly a page of prose.
   *
   * The ceiling is low because the prompt is *typed* into the user's shell,
   * and a shell with syntax highlighting or autosuggestions cannot reliably
   * consume more than a few KiB in one go. Silo refuses well short of where
   * delivery starts failing, because a truncated prompt would reach the agent
   * looking complete. Trim it and retry.
   */
  | "too-large";

/**
 * Options for {@link AgentProfilesService.launch}. Every field is optional —
 * a bare `launch()` starts the default profile in the active workspace.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface LaunchAgentProfileOptions {
  /** Which profile to start. Defaults to the one marked default, else the
   *  first — the same profile the built-in "New Agent" command uses. */
  profileId?: string;
  /** Which workspace to start it in. Defaults to the active one. A
   *  background workspace works: the session is spawned eagerly, since no
   *  panel will mount to do it. */
  workspaceId?: string;
  /** Working directory for the new terminal. Defaults to the workspace folder. */
  cwd?: string;
  /**
   * An opening prompt to hand the agent on its launch line.
   *
   * The text is delivered as a literal — it is never interpreted by the
   * shell, so `$HOME`, backticks, quotes, and newlines are all safe. If Silo
   * cannot deliver it exactly, the launch is **refused** rather than mangled
   * or silently dropped: nothing is typed, no terminal is created, and
   * `launch()` returns the reason.
   *
   * Keep it to an opening instruction. The limit is **2 KiB** — about a page —
   * and anything longer is refused with `"too-large"`; see that member for
   * why the ceiling is where it is.
   *
   * The composed line is typed into the user's own interactive shell, so it
   * appears in scrollback and in shell history exactly as if they had typed
   * it. Don't put a secret in one.
   */
  prompt?: string;
  /**
   * Activate the target workspace and focus the new terminal. Defaults to
   * `true`. Pass `false` to start an agent without stealing the user's place.
   */
  activate?: boolean;
}

/**
 * What {@link AgentProfilesService.launch} did. A **result**, never a throw:
 * every foreseeable reason a launch cannot happen is a value you can branch
 * on and report to your own user.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export type LaunchAgentProfileResult =
  | {
      readonly ok: true;
      /** The created terminal's record id — the same id
       *  {@link AgentsService.getByTerminalId} and `ctx.terminals` take. */
      readonly terminalId: string;
    }
  | {
      readonly ok: false;
      /** Why nothing was launched. `"no-profile"` — the named profile does
       *  not exist, or there are no profiles at all. `"no-workspace"` — the
       *  named workspace does not exist, or none is open. Otherwise one of the
       *  {@link PromptRefusal} reasons. */
      readonly refusal: PromptRefusal | "no-profile" | "no-workspace";
    };

/**
 * Read the user's **Agent Profiles** and start one, optionally with an opening
 * prompt — exposed as `ctx.agents.profiles` (RFC 0033).
 *
 * A profile is a way to *start* a terminal, not a way to talk to an agent:
 * what comes up is a PTY running a real agent CLI, exactly as if the user had
 * typed the command themselves. There is no agent-agnostic messaging layer
 * here and there is not meant to be one.
 *
 * There is deliberately no `pick()` — build one from `list()` and
 * `ctx.ui.showMenu`, which is the shared chrome — and no `get()`, which is
 * `list().find()`.
 *
 * @example
 * ```ts
 * // Let the user choose a profile, then start it on a task.
 * const profiles = ctx.agents.profiles.list();
 * const chosen = await ctx.ui.showMenu(
 *   profiles.map((p) => ({ id: p.id, label: p.label })),
 * );
 * if (chosen) {
 *   const result = ctx.agents.profiles.launch({
 *     profileId: chosen,
 *     prompt: "Fix the failing test in src/foo.test.ts",
 *   });
 *   if (!result.ok) ctx.ui.notify("warn", `Couldn't start it: ${result.refusal}`);
 * }
 * ```
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentProfilesService {
  /**
   * Every Agent Profile the user has defined, in the order they appear in
   * Settings. The returned array is **read-only and deeply frozen**; it is
   * recomputed when the profile list changes, not on every call.
   */
  list(): readonly AgentProfileSummary[];
  /**
   * Start a profile in a terminal. Returns the created terminal's id, or a
   * typed refusal — see {@link LaunchAgentProfileResult}.
   *
   * A refused prompt creates nothing at all: no terminal record, no workspace
   * activation, no focus change.
   */
  launch(options?: LaunchAgentProfileOptions): LaunchAgentProfileResult;
}

/**
 * One block of an outgoing prompt turn for a **Chat session**
 * ({@link AgentSessionHandle.prompt}). Structured content, never a shell
 * string — the entire quoting/escaping risk surface of a Terminal session's
 * opening prompt (RFC 0033 phase 3) does not exist here.
 *
 * - `"text"` — a run of plain text. `$HOME`, backticks, quotes and newlines
 *   are all literal.
 * - `"resource_link"` — a pointer to a file (or other URI) the agent may read
 *   if it chooses. `uri` is typically a `file://` path inside the workspace.
 *   Always accepted — this is a pointer, not embedded content, so it needs no
 *   {@link AgentPromptCapabilities} gate.
 * - `"resource"` — the file's own text **inlined** into the prompt, rather
 *   than a pointer the agent may or may not follow. Only send this to a
 *   session whose {@link AgentSessionHandle.promptCapabilities} has
 *   `embeddedContext: true`.
 *
 * Images are deferred — no probe has yet checked what each agent actually
 * accepts for one, and this union grows behind that once one has (RFC 0040
 * open question 3).
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export type AgentPromptBlock =
  | { readonly type: "text"; readonly text: string }
  | {
      readonly type: "resource_link";
      readonly uri: string;
      /** A short display name for the link; defaults to the last path segment. */
      readonly name?: string;
    }
  | {
      readonly type: "resource";
      /** The resource's own URI, e.g. a `file://` path. */
      readonly uri: string;
      readonly mimeType?: string;
      /** The embedded text content. Binary (blob) resources are not modelled —
       *  nothing in Silo has needed to embed one yet. */
      readonly text: string;
    };

/**
 * Why a prompt turn ended, straight from the agent's Agent Client Protocol
 * stop reason. `"end_turn"` is the normal completion; `"max_tokens"` /
 * `"max_turn_requests"` are budget cutoffs; `"refusal"` means the agent
 * declined the request; `"cancelled"` follows {@link AgentSessionHandle.cancel}.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export type AgentStopReason =
  | "end_turn"
  | "max_tokens"
  | "max_turn_requests"
  | "refusal"
  | "cancelled";

/**
 * What {@link AgentSessionHandle.prompt} resolves to. A prompt that cannot be
 * delivered — the connection dropped, the agent errored mid-turn — **rejects**
 * instead, with the agent's own message where there is one.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentPromptResult {
  readonly stopReason: AgentStopReason;
}

/**
 * One piece of agent-authored content — the Agent Client Protocol content
 * block, which appears both in a streamed message chunk
 * ({@link AgentSessionUpdate.content}) and inside a tool call's output
 * ({@link AgentToolCallContent.content}).
 *
 * **`type` is deliberately a `string`, not a union.** The protocol names
 * `"text"`, `"image"`, `"audio"`, `"resource_link"` and `"resource"`, and a
 * vendor may add its own; the same tolerance rule the rest of this surface
 * follows applies — render the types you know and **name, rather than drop**,
 * one you do not, so a transcript never silently loses a block.
 *
 * Every field but `type` is optional because which ones arrive depends on the
 * type _and_ the agent: only `"text"` blocks were seen from Cursor
 * (2026.09.02) and `claude-agent-acp` (0.75.1) in the 2026-09-08 probe, so
 * treat the rest as modelled-but-unverified and check before you read.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentContentBlock {
  /** The protocol's block type — `"text"`, `"image"`, `"audio"`,
   *  `"resource_link"`, `"resource"`, or a vendor's own. */
  readonly type: string;
  /** The text, for a `"text"` block. */
  readonly text?: string;
  /** MIME type, for an `"image"` / `"audio"` / `"resource_link"` block. */
  readonly mimeType?: string;
  /** Where the content lives, for a `"resource_link"` (or an image given by
   *  reference rather than inline). Typically a `file://` URI. */
  readonly uri?: string;
  /** A short display name, for a `"resource_link"`. */
  readonly name?: string;
}

/**
 * One block of a tool call's content — what the agent wants shown _inside_ the
 * tool row. The protocol wraps each in a `{ type }` envelope, and the three it
 * names are `"content"` (an {@link AgentContentBlock}), `"diff"` (a file edit)
 * and `"terminal"` (output streaming into an agent-side terminal).
 *
 * `type` is a `string` for the usual reason: tolerate what you do not know.
 * The remaining fields are the union's arms flattened, so check `type` before
 * reading them.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentToolCallContent {
  /** `"content"`, `"diff"`, `"terminal"`, or a vendor's own. */
  readonly type: string;
  /** The content block, when `type` is `"content"`. */
  readonly content?: AgentContentBlock;
  /** The file being edited, when `type` is `"diff"`. */
  readonly path?: string;
  /** The file's contents before the edit, when `type` is `"diff"`. Absent for
   *  a file the agent is creating — `claude-agent-acp` 0.75.1 sends `null`
   *  there, which arrives here as `undefined`. */
  readonly oldText?: string;
  /** The file's contents after the edit, when `type` is `"diff"`. */
  readonly newText?: string;
  /** The agent-side terminal this call is streaming into, when `type` is
   *  `"terminal"`. Silo declines `terminal/*` today, so a consumer can name the
   *  block but cannot read its output. */
  readonly terminalId?: string;
}

/**
 * A file (and optionally a line) a tool call touches — the protocol's
 * `locations`, which is how an agent says "this call is about _this_ file"
 * independently of its title. A Chat UI can turn these into "open the file"
 * affordances.
 *
 * Both agents probed on 2026-09-08 send it; only `claude-agent-acp` 0.75.1 was
 * seen sending `line`.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentToolCallLocation {
  /** Absolute path to the file. */
  readonly path: string;
  /** 1-based line the call is focused on, when the agent named one. */
  readonly line?: number;
}

/**
 * One tool call an agent is making, carried by a `tool_call` (the call opening)
 * or a `tool_call_update` (a change to one already open) — see
 * {@link AgentSessionUpdate.toolCall}.
 *
 * **Both kinds map to this same type, so only {@link toolCallId} is
 * guaranteed.** A `tool_call` typically carries `title`, `kind` and `status`;
 * a `tool_call_update` carries **only the fields that changed** (in the
 * 2026-09-08 probe, most updates were `{ toolCallId, status }` alone). So a
 * consumer keys rows by {@link toolCallId} and patches the fields that are
 * present — never overwrite a title with `undefined`.
 *
 * A `tool_call_update` for a call whose opening `tool_call` never arrived is a
 * real shape; render it rather than dropping it.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentToolCall {
  /** The call's id — stable across its `tool_call` and every
   *  `tool_call_update`, and the same id an
   *  {@link AgentPermissionRequest.toolCallId} refers to. */
  readonly toolCallId: string;
  /** Human-readable label, e.g. `"Read notes.md"`. Present on the opening
   *  `tool_call`, and on an update only when it changed — agents do relabel a
   *  call as it progresses. */
  readonly title?: string;
  /** The protocol's coarse category: `"read"`, `"edit"`, `"delete"`,
   *  `"move"`, `"search"`, `"execute"`, `"think"`, `"fetch"`,
   *  `"switch_mode"`, `"other"`, or a vendor's own. Tolerate unknown values;
   *  do not switch exhaustively. */
  readonly kind?: string;
  /** `"pending"`, `"in_progress"`, `"completed"`, `"failed"`, or a vendor's
   *  own. Not every agent walks the whole ladder — `claude-agent-acp` 0.75.1
   *  went `pending` → `completed` with no `in_progress`. */
  readonly status?: string;
  /** What to show inside the row. Absent on an update that changed something
   *  else — treat that as "unchanged", not "now empty". */
  readonly content?: readonly AgentToolCallContent[];
  /** The files this call touches. */
  readonly locations?: readonly AgentToolCallLocation[];
  /** The arguments the agent passed to its own tool, exactly as it sent them.
   *  **Vendor-shaped by definition** — the protocol places no schema on it, so
   *  it is typed `unknown`: narrow it yourself, and expect a different shape
   *  from each agent. */
  readonly rawInput?: unknown;
  /** The tool's own result, same caveat as {@link rawInput}. */
  readonly rawOutput?: unknown;
  /**
   * This call dispatched a **subagent** — the agent handed a piece of work to
   * another agent rather than doing it itself.
   *
   * A **durable fact about one frame, never revised**: the agent that sent it
   * said so, and nothing later unsays it. Carried only on the frames that
   * announce the dispatch (`claude-agent-acp` 0.75.1 sends it on the opening
   * `tool_call` and the first few updates, then stops), so a consumer that
   * patches rows by {@link toolCallId} must **accumulate** it — treat absence
   * as "unchanged", exactly as it does for {@link title}.
   *
   * Present only where the agent marks a dispatch explicitly; never inferred
   * from a tool's name.
   */
  readonly subagent?: boolean;
  /**
   * The call reported a status, but only **handed its work off** to run
   * elsewhere — so the status describes the dispatch, not the work. A UI must
   * not render such a call as finished: its `"completed"` means "the hand-off
   * succeeded", and the delegated work may still have minutes to run.
   *
   * A **durable fact about one frame, never revised**, and on a different
   * frame from the status it qualifies — in the 2026-10-06 capture the
   * hand-off arrived with no `status` and the `status: "completed"` arrived
   * with no hand-off. Accumulate, as with {@link subagent}.
   *
   * **Liveness is deliberately not modelled here, and should not be added.**
   * Whether the delegated work is *still running* is derived state that
   * changes over time, while a tool call in a transcript is history; nothing
   * on the tool-call stream revisits a dispatch to say it finished either. So
   * a UI counting these can only count *dispatches*, and must not claim a
   * *named* delegated agent completed. An agent that reports a per-subagent
   * finish does so on its own lifecycle updates, not by revising this call.
   */
  readonly handedOff?: boolean;
  /**
   * This call's command **detached into the background** — so its status
   * describes the hand-off, and the command itself may have minutes left to
   * run. A UI must not render such a call as finished.
   *
   * A **durable fact about one frame, never revised** — accumulate it, exactly
   * as with {@link subagent} and {@link handedOff}. It rides the frame the tool
   * result emits, which in the 2026-10-08 capture is the very frame carrying
   * the misleading `status: "completed"`.
   *
   * **Distinct from {@link handedOff}, and the difference is the point.**
   * `handedOff` means nobody will ever report how the work ended; this means a
   * terminal state *is* coming, as
   * {@link AgentSessionUpdate.backgroundTask}. So a backgrounded row can
   * legitimately animate as running and then settle, where a handed-off
   * dispatch can do neither. The two are not synonyms and a consumer that
   * collapses them cannot render either honestly.
   *
   * Set only where the agent marks the detachment explicitly; never inferred
   * from a tool's name or from a suspiciously fast `"completed"`.
   */
  readonly backgrounded?: boolean;
  /**
   * The {@link toolCallId} of the dispatching call this one was made **on
   * behalf of** — set on every tool call a subagent makes, pointing at the
   * {@link subagent} dispatch that started it.
   *
   * A **durable fact about one frame, never revised**, and the one piece of
   * per-call attribution the delegated lifecycle offers: a UI can show
   * delegated work as it happens, attributed to the dispatch it belongs to.
   * The calls may arrive in a *later* turn than the dispatch, so a consumer
   * should resolve the parent by id rather than by position.
   *
   * Absent on a call the agent made itself. A pointer to a dispatch the
   * consumer has never seen (a transcript replayed from mid-delegation) is a
   * real shape — fall back to rendering the call on its own.
   */
  readonly parentToolCallId?: string;
  /**
   * The delegated worker **this call dispatched** — set on a {@link subagent}
   * dispatch, and the id that joins this row to the work done on its behalf.
   *
   * This is the one field that makes per-subagent completion renderable: the
   * same id arrives on {@link AgentSessionUpdate.subagentId} for every frame
   * the worker produces, and on {@link AgentDelegation.subagentId} when it
   * finishes. So a UI can take a dispatch row and answer both "what did this
   * agent do" and "is it done" without inferring anything from timing.
   *
   * Note the different subject from {@link AgentSessionUpdate.subagentId}:
   * there, the worker that *authored* the frame; here, the worker this call
   * *delegated to*. On the dispatching call those are different agents — the
   * parent dispatches, the child works.
   *
   * Absent on a call that delegated nothing, and absent on an agent that does
   * not report delegation at all. **A durable fact about one frame** —
   * accumulate it by {@link toolCallId} as with {@link subagent}.
   */
  readonly subagentId?: string;
}

/**
 * The lifecycle state of one delegated worker, as its own agent reports it.
 *
 * `"started"` means the worker exists and is working. The other four are
 * **terminal**: nothing further arrives for that subagent, and a UI may say
 * so permanently. They are distinguished because they are not the same news —
 * `"completed"` is a result, `"failed"` is an error worth surfacing, and
 * `"disconnected"` means nobody knows how it ended.
 *
 * Tolerate the set growing: an agent reporting a state this union does not
 * name produces no {@link AgentDelegation} at all rather than a guess, so a
 * consumer never sees a value outside it.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export type AgentDelegationState =
  | "started"
  | "completed"
  | "failed"
  | "cancelled"
  | "disconnected";

/**
 * One **delegated worker's lifecycle** — a named subagent appearing, and later
 * reporting how it ended.
 *
 * This is the signal that lets a transcript stop guessing about delegated
 * work. {@link AgentToolCall.handedOff} says a dispatch's `"completed"` was
 * only a hand-off; this says when the handed-off work actually finished, and
 * *which* worker's it was. A UI can therefore show a per-agent result and a
 * count of outstanding work that comes down — neither of which is derivable
 * from the tool-call stream, which never revisits a dispatch.
 *
 * **Not every agent reports this.** Where the connected agent doesn't,
 * {@link AgentSessionUpdate.delegation} is simply never set and a UI falls
 * back to counting dispatches. Treat its absence as "this agent doesn't say",
 * never as "nothing is running".
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentDelegation {
  /**
   * The worker this event is about — the same id that appears on
   * {@link AgentToolCall.subagentId} for the dispatch that started it and on
   * {@link AgentSessionUpdate.subagentId} for every frame it produces.
   *
   * **Stable across every event for one worker**, including the repeat
   * announcements some agents send when a worker resumes: Silo normalises the
   * vendor's generation suffix away, so a consumer keyed on this id counts one
   * worker once. The un-normalised form stays in
   * {@link AgentSessionUpdate.raw} for anyone who wants it.
   */
  readonly subagentId: string;
  /** The worker's human-readable name, e.g. `"Background sleep task"` —
   *  carried on the announcement, not on later state changes, so accumulate it
   *  rather than expecting it on the terminal event. */
  readonly name?: string;
  /** The prompt the worker was given. Same accumulation caveat as
   *  {@link name}, and it can be long — agents put structured payloads here. */
  readonly task?: string;
  /** Where the worker is in its life. See {@link AgentDelegationState}. */
  readonly state: AgentDelegationState;
}

/**
 * Where a **backgrounded command** is in its life.
 *
 * `"running"` and `"paused"` are live; `"completed"`, `"failed"` and
 * `"stopped"` are terminal. `"stopped"` means something ended it early rather
 * than it finishing on its own.
 *
 * **A terminal state can be revised, once.** An agent may publish a
 * best-effort terminal state and then correct it when the authoritative one
 * arrives — in the 2026-10-08 capture `"stopped"` and `"completed"` landed in
 * the same millisecond, in that order, for a command that succeeded. So a
 * consumer must take the **latest** terminal state, not the first; latching the
 * first renders a successful command as though something killed it.
 *
 * Tolerate the set growing: an agent reporting a state this union does not name
 * produces no {@link AgentBackgroundTask} at all rather than a guess, so a
 * consumer never sees a value outside it.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export type AgentBackgroundTaskState =
  | "running"
  | "paused"
  | "completed"
  | "failed"
  | "stopped";

/**
 * One **backgrounded command's lifecycle** — a shell command that detached from
 * the agent's turn, and later reported how it ended.
 *
 * The shell counterpart to {@link AgentDelegation}, and the resolution for
 * {@link AgentToolCall.backgrounded}: that flag says a tool call's
 * `"completed"` described only the hand-off, and this says what became of the
 * command itself.
 *
 * **Unlike delegated work, this resolves.** A subagent dispatch gets no finish
 * signal on the tool-call stream at all, which is why a UI can only count
 * dispatches. A backgrounded command reports an identified terminal state, so a
 * row can settle and a count of outstanding work can come *down*.
 *
 * **It outlives its turn, and that is the normal case, not an edge.** In the
 * 2026-10-08 capture the turn ended 24 seconds before the command did, with the
 * session reading idle throughout. So never gate the rendering of this on
 * whether the agent is currently working — the quiet window is exactly when it
 * matters.
 *
 * **Not every agent reports this.** Where the connected agent doesn't,
 * {@link AgentSessionUpdate.backgroundTask} is simply never set. Treat its
 * absence as "this agent doesn't say", never as "nothing is running".
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentBackgroundTask {
  /**
   * The command this event is about — **the primary key**, stable for the
   * task's whole life, and the only field always present.
   *
   * Key on this rather than on {@link toolCallId}: the announcing frame carries
   * no tool call at all (see {@link toolCallId}), so a consumer keyed on the
   * call would drop the announcement and with it {@link name},
   * {@link taskType} and {@link canStop}.
   */
  readonly asyncTaskId: string;
  /**
   * Where the command is in its life, **when this frame reported it**.
   *
   * Absent on a frame that carried only metadata — which is a distinction worth
   * preserving rather than collapsing to `"running"`: a metadata frame can
   * arrive *after* a terminal one, and reading it as "running" would resurrect
   * a finished command.
   */
  readonly state?: AgentBackgroundTaskState;
  /**
   * The tool call this command belongs to — the join that puts the lifecycle on
   * the right row.
   *
   * **Learned, not given.** The announcing frame does not carry it; it first
   * arrives on a later frame, once the agent correlates the two. Accumulate it,
   * and expect a window in which a task is known but its row is not.
   */
  readonly toolCallId?: string;
  /** Human-readable label, e.g. `"Sleep for 30 seconds"`. Carried on the
   *  announcement, not on later state changes, so accumulate it rather than
   *  expecting it on the terminal event. */
  readonly name?: string;
  /** The agent's coarse category for the work, e.g. `"shell"`. Same
   *  accumulation caveat as {@link name}. */
  readonly taskType?: string;
  /** Whether the agent would honour a request to stop this command. Same
   *  accumulation caveat as {@link name}. */
  readonly canStop?: boolean;
  /** The agent's own closing summary, when it sent one. */
  readonly summary?: string;
}

/**
 * One row of the agent's plan — the protocol's `plan` update entry.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentPlanEntry {
  /** What the step is, in the agent's words. */
  readonly content: string;
  /** `"pending"`, `"in_progress"`, `"completed"`, or a vendor's own. */
  readonly status?: string;
  /** `"high"`, `"medium"`, `"low"`, or a vendor's own, when the agent ranked
   *  the step. */
  readonly priority?: string;
}

/**
 * Session context/cost state from a `usage_update` — the protocol's own
 * `used` / `size` naming. **Sender-optional**: many agents never emit this,
 * and those that do report `used` and `size` differently (recon), so a
 * missing {@link AgentSessionUpdate.usage} on a given update is normal, not
 * an error — never synthesize a reading when the agent hasn't sent one.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentSessionUsage {
  /** Tokens currently consumed in the session context. */
  readonly used: number;
  /** Total token capacity for the session. */
  readonly size: number;
  /** Cumulative session cost, when the agent reports one. */
  readonly cost?: {
    readonly amount: number;
    /** ISO 4217 currency code, e.g. `"USD"`. */
    readonly currency: string;
  };
}

/**
 * One `session/update` notification from a **Chat session**, lightly
 * normalized. The Agent Client Protocol streams a turn as a sequence of these:
 * assistant text, agent "thinking", tool-call rows, plan updates, and more.
 *
 * **A consumer must tolerate `kind` values it does not recognize** — agents
 * emit different subsets and vendors add their own (recon §3). Switch on the
 * kinds you render and ignore the rest; never treat an unknown kind as an
 * error.
 *
 * Everything a Chat UI must draw to render a transcript is a modelled field:
 * {@link text} / {@link content} for the message kinds, {@link toolCall} for
 * `tool_call` and `tool_call_update`, {@link plan} for `plan`, {@link usage}
 * for `usage_update`. {@link raw} is for what is deliberately left out — see
 * its own note.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentSessionUpdate {
  /**
   * The Agent Client Protocol `sessionUpdate` discriminator, e.g.
   * `"agent_message_chunk"`, `"agent_thought_chunk"`, `"tool_call"`,
   * `"tool_call_update"`, `"plan"`, `"available_commands_update"`.
   */
  readonly kind: string;
  /**
   * Text payload for the streaming-text kinds (`agent_message_chunk`,
   * `agent_thought_chunk`, `user_message_chunk`); `undefined` for every other
   * kind — and also for a text kind whose block is not text, in which case
   * read {@link content}.
   */
  readonly text?: string;
  /**
   * The whole content block a streaming-text kind carried, of which
   * {@link text} is the `"text"` shorthand. Read it when you want to render an
   * image or a resource link an agent sent as a message rather than dropping
   * it. `undefined` for every non-message kind.
   */
  readonly content?: AgentContentBlock;
  /**
   * Stable id for the run of chunks this update belongs to. Consecutive
   * same-kind chunks share one — **synthesized by Silo when the agent omits
   * `messageId`**, which real agents do (recon Finding 7), so a consumer can
   * group a streamed sentence into one bubble without minting ids itself.
   */
  readonly messageId?: string;
  /**
   * ISO 8601 timestamp for **when this update was recorded**, when Silo
   * itself is the one recording it — currently just the synthesized
   * `user_message_chunk` a prompt's own turn writes into the **transcript
   * journal** (RFC 0042), stamped at `session/prompt` time since the Agent
   * Client Protocol never echoes a user's own prompt back. `undefined` for
   * every update read straight off the wire: ACP carries no timestamp field,
   * so a live `onUpdate` notification never has one. A Chat UI wanting "when
   * was this sent" for its own just-appended prompt already knows that
   * locally; this field exists so the same information survives a **journal
   * replay** (`session/resume`, or `journal-only` restore) after the
   * in-memory value is gone.
   */
  readonly timestamp?: string;
  /**
   * The tool call, for `kind` `"tool_call"` and `"tool_call_update"`;
   * `undefined` otherwise. Key rows by {@link AgentToolCall.toolCallId} and
   * patch in place — an update carries only what changed.
   */
  readonly toolCall?: AgentToolCall;
  /**
   * The agent's plan **in full**, for `kind` `"plan"`; `undefined` otherwise.
   * The agent reissues the entire list every time, so replace the plan you are
   * showing rather than appending to it. May be empty.
   */
  readonly plan?: readonly AgentPlanEntry[];
  /**
   * Session context/cost state, for `kind` `"usage_update"`; `undefined`
   * otherwise, and also whenever the connected agent doesn't send this
   * notification at all — see {@link AgentSessionUsage}.
   */
  readonly usage?: AgentSessionUsage;
  /**
   * The question the agent asked, for the Silo-synthesized kinds
   * `"elicitation"` (it was asked) and `"elicitation_resolution"` (how it
   * ended); `undefined` otherwise.
   *
   * Synthesized rather than read off the wire, like the `user_message_chunk`
   * {@link timestamp}, and for the same reason: `elicitation/create` is a
   * *request* the Agent Client Protocol never echoes into the session stream,
   * so without this a question would leave no trace in the transcript journal
   * and could not survive a replay (RFC 0062).
   */
  readonly elicitation?: AgentElicitationRecord;
  /**
   * The **delegated worker that produced this frame** — set on every update a
   * subagent authored, absent on the session's own.
   *
   * Delegated work arrives on the same stream as the parent's, because a
   * subagent is a session of its own that Silo routes into the session that
   * spawned it. Without this field a subagent's prose and tool calls would be
   * indistinguishable from the parent's and would read as the parent speaking.
   * So: **render a frame carrying this attributed to its worker**, inside the
   * dispatch it belongs to, never as the agent's own output.
   *
   * The id matches {@link AgentToolCall.subagentId} on the dispatch that
   * started the worker — note the different subject there (that call's
   * *delegate*; here, this frame's *author*). Where the frame also carries
   * {@link AgentToolCall.parentToolCallId}, that is the more direct route to
   * the dispatch row.
   *
   * Absent for every frame on a session with no delegation, and for every
   * agent that doesn't report it — in which case the transcript renders as it
   * always has.
   */
  readonly subagentId?: string;
  /**
   * A **delegated worker's lifecycle event** — a subagent appearing, or
   * reporting how it ended. `undefined` on every other frame.
   *
   * These events arrive on the **parent's** session, not the worker's, so
   * {@link subagentId} is `undefined` on a frame carrying one: it is the
   * parent telling you about its delegate. Read {@link AgentDelegation}
   * for which worker and what happened.
   *
   * Unlike most of this interface, this does **not** correspond to one
   * protocol `kind`. {@link kind} stays the wire's own discriminator and will
   * read a vendor spelling for these frames; don't match on it. Reading this
   * field instead is what keeps a consumer working when the canonical
   * protocol replaces the vendor extension underneath.
   */
  readonly delegation?: AgentDelegation;
  /**
   * A **backgrounded command's lifecycle event** — a detached shell command
   * appearing, being correlated to its tool call, or reporting how it ended.
   * `undefined` on every other frame.
   *
   * The resolution for {@link AgentToolCall.backgrounded}. Read
   * {@link AgentBackgroundTask} for which command and what happened — and note
   * that these events keep arriving long after the turn that started them has
   * ended, which is the whole reason they are worth reading.
   *
   * Like {@link delegation}, this does **not** correspond to one protocol
   * `kind`. {@link kind} stays the wire's own discriminator and will read a
   * vendor spelling for these frames; don't match on it. Reading this field
   * instead is what keeps a consumer working when the canonical protocol
   * replaces the vendor extension underneath.
   */
  readonly backgroundTask?: AgentBackgroundTask;
  /**
   * The raw Agent Client Protocol `update` object — the **escape hatch**, for
   * the kinds and fields this surface does not model.
   *
   * What is deliberately not modelled, and why: `available_commands_update`
   * (an agent's slash commands — a menu, not a transcript row),
   * `current_mode_update` (already surfaced as
   * {@link AgentSessionConfigOption.currentValue}), `session_info_update`
   * (already surfaced as {@link AgentInfo.title}), and vendor extensions such
   * as `claude-agent-acp`'s `_meta`. None is needed to draw a transcript; all
   * are readable here.
   *
   * **`raw` tracks the protocol, not this SDK's semver.** A field inside it can
   * change shape, or vanish, when an agent or its adapter changes — no SDK
   * major required, and that has already happened three times inside one sprint.
   * Read it defensively, and if you find yourself needing it for something
   * every Chat UI must render, that is a gap in this surface worth reporting.
   * Treat it as read-only.
   */
  readonly raw: Readonly<Record<string, unknown>>;
}

/**
 * One choice offered by an {@link AgentPermissionRequest} — pass its
 * {@link AgentPermissionOption.optionId} to {@link AgentPermissionRequest.respond}.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentPermissionOption {
  readonly optionId: string;
  /** Label to show on the button, e.g. `"Allow"`, `"Allow for this session"`,
   *  `"Reject"`. */
  readonly name: string;
  /** The protocol's coarse category for the option, e.g. `"allow_once"`,
   *  `"allow_always"`, `"reject_once"` — for styling a set of buttons
   *  consistently. Tolerate unknown values. */
  readonly kind: string;
}

/**
 * The agent is **blocked on the user**: it wants permission to run a tool and
 * the turn will not proceed until {@link AgentPermissionRequest.respond} is
 * called. Delivered to {@link AgentSessionHandle.onPermission}.
 *
 * **This is not a safety boundary.** An agent routes a request through here
 * only if it chooses to; nothing stops it touching the filesystem directly
 * (recon Finding 1). Do not present this as Silo gating the agent's actions.
 *
 * If no `onPermission` listener is registered, Silo answers `cancelled` on the
 * extension's behalf so the agent is never left hanging.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentPermissionRequest {
  /** The tool call this permission is for — the same id as the matching
   *  {@link AgentToolCall.toolCallId} in the update stream. */
  readonly toolCallId: string;
  /** A human-readable description of what the agent wants to do. */
  readonly title: string;
  /** The choices to present. Always at least one; order is the agent's. */
  readonly options: readonly AgentPermissionOption[];
  /**
   * The call the agent is asking to make, when it sent one — the protocol's
   * `toolCall` params, the same shape the update stream carries. It is how a
   * Chat UI can show the diff **before** the user answers rather than only the
   * title; `claude-agent-acp` 0.75.1 sends a full one including `content`.
   */
  readonly toolCall?: AgentToolCall;
  /** The raw Agent Client Protocol `session/request_permission` params. */
  readonly raw: Readonly<Record<string, unknown>>;
  /**
   * Answer the request with one of {@link AgentPermissionRequest.options}.
   * Idempotent — the first call wins, later calls are ignored. Passing an
   * `optionId` that is not in `options` answers `cancelled`.
   */
  respond(optionId: string): void;
}

/**
 * One choice in an {@link AgentElicitationQuestion} of kind `"select"` or
 * `"multi-select"`.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentElicitationOption {
  /** The value to send back as the answer. */
  readonly value: string;
  /** What to show the user. Falls back to {@link value} when the agent gave
   *  no separate label. */
  readonly label: string;
  /** Secondary text, when the agent supplied one. */
  readonly description?: string;
}

/**
 * Which control an {@link AgentElicitationQuestion} asks for.
 *
 * Silo renders a deliberate subset of JSON Schema — the shape the agents
 * actually send. Anything outside it degrades to `"text"` rather than being
 * dropped, so **every question always reaches the user**: free text is a
 * first-class answer in this protocol, not a fallback that loses information.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export type AgentElicitationQuestionKind =
  | "select"
  | "multi-select"
  | "text"
  | "boolean"
  | "number";

/**
 * The free-text "Other" box belonging to one question — present when the agent
 * paired one with it, as Claude's `AskUserQuestion` bridge does for every
 * question it asks.
 *
 * A typed custom answer **overrides** the selection: that is the agent's own
 * precedence rule, applied for you by
 * {@link AgentElicitationRequest.respond}.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentElicitationCustomAnswer {
  /** The field the typed answer is sent under. Rarely needed — pass custom
   *  text as {@link AgentElicitationAnswer.custom} and Silo routes it. */
  readonly field: string;
  /** The box's label, e.g. `"Other"`. */
  readonly label?: string;
  /** Longer helper text, when the agent gave one. */
  readonly description?: string;
}

/**
 * One question in an {@link AgentElicitationRequest}.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentElicitationQuestion {
  /** Identifies the question when answering — the key in the map passed to
   *  {@link AgentElicitationRequest.respond}. */
  readonly id: string;
  /** Which control to render. */
  readonly kind: AgentElicitationQuestionKind;
  /** The question to show. Never empty; for a single-question form this is
   *  the request's own {@link AgentElicitationRequest.message}. */
  readonly prompt: string;
  /** A short header to show above {@link prompt}, when the agent gave one. */
  readonly title?: string;
  /** The choices, for `"select"` / `"multi-select"`. Never empty when
   *  present — a question with no usable options arrives as `"text"`. */
  readonly options?: readonly AgentElicitationOption[];
  /** The question's own free-text box, when it has one. */
  readonly custom?: AgentElicitationCustomAnswer;
}

/**
 * One question's answer, as passed to
 * {@link AgentElicitationRequest.respond}.
 *
 * Omit both fields — or omit the question from the map entirely — to leave it
 * unanswered; Silo sends no value for it rather than inventing one.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentElicitationAnswer {
  /**
   * The selection or typed value, matched to the question's
   * {@link AgentElicitationQuestion.kind}: an option `value` for `"select"`,
   * an array of them for `"multi-select"`, the text for `"text"`, a boolean,
   * or a number. A number may be passed as the string an input produced — it
   * is coerced, and **omitted** if it does not parse, since a malformed value
   * would make some agents discard the whole payload.
   */
  readonly value?: string | readonly string[] | boolean | number;
  /**
   * Free text the user typed into this question's
   * {@link AgentElicitationQuestion.custom} box. When non-empty it overrides
   * {@link value}, per the agent's own precedence rule.
   */
  readonly custom?: string;
}

/**
 * How an {@link AgentElicitationRequest} ended.
 *
 * `"interrupted"` is the one Silo itself writes rather than the user: the
 * question was still open when the session went away — a webview reload, an
 * app restart, a torn-down panel — so no answer ever reached the agent. It is
 * a fact about the *conversation*, which is why it is recorded in the
 * transcript journal and survives a restore (RFC 0062).
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export type AgentElicitationResolution =
  | "answered"
  | "skipped"
  | "cancelled"
  | "interrupted";

/**
 * A question the agent asked, as a **durable transcript row** rather than a
 * live request — {@link AgentElicitationRequest} with every callable member
 * removed, which is precisely what can be written down.
 *
 * Carried on {@link AgentSessionUpdate.elicitation} for the Silo-synthesized
 * `"elicitation"` and `"elicitation_resolution"` kinds, so a Chat UI can
 * repaint a question it can no longer *answer* — a resumed session has no
 * pending request — and say honestly how it ended. Without this a reload left
 * the transcript ending mid-air, with no sign the turn had been waiting on the
 * user at all.
 *
 * On an `"elicitation_resolution"` update only {@link id} and
 * {@link resolution} are meaningful: it patches the row the `"elicitation"`
 * update opened.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentElicitationRecord {
  /** Correlates the two updates, and a live
   *  {@link AgentElicitationRequest.id} with its row. Unique per session. */
  readonly id: string;
  /** The human-readable ask — {@link AgentElicitationRequest.message}. */
  readonly message?: string;
  /** The questions as they were put to the user. */
  readonly questions?: readonly AgentElicitationQuestion[];
  /** {@link AgentElicitationRequest.acknowledgeOnly}, as asked. */
  readonly acknowledgeOnly?: boolean;
  /** The tool call the question belonged to, when the agent sent one. */
  readonly toolCallId?: string;
  /** How it ended. `undefined` on the opening `"elicitation"` update — the
   *  question was still open at that point. */
  readonly resolution?: AgentElicitationResolution;
  /**
   * What the user answered, keyed by {@link AgentElicitationQuestion.id} and
   * written as **the text they saw** — the option's label, a comma-joined list
   * for a multi-select, `"Yes"`/`"No"`, or whatever they typed.
   *
   * Deliberately not the payload the agent received: that one speaks in option
   * `value`s and routes a typed answer to its own field, so replaying it to the
   * user would show them identifiers they never picked. Present only on an
   * `"answered"` resolution, and only for the questions that got an answer —
   * a skipped question contributes no key.
   */
  readonly answers?: Readonly<Record<string, string>>;
}

/**
 * The agent is **blocked on the user**: it is asking a structured question and
 * the turn will not proceed until one of {@link respond}, {@link decline} or
 * {@link cancel} is called. Delivered to
 * {@link AgentSessionHandle.onElicitation} (RFC 0062).
 *
 * This is the richer sibling of {@link AgentPermissionRequest} — several
 * questions in one ask, multi-select answers, per-question free text — and it
 * is what Claude's `AskUserQuestion` tool becomes. The surface is the
 * **parsed questions**, not the raw JSON Schema, so a chat UI never has to
 * reimplement the schema subset; `raw` is there for one that wants more.
 *
 * Auto-accept behavior is deliberately **not** extended to questions (RFC
 * 0047 is permission-only): there is no safe answer to invent, and guessing
 * would put words in the user's mouth and record them as the tool's answer.
 *
 * If no `onElicitation` listener is registered, Silo answers `cancel` on the
 * extension's behalf so the agent is never left hanging.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentElicitationRequest {
  /**
   * Identifies this request within its session — the id the matching
   * {@link AgentElicitationRecord} is journaled under. A UI that renders both
   * the live card and the transcript row joins them on this, so one question
   * is never drawn twice.
   */
  readonly id: string;
  /** The human-readable ask. For a single-question form this *is* the
   *  question, and the question's `prompt` repeats it. */
  readonly message: string;
  /** The questions to put to the user, in the agent's order. */
  readonly questions: readonly AgentElicitationQuestion[];
  /**
   * True when the agent's schema named no fields: show {@link message} with
   * accept / decline / cancel and **no input**. Not a parse failure — with no
   * field to answer, an empty answer is the complete and correct reply.
   */
  readonly acknowledgeOnly: boolean;
  /** The tool call this question belongs to, when the agent sent one — the
   *  same id as the matching {@link AgentToolCall.toolCallId}. */
  readonly toolCallId?: string;
  /** The raw Agent Client Protocol `elicitation/create` params, including
   *  anything the parsed model above does not name. */
  readonly raw: Readonly<Record<string, unknown>>;
  /**
   * Accept with the collected answers, keyed by
   * {@link AgentElicitationQuestion.id}. Silo coerces each answer to the type
   * the agent declared and routes custom answers to their own field.
   *
   * Idempotent, and mutually exclusive with {@link decline} / {@link cancel} —
   * the first call wins and later ones are ignored.
   */
  respond(answers: Readonly<Record<string, AgentElicitationAnswer>>): void;
  /**
   * The user chose to **skip**. The agent is told so and the turn continues —
   * `claude-agent-acp` hands the model empty answers. This is the user's
   * decision, never Silo's.
   */
  decline(): void;
  /**
   * Abort the tool call the question belongs to. Stronger than
   * {@link decline}: the agent gives up on the call rather than continuing
   * without an answer.
   */
  cancel(): void;
}

/**
 * One selectable value inside an {@link AgentSessionConfigOption}.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentSessionConfigChoice {
  /** The value to pass to {@link AgentSessionHandle.setConfigOption}. */
  readonly value: string;
  /** Label to show, e.g. `"Claude Sonnet"`, `"Plan"`. */
  readonly name: string;
  /** A longer explanation, when the agent gave one. */
  readonly description?: string;
}

/**
 * One session-level control the agent advertised at connect — the Agent Client
 * Protocol `session/new` `configOptions` list (recon 2026-09-08). It is
 * **self-describing and subsumes** the older `modes` / `models` fields: Cursor
 * advertises a `"mode"` entry and a `"model"` entry, Claude a single `"mode"`
 * entry (its permission mode), and a vendor may add its own.
 *
 * The write path is **generic too**:
 * {@link AgentSessionHandle.setConfigOption} goes through the protocol's
 * `session/set_config_option`, so a category Silo has never heard of still
 * works — Claude's `"thought_level"` (Effort) has no typed method anywhere in
 * the protocol and sets fine. Silo keeps `session/set_mode` /
 * `session/set_model` only as a fallback for an agent that does not implement
 * the generic setter.
 *
 * Render one control per entry and **skip an entry whose {@link type} you do
 * not recognise** — the same tolerance rule {@link AgentSessionUpdate} follows
 * for unknown `kind`s. Do not assume every advertised entry is settable: an
 * adapter may list an id its own handler rejects, so treat a failed
 * {@link AgentSessionHandle.setConfigOption} as "stop offering this one".
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentSessionConfigOption {
  /** Stable id — pass it to {@link AgentSessionHandle.setConfigOption}. */
  readonly id: string;
  /** Label for the control, e.g. `"Mode"`, `"Model"`. */
  readonly name: string;
  /** A longer explanation, when the agent gave one. */
  readonly description?: string;
  /**
   * The protocol category that decides how a write is delivered — `"mode"`,
   * `"model"`, or a vendor's own. {@link AgentSessionHandle.setConfigOption}
   * rejects a category with no verified writer.
   */
  readonly category: string;
  /**
   * The control shape. Only `"select"` is modelled today; treat any other
   * value as "do not render".
   */
  readonly type: string;
  /**
   * The currently-selected {@link AgentSessionConfigChoice.value}. Kept
   * current when the agent moves it itself, so a bound control always
   * reflects reality — subscribe with
   * {@link AgentSessionHandle.onConfigOptionsChanged}. That covers an ACP
   * `current_mode_update` and a plan approval whose chosen option leaves the
   * session in a new permission mode (Silo derives the latter, because the
   * agent changes mode there without announcing it).
   */
  readonly currentValue: string;
  /** The choices, in the agent's order. */
  readonly options: readonly AgentSessionConfigChoice[];
}

/**
 * One command the agent advertises (Agent Client Protocol
 * `available_commands_update`, RFC 0040). **Skills arrive in this list too**
 * — the protocol has no separate skills concept, and the two agents probed
 * mark them differently: pi prefixes the name (`skill:code-review`), Claude
 * does not mark them at all outside a `(user)` / `(project)` suffix in
 * {@link description}'s prose. Splitting them back out would mean
 * vendor-sniffing a label neither agent is contractually bound to keep, so
 * this surface deliberately does not try.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentCommand {
  /** What to send after `/` to invoke it — `prompt([{ type: "text", text:
   *  "/" + name }])`. There is no separate invocation method. */
  readonly name: string;
  /** One-line summary for a palette row. */
  readonly description?: string;
  /**
   * Present when the command takes a free-text argument; `hint` is the
   * agent's own placeholder, when it gave one. Absent means the command takes
   * none — normalised at the host boundary, since Claude sends `input: null`
   * where pi omits the key entirely; this type only ever sees one spelling.
   */
  readonly input?: { readonly hint?: string };
}

/**
 * What a Chat session accepts as prompt content, read once from `initialize`
 * and fixed for the session's life (RFC 0040). A UI gates its attachment
 * affordance on this rather than offering one that fails at prompt time.
 *
 * A field the agent's `initialize` response omitted defaults to `false`
 * rather than being left `undefined` — both `codex-acp` and `claude-agent-acp`
 * omit `audio` entirely (recon 2026-09-09), so treating an absent field as
 * "not accepted" is the only reading that doesn't require every consumer to
 * repeat the same `?? false`.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentPromptCapabilities {
  /** Image content blocks are accepted. Not yet a sendable
   *  {@link AgentPromptBlock} — see its doc comment. */
  readonly image: boolean;
  /** Audio content blocks are accepted. */
  readonly audio: boolean;
  /**
   * Embedded `"resource"` {@link AgentPromptBlock}s are accepted. A
   * `"resource_link"` (a pointer the agent may read itself) is always
   * allowed and is not gated on this.
   */
  readonly embeddedContext: boolean;
}

/**
 * A live handle to one **Chat session** (RFC 0038) — an Agent Client Protocol
 * child Silo spawned from a user-authored Chat profile, speaking structured
 * JSON-RPC over piped stdio. Returned by {@link AgentSessionsService.connect}.
 *
 * The same session shows up in {@link AgentsService.getState} as an
 * {@link AgentInfo} with `kind: "chat"` and this handle's {@link id} — so the
 * Agents navigator, attention badges and status all work for it exactly as for
 * a Terminal session, with no extra wiring.
 *
 * Drive one turn at a time: call {@link prompt}, await its
 * {@link AgentPromptResult}, then prompt again.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentSessionHandle {
  /**
   * This session's {@link AgentInfo.id} — the key {@link AgentsService.reveal},
   * {@link AgentsService.resume} and {@link AgentsService.acknowledge} take.
   * Stable across a {@link AgentsService.resume}.
   */
  readonly id: string;
  /**
   * The agent's own session id (`session/new`'s `sessionId`, or the fresh id
   * `session/load` adopted) — what to pass back as
   * {@link AgentSessionRestore.sessionId} on a future {@link
   * AgentSessionsService.connect} to restore this conversation (RFC 0042).
   * Distinct from {@link AgentSessionHandle.id}, which is namespaced for
   * `ctx.agents` and does not change even when this does (an adopted id after
   * `session/load`).
   */
  readonly sessionId: string;
  /** The user's asserted catalog agent id for the profile, if any — the same
   *  value that selects the profile's `+`-menu icon. */
  readonly agentId?: string;
  /** Display name for the agent: what it declared at connect (`initialize`),
   *  falling back to the profile label when it declared none (recon Finding 4). */
  readonly agentName: string;
  /**
   * Whether the agent advertises `session/resume` or `session/load`, i.e.
   * whether {@link AgentsService.resume} can bring this conversation back
   * after the process dies. Mirrors {@link AgentInfo.canResume}.
   */
  readonly canResume: boolean;
  /**
   * Whether the agent advertises `session/list` — whether {@link
   * listSessions} can be called at all (Session Discovery, RFC 0051).
   */
  readonly canList: boolean;
  /**
   * How this handle came to be connected (RFC 0042) — see
   * {@link AgentSessionRestore}:
   *
   * - `"new"` — an ordinary `session/new` (no {@link
   *   AgentSessionConnectOptions.resume} was given, or the persisted session
   *   had gone stale and `connect()` fell through to a fresh one).
   * - `"resumed"` — a persisted session reconnected, via `session/resume` or
   *   `session/load`.
   * - `"journal-only"` — the agent could do neither. There is no live
   *   session: {@link prompt} rejects. Reconnect with
   *   `resume: { sessionId, startFresh: true }` to continue in a new one,
   *   preserving {@link journal} for continuity.
   */
  readonly resumeOutcome: "new" | "resumed" | "journal-only";
  /**
   * Whether {@link AgentSessionConnectOptions.systemPromptAppend} was
   * actually delivered to this agent — `false` when none was asked for, when
   * the catalog does not record this agent as honouring the channel, or when
   * the session was resumed rather than created (a resumed context already
   * has whatever its first connection established).
   *
   * `true` means the text is in the agent's system prompt and holds for the
   * rest of the session. `false` means the agent was never told: treat it as
   * a *capability* answer, not an error, and decide what that instruction's
   * absence means — reach the agent another way (an MCP tool's description
   * travels to any agent and is not conversation either), or accept that this
   * session simply does not have it. Do not re-send the text as a prompt
   * turn; that is the channel this field exists to avoid.
   */
  readonly systemPromptApplied: boolean;
  /**
   * Prior turns to paint **before** subscribing to {@link onUpdate} — the
   * **transcript journal** (RFC 0042), read from disk. Empty when
   * {@link resumeOutcome} is `"new"` and nothing preceded this connection;
   * populated for `"resumed"` (a `session/resume` reconnect, which itself
   * replays nothing — this is the only record) and `"journal-only"`.
   *
   * As with {@link AgentSessionsService.readJournal}, these are replayed from
   * disk and so carry an empty {@link AgentSessionUpdate.raw}; every modelled
   * field is intact. Feed
   * these through the same reducer as {@link onUpdate} before subscribing to
   * it, e.g. `journal.reduce(applyUpdate, emptyTranscript)`.
   */
  readonly journal: readonly AgentSessionUpdate[];
  /**
   * Send a prompt turn and resolve when it ends. Content is structured blocks,
   * never a shell string. Rejects if the turn cannot be completed (connection
   * lost, agent error) — with the agent's message where it gave one. Also
   * rejects immediately when {@link resumeOutcome} is `"journal-only"` — there
   * is no live agent to prompt.
   */
  prompt(blocks: readonly AgentPromptBlock[]): Promise<AgentPromptResult>;
  /**
   * Ask the agent to stop the current turn (Agent Client Protocol
   * `session/cancel`). The in-flight {@link prompt} promise then resolves with
   * `stopReason: "cancelled"` rather than rejecting.
   */
  cancel(): void;
  /**
   * Subscribe to the turn's {@link AgentSessionUpdate} stream — streaming text,
   * tool calls, plans. **Not confined to between {@link prompt} and its
   * resolution**: some agents send one at connect, before any prompt at all
   * (pi's own startup banner arrives as an `agent_message_chunk` — recon
   * 2026-09-09), and a replay of prior turns can follow
   * {@link AgentsService.resume}. Subscribe before assuming nothing will
   * arrive yet. Returns a {@link Disposable}.
   */
  onUpdate(listener: (update: AgentSessionUpdate) => void): Disposable;
  /**
   * Subscribe to {@link AgentPermissionRequest}s. Returns a {@link Disposable}.
   * With at least one listener registered, answering is your responsibility;
   * with none, Silo answers `cancelled`.
   */
  onPermission(listener: (request: AgentPermissionRequest) => void): Disposable;
  /**
   * Subscribe to {@link AgentElicitationRequest}s — the agent asking the user
   * a structured question (RFC 0062). Returns a {@link Disposable}.
   *
   * Same contract as {@link onPermission}: with at least one listener
   * registered, answering is your responsibility; with none, Silo answers
   * `cancel`.
   */
  onElicitation(
    listener: (request: AgentElicitationRequest) => void,
  ): Disposable;
  /**
   * The session-level controls the agent advertised at connect — mode, model,
   * and whatever else it offers, each a self-describing
   * {@link AgentSessionConfigOption}. Empty when it advertised none.
   *
   * This is a **live snapshot**: {@link setConfigOption} and a mode the agent
   * changes itself both update it in place. Subscribe with
   * {@link onConfigOptionsChanged} and re-read.
   */
  readonly configOptions: readonly AgentSessionConfigOption[];
  /**
   * Change one advertised control. `id` names an entry in
   * {@link configOptions}; `value` is one of that entry's
   * {@link AgentSessionConfigChoice.value}s.
   *
   * Works for **any** category the agent advertises, including ones Silo has
   * never heard of — the host writes through the protocol's generic
   * `session/set_config_option`, falling back to the typed
   * `session/set_mode` / `session/set_model` only for an agent that does not
   * implement it.
   *
   * Rejects, with nothing written, on an unknown `id` or a `value` outside
   * that entry's options — and with the agent's own message when the agent
   * refuses (an adapter may advertise an entry its own handler does not know).
   * A rejection is a signal to stop offering that control.
   *
   * Resolves once the agent has acknowledged the change. {@link configOptions}
   * is then replaced from the agent's own updated list — setting one option can
   * move another — and {@link onConfigOptionsChanged} fires just before it
   * resolves.
   */
  setConfigOption(id: string, value: string): Promise<void>;
  /**
   * Fires whenever {@link configOptions} changes — a {@link setConfigOption}
   * landing, or the agent moving a value on its own (an ACP
   * `current_mode_update`, or the permission mode a plan approval leaves
   * behind). Re-read {@link configOptions} from the handle. Returns a
   * {@link Disposable}.
   */
  onConfigOptionsChanged(listener: () => void): Disposable;
  /**
   * The commands the agent advertises, live — a `/` palette's data source
   * (RFC 0040). **Empty until the agent's first
   * `available_commands_update`**: both agents probed send one at connect,
   * before any prompt, but nothing in the protocol requires it, and pi took
   * ~12.5s to get there (behind its startup banner) — `connect()` does not
   * wait for it. Subscribe with {@link onCommandsChanged} and re-read.
   *
   * There is no `runCommand()`. Invoke one the same way you'd send anything
   * else: `prompt([{ type: "text", text: "/" + command.name }])`.
   */
  readonly commands: readonly AgentCommand[];
  /** Fires whenever {@link commands} is replaced. Returns a
   *  {@link Disposable}. */
  onCommandsChanged(listener: () => void): Disposable;
  /**
   * What this session accepts as prompt content, read once from `initialize`
   * and fixed for its life (RFC 0040) — unlike {@link commands}, this never
   * changes, so there is no change event for it.
   */
  readonly promptCapabilities: AgentPromptCapabilities;
  /**
   * Ask the agent what other sessions it knows about (ACP `session/list`, v1
   * stable) — **Session Discovery** (RFC 0051). Metadata only, not a live
   * handle: pass a picked {@link AgentSessionSummary.sessionId} back as
   * {@link AgentSessionRestore.sessionId} on a fresh {@link
   * AgentSessionsService.connect} to open it — the same restore flow as any
   * other resume.
   *
   * Rejects when {@link canList} is `false` — check it before calling, the
   * same way a caller checks {@link canResume} before offering resume. Also
   * rejects when {@link resumeOutcome} is `"journal-only"` — there is no live
   * connection to ask.
   */
  listSessions(): Promise<readonly AgentSessionSummary[]>;
  /**
   * Tear the session down: kill the agent process and drop it from
   * {@link AgentsService.getState}. Idempotent. The process is a piped child of
   * Silo — it does **not** survive this, and closing the workspace or quitting
   * the app reaps it the same way.
   */
  dispose(): void;
}

/**
 * One session an agent reports via `session/list` (ACP v1 stable) —
 * **Session Discovery** (RFC 0051). Metadata only, not a live handle.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentSessionSummary {
  /** What to pass as {@link AgentSessionRestore.sessionId} to resume this
   *  one. */
  readonly sessionId: string;
  /** The working directory this session ran in, when the agent reports one —
   *  may differ from the current session's own cwd. */
  readonly cwd?: string;
  /** A display title, when the agent reports one. */
  readonly title?: string;
  /** Last-activity timestamp (ISO 8601), when the agent reports one. */
  readonly updatedAt?: string;
  /** The agent's own `SessionInfo` object, untouched — the escape hatch for
   *  a vendor field this type does not model. */
  readonly raw: Record<string, unknown>;
}

/**
 * Options for {@link AgentSessionsService.connect}.
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentSessionConnectOptions {
  /** Working directory for the agent. Defaults to the workspace folder. */
  cwd?: string;
  /** Which workspace the session belongs to (for
   *  {@link AgentInfo.workspaceId} and `reveal`). Defaults to the active one. */
  workspaceId?: string;
  /**
   * A last-known display title, shown immediately with {@link resume} — before
   * the connection (`initialize` alone can take several seconds) or a
   * `session/resume` / `session/load` round trip resolves. Without it, a
   * restoring session's dock tab, workspace row, and Agents navigator entry
   * fall back to the profile's plain label for however long reconnecting
   * takes, even when the agent volunteered a real title before the app
   * closed. It **outlives the handshake**: it is still the session's title
   * once the connection is up, until the agent volunteers a real one of its
   * own (a `session_info_update`). The agent's product name from `initialize`
   * (`agentInfo.title`, e.g. "Claude Agent") does *not* supersede it — that is
   * the fallback for a session that has never had a title, not a replacement
   * for one this conversation already earned. Persist whatever
   * {@link AgentInfo.title} last was and pass it back here on the next
   * restore. Ignored without {@link resume} — a fresh session has no prior
   * title to show early.
   */
  title?: string;
  /**
   * How to bring **your** UI for this session into view. Silo calls this from
   * {@link AgentsService.reveal} — after activating the session's workspace —
   * so a kind-agnostic caller (the Agents navigator, a notification, a
   * command) can focus a Chat session's transcript without knowing that a
   * transcript is what it is.
   *
   * Implement it with whatever "come to the front" means for your surface: a
   * dock panel calls `api.setActive()` on its own `DockPanelApi`, a side
   * panel reveals itself through `ctx.layout`. Called on the main thread,
   * possibly more than once; keep it cheap and idempotent, and expect it after
   * an `await` — capture the handle you need in a ref rather than closing over
   * render-scoped state.
   *
   * Omit it and `reveal(id)` still activates the workspace, which is all Silo
   * can honestly do for a session whose UI it does not own.
   */
  reveal?: () => void;
  /**
   * Reconnect a previously-persisted session instead of starting a fresh one
   * — Chat session resurrection (RFC 0042). Pass the {@link
   * AgentSessionHandle.sessionId} a prior `connect()` on this same profile
   * returned (what a recorded panel keeps in its `DockPanelState`).
   *
   * `connect()` never rejects because the target has gone stale: it probes
   * `session/resume` and `session/load` separately (`resume` wins when both
   * are advertised), and falls through to a fresh `session/new` if neither
   * works and there is no journal to fall back to. See {@link
   * AgentSessionHandle.resumeOutcome} for which path was taken.
   */
  resume?: AgentSessionRestore;
  /**
   * Text to append to the agent's **own system prompt** for this session,
   * instead of to the conversation.
   *
   * Reach for this when a consumer needs to teach the agent something for the
   * session's whole life. The alternative — prepending the text to the first
   * prompt — makes it *the user's words* in every record downstream,
   * including the agent's own session file, where a memory pipeline or a
   * summarizer will read it back as something the user said.
   *
   * **Best effort, and you must check.** It travels in a vendor `_meta`
   * field that an agent which does not understand it ignores in silence, so
   * there is no error to catch. Read
   * {@link AgentSessionHandle.systemPromptApplied} to find out whether it
   * landed, and decide what a `false` means for what you were teaching —
   * an unread flag is an assumption.
   *
   * The right answer to a `false` is usually **not** a conversational
   * fallback: prepending the text to a turn is exactly the cost this option
   * exists to avoid. Prefer a channel that is also not conversation — an MCP
   * tool's own description reaches every agent that speaks MCP — and treat
   * this option as an optimization layered on top of it. Silo's own rich UI
   * blocks work that way: the palette lives in a tool, and this appends only
   * a short pointer at it, so an agent that ignores the `_meta` key loses the
   * nudge and nothing else.
   *
   * Ignored on a resumed session: the agent's context already carries
   * whatever its first connection established.
   */
  systemPromptAppend?: string;
  /**
   * An {@link AbortSignal} that cancels the in-flight handshake. When
   * aborted, `connect()` disposes the spawned agent process and rejects with
   * an `AbortError`. Use this to prevent backend processes from leaking when
   * the caller's React effect re-runs or the component unmounts before the
   * multi-step handshake (`initialize` → `session/new` or `session/resume`)
   * resolves.
   *
   * ```ts
   * const controller = new AbortController();
   * ctx.agents.sessions.connect(profileId, { signal: controller.signal });
   * return () => controller.abort(); // effect cleanup
   * ```
   */
  signal?: AbortSignal;
}

/**
 * A restore target for {@link AgentSessionConnectOptions.resume} — Chat
 * session resurrection (RFC 0042).
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentSessionRestore {
  /**
   * The session id to reconnect — an earlier connection's {@link
   * AgentSessionHandle.sessionId}.
   */
  sessionId: string;
  /**
   * Skip probing `session/resume` / `session/load` and start a fresh
   * `session/new` directly, carrying the **transcript journal** kept under
   * {@link sessionId} into the new session's — "Continue in a new session"
   * from a `"journal-only"` {@link AgentSessionHandle.resumeOutcome}. The new
   * handle's {@link AgentSessionHandle.sessionId} is whatever `session/new`
   * mints, **not** this `sessionId` — persist that returned id for the next
   * restore, exactly as after a plain `connect()`. Keeping the original,
   * already-known-unresumable id instead would mean every future restore
   * keeps retrying an id the agent will never resume, forever, even while the
   * new conversation itself works fine turn after turn (found live,
   * 2026-09-09).
   */
  startFresh?: boolean;
  /**
   * What becomes of the **transcript journal** kept under {@link sessionId}
   * when {@link startFresh} skips straight to `session/new` (RFC 0048):
   *
   * - `"carry"` (the default) — the journal moves into the new session's
   *   file, so the conversation continues under a working id. This is
   *   "Continue in a new session".
   * - `"discard"` — the journal is deleted and the new session starts with an
   *   empty one. This is **Clear**: a user asked for the conversation to be
   *   thrown away, agent context and transcript alike.
   *
   * Read **only** alongside `startFresh`. A plain resume/load restore never
   * deletes a journal, whatever this says — the journal is the only record of
   * a session the agent can neither `resume` nor `load`, so nothing but an
   * explicit, user-initiated clear removes it.
   */
  transcript?: "carry" | "discard";
}

/**
 * Connect to a **Chat session** and drive it — exposed as
 * `ctx.agents.sessions` (RFC 0038 phase 2). The counterpart to
 * {@link AgentProfilesService} for the `chat` launch arm: where `profiles`
 * *starts a terminal and walks away*, this *holds a live connection* an
 * extension can prompt, watch and cancel.
 *
 * **Sourced from user-authored profiles only.** There is deliberately no
 * "connect to this command" — an extension cannot point Silo at an arbitrary
 * binary to spawn with pipes. The user defines a Chat profile on
 * Settings → Agents; an extension names it.
 *
 * Needs the **`"agents"` {@link Permission}**, declared in the extension's
 * `silo.permissions` and granted at install: {@link connect} throws without it.
 *
 * @example
 * ```ts
 * const session = await ctx.agents.sessions.connect("claude-chat");
 * const off = session.onUpdate((u) => {
 *   if (u.kind === "agent_message_chunk") appendToTranscript(u.messageId, u.text);
 * });
 * const result = await session.prompt([{ type: "text", text: "Explain this repo." }]);
 * ctx.log.info(`turn ended: ${result.stopReason}`);
 * ctx.subscriptions.push(off, { dispose: () => session.dispose() });
 * ```
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentSessionsService {
  /**
   * Spawn the agent for the named Chat profile, run the Agent Client Protocol
   * `initialize` + `session/new` handshake, and resolve with a live
   * {@link AgentSessionHandle}.
   *
   * Rejects when: the extension lacks the `"agents"` permission; no profile has
   * that id; the profile is a Terminal profile, not a Chat one; there is no
   * target workspace; the agent needs authentication (its `session/new`
   * failed); or the agent reported a startup error (the rejection carries its
   * message).
   *
   * With {@link AgentSessionConnectOptions.resume}, `connect()` still never
   * rejects merely because the target has gone stale — it falls all the way
   * through to a fresh `session/new` (RFC 0042); see {@link
   * AgentSessionHandle.resumeOutcome}.
   *
   * @param profileId — an {@link AgentProfileSummary.id} whose profile uses the
   * `chat` launch arm.
   */
  connect(
    profileId: string,
    options?: AgentSessionConnectOptions,
  ): Promise<AgentSessionHandle>;
  /**
   * Read a session's **transcript journal** (RFC 0042) without connecting —
   * for painting a restored panel *before* `connect({ resume })` resolves,
   * which itself also pays for the `session/resume` / `session/load` network
   * round trip. This is the "paint from journal" half of the restore flow;
   * `connect()` is the "reconnect the agent" half, and the two run
   * independently on purpose.
   *
   * Resolves `[]` for a session that never wrote a journal entry, or an
   * unknown id — never rejects on a merely-missing journal. Needs the
   * `"agents"` {@link Permission}, same as {@link connect}.
   *
   * **{@link AgentSessionUpdate.raw} is empty on a replayed update.** The
   * journal does not persist the untouched protocol frame: for a tool call it
   * repeats what `toolCall` already holds, and on a real 94.6 MB journal that
   * duplication was 69% of the file. Every modelled field — `text`, `content`,
   * `toolCall`, `plan`, `usage` — is replayed intact; only the escape hatch is
   * absent, and journals written before this still carry theirs. Live updates
   * from {@link connect} are unaffected.
   *
   * @param sessionId — an {@link AgentSessionHandle.sessionId}.
   */
  readJournal(
    sessionId: string,
    options?: { workspaceId?: string },
  ): Promise<readonly AgentSessionUpdate[]>;
}

/**
 * Host-computed coding-agent observability — exposed as
 * {@link ExtensionContext.agents}. Detection (what OSC/output signals mean
 * for a given agent) and resume-hint resolution are both sealed inside the
 * host implementation; there is no registration API. Mirrors
 * {@link ProcessesService} in shape: one shared, canonical answer, not
 * something each extension recomputes — reads are unscoped, and
 * {@link AgentsService.acknowledge} is the one deliberately scoped mutation,
 * the same pattern {@link ProcessesService.kill} establishes.
 *
 * @example
 * ```ts
 * const sub = ctx.agents.subscribe((agents) => {
 *   const dead = agents.find((a) => a.activity === "dead");
 *   if (dead) ctx.ui.notify("info", dead.resumeCommand ?? "An agent session ended.");
 * });
 * ctx.subscriptions.push(sub);
 * ```
 *
 * @category Consumer Services
 * @public
 * @beta
 */
export interface AgentsService {
  /**
   * Current {@link AgentInfo} for every tracked terminal in the active
   * workspace. Pass `{ allWorkspaces: true }` for every loaded workspace
   * instead.
   */
  getState(options?: { allWorkspaces?: boolean }): AgentInfo[];
  /** Look up {@link AgentInfo} for a specific terminal tab by its record id.
   *  Only ever resolves a `kind: "terminal"` session — use
   *  {@link AgentsService.getState} and match on {@link AgentInfo.id} to find a
   *  Chat session. */
  getByTerminalId(terminalId: string): AgentInfo | undefined;
  /**
   * Subscribe to changes in the active workspace's agent state. Pass
   * `{ allWorkspaces: true }` to be notified across every loaded workspace
   * instead. Returns a {@link Disposable} that cancels the subscription.
   */
  subscribe(
    listener: (state: AgentInfo[]) => void,
    options?: { allWorkspaces?: boolean },
  ): Disposable;
  /**
   * Acknowledge a finished run: clears {@link AgentInfo.needsAttention} (and
   * its `attentionSince` timestamp). A no-op if the terminal wasn't pending
   * attention. Doesn't touch `activity` — `"idle"` already correctly
   * describes the agent both before and after acknowledgment; only whether
   * a human has seen it changes.
   *
   * Deliberately **not** wired to focus automatically by the host — whether
   * *viewing* a terminal should count as acknowledging it is a per-consumer
   * policy call this method leaves to you, not a fixed rule `ctx.agents`
   * imposes. Call it from wherever your own UI decides a run has been seen —
   * typically `ctx.terminals.subscribeActive`, but it doesn't have to be.
   *
   * @example
   * ```ts
   * // Acknowledge whenever the user actually looks at the terminal.
   * ctx.subscriptions.push(
   *   ctx.terminals.subscribeActive((terminalId) => {
   *     if (terminalId) ctx.agents.acknowledge(terminalId);
   *   }),
   * );
   * ```
   *
   * @param id — an {@link AgentInfo.id}. A terminal record id is one (every
   * Terminal session's `id` equals its `terminalId`), so existing callers
   * passing a terminal id keep working; a Chat session's id works too.
   */
  acknowledge(id: string): void;
  /**
   * The Agent Session the user is currently **looking at** — the one whose
   * surface is the active tab — or `null` when the active tab is not an agent
   * at all (an editor, a settings page, nothing).
   *
   * Kind-agnostic by construction: a terminal tab reports its Terminal
   * session, and a dock panel that declared
   * `DockPanelApi.setAgentSession` reports its Chat session. That is
   * what lets one consumer implement "clear the badge for the session I'm
   * watching" or "hide the row for the session I'm already looking at" without
   * knowing which kind it got.
   *
   * @example
   * ```ts
   * // Hide the status row for whatever the user is already watching.
   * const watching = ctx.agents.getActive();
   * const rows = ctx.agents.getState().filter((a) => a.id !== watching);
   * ```
   */
  getActive(): string | null;
  /**
   * Subscribe to changes in {@link AgentsService.getActive} — fired with the
   * new value (or `null`) whenever the active surface moves. Returns a
   * {@link Disposable} that cancels the subscription.
   */
  subscribeActive(listener: (id: string | null) => void): Disposable;
  /**
   * Bind a provider of **activity badges** for Agent Session tabs — the
   * host-owned `Activity` chrome (spinner / ready / warn / error) on the
   * trailing edge of a tab.
   *
   * The binder's `provide` is handed an {@link AgentInfo.id}, and the host
   * routes the result to whichever tab is showing that session: a terminal tab
   * for a Terminal session, or the dock panel that declared
   * `DockPanelApi.setAgentSession` for a Chat session. One binder,
   * both kinds — which is the point: the `ctx.terminals` equivalent takes a
   * *terminal* id, so an extension literally could not badge a Chat session.
   *
   * `provide` is called synchronously for every visible tab during render.
   * Keep it a lookup: no allocation, no async, no work proportional to the
   * number of sessions.
   *
   * @example
   * ```ts
   * ctx.subscriptions.push(
   *   ctx.agents.bindActivity({
   *     id: "my-ext.agent-badge",
   *     provide(agentSessionId) {
   *       const info = ctx.agents
   *         .getState({ allWorkspaces: true })
   *         .find((a) => a.id === agentSessionId);
   *       if (info?.activity !== "working") return null;
   *       return { activity: "working", tooltip: "Agent working" };
   *     },
   *   }),
   * );
   * ```
   */
  bindActivity(binder: TabActivityBinder): Disposable;
  /**
   * Bind a provider of **leading icons** for Agent Session tabs — a brand mark
   * so a tab running an agent is identifiable at a glance. Same routing and
   * same synchronous-`provide` contract as
   * {@link AgentsService.bindActivity}.
   *
   * Return `null` for "no icon". Take care that a component which renders
   * nothing produces `null` here rather than a truthy element descriptor, or
   * the host reserves tab space for an icon that never appears.
   */
  bindIcon(binder: TabIconBinder): Disposable;
  /**
   * Re-query every bound {@link AgentsService.bindActivity} /
   * {@link AgentsService.bindIcon} provider. Call it when something *outside*
   * the agent snapshot changed what a provider would return — a setting, the
   * active theme — since the host cannot know about those.
   */
  invalidateAdornments(): void;
  /**
   * End an Agent Session, either kind: close its terminal tab, or close the
   * dock panel that declared `DockPanelApi.setAgentSession` for it
   * (which reaps the agent process as the panel unmounts).
   *
   * A no-op for an unknown id, or for a Chat session with no panel mounted —
   * Silo will not kill a connection whose UI it cannot account for.
   *
   * @param id — an {@link AgentInfo.id}.
   */
  close(id: string): void;
  /**
   * Bring an Agent Session into view: focus its terminal tab if it is a
   * Terminal session, or its transcript panel if it is a Chat session —
   * activating the owning workspace first. The caller does not need to know
   * which kind it is, which is the whole point of the verb (RFC 0038): a
   * consumer holding an {@link AgentInfo.id} should never have to branch to
   * `ctx.terminals.focus` vs. some chat-panel API.
   *
   * A no-op for an unknown id, or when the session's backing surface is gone
   * (a closed terminal, a disposed panel).
   *
   * @param id — an {@link AgentInfo.id}.
   */
  reveal(id: string): void;
  /**
   * Resume a session **through Silo**, when {@link AgentInfo.canResume} is
   * `true`.
   *
   * - Chat session: spawn a fresh agent process and reconnect the persisted
   *   id over `session/resume` or `session/load` — whichever the agent
   *   advertises, `resume` preferred (RFC 0042) — so the transcript and
   *   context come back after the old process died. Then
   *   {@link AgentsService.reveal} it.
   * - Terminal session: currently a no-op — a dead PTY cannot be re-run in
   *   place, and the resume path stays "the user runs
   *   {@link AgentInfo.resumeCommand}". Present on the surface so a
   *   kind-agnostic consumer can call it unconditionally once Chat sessions
   *   ship (RFC 0038 phase 4).
   *
   * A no-op for an unknown id or one whose `canResume` is `false`.
   *
   * @param id — an {@link AgentInfo.id}.
   */
  resume(id: string): void;
  /**
   * Every coding agent Silo knows about, as read-only
   * {@link CatalogAgentSummary} records. Detection stays sealed (ADR 0028) —
   * there is no way to register into this list.
   *
   * The returned array is **memoized and deeply frozen**: it is read inside
   * tab-icon rendering (`ctx.terminals.bindIcon`), so a fresh allocation per
   * call would be a per-render cost and a mutable one a correctness hazard.
   *
   * @category Consumer Services
   * @public
   */
  catalog(): readonly CatalogAgentSummary[];
  /**
   * The user's **Agent Profiles** — read them, and start one, optionally with
   * an opening prompt. See {@link AgentProfilesService}.
   *
   * @category Consumer Services
   * @public
   * @beta
   */
  readonly profiles: AgentProfilesService;
  /**
   * Connect to and drive a **Chat session** — a user-authored `chat` profile
   * spawned as an Agent Client Protocol child (RFC 0038 phase 2). See
   * {@link AgentSessionsService}. Needs the `"agents"` {@link Permission}:
   * every `connect()` throws without it.
   *
   * @category Consumer Services
   * @public
   * @beta
   */
  readonly sessions: AgentSessionsService;
}
