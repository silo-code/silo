/**
 * `ctx.agents.sessions` — the public surface an extension drives a **Chat
 * session** through (RFC 0038 phase 2).
 *
 * Where `ctx.agents.profiles` *starts a terminal and walks away*, this *holds a
 * live Agent Client Protocol connection*: `connect()` spawns the agent for a
 * user-authored `chat` profile (never an arbitrary command an extension
 * supplies), runs `initialize` + `session/new`, and hands back a
 * {@link AgentSessionHandle} the extension can `prompt`, watch and `cancel`.
 *
 * It also feeds `ctx.agents`: every live session is registered in
 * `chat-agent-registry.ts` as an {@link AgentInfo} with `kind: "chat"`, its
 * `activity` / `needsAttention` derived here from the turn lifecycle — so a
 * Chat session shows up in the Agents navigator with correct status having
 * never touched a terminal.
 *
 * `connect()` needs the `"agents"` {@link Permission}, declared in the calling
 * extension's manifest and granted at install — the way {@link FileService}
 * needs `fs:read`. The factory takes a predicate (`context.ts` binds it to the
 * per-extension permission set) rather than reading a global, so the gate is a
 * capability grant, not a setting (RFC 0039 retired the `chatAgents` flag).
 */

import type {
  AgentCommand,
  AgentContentBlock,
  AgentElicitationRecord,
  AgentElicitationRequest,
  AgentElicitationResolution,
  AgentInfo,
  AgentPermissionRequest,
  AgentPromptBlock,
  AgentPromptCapabilities,
  AgentPromptResult,
  AgentSessionConfigOption,
  AgentSessionConnectOptions,
  AgentSessionHandle,
  AgentSessionSummary,
  AgentSessionUpdate,
  AgentSessionsService,
  ChatResumeState,
  Disposable,
} from "@silo-code/sdk";
import { store } from "../../state/store";
import { getAgentProfiles } from "../../state/agent-profiles";
import { agentsChannel } from "./agents-channel";
import { createAcpTransport } from "./acp-transport";
import { agentById, configDirEnvVarForAgent } from "./agent-catalog";
import {
  gateAnswerForOption,
  TOOL_GATE_ALLOW_OPTION,
  TOOL_GATE_DENY_OPTION,
  type AgentToolGateAnswer,
} from "./agent-tool-gate";
import type { AgentTool, AgentToolArgs } from "./agent-tool-registry";
import {
  bindAgentMcp,
  registerAgentMcpConnection,
  releaseAgentMcp,
} from "./mcp-endpoint";
import { buildMcpServers, type AgentMcpBinding } from "./mcp-session-binding";
import {
  AcpRpcError,
  capabilityEnabled,
  createAcpClient,
  promptCapabilityEnabled,
  type AcpClient,
  type AcpClientCallbacks,
  type AcpConfigOption,
  type AcpContentBlock,
  type AcpElicitationOutcome,
  type AcpElicitationRequest,
  type AcpPermissionOutcome,
  type AcpPermissionRequest,
  type AcpSessionUpdate,
} from "./acp-jsonrpc";
import { toAnswerSummary, toElicitationContent } from "./elicitation-schema";
import { modeAfterPlanApproval, permissionToolName } from "./exit-plan-mode";
import {
  getChatAgentEntry,
  patchChatAgent,
  registerChatAgent,
  removeChatAgent,
  setChatAgentControls,
} from "./chat-agent-registry";
import { getActiveAgentSession } from "./agent-surface-registry";
import {
  noteChatSessionBlockedOnQuestion,
  noteChatSessionConfigDir,
} from "./chat-session-restore";
import { createWorkingCheckoutTracker } from "./working-checkout";
import { fsPathExists } from "../../services/tauri-fs";
import {
  parseCommands,
  parseContentBlock,
  parsePlanEntries,
  parseToolCall,
  parseUsage,
} from "./acp-update-model";
import {
  isWorkUpdate,
  turnEndMarker,
  toolCallFlight,
  TURN_QUIESCENCE_MS,
  TURN_BACKSTOP_MS,
} from "./chat-turn-signals";
import {
  beginTurn,
  endTurn,
  restoredIdleSince,
  type TurnOutcome,
  type TurnPhase,
} from "./agent-turn-model";
import {
  backfillUserPromptTimestamps,
  closeUnresolvedElicitations,
  createJournalWriter,
  deleteJournalFile,
  ELICITATION_KIND,
  ELICITATION_RESOLUTION_KIND,
  parseJournalLines,
  readJournalLines,
  unresolvedElicitationLines,
  type ChatSessionJournalWriter,
} from "./chat-session-journal";
import { backgroundTaskEvent } from "./chat-background-tasks";
import { delegationEvent } from "./chat-delegated-work";
import { sessionConfigToApply } from "./profile-session-config";

/** How long `dispose()` gives `session/close` to land before killing the
 *  process regardless (RFC 0042: "call session/close, then kill the
 *  process" — but a hung close must never leak the child). */
const SESSION_CLOSE_TIMEOUT_MS = 2000;

/**
 * Makes each connection's MCP id unique (RFC 0070). A session handle can be
 * torn down and rebuilt under the **same** `infoId` — a profile switch, a
 * session reset — and reusing the id would let the outgoing handle's
 * `releaseAgentMcp` revoke the incoming one's token.
 */
let mcpConnectionSeq = 0;

const TEXT_KINDS = new Set([
  "agent_message_chunk",
  "agent_thought_chunk",
  "user_message_chunk",
]);

/**
 * Update kinds that carry no conversation content — pure session housekeeping
 * emitted by the agent immediately after `session/new` before any user turn.
 * A journal whose every line is one of these has nothing worth showing the
 * user, so a failed resume should fall through to a fresh session rather than
 * locking the panel in journal-only mode with an empty (but non-zero-length)
 * transcript.
 */
const JOURNAL_METADATA_ONLY_KINDS = new Set([
  "available_commands_update",
  "session_info_update",
  "current_mode_update",
]);

/**
 * True when `lines` contains at least one journal entry whose kind is real
 * conversation content (a message chunk, tool call, plan, …) rather than
 * session-level metadata. Used to distinguish a session that was opened but
 * never used from one that actually has a transcript worth preserving.
 */
function hasConversationContent(lines: readonly string[]): boolean {
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line) as { kind?: string };
      if (
        parsed?.kind &&
        typeof parsed.kind === "string" &&
        !JOURNAL_METADATA_ONLY_KINDS.has(parsed.kind)
      ) {
        return true;
      }
    } catch {
      // Skip malformed lines — same policy as parseJournalLines.
    }
  }
  return false;
}

function nowIso(): string {
  return new Date().toISOString();
}

function toAcpBlocks(blocks: readonly AgentPromptBlock[]): AcpContentBlock[] {
  return blocks.map((b) => {
    if (b.type === "text") return { type: "text", text: b.text };
    if (b.type === "resource")
      return {
        type: "resource",
        resource: {
          uri: b.uri,
          text: b.text,
          ...(b.mimeType ? { mimeType: b.mimeType } : {}),
        },
      };
    return {
      type: "resource_link",
      uri: b.uri,
      ...(b.name ? { name: b.name } : {}),
    };
  });
}

/** `initialize`'s `promptCapabilities`, normalised so a missing field (Claude
 *  and codex both omit `audio`) reads as `false` rather than `undefined` —
 *  RFC 0040. */
function toSdkPromptCapabilities(
  raw: { image?: unknown; audio?: unknown; embeddedContext?: unknown } = {},
): AgentPromptCapabilities {
  return {
    image: promptCapabilityEnabled(raw.image),
    audio: promptCapabilityEnabled(raw.audio),
    embeddedContext: promptCapabilityEnabled(raw.embeddedContext),
  };
}

function toSdkConfigOptions(
  opts: readonly AcpConfigOption[],
): AgentSessionConfigOption[] {
  return opts.map((o) => ({
    id: o.id,
    name: o.name,
    ...(o.description ? { description: o.description } : {}),
    category: o.category,
    type: o.type,
    currentValue: o.currentValue,
    options: o.options.map((c) => ({
      value: c.value,
      name: c.name,
      ...(c.description ? { description: c.description } : {}),
    })),
  }));
}

/** The new selected value carried by a `current_mode_update` notification —
 *  read defensively since the exact field is not nailed down in recon. */
function currentModeFromUpdate(u: AcpSessionUpdate): string | undefined {
  for (const key of ["currentModeId", "currentValue", "modeId"] as const) {
    const v = (u as Record<string, unknown>)[key];
    if (typeof v === "string" && v.length > 0) return v;
  }
  return undefined;
}

/**
 * The title an agent volunteered in a `session_info_update`.
 *
 * This is the Chat analogue of an OSC window title, and just as optional:
 * Cursor sends a generated summary of the turn, and so does `claude-agent-acp`
 * as of 0.75.1 — the 2026-09-08 recon found Claude sending none, so treat
 * "which agents volunteer a title" as a fact about the agent *and its adapter
 * version*, never something to branch on. Read across the shapes the
 * notification has been seen in (top-level, or nested under an info object)
 * rather than pinning one, the same tolerance the update stream applies to
 * unknown kinds.
 */
function titleFromSessionInfo(u: AcpSessionUpdate): string | undefined {
  const record = u as Record<string, unknown>;
  const direct = record.title;
  if (typeof direct === "string" && direct.trim().length > 0)
    return direct.trim();
  for (const key of ["info", "sessionInfo"] as const) {
    const nested = record[key];
    if (nested && typeof nested === "object") {
      const t = (nested as Record<string, unknown>).title;
      if (typeof t === "string" && t.trim().length > 0) return t.trim();
    }
  }
  return undefined;
}

/**
 * Project one wire frame onto the SDK's update.
 *
 * The rule this encodes: **everything a Chat UI must render is a modelled
 * field** (RFC 0038 phase 3.8). `raw` rides along for the kinds deliberately
 * left unmodelled, never as the way to read a tool call or the plan.
 *
 * @param subagentId Set when the frame arrived on a **child** session id —
 * the worker that authored it (RFC 0057). The caller decides this, because
 * knowing which session owns which child is the service's job, not a parser's.
 */
function toSdkUpdate(
  u: AcpSessionUpdate,
  subagentId?: string,
): AgentSessionUpdate {
  const kind = u.sessionUpdate;
  let text: string | undefined;
  let content: AgentContentBlock | undefined;
  if (TEXT_KINDS.has(kind)) {
    content = parseContentBlock(u.content);
    if (typeof content?.text === "string") text = content.text;
  }
  const toolCall =
    kind === "tool_call" || kind === "tool_call_update"
      ? parseToolCall(u)
      : undefined;
  const plan = kind === "plan" ? parsePlanEntries(u.entries) : undefined;
  const usage = kind === "usage_update" ? parseUsage(u) : undefined;
  // Read for every kind, not gated on one: the lifecycle kinds are the
  // vendor's spelling and `kind` must not become the thing consumers match on
  // (RFC 0057). The quarantine answers `undefined` for everything else.
  const delegation = delegationEvent(u);
  // Likewise for backgrounded shells (RFC 0058), and read for every kind for
  // the same reason: `async_task_spawned` / `_progress` / `_state_update` are
  // the vendor's spelling, and `kind` must not become the thing consumers
  // match on.
  const backgroundTask = backgroundTaskEvent(u);
  return {
    kind,
    text,
    ...(content ? { content } : {}),
    messageId:
      typeof u.messageId === "string" ? (u.messageId as string) : undefined,
    ...(toolCall ? { toolCall } : {}),
    ...(plan ? { plan } : {}),
    ...(usage ? { usage } : {}),
    ...(subagentId !== undefined ? { subagentId } : {}),
    ...(delegation ? { delegation } : {}),
    ...(backgroundTask ? { backgroundTask } : {}),
    raw: u as Readonly<Record<string, unknown>>,
  };
}

/**
 * Synthesize a `user_message_chunk`-shaped update for the **transcript
 * journal** (RFC 0042) when a turn is sent.
 *
 * The live update stream never echoes the user's own prompt back (a Chat UI
 * appends it locally the moment it sends — see
 * `transcript-model.ts`'s `appendUserMessage`), so a journal built only from
 * `onUpdate` would silently drop half of every conversation that never went
 * through a `session/load` replay (replay *does* re-send `user_message_chunk`
 * — recon §5.2 — which is the one case this would otherwise duplicate; it
 * never fires here because the writer is seeded empty for a `load` restore).
 * `undefined` for a turn with no text block (attachment-only) — nothing
 * honest to show for it.
 *
 * Stamped with {@link AgentSessionUpdate.timestamp} at `session/prompt` time
 * — the one place Silo itself originates this update rather than relaying
 * the wire, so it's also the one place that timestamp can be honest. A live
 * Chat UI never reads it back (it already knows "now" when it appends its
 * own prompt locally); it exists so a **journal replay** — `session/resume`,
 * or a `journal-only` restore — can still show when a past turn was sent.
 */
function journalUserPromptUpdate(
  blocks: readonly AgentPromptBlock[],
  messageId: string,
): AgentSessionUpdate | undefined {
  const text = blocks
    .filter(
      (b): b is Extract<AgentPromptBlock, { type: "text" }> =>
        b.type === "text",
    )
    .map((b) => b.text)
    .join("");
  if (!text) return undefined;
  return {
    kind: "user_message_chunk",
    text,
    content: { type: "text", text },
    messageId,
    timestamp: nowIso(),
    raw: { synthesized: true },
  };
}

/** The outcome of {@link tryResumeOrLoad}. */
type ResumeAttempt =
  | { via: "resume"; sessionId: string; configOptions: AcpConfigOption[] }
  | { via: "load"; sessionId: string; configOptions: AcpConfigOption[] }
  | { via: "none" };

/**
 * Probe `session/resume` and `session/load` **separately**, `resume` winning
 * when both are advertised (RFC 0042 — fast, no replay, the ACP v2 path).
 * Shared by {@link createAgentSessionsService}'s restore-on-connect flow and
 * its in-place `ctx.agents.resume(id)` control — the same two calls, on
 * whichever `AcpClient` the caller is trying them against.
 */
async function tryResumeOrLoad(
  client: AcpClient,
  caps: { resume: boolean; load: boolean },
  sessionId: string,
  cwd: string,
  label: string,
): Promise<ResumeAttempt> {
  // Which of the two ran, and whether it worked, is the first thing anyone
  // debugging a restore needs — and the only place the difference is visible
  // (both end in the same `"resumed"` state). Capability *detection* is the
  // part that has been wrong before: an agent advertising `resume: {}` was
  // read as not supporting it at all, silently routing every restore through
  // `session/load`.
  agentsChannel.debug(
    `[${label}] restoring ${sessionId} — resume ${caps.resume ? "advertised" : "not advertised"}, load ${caps.load ? "advertised" : "not advertised"}`,
  );
  if (caps.resume) {
    try {
      const r = await client.resumeSession(sessionId, cwd);
      agentsChannel.info(`Restored ${sessionId} via session/resume.`);
      return { via: "resume", sessionId, configOptions: r.configOptions };
    } catch (err) {
      agentsChannel.debug(
        `[${label}] session/resume failed for ${sessionId}: ${asError(err, "").message}`,
      );
    }
  }
  if (caps.load) {
    try {
      const r = await client.loadSession(sessionId, cwd);
      agentsChannel.info(`Restored ${sessionId} via session/load.`);
      return {
        via: "load",
        sessionId: r.sessionId,
        configOptions: r.configOptions,
      };
    } catch (err) {
      agentsChannel.debug(
        `[${label}] session/load failed for ${sessionId}: ${asError(err, "").message}`,
      );
    }
  }
  return { via: "none" };
}

/**
 * @internal — host factory; extensions receive this as `ctx.agents.sessions`.
 *
 * @param hasAgentsPermission - `true` when the calling extension declared the
 *   `"agents"` {@link Permission}. `connect()` throws without it.
 */
export function createAgentSessionsService(
  hasAgentsPermission: () => boolean,
): AgentSessionsService {
  // Live journal writers, keyed by the session id whose **file** each owns —
  // after a `session/load` id-adoption or a `startFresh` re-key that is the
  // new id, not the one `connect()` was asked for. The service needs this
  // handle on writer lifetime for a **session reset** (RFC 0048): a discard
  // has to silence the writer buffering that journal in memory before it
  // deletes the file, and only the connection that created it could reach it
  // otherwise. One live writer per session id — a second registration for the
  // same id is a re-key replacing its own predecessor.
  //
  // The invariant: **a writer stays reachable from this map for as long as it
  // can still write.** Registration is not tied to the handle being alive —
  // a disposed handle's teardown flush is still a write, so its writer stays
  // registered until that flush settles (see `dispose()`).
  const liveWriters = new Map<string, ChatSessionJournalWriter>();

  function trackWriter(
    sessionId: string,
    writer: ChatSessionJournalWriter,
  ): ChatSessionJournalWriter {
    liveWriters.set(sessionId, writer);
    return writer;
  }

  function untrackWriter(
    sessionId: string,
    writer: ChatSessionJournalWriter,
  ): void {
    if (liveWriters.get(sessionId) === writer) liveWriters.delete(sessionId);
  }

  return {
    async connect(
      profileId: string,
      options?: AgentSessionConnectOptions,
    ): Promise<AgentSessionHandle> {
      if (!hasAgentsPermission()) {
        throw new Error(
          'ctx.agents.sessions.connect() needs the "agents" permission — add it to your extension\'s silo.permissions.',
        );
      }
      const profile = getAgentProfiles().find((p) => p.id === profileId);
      if (!profile) {
        throw new Error(`No agent profile with id "${profileId}".`);
      }
      if (profile.launch.interface !== "chat") {
        throw new Error(
          `Agent profile "${profile.label}" is a Terminal profile — ctx.agents.sessions connects Chat profiles only.`,
        );
      }
      const launch = profile.launch;
      const label = profile.label;

      // `||`, not `??`: a caller that has no workspace to name passes an empty
      // string as readily as it omits the field (a dock panel reads its own
      // from the host, which answers `""` for a dock whose registration has not
      // landed yet), and treating that as an explicit choice fails the connect
      // outright rather than falling back to the active workspace.
      const workspaceId = options?.workspaceId || store.activeWorkspaceId || "";
      const workspace = store.workspaces[workspaceId];
      if (!workspace) {
        throw new Error("No workspace to connect the Chat session in.");
      }
      const cwd = options?.cwd ?? workspace.folder;
      // Where the session is *working*, which is not always where it started:
      // an agent can relocate into a git worktree mid-session and ACP has no
      // way to say so. The tracker watches the update stream for a relocation
      // the agent *states*; the host confirms the directory still exists
      // before reporting it as `AgentInfo.cwd`. See `working-checkout.ts`.
      const checkout = createWorkingCheckoutTracker(cwd);
      let reportedCwd = cwd;
      // One check at a time — the announcement is re-read each pass, so an
      // update landing mid-check is picked up by the re-run rather than
      // dropped. Dropping it would strand the session on a stale directory
      // whenever the relocation was the last thing in a turn.
      let checking = false;
      let checkAgain = false;
      const resolveCheckout = (): void => {
        if (checking) {
          checkAgain = true;
          return;
        }
        checking = true;
        void (async () => {
          try {
            do {
              checkAgain = false;
              const announced = checkout.announcedCheckout();
              // A directory that has since been removed (a worktree the agent
              // tore down, a stale journal replay) falls back to the root
              // rather than naming somewhere that is not there.
              const found =
                announced && (await fsPathExists(announced)) ? announced : cwd;
              if (found !== reportedCwd) {
                reportedCwd = found;
                patchChatAgent(infoId, { cwd: found });
                agentsChannel.debug(
                  `chat session ${infoId} working checkout: ${found}`,
                );
              }
            } while (checkAgain);
          } finally {
            checking = false;
          }
        })();
      };
      const assumedAgentId = profile.assumedAgentId;
      const resumeTarget = options?.resume;

      // A restore has an identity before it has a connection: `initialize`
      // alone measured 3.7–6.5s live (2026-09-09 verification) with the SDK
      // bootstrap dominating that, well before `resume`/`load` even starts.
      // Register what's already known — the persisted title (RFC 0042's own
      // `ChatPanelState`, surfaced through `options.title`), the profile, the
      // sessionId — right away, so the dock tab, the workspace row and the
      // Agents navigator show the *last known* identity instantly instead of
      // the profile-label fallback for however long reconnecting takes.
      // Superseded the moment the real registration lands, under the same id
      // in the common case (`registerChatAgent` overwrites in place) or
      // explicitly removed below when the id changes or the attempt fails.
      // The registry id this session is filed under. Empty until there is an
      // identity to file: a restore has one from the start (the placeholder
      // below), a fresh connect not until `session/new` names it.
      let infoId = "";
      // A title the agent volunteered *during this connect* (a
      // `session_info_update`, typically inside a `session/load` replay). It
      // outranks anything persisted, and is tracked here because the
      // `patchChatAgent` that applies it can land before the real
      // registration does — which would then overwrite it.
      let volunteeredTitle: string | undefined;
      // The last title this session was seen under, as Silo itself recorded it
      // (`AppState.chatSessionState` — the same status the Agents navigator
      // lists a dormant session from). A backstop for `options.title`: the
      // caller's copy lives in its panel's persisted state and can go missing
      // where the host's cannot, and a restored session showing the profile
      // label is exactly the regression this whole path exists to prevent.
      // Both halves apply to a restore only — a fresh session has no prior
      // title, and `options.title` is documented as ignored without `resume`.
      const priorStatus = resumeTarget
        ? store.chatSessionState[`chat:${resumeTarget.sessionId}`]
        : undefined;
      // **Session reset** (RFC 0048) — "Clear" — is the one restore that is
      // not a continuation: it discards the old conversation's journal
      // outright, so it has no more claim to that conversation's title than a
      // brand-new session would. Without this exclusion, this backstop undid
      // the panel's own title reset the instant this registration landed —
      // `options.title` comes back `undefined` for a Clear (the panel has
      // nothing to paint ahead of either), but `priorStatus?.title` is still
      // sitting in `chatSessionState` under the id Clear is throwing away,
      // and would resurrect the old title right as the new session connects.
      // "Continue in a new session" (`startFresh` without `transcript:
      // "discard"`) is the opposite: the journal — and the conversation it
      // belongs to — carries forward, so its title rides along too.
      const isClearReset =
        resumeTarget?.startFresh && resumeTarget.transcript === "discard";
      const restoredTitle =
        resumeTarget && !isClearReset
          ? (options?.title ?? priorStatus?.title)
          : undefined;
      // When this conversation last stopped, carried across the reconnect.
      // Reconnecting to a session does not change when its last turn ended,
      // so both registrations below have to hand it back — dropping it is
      // what made a restored row's duration appear from the dormant entry and
      // then vanish the instant its panel mounted and connected (RFC 0056).
      // `stopped` is unconditionally true: neither registration below is a
      // running turn, and a live one re-stamps through `endTurn` anyway.
      const priorIdleSince = priorStatus
        ? (restoredIdleSince({
            stopped: true,
            idleSince: priorStatus.idleSince,
            lastLiveAt: priorStatus.lastLiveAt,
          }) ?? undefined)
        : undefined;
      let placeholderId: string | null = null;
      if (resumeTarget) {
        placeholderId = `chat:${resumeTarget.sessionId}`;
        // The placeholder is a *real* registration, so `infoId` names it for
        // the whole handshake: an agent that talks while `resume`/`load` is
        // still in flight (a replay's `session_info_update`, a permission
        // request) would otherwise patch the empty-string id and be dropped —
        // the same in-flight ordering that lost the journal's replay lines.
        infoId = placeholderId;
        registerChatAgent({
          id: placeholderId,
          workspaceId,
          title: restoredTitle ?? label,
          kind: "chat",
          isAgent: true,
          activity: "idle",
          needsAttention: false,
          idleSince: priorIdleSince,
          stale: false,
          canResume: false,
          sessionId: resumeTarget.sessionId,
          agentId: assumedAgentId,
          chatResumeState: "resuming",
          cwd,
        });
      }

      // --- listener + connection state -----------------------------------
      const updateListeners = new Set<(u: AgentSessionUpdate) => void>();
      const permissionListeners = new Set<
        (r: AgentPermissionRequest) => void
      >();
      const elicitationListeners = new Set<
        (r: AgentElicitationRequest) => void
      >();
      const configListeners = new Set<() => void>();
      const commandListeners = new Set<() => void>();
      let disposed = false;
      // The **live RPC** session id — empty when `resumeOutcome` is
      // `"journal-only"` (no live connection to send it to). See
      // `persistSessionId` for what a caller should actually persist.
      let acpSessionId = "";
      /**
       * Child session ids this session has been told it owns — every
       * **subagent** the agent announced with `subagent_spawned` (RFC 0057),
       * generation-normalised by the quarantine.
       *
       * This is why routing is a *membership test* rather than a router: one
       * Chat session handle owns one `AcpClient` over one child process, so
       * every frame on this connection belongs either to this session, to one
       * of its subagents, or to nothing we know about. Attributing that third
       * case to the live session is the exact failure this change exists to
       * prevent — see the `unknown` branch in `onUpdate`.
       *
       * Never pruned on a terminal state: a finished subagent can still have
       * late frames in flight, and a transcript row for its work is history
       * either way.
       */
      const children = new Set<string>();
      /** Unknown session ids already warned about, so a stream of frames for
       *  one bad id logs once rather than per frame. */
      const warnedSessionIds = new Set<string>();
      /** Cleared once the first child frame has logged — the runtime signal
       *  that the capability opt-in actually registered (RFC 0057 R7). */
      let loggedFirstChildFrame = false;
      // Whether there is a live agent connection to prompt/cancel at all —
      // false only for a `"journal-only"` handle (RFC 0042).
      let liveConnection = true;
      let journalWriter: ChatSessionJournalWriter | null = null;
      // The session id `journalWriter`'s file is keyed under — the key it is
      // registered with in the service's `liveWriters` map, which a re-key
      // moves. Kept in step by `tracked` / `releaseJournalWriter`.
      let journalWriterId: string | null = null;
      let userMsgSeq = 0;
      /**
       * Questions asked and not yet resolved, by id, each with the one call
       * that strands them honestly (see `dispose()`). The map is the session's
       * memory of "the agent is waiting on an answer", which before RFC 0062's
       * follow-up existed nowhere outside the panel's React state.
       */
      const pendingElicitations = new Map<string, { interrupt: () => void }>();
      /**
       * Silo-owned tool calls waiting on the user (RFC 0070). Same contract as
       * {@link pendingElicitations}: the set is this session's memory of "a
       * Silo tool is blocked on a human", and `dispose()` strands each one as a
       * denial rather than letting it hang until the endpoint's deadline.
       */
      const pendingToolGates = new Set<{ interrupt: () => void }>();
      let toolGateSeq = 0;
      // --- agent-initiated turn tracking (see `chat-turn-signals.ts`) -------
      // A turn the host asked for is owned by its `prompt()` call, start to
      // end. Anything arriving while this is zero belongs to a turn the agent
      // started on its own, which nothing else would ever end.
      let promptsInFlight = 0;
      /** Set while an agent-initiated turn is open, so only that kind of turn
       *  is ever ended by the signals below — never a prompt's. */
      let agentTurnOpen = false;
      /** Tool calls the agent has started and not yet settled. A turn with one
       *  of these outstanding is not over however long it goes quiet. */
      const toolCallsInFlight = new Set<string>();
      /** Set the first time this session reports a `turnEndMarker`. An agent
       *  known to mark its turn ends is trusted to, so its fallback clock
       *  widens from {@link TURN_QUIESCENCE_MS} to {@link TURN_BACKSTOP_MS} —
       *  learned rather than configured, and learned in time, because the
       *  marker lands at the end of the user's *first* prompt turn, before any
       *  agent-initiated turn can happen.
       *
       *  It widens; it no longer *retires*. Retiring it is what wedged a
       *  production tab in "Working": one agent-initiated turn ended without a
       *  marker and, with no clock left, nothing could ever close it. */
      let marksTurnEnds = false;
      let quiescenceTimer: ReturnType<typeof setTimeout> | null = null;
      /** True until `connect()` hands back its handle. A `session/load` restore
       *  replays the **whole prior transcript** as live `session/update`s
       *  (RFC 0042 — the writer is deliberately created before the call for
       *  exactly this reason), and those updates are indistinguishable from
       *  fresh ones. Reading them as work would open an agent-initiated turn on
       *  every restore and then badge the tab for a "finish" that is really
       *  just history being painted. Past turns are not turns. */
      let handshaking = true;

      function clearQuiescence(): void {
        if (quiescenceTimer === null) return;
        clearTimeout(quiescenceTimer);
        quiescenceTimer = null;
      }

      /** Re-arm the "it went quiet, call it over" fallback — wide for an agent
       *  that marks its own turn ends, tight for one that doesn't, and armed
       *  either way. Never ends a turn while a tool call is outstanding: the
       *  fire path re-arms instead, so a long-running call holds the turn open
       *  for as long as it runs. */
      function armQuiescence(): void {
        clearQuiescence();
        if (disposed) return;
        quiescenceTimer = setTimeout(
          () => {
            quiescenceTimer = null;
            if (disposed || !agentTurnOpen) return;
            if (toolCallsInFlight.size > 0) {
              armQuiescence();
              return;
            }
            endAgentTurn(marksTurnEnds ? "backstop: no marker" : "quiesced");
          },
          marksTurnEnds ? TURN_BACKSTOP_MS : TURN_QUIESCENCE_MS,
        );
      }

      /** The agent is doing something the host never asked for: open a turn if
       *  one isn't already open, and keep the fallback clock running. */
      function noteAgentActivity(): void {
        if (disposed || handshaking || promptsInFlight > 0) return;
        if (!agentTurnOpen) {
          agentTurnOpen = true;
          applyPhase(beginTurn(currentPhase(), nowIso()));
          agentsChannel.debug(
            `[${label}] agent-initiated turn started for ${persistSessionId} (no session/prompt in flight).`,
          );
        }
        armQuiescence();
      }

      function endAgentTurn(reason: string): void {
        if (!agentTurnOpen) return;
        agentTurnOpen = false;
        clearQuiescence();
        toolCallsInFlight.clear();
        finishTurn("finished");
        agentsChannel.debug(
          `[${label}] agent-initiated turn ended for ${persistSessionId} (${reason}).`,
        );
      }

      // Live snapshot: the handle exposes it through a getter, and both
      // `setConfigOption` and a `current_mode_update` the agent sends itself
      // replace it (immutably) and fire `configListeners`.
      let configOptions: AgentSessionConfigOption[] = [];
      // Live snapshot, same shape: empty until the agent's first
      // `available_commands_update` (RFC 0040) — `connect()` does not wait
      // for it, since nothing in the protocol requires an agent to ever send
      // one.
      let commands: readonly AgentCommand[] = [];

      /**
       * Register `writer` in the service's `liveWriters` map under the id
       * whose file it owns, unregistering whatever this connection had before
       * it (RFC 0048), and hand it back to be assigned to `journalWriter`.
       *
       * Written as `journalWriter = tracked(id, createJournalWriter(...))`
       * rather than as a setter so the registry cannot drift from the
       * variable — and so TypeScript still narrows `journalWriter` to non-null
       * the way a direct assignment does. Disposing the outgoing writer stays
       * the caller's business: a re-key deliberately snapshots its lines
       * first.
       */
      function tracked(
        sessionId: string,
        writer: ChatSessionJournalWriter,
      ): ChatSessionJournalWriter {
        releaseJournalWriter();
        journalWriterId = sessionId;
        trackWriter(sessionId, writer);
        return writer;
      }

      /** Drop this connection's writer from the service's map — it is being
       *  replaced by a re-key, and the outgoing one will never write again.
       *  Teardown does *not* go through here: a disposing handle still has a
       *  flush to run, so `dispose()` unregisters only once that has settled. */
      function releaseJournalWriter(): void {
        if (journalWriter && journalWriterId)
          untrackWriter(journalWriterId, journalWriter);
        journalWriterId = null;
      }

      function fireConfigChanged(): void {
        for (const l of configListeners) {
          try {
            l();
          } catch (err) {
            agentsChannel.debug(
              `chat session onConfigOptionsChanged listener threw: ${err}`,
            );
          }
        }
      }

      /**
       * Reflect a mode the **agent** has already moved to onto the `mode`
       * config option, so a bound `Select` is never stale. Local only: the
       * agent is the one that changed it, so there is nothing to push back.
       *
       * Two callers — the `current_mode_update` the agent sends itself, and
       * the plan approval it answers by changing mode without telling anyone
       * (see `exit-plan-mode.ts`). Both land here so there is one copy of the
       * "same value, no event" and immutable-replace rules.
       */
      function applyAgentMode(next: string): void {
        const idx = configOptions.findIndex((o) => o.category === "mode");
        if (idx < 0 || configOptions[idx].currentValue === next) return;
        configOptions = configOptions.map((o, i) =>
          i === idx ? { ...o, currentValue: next } : o,
        );
        fireConfigChanged();
      }

      /** The `value`s the session's `mode` config option offers, for the
       *  plan-approval inference's "is this mode even real here" guard. */
      function availableModeValues(): readonly string[] {
        const mode = configOptions.find((o) => o.category === "mode");
        return mode ? mode.options.map((c) => c.value) : [];
      }

      function fireCommandsChanged(): void {
        for (const l of commandListeners) {
          try {
            l();
          } catch (err) {
            agentsChannel.debug(
              `chat session onCommandsChanged listener threw: ${err}`,
            );
          }
        }
      }

      // The turn lifecycle goes through the one shared core
      // (`agent-turn-model.ts`) — the same functions the terminal reducer
      // calls once it has resolved the ambiguity of detection. A Chat session
      // has no ambiguity to resolve, so it calls in directly.
      //
      // `witnessed` is the whole reason `DockPanelApi.setAgentSession` exists:
      // the host can now tell whether the user is looking at *this session's*
      // tab, so a finish they watched raises no badge and one they did not
      // does — with no help from the panel. Before that, the panel had to
      // acknowledge itself on becoming visible, which is a consumer
      // reimplementing a host rule.
      function currentPhase(): TurnPhase {
        const info = getChatAgentEntry(infoId)?.info;
        return {
          activity: info?.activity ?? "idle",
          needsAttention: info?.needsAttention ?? false,
          attentionSince: info?.attentionSince ?? null,
          workingSince: info?.workingSince ?? null,
          idleSince: info?.idleSince ?? null,
        };
      }

      function applyPhase(phase: TurnPhase): void {
        patchChatAgent(infoId, {
          activity: phase.activity,
          needsAttention: phase.needsAttention,
          attentionSince: phase.attentionSince ?? undefined,
          workingSince: phase.workingSince ?? undefined,
          idleSince: phase.idleSince ?? undefined,
        });
      }

      function finishTurn(outcome: TurnOutcome): void {
        applyPhase(
          endTurn(currentPhase(), {
            now: nowIso(),
            isAgent: true,
            witnessed: getActiveAgentSession() === infoId,
            outcome,
          }),
        );
      }

      /**
       * Project one frame onto the SDK shape and send it everywhere a frame
       * goes: the working-checkout tracker, the journal, and the extension's
       * listeners. Shared by the own-frame and child-frame paths, which differ
       * only in whether they drive the parent's turn — everything downstream
       * of that treats a subagent's frame exactly like the parent's, tagged.
       */
      function publishUpdate(
        update: AcpSessionUpdate,
        subagentId?: string,
      ): void {
        const sdk = toSdkUpdate(update, subagentId);
        checkout.observe(sdk);
        resolveCheckout();
        // Journal every update that arrives — live turns and a `load`'s own
        // replay alike (RFC 0042). The writer is seeded to avoid duplicating
        // a `load` replay against what was already on disk; see the
        // handshake below. A child's frames go into the **parent's** file,
        // tagged with `subagentId`, so a replay reconstructs the nesting from
        // the data rather than from arrival order (RFC 0057 R9).
        journalWriter?.append(sdk);
        for (const l of updateListeners) {
          try {
            l(sdk);
          } catch (err) {
            agentsChannel.debug(`chat session onUpdate listener threw: ${err}`);
          }
        }
      }

      /**
       * Journal and publish an update **Silo itself** is the author of, with
       * none of {@link publishUpdate}'s wire bookkeeping: no
       * `AcpSessionUpdate` to narrow, and nothing for the working-checkout
       * tracker to learn from an event the agent never sent.
       *
       * The one kind so far is a question's journal row (RFC 0062 follow-up).
       * `elicitation/create` is a *request*, not a `session/update`, so
       * nothing about it would otherwise reach the transcript — and a question
       * that leaves no row cannot survive a reload, which is the whole defect
       * this exists to close.
       */
      function publishSynthetic(update: AgentSessionUpdate): void {
        journalWriter?.append(update);
        for (const l of updateListeners) {
          try {
            l(update);
          } catch (err) {
            agentsChannel.debug(`chat session onUpdate listener threw: ${err}`);
          }
        }
      }

      /**
       * Raise the chrome for a turn **suspended on the user** — a permission
       * request (RFC 0038) or a question (RFC 0062). Both block the turn
       * identically, so both report the same `activity`.
       *
       * `needsAttention` is conditional but `activity` is not, and the
       * asymmetry is deliberate: the user staring at this session does not
       * need to be told to come look, but the session should still read
       * "waiting on you" on the surface they are already watching. A turn that
       * ends before the request resolves (error, cancel, dropped connection)
       * is corrected by `finishTurn`, which patches `activity` again as part
       * of ending the turn and supersedes whatever this left behind.
       */
      function raiseBlockedOnUser(since?: string): void {
        if (getActiveAgentSession() !== infoId) {
          patchChatAgent(infoId, {
            needsAttention: true,
            // `since` is passed only by the restore path, which knows when the
            // block actually started. Re-stamping it with `nowIso()` there
            // would re-date an hours-old question to the moment Silo reopened —
            // the exact re-dating `restoredActivity` preserves
            // `attentionSince` to prevent (RFC 0056).
            attentionSince: since ?? nowIso(),
          });
        }
        patchChatAgent(infoId, { activity: "blocked" });
      }

      /**
       * Clear that chrome once the user has answered.
       *
       * `noteAgentActivity()` is not bookkeeping — it **adopts the turn**. A
       * request answered outside any `prompt()` belongs to a turn the agent
       * started itself, and `"working"` above is a state only a turn end can
       * clear; without something to end, the session would read "working"
       * until its process dies, which is the inverse of the badge bug and
       * worse.
       */
      function clearBlockedOnUser(): void {
        patchChatAgent(infoId, {
          needsAttention: false,
          attentionSince: undefined,
          activity: "working",
        });
        noteAgentActivity();
      }

      /**
       * Ask the user to approve one **Silo-owned** tool call (RFC 0070 R6,
       * ADR 0061).
       *
       * **Silo asks, not the agent.** Codex, Cursor and OpenCode issue no
       * `session/request_permission` at all for an MCP tool call, so on three
       * of five agents a Silo tool would otherwise run with nobody consulted.
       *
       * It rides the **existing** permission surface — the same
       * `permissionListeners` an agent's own request fans out to — so the Chat
       * panel renders it with no change and nothing is added to
       * `@silo-code/sdk`. A second consent path would need its own UI, its own
       * journal rendering and its own fail-closed rule.
       *
       * The asymmetry worth knowing: an agent's request is *not* a safety
       * boundary (it routes through only if it chooses to), while this one is —
       * the call cannot start without it. Hence the title is Silo's prose
       * rather than the agent's, and the option ids are namespaced so they
       * cannot collide with the protocol's own vocabulary.
       *
       * Resolves `undefined` when nobody could be asked, which
       * `decideToolGate` reads as a denial. Never rejects: a throwing gate
       * would reach the agent as a transport fault and be retried.
       */
      function requestToolGate(input: {
        tool: AgentTool;
        args: AgentToolArgs;
      }): Promise<AgentToolGateAnswer | undefined> {
        if (disposed || permissionListeners.size === 0) {
          return Promise.resolve(undefined);
        }
        return new Promise((resolve) => {
          let answered = false;
          const settle = (optionId: string | undefined): void => {
            if (answered) return;
            answered = true;
            pendingToolGates.delete(entry);
            clearBlockedOnUser();
            resolve(gateAnswerForOption(optionId));
          };
          // Registered so `dispose()` can strand it honestly: without this the
          // promise would hang until the endpoint's own deadline fired, and
          // the agent would be told Silo timed out rather than that the
          // session went away.
          const entry = { interrupt: () => settle(undefined) };
          pendingToolGates.add(entry);
          const request: AgentPermissionRequest = {
            toolCallId: `silo-tool:${infoId}:${++toolGateSeq}`,
            title: input.tool.permissionTitle(input.args),
            options: [
              {
                optionId: TOOL_GATE_ALLOW_OPTION,
                name: "Allow",
                kind: "allow_once",
              },
              {
                optionId: TOOL_GATE_DENY_OPTION,
                name: "Deny",
                kind: "reject_once",
              },
            ],
            // No ACP request exists behind this one, so `raw` carries Silo's
            // own description of the call rather than protocol params.
            raw: {
              _silo: { tool: input.tool.name, arguments: input.args },
            },
            respond: settle,
          };
          for (const l of permissionListeners) {
            try {
              l(request);
            } catch (err) {
              agentsChannel.debug(
                `chat session tool-gate listener threw: ${err}`,
              );
            }
          }
          // A listener may have answered synchronously (a panel's Auto
          // Accept), which is not a turn blocked on a human — same rule as
          // `onPermission` below.
          if (!answered) raiseBlockedOnUser();
        });
      }

      const callbacks: AcpClientCallbacks = {
        onUpdate(update, sessionId) {
          // --- classify the frame (RFC 0057) ----------------------------
          // A frame is this session's own, one of its subagents', or nothing
          // this host knows about. The `undefined` case is an agent that
          // doesn't send `sessionId` at all, which is every agent before this
          // change and still most of them: its frames are its own.
          const registration = delegationEvent(update);
          if (
            registration?.state === "started" &&
            (sessionId === undefined || sessionId === acpSessionId)
          ) {
            // Register before dispatching, so the child's first frame — which
            // the capture shows arriving ~1.8s later — always finds its parent.
            children.add(registration.subagentId);
          }

          const own = sessionId === undefined || sessionId === acpSessionId;
          const subagentId = own ? undefined : sessionId;
          if (!own && !children.has(sessionId)) {
            // Never fall back to the live session. Mis-attributing a stranger's
            // frames is strictly worse than losing them: it would put another
            // conversation's prose in this transcript as though this agent had
            // said it.
            if (!warnedSessionIds.has(sessionId)) {
              warnedSessionIds.add(sessionId);
              agentsChannel.warn(
                `[${label}] dropping session/update for unrecognised session ${sessionId} (own: ${acpSessionId || "none"}; known subagents: ${children.size}).`,
              );
            }
            return;
          }

          if (subagentId !== undefined) {
            if (!loggedFirstChildFrame) {
              loggedFirstChildFrame = true;
              agentsChannel.debug(
                `[${label}] routing subagent frames for ${persistSessionId} (first from ${subagentId}) — the capability opt-in registered.`,
              );
            }
            // A subagent's frames are **journaled and rendered but drive
            // nothing**: the turn-boundary, tool-flight and activity signals
            // below are about the parent's own turn. A subagent working on
            // after the parent's turn ended must not reopen it (the capture
            // has one finishing 25s later), and a child's in-flight tool call
            // is not the parent's work.
            publishUpdate(update, subagentId);
            return;
          }

          // Turn boundaries first (`chat-turn-signals.ts`). ACP reports a
          // `stopReason` only as the answer to `session/prompt`, so a turn the
          // agent starts on its own has no start and no end of its own — the
          // stream is the only evidence there is, and before this the host
          // never learned such a turn was running at all.
          const marker = turnEndMarker(update);
          if (marker) {
            // Learned, not configured: an agent that marks its turn ends is
            // trusted to, and its fallback clock widens to the backstop window.
            // Re-armed rather than cancelled — a marker that never comes is
            // precisely what the clock now has to survive.
            if (!marksTurnEnds) {
              marksTurnEnds = true;
              if (agentTurnOpen) armQuiescence();
              agentsChannel.debug(
                `[${label}] agent marks its own turn ends; fallback for ${persistSessionId} widened to ${TURN_BACKSTOP_MS}ms.`,
              );
            }
            // A marker for a turn the host prompted is *information*, not a
            // transition: `prompt()`'s own promise owns that turn's end and
            // ending it here would resolve the phase before the stream has
            // finished delivering it.
            if (promptsInFlight === 0) {
              endAgentTurn(`origin: ${marker.origin ?? "unmarked"}`);
            }
          }
          const flight = toolCallFlight(update);
          if (flight) {
            if (flight.inFlight) toolCallsInFlight.add(flight.toolCallId);
            else toolCallsInFlight.delete(flight.toolCallId);
          }
          if (isWorkUpdate(update)) noteAgentActivity();
          // The agent's slash-command / skill list (RFC 0040) — a live
          // snapshot, replaced wholesale each time exactly like `configOptions`.
          if (update.sessionUpdate === "available_commands_update") {
            commands = parseCommands(update.availableCommands);
            fireCommandsChanged();
          }
          // The agent moved its own mode (e.g. a slash-command). Reflect it in
          // the `mode` config option so a bound Select is never stale.
          if (update.sessionUpdate === "current_mode_update") {
            const next = currentModeFromUpdate(update);
            if (next) applyAgentMode(next);
          }
          // The agent volunteered a label for the conversation. One signal,
          // many consumers: it lands on `AgentInfo.title`, and the dock tab,
          // the workspace status row and the navigator row all read it back
          // from there rather than each deriving their own string.
          if (update.sessionUpdate === "session_info_update") {
            const title = titleFromSessionInfo(update);
            if (title) {
              volunteeredTitle = title;
              patchChatAgent(infoId, { title });
            }
          }
          publishUpdate(update);
        },
        onPermission(request, respond) {
          // Disposed, or no extension listener to answer → cancel, so the
          // agent is never left hanging on a request nobody can see.
          if (disposed || permissionListeners.size === 0) {
            respond({ outcome: "cancelled" });
            return;
          }
          let answered = false;
          const toolName = permissionToolName(request.raw);
          const sdkReq = toSdkPermission(request, (outcome) => {
            answered = true;
            respond(outcome);
            clearBlockedOnUser();
            // Approving a plan moves the session's permission mode as a side
            // effect of *answering this request* — on `claude-agent-acp` the
            // accepts that don't also clear context change mode without
            // sending a `current_mode_update`, so nothing else would tell the
            // picker. Derived after responding: the answer is what the agent
            // acts on, and this is only bookkeeping.
            if (outcome.outcome !== "selected") return;
            const mode = modeAfterPlanApproval({
              toolName,
              optionId: outcome.optionId,
              availableModes: availableModeValues(),
            });
            if (mode) applyAgentMode(mode);
          });
          for (const l of permissionListeners) {
            try {
              l(sdkReq);
            } catch (err) {
              agentsChannel.debug(
                `chat session onPermission listener threw: ${err}`,
              );
            }
          }
          // A listener (e.g. a chat panel's Auto Accept) may have answered
          // synchronously above — that isn't a turn blocked on the user, so
          // it must not raise the attention/sound chrome at all. Only a
          // request still pending once every listener has run is genuinely
          // waiting on a human.
          if (answered) return;
          raiseBlockedOnUser();
        },
        onElicitation(request, respond) {
          // Same six rules as `onPermission` above, driving the same shared
          // helpers — a question and a permission request are the same kind of
          // "blocked on the user", and RFC 0062 widens `blocked` rather than
          // forking it precisely so this path adds no new chrome logic.
          if (disposed || elicitationListeners.size === 0) {
            respond({ action: "cancel" });
            return;
          }
          // Unique by construction, not by counter. The id is the **join key**
          // between the two journal rows and the live card, and the journal
          // outlives any one connection — so a per-connection counter restarts
          // at 1 over a file that already holds a `q1`, and the next question
          // silently inherits the previous one's row: the new ask is dropped by
          // `applyUpdate`'s idempotency guard, and answering it rewrites the
          // *old* row's outcome. (The `userMsgSeq` pattern this first copied is
          // safe only because nothing joins on a user message's id.)
          const id = crypto.randomUUID();
          /** Settle this question exactly once, whoever gets there first — the
           *  user, an extension, or `dispose()` stranding it. Journals the
           *  outcome before replying, so the row is on disk even if the reply
           *  is the last thing this session does. */
          let settled = false;
          const finish = (
            resolution: AgentElicitationResolution,
            outcome: AcpElicitationOutcome,
            summary?: Record<string, string>,
          ): boolean => {
            if (settled) return false;
            settled = true;
            pendingElicitations.delete(id);
            noteChatSessionBlockedOnQuestion(infoId, false);
            publishSynthetic({
              kind: ELICITATION_RESOLUTION_KIND,
              elicitation: {
                id,
                resolution,
                // Only when there is something to show: a skipped or
                // cancelled question has no answer, and an empty map would
                // render as an answer section with nothing in it.
                ...(summary && Object.keys(summary).length > 0
                  ? { answers: summary }
                  : {}),
              },
              raw: { synthesized: true },
            });
            respond(outcome);
            return true;
          };
          let answered = false;
          const sdkReq = toSdkElicitation(request, id, (outcome, summary) => {
            answered = true;
            if (!finish(resolutionOf(outcome), outcome, summary)) return;
            clearBlockedOnUser();
          });
          // Journal the ask **before** dispatching it, so a listener that
          // answers synchronously (or throws) still leaves the question in the
          // transcript, and its resolution row lands after it rather than
          // before a row that does not exist yet.
          publishSynthetic({
            kind: ELICITATION_KIND,
            elicitation: toElicitationRecord(id, sdkReq),
            raw: { synthesized: true },
          });
          pendingElicitations.set(id, {
            interrupt: () => finish("interrupted", { action: "cancel" }),
          });
          // What a restore reads to tell a question's block apart from a
          // permission request's — only the former leaves a journal row and a
          // transcript the user can act on. See `restoredActivity`.
          noteChatSessionBlockedOnQuestion(infoId, true);
          for (const l of elicitationListeners) {
            try {
              l(sdkReq);
            } catch (err) {
              agentsChannel.debug(
                `chat session onElicitation listener threw: ${err}`,
              );
            }
          }
          // Answered synchronously by a listener → never a turn blocked on a
          // human, so raise no attention and sound nothing.
          if (answered) return;
          raiseBlockedOnUser();
        },
        onClosed() {
          if (disposed) return;
          agentTurnOpen = false;
          clearQuiescence();
          // A dead process is `activity: "error"` — a state every consumer
          // renders loudly on its own, so the shared core deliberately leaves
          // attention alone rather than stacking a second signal on it. Same
          // as a Terminal session's error.
          finishTurn("failed");
        },
        onLog(line) {
          agentsChannel.debug(`[${label}] ${line}`);
        },
      };

      // An agent CLI keeps its sessions inside its **config directory**, which
      // it reads from an env var (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, …). Silo
      // inherits that variable from whatever environment it was launched in,
      // so a session created by an app started from one shell is invisible to
      // the same app started from another — it looks in a different store and
      // reports the session as gone. Caught live (2026-09-10): a real
      // conversation was declared unresumable purely because the dev app had
      // been relaunched from a shell that exported a different config dir.
      //
      // So the store is part of a session's identity: whatever the child
      // actually got at creation is persisted, and every later restore is
      // spawned against that same value rather than against the ambient one.
      const configDirVar = configDirEnvVarForAgent(assumedAgentId);
      const pinnedConfigDir = resumeTarget
        ? store.chatSessionState[`chat:${resumeTarget.sessionId}`]?.configDir
        : undefined;
      // What the catalog says this agent needs to behave the same over ACP as
      // it does in its own TUI, underneath the profile so the user's own env
      // still wins. See `AgentAcpLaunch.env`.
      const catalogEnv = assumedAgentId
        ? agentById(assumedAgentId)?.acpLaunch?.env
        : undefined;
      const profileEnv: Record<string, string> | undefined = catalogEnv
        ? { ...catalogEnv, ...launch.env }
        : launch.env;
      const spawnEnv: Record<string, string> | undefined =
        configDirVar && pinnedConfigDir
          ? { ...profileEnv, [configDirVar]: pinnedConfigDir }
          : profileEnv;
      // The value the child is actually running with, reported by the spawn.
      let effectiveConfigDir: string | undefined = pinnedConfigDir;

      // --- Silo's own MCP tools (RFC 0070 phase 1, ADR 0061) ---------------
      // Offered only to an agent the catalog records as **verified** — one a
      // probe watched actually call a Silo-supplied tool. An unverified agent
      // (and every agent with no `acpLaunch`) is sent `mcpServers: []`, which
      // is byte-identical to what every agent got before this existed. The
      // capability is deliberately *not* negotiated: `mcpCapabilities`
      // advertises only the extra transports and is wrong in both directions
      // (see `AgentAcpLaunch.mcpServers`).
      const mcpSupported =
        (assumedAgentId
          ? agentById(assumedAgentId)?.acpLaunch?.mcpServers
          : undefined) === "verified";
      // Our own handle on this connection, not the ACP session id: the token
      // has to exist in the request that *mints* that id, and `session/load`
      // may hand back a different one.
      const mcpConnectionId = `chat:${infoId}:${++mcpConnectionSeq}`;
      let mcpBinding: AgentMcpBinding | null = null;
      let mcpRegistration: { dispose: () => void } | null = null;
      if (mcpSupported) {
        // Resolves `null` on any failure rather than throwing — an endpoint
        // problem must never surface as a failed `session/new`, which is how
        // Silo reports that an agent needs signing in.
        mcpBinding = await bindAgentMcp(mcpConnectionId);
        if (mcpBinding) {
          mcpRegistration = registerAgentMcpConnection(mcpConnectionId, {
            requestGate: requestToolGate,
          });
        }
      }

      function newClient(): AcpClient {
        return createAcpClient(
          createAcpTransport({
            command: launch.command,
            args: launch.args,
            cwd,
            env: spawnEnv,
            reportEnv: configDirVar ? [configDirVar] : undefined,
            onEnvReport: (values) => {
              if (!configDirVar) return;
              const value = values[configDirVar];
              if (value) effectiveConfigDir = value;
            },
            onStderr: (line) => agentsChannel.debug(`[${label}] ${line}`),
          }),
          callbacks,
          // Read per call, never captured: `session/load` must re-send the
          // token that is live *then*, and Claude's adapter drops the servers
          // entirely unless they are re-supplied.
          { mcpServers: () => buildMcpServers(mcpBinding) },
        );
      }

      // --- initial handshake -------------------------------------------------
      let client = newClient();
      let init;
      try {
        init = await client.initialize();
        // What did we actually negotiate? Silo offers `protocolVersion: 2` and
        // the agent answers with whatever it really speaks. That answer decides
        // which surfaces exist — v2's agent-owned terminals
        // (`terminal_update`, carrying the working directory of each command)
        // are not a thing a v1 agent will ever send. Nothing read this before,
        // so "which version is this session on" was unanswerable from logs.
        agentsChannel.info(
          `${label} initialize: protocolVersion=${init.protocolVersion ?? "(unset)"}` +
            ` agent=${init.agentInfo?.name ?? "?"}` +
            ` sessionCapabilities=${JSON.stringify(init.sessionCapabilities ?? null)}` +
            ` agentCapabilities=${JSON.stringify(init.agentCapabilities ?? null)}`,
        );
      } catch (err) {
        client.dispose();
        if (placeholderId) removeChatAgent(placeholderId);
        throw asError(err, `Could not start ${label}`);
      }

      // Guard against the panel effect re-running mid-handshake (nonce bump,
      // profile switch, unmount). `initialize` alone takes 4-7 s, so the most
      // common case is an abort that arrived while we were blocked there. The
      // second check below covers the session-routing awaits.
      if (options?.signal?.aborted) {
        client.dispose();
        if (placeholderId) removeChatAgent(placeholderId);
        throw new DOMException("connect aborted", "AbortError");
      }

      // Every capability is read through `capabilityEnabled`: agents send both
      // shapes (`true` and a details object), and the details object is what
      // the catalog's most-used adapter actually sends.
      const canLoadSession = capabilityEnabled(
        init.agentCapabilities?.loadSession,
      );
      const canResumeCap = capabilityEnabled(init.sessionCapabilities?.resume);
      const canCloseCap = capabilityEnabled(init.sessionCapabilities?.close);
      const canListCap = capabilityEnabled(init.sessionCapabilities?.list);
      const resumeCaps = { resume: canResumeCap, load: canLoadSession };
      // Read once, fixed for the session's life (RFC 0040) — unlike
      // `configOptions` / `commands`, nothing renegotiates this mid-session.
      const promptCapabilities = toSdkPromptCapabilities(
        init.promptCapabilities,
      );

      async function startFreshSession(): Promise<{
        sessionId: string;
        configOptions: AcpConfigOption[];
      }> {
        try {
          const s = await client.newSession(cwd);
          return {
            sessionId: s.sessionId,
            configOptions: s.configOptions ?? [],
          };
        } catch (err) {
          client.dispose();
          if (placeholderId) removeChatAgent(placeholderId);
          // `session/new` failing is the real "auth required" signal (recon
          // §5f) — and also how a vendor deprecation surfaces (recon Finding 5).
          // The agent's own message is on the AcpRpcError.
          throw asError(
            err,
            `${label} could not start a session (it may need you to sign in first)`,
          );
        }
      }

      // --- restore flow: resume → load → journal (RFC 0042) -----------------
      let session: { sessionId: string; configOptions: AcpConfigOption[] };
      let resumeOutcome: "new" | "resumed" | "journal-only" = "new";
      let persistSessionId: string;

      if (!resumeTarget) {
        session = await startFreshSession();
        acpSessionId = session.sessionId;
        persistSessionId = session.sessionId;
        journalWriter = tracked(
          persistSessionId,
          createJournalWriter(workspaceId, persistSessionId, []),
        );
      } else if (
        resumeTarget.startFresh &&
        resumeTarget.transcript === "discard"
      ) {
        // **Session reset** (RFC 0048) — "Clear": the user asked for this
        // conversation to be thrown away, agent context and transcript alike.
        // A fresh `session/new` is the reset (ACP has no protocol-level
        // clear), and the prior journal goes with it.
        //
        // Order matters, and it is the whole reason the service tracks live
        // writers. The writer for this id is a closure of whichever
        // connection created it and holds every line of the session in
        // memory, because a flush is a whole-file rewrite. Deleting the file
        // without silencing that writer first means the next flush — the
        // outgoing handle's own unawaited teardown flush, most likely —
        // writes the whole transcript straight back, and the clear only
        // appears to stick when nothing happens to flush before disposal.
        // `abandon()` makes it inert *and* waits out any write already in
        // flight, so the unlink cannot lose that race either.
        await liveWriters.get(resumeTarget.sessionId)?.abandon();
        await deleteJournalFile(workspaceId, resumeTarget.sessionId);
        session = await startFreshSession();
        acpSessionId = session.sessionId;
        persistSessionId = session.sessionId;
        // Seeded empty on purpose: nothing is read back, nothing is carried,
        // and the new id gets a journal of its own from its first update.
        journalWriter = tracked(
          persistSessionId,
          createJournalWriter(workspaceId, persistSessionId, []),
        );
      } else if (resumeTarget.startFresh) {
        // "Continue in a new session" from a prior `"journal-only"` handle —
        // the agent is already known not to support `resume`/`load` for this
        // conversation, so go straight to `session/new`, carrying the old
        // journal into the new session's file (RFC 0042 open question 2:
        // continue the same transcript rather than starting a blank one).
        //
        // Adopt the *new* id as `persistSessionId` — caught live (2026-09-09):
        // keeping the dead original id "for continuity" instead means every
        // future restore keeps retrying an id the agent has never heard of
        // and will never resume, even while the live conversation under the
        // new id works turn after turn. Re-key the journal to match, the same
        // way a `session/load` id-adoption already does below.
        const priorLines = await readJournalLines(
          workspaceId,
          resumeTarget.sessionId,
        );
        let writer = createJournalWriter(
          workspaceId,
          resumeTarget.sessionId,
          priorLines,
        );
        journalWriter = tracked(resumeTarget.sessionId, writer);
        session = await startFreshSession();
        acpSessionId = session.sessionId;
        persistSessionId = session.sessionId;
        if (session.sessionId !== resumeTarget.sessionId) {
          const captured = writer.snapshotLines();
          writer.dispose();
          writer = createJournalWriter(
            workspaceId,
            session.sessionId,
            captured,
          );
          journalWriter = tracked(session.sessionId, writer);
          void writer.flush();
        }
      } else {
        const priorLines = await readJournalLines(
          workspaceId,
          resumeTarget.sessionId,
        );
        // Created **before** the resume/load call, not after: a replay's own
        // `session/update`s stream in while that call is in flight and reach
        // `callbacks.onUpdate` well before this function sees the result — a
        // writer created only afterward silently misses every one of them.
        // (Caught live in RFC 0042 Phase 1 verification, 2026-09-09 — a
        // restored `claude` session came back with an empty transcript.)
        let writer = createJournalWriter(
          workspaceId,
          resumeTarget.sessionId,
          priorLines,
        );
        journalWriter = tracked(resumeTarget.sessionId, writer);
        const attempt = await tryResumeOrLoad(
          client,
          resumeCaps,
          resumeTarget.sessionId,
          cwd,
          label,
        );
        if (attempt.via !== "none") {
          session = {
            sessionId: attempt.sessionId,
            configOptions: attempt.configOptions,
          };
          acpSessionId = attempt.sessionId;
          persistSessionId = attempt.sessionId;
          resumeOutcome = "resumed";
          if (attempt.via === "load") {
            // `session/load` replays the whole transcript itself (recon
            // §5.2), captured live into the writer above, appended after the
            // seed — drop the seed so the restore doesn't show every turn
            // twice. The replay's own `user_message_chunk`s come straight off
            // the wire with no `timestamp` (ACP carries none), even for a
            // turn whose *original* line had one — backfill from the seed
            // before it's dropped for good, or every restore through `load`
            // permanently forgets when a past turn was sent. Re-key to an
            // adopted id (observed on claude) so future writes — and the next
            // restore attempt — target the live id.
            const replayedLines = writer
              .snapshotLines()
              .slice(priorLines.length);
            const corrected = backfillUserPromptTimestamps(
              priorLines,
              replayedLines,
            );
            // The replay is the agent's own account of the conversation and
            // carries no questions — ACP never echoes `elicitation/create`
            // into the session stream — so an unanswered one would be erased
            // by the very restore meant to bring the conversation back. Carry
            // it over; the sweep below is what then marks it interrupted.
            writer.replaceLines([
              ...corrected,
              ...unresolvedElicitationLines(priorLines),
            ]);
            if (attempt.sessionId !== resumeTarget.sessionId) {
              const captured = writer.snapshotLines();
              writer.dispose();
              writer = createJournalWriter(
                workspaceId,
                attempt.sessionId,
                captured,
              );
              journalWriter = tracked(attempt.sessionId, writer);
              void writer.flush();
            }
          }
        } else if (hasConversationContent(priorLines)) {
          // Neither capability worked, but the journal has real conversation
          // content: journal-only. No live session to hold open — free the
          // process it never used. `journalWriter` stays as created above
          // (seeded with priorLines; nothing else was ever going to arrive on
          // a connection this dead).
          client.dispose();
          session = { sessionId: resumeTarget.sessionId, configOptions: [] };
          acpSessionId = "";
          persistSessionId = resumeTarget.sessionId;
          resumeOutcome = "journal-only";
          liveConnection = false;
        } else {
          // Nothing to restore: either the journal is empty, or it contains
          // only session-level metadata (available_commands_update, etc.) with
          // no actual conversation turns. Treat the same as a stale id —
          // never refuse to open the panel; fall through to a fresh session.
          // The writer created above was for that dead, journal-less id —
          // drop it (nothing to lose) and start clean under the fresh one.
          writer.dispose();
          session = await startFreshSession();
          acpSessionId = session.sessionId;
          persistSessionId = session.sessionId;
          writer = createJournalWriter(workspaceId, persistSessionId, []);
          journalWriter = tracked(persistSessionId, writer);
        }
      }

      infoId = `chat:${acpSessionId || persistSessionId}`;
      // The common case overwrites the placeholder in place (`registerChatAgent`
      // replaces by id); this only fires when the id moved out from under it —
      // a `session/load` adoption, or the journal-less fallback to a brand new
      // `session/new` — leaving the placeholder as a dangling phantom entry.
      if (placeholderId && placeholderId !== infoId)
        removeChatAgent(placeholderId);

      // Second abort check — covers the session-routing awaits (session/new,
      // session/resume, session/load, journal reads). If the caller aborted
      // while we were in that block, dispose now before registering anything.
      if (options?.signal?.aborted) {
        client.dispose();
        journalWriter?.dispose();
        removeChatAgent(infoId);
        throw new DOMException("connect aborted", "AbortError");
      }
      configOptions = toSdkConfigOptions(session.configOptions ?? []);
      const canResume = canLoadSession || canResumeCap;
      const agentName = init.agentInfo?.title ?? init.agentInfo?.name ?? label;
      // A question the journal records as asked and never answered means the
      // last thing that happened to this conversation was it waiting on the
      // user — and then the session went away without anything getting to run
      // (the webview-reload case, where no `dispose()` ever fires). Close it
      // as `"interrupted"` so the restored transcript says so, and remember
      // to put the session back into `blocked` once it is registered.
      const swept = closeUnresolvedElicitations(journalWriter.snapshotLines());
      if (swept) {
        journalWriter.replaceLines(swept.lines);
        agentsChannel.info(
          `Chat session ${persistSessionId} restored with ${swept.ids.length} unanswered question(s) — marked interrupted.`,
        );
      }
      const restoredBlockedOnUser = swept !== null;
      const journal = parseJournalLines(journalWriter.snapshotLines());
      // Replay the restored transcript through the tracker so a resumed
      // session knows where it was working without waiting for the agent to
      // act again. Live updates already seen during the handshake are replayed
      // too: re-observing an announcement is idempotent, and a repeated edit
      // path cannot move the common ancestor it contributes to.
      for (const u of journal) checkout.observe(u);

      const chatResumeState: ChatResumeState =
        resumeOutcome === "resumed"
          ? "resumed"
          : resumeOutcome === "journal-only"
            ? "journal-only"
            : "live";

      const baseInfo: AgentInfo = {
        id: infoId,
        workspaceId,
        // The `AgentInfo.title` fallback, in full: a title the agent
        // volunteered during *this* connect (step 1 — a `session_info_update`,
        // which for a `session/load` arrives mid-handshake, before this
        // registration), else the last title this session showed before the
        // app closed (step 2 — `options.title`, out of the panel's persisted
        // state), else the user's own profile label (step 3). Deliberately
        // *not* `agentName`: for an adapter that is the adapter's product name
        // ("pi ACP adapter", "Claude Agent"), which the user never chose and
        // which just leaks the implementation. This also matches the
        // placeholder registration above. `agentName` still rides along as its
        // own field for a consumer that wants the declared name. Reaching for
        // `agentName` here is what made a restored tab snap from its real title
        // back to "Claude Agent" the moment the handshake finished (caught
        // live, 2026-09-09).
        title: volunteeredTitle ?? restoredTitle ?? label,
        // The session root until the stream shows the agent has moved; a
        // restored session's journal is replayed through the tracker below, so
        // it resolves without waiting for new activity.
        cwd: reportedCwd,
        kind: "chat",
        isAgent: true,
        activity: resumeOutcome === "journal-only" ? "dead" : "idle",
        needsAttention: false,
        idleSince: priorIdleSince,
        stale: false,
        canResume,
        sessionId: persistSessionId,
        agentName,
        agentId: assumedAgentId,
        chatResumeState,
      };

      async function resume(): Promise<void> {
        if (disposed || !liveConnection) return;
        // Same replay, same reason as the `connect()` handshake: `session/load`
        // re-sends the whole transcript as live updates. Unlike `connect()`,
        // nothing re-registers an `AgentInfo` afterward to paper over a phase
        // the replay moved — a turn opened here would arm the quiescence clock
        // and badge the tab for a finish that never happened.
        handshaking = true;
        const next = newClient();
        // `journalWriter` has been listening since this handle was created —
        // a replay lands on it live, appended after whatever it already
        // held, so a `load` outcome needs to drop exactly that much back off.
        // Kept as full lines, not just a count: a correction (see
        // `backfillUserPromptTimestamps` below) needs the seed's own content,
        // not merely how much of it to discard.
        const linesBeforeResume = journalWriter?.snapshotLines() ?? [];
        try {
          await next.initialize();
          const attempt = await tryResumeOrLoad(
            next,
            resumeCaps,
            acpSessionId,
            cwd,
            label,
          );
          if (attempt.via === "none") {
            throw new Error(`${label} could not resume or load the session`);
          }
          if (attempt.via === "load" && journalWriter) {
            const prior = journalWriter;
            const replayedLines = prior
              .snapshotLines()
              .slice(linesBeforeResume.length);
            const corrected = backfillUserPromptTimestamps(
              linesBeforeResume,
              replayedLines,
            );
            // Same carry-over as the `connect()` load path — see there.
            prior.replaceLines([
              ...corrected,
              ...unresolvedElicitationLines(linesBeforeResume),
            ]);
            if (attempt.sessionId !== acpSessionId) {
              const captured = prior.snapshotLines();
              prior.dispose();
              const rekeyed = createJournalWriter(
                workspaceId,
                attempt.sessionId,
                captured,
              );
              journalWriter = tracked(attempt.sessionId, rekeyed);
              void rekeyed.flush();
            }
          }
          client.dispose();
          client = next;
          acpSessionId = attempt.sessionId;
          persistSessionId = attempt.sessionId;
          configOptions = toSdkConfigOptions(attempt.configOptions ?? []);
          fireConfigChanged();
        } catch (err) {
          handshaking = false;
          next.dispose();
          agentsChannel.info(
            `Could not resume chat session ${infoId}: ${asError(err, "resume failed").message}`,
          );
          return;
        }
        handshaking = false;
        agentTurnOpen = false;
        clearQuiescence();
        toolCallsInFlight.clear();
        patchChatAgent(infoId, {
          activity: "idle",
          needsAttention: false,
          attentionSince: undefined,
          sessionId: acpSessionId,
          chatResumeState: "resumed",
        });
      }

      // `reveal` is the extension's own "come to the front" — a dock panel
      // calls `api.setActive()`. Wrapped so a throwing callback cannot break
      // `ctx.agents.reveal`, which the navigator calls on a click.
      const revealFromExtension = options?.reveal;
      const reveal = revealFromExtension
        ? () => {
            try {
              revealFromExtension();
            } catch (err) {
              agentsChannel.debug(
                `chat session ${infoId} reveal callback threw: ${err}`,
              );
            }
          }
        : undefined;

      registerChatAgent(baseInfo, {
        reveal,
        resume: canResume ? resume : undefined,
      });
      noteChatSessionBlockedOnQuestion(infoId, restoredBlockedOnUser);
      if (restoredBlockedOnUser) {
        // Put the session back where the user left it: still waiting on them.
        // `blocked` is the one activity that survives a restart, because its
        // claim is about the **conversation** and not about a live process —
        // "this turn needs you" is as true now as it was before the reload,
        // which is exactly what `working` cannot say (see `restoredActivity`).
        //
        // `stale` rides along, and carries real weight: it appends
        // "(unconfirmed since restart)" to the tab tooltip, and it is what
        // keeps `startedBlocking` from chiming — an hours-old question must
        // not sound a notification the moment Silo starts.
        // The persisted record, not the registry: by this point the
        // placeholder registration has already replaced whatever the dormant
        // entry held, so the store is the only thing that still knows when
        // the agent actually started waiting.
        raiseBlockedOnUser(priorStatus?.attentionSince);
        patchChatAgent(infoId, { stale: true });
      }
      // Now that the session is registered under its real id, let the journal
      // replay above settle onto `AgentInfo.cwd`.
      resolveCheckout();
      // Stamp the store this session lives in onto its persisted status, now
      // that it has one — every later restore spawns against this value rather
      // than whatever Silo happens to have inherited that day.
      noteChatSessionConfigDir(infoId, effectiveConfigDir);
      agentsChannel.info(
        `Chat session ${infoId} connected (${agentName}${canResume ? ", resumable" : ""}).`,
      );

      const handle: AgentSessionHandle = {
        id: infoId,
        // A getter, not a plain field: an in-place `resume()` (`ctx.agents.
        // resume(id)`) can adopt a new id from `session/load` after this
        // handle was returned, and this always reads the current one.
        get sessionId(): string {
          return persistSessionId;
        },
        agentId: assumedAgentId,
        agentName,
        canResume,
        canList: canListCap,
        resumeOutcome,
        journal,

        async prompt(
          blocks: readonly AgentPromptBlock[],
        ): Promise<AgentPromptResult> {
          if (!liveConnection) {
            throw new Error(
              `${label} is journal-only — reconnect with resume: { sessionId, startFresh: true } to continue.`,
            );
          }
          // The host's own turn supersedes any agent-initiated one in progress:
          // one session has one turn, and `prompt()` is the authority on this
          // one's end. The fallback clock stops with it.
          agentTurnOpen = false;
          clearQuiescence();
          toolCallsInFlight.clear();
          promptsInFlight++;
          applyPhase(beginTurn(currentPhase(), nowIso()));
          // The stream never echoes the user's own prompt back (see
          // `journalUserPromptUpdate`'s doc comment) — journal it directly so
          // a `resume`/journal-only restore still shows what was asked.
          const journalUpdate = journalUserPromptUpdate(
            blocks,
            `silo-journal-user-${++userMsgSeq}`,
          );
          if (journalUpdate) journalWriter?.append(journalUpdate);
          // `session/prompt` itself is otherwise unlogged: an agent that
          // silently retries and gives up *inside* its own turn (no JSON-RPC
          // error, `stopReason: "end_turn"` either way) leaves nothing in this
          // channel to diagnose from — only the transcript, which shows
          // whatever prose the agent chose to print. The duration is the one
          // signal Silo can add for free: a turn that took many times longer
          // than usual is the tell, even when the agent reports success.
          const startedAt = Date.now();
          try {
            const { stopReason } = await client.prompt(
              acpSessionId,
              toAcpBlocks(blocks),
            );
            agentsChannel.debug(
              `[${label}] session/prompt for ${persistSessionId} finished (${stopReason}) in ${Date.now() - startedAt}ms.`,
            );
            promptsInFlight--;
            finishTurn(stopReason === "cancelled" ? "cancelled" : "finished");
            return { stopReason };
          } catch (err) {
            promptsInFlight--;
            if (!disposed) finishTurn("failed");
            agentsChannel.debug(
              `[${label}] session/prompt failed for ${persistSessionId} after ${Date.now() - startedAt}ms: ${asError(err, "").message}`,
            );
            throw asError(err, "The prompt turn failed");
          }
        },

        cancel(): void {
          if (!liveConnection) return;
          client.cancel(acpSessionId);
        },

        async listSessions(): Promise<readonly AgentSessionSummary[]> {
          if (!canListCap) {
            throw new Error(`${label} does not support session/list.`);
          }
          if (!liveConnection) {
            throw new Error(
              `${label} is journal-only — there is no live connection to ask.`,
            );
          }
          try {
            const { sessions } = await client.listSessions();
            return sessions.map((s) => ({
              sessionId: s.sessionId,
              ...(s.cwd !== undefined ? { cwd: s.cwd } : {}),
              ...(s.title !== undefined ? { title: s.title } : {}),
              ...(s.updatedAt !== undefined ? { updatedAt: s.updatedAt } : {}),
              raw: s,
            }));
          } catch (err) {
            throw asError(err, `${label} could not list its sessions`);
          }
        },

        get configOptions(): readonly AgentSessionConfigOption[] {
          return configOptions;
        },

        async setConfigOption(id: string, value: string): Promise<void> {
          const option = configOptions.find((o) => o.id === id);
          if (!option) {
            throw new Error(`No session config option "${id}".`);
          }
          if (!option.options.some((c) => c.value === value)) {
            throw new Error(`"${value}" is not a choice for "${option.name}".`);
          }
          if (option.currentValue === value) return;
          // **Generic write first.** `session/set_config_option` is what the
          // protocol pairs with the generic `configOptions` list, and both
          // probed agents implement it for every category they advertise —
          // including `thought_level`, which has no typed method at all. An
          // earlier probe concluded it was broken by passing `optionId`; the
          // parameter is `configId`.
          //
          // The typed `set_mode` / `set_model` are the fallback, for an agent
          // that answers `-32601`. Category dispatch is a last resort, not the
          // design: it can only ever cover the categories Silo has hard-coded,
          // which is exactly the coupling `configOptions` exists to remove.
          let updated: AcpConfigOption[] | null = null;
          try {
            updated = await client.setConfigOption(acpSessionId, id, value);
          } catch (err) {
            if (!(err instanceof AcpRpcError) || err.code !== -32601) throw err;
            agentsChannel.debug(
              `[${label}] no generic set_config_option; falling back to the typed setter for "${option.category}"`,
            );
            if (option.category === "mode") {
              await client.setMode(acpSessionId, value);
            } else if (option.category === "model") {
              await client.setModel(acpSessionId, value);
            } else {
              throw new Error(
                `${label} has no way to set "${option.name}" (category "${
                  option.category || "(none)"
                }").`,
              );
            }
          }
          // The agent echoes the whole updated list back — prefer it over a
          // local patch, since setting one option can move another (Cursor's
          // model values encode effort/context, Claude's mode gates edits).
          configOptions =
            updated !== null
              ? toSdkConfigOptions(updated)
              : configOptions.map((o) =>
                  o.id === id ? { ...o, currentValue: value } : o,
                );
          fireConfigChanged();
        },

        onConfigOptionsChanged(listener: () => void): Disposable {
          configListeners.add(listener);
          return { dispose: () => configListeners.delete(listener) };
        },

        get commands(): readonly AgentCommand[] {
          return commands;
        },

        onCommandsChanged(listener: () => void): Disposable {
          commandListeners.add(listener);
          return { dispose: () => commandListeners.delete(listener) };
        },

        promptCapabilities,

        onUpdate(listener: (update: AgentSessionUpdate) => void): Disposable {
          updateListeners.add(listener);
          return { dispose: () => updateListeners.delete(listener) };
        },

        onPermission(
          listener: (request: AgentPermissionRequest) => void,
        ): Disposable {
          permissionListeners.add(listener);
          return { dispose: () => permissionListeners.delete(listener) };
        },
        onElicitation(
          listener: (request: AgentElicitationRequest) => void,
        ): Disposable {
          elicitationListeners.add(listener);
          return { dispose: () => elicitationListeners.delete(listener) };
        },

        dispose(): void {
          if (disposed) return;
          disposed = true;
          clearQuiescence();
          // Any question still open is now unanswerable: this handle owns the
          // only reply path to the agent. Journal it as `"interrupted"` and
          // cancel the request, in that order — the row must be written while
          // `journalWriter` is still live (the teardown flush below is what
          // gets it to disk), and leaving the agent child blocked on a reply
          // nobody will ever send is how this path used to orphan processes.
          //
          // Note what this does *not* cover: a webview reload never runs any
          // cleanup at all, so the connect-time sweep in `connect()` is the
          // real backstop. This is the graceful half — closing the panel,
          // switching profiles, resetting the session.
          const stranded = [...pendingElicitations.values()];
          pendingElicitations.clear();
          for (const p of stranded) p.interrupt();
          // Same treatment for a Silo tool call blocked on the user, and in
          // the same order: strand it as a denial, then revoke the token so no
          // later frame can arrive on this connection at all (RFC 0070).
          const strandedGates = [...pendingToolGates];
          pendingToolGates.clear();
          for (const g of strandedGates) g.interrupt();
          mcpRegistration?.dispose();
          mcpBinding = null;
          void releaseAgentMcp(mcpConnectionId);
          const writer = journalWriter;
          const writerId = journalWriterId;
          // Deliberately *not* `releaseJournalWriter()` here. The invariant
          // the `liveWriters` map exists to hold is that **a writer stays
          // reachable from the map for as long as it can still write** — and
          // the teardown flush below is exactly such a write, scheduled
          // unawaited and, when the agent advertises `session/close`, behind
          // a further round trip. Dropping the registration synchronously
          // would orphan a writer that has not written yet, so a session
          // reset arriving in between (the real order: React runs the
          // reconnect effect's cleanup — this `dispose()` — *before* the
          // effect body re-runs `connect()`) would find nothing to
          // `abandon()` and the flush would rewrite the journal after the
          // unlink. The entry is removed once the flush has settled, below.
          journalWriter = null;
          journalWriterId = null;
          const finishTeardown = () => {
            client.dispose();
            if (!writer) return;
            void writer.flush().finally(() => {
              writer.dispose();
              // Identity-guarded (see `untrackWriter`): a newer connection
              // may already have registered its own writer under this id.
              if (writerId) untrackWriter(writerId, writer);
            });
          };
          // Clean teardown (not a crash — `onClosed` never reaches here):
          // `session/close` first, so the agent can free its own resources,
          // then kill the process (RFC 0042). Best-effort and time-boxed — a
          // hung `session/close` must never leak the child.
          if (liveConnection && canCloseCap) {
            void Promise.race([
              client.closeSession(acpSessionId).catch(() => {}),
              new Promise<void>((r) => setTimeout(r, SESSION_CLOSE_TIMEOUT_MS)),
            ]).finally(finishTeardown);
          } else {
            finishTeardown();
          }
          removeChatAgent(infoId);
          updateListeners.clear();
          permissionListeners.clear();
          elicitationListeners.clear();
          configListeners.clear();
          commandListeners.clear();
          agentsChannel.info(`Chat session ${infoId} disposed.`);
        },
      };

      // Hand the registry the teardown too, now that `handle` exists — this is
      // how `WorkspaceService.delete()` reaps a live session (via
      // `reapWorkspaceChatSessions`) instead of waiting for the panel to
      // unmount. `dispose()` is idempotent, so a later panel unmount is a
      // no-op. An in-place `resume()` reassigns `client` inside this closure,
      // so the bound `handle.dispose` stays correct across it.
      setChatAgentControls(infoId, {
        reveal,
        resume: canResume ? resume : undefined,
        dispose: () => handle.dispose(),
      });

      // Profile defaults apply only on a fresh session — a resumed one already
      // carries whatever the agent had when it was last open.
      if (
        resumeOutcome === "new" &&
        liveConnection &&
        launch.sessionConfig &&
        Object.keys(launch.sessionConfig).length > 0
      ) {
        for (const { id, value } of sessionConfigToApply(
          launch.sessionConfig,
          configOptions,
        )) {
          try {
            await handle.setConfigOption(id, value);
          } catch (err) {
            agentsChannel.debug(
              `[${label}] could not apply profile default "${id}=${value}": ${asError(err, "").message}`,
            );
          }
        }
      }

      // The replay (if any) is over and every update from here is live.
      handshaking = false;

      return handle;
    },

    async readJournal(
      sessionId: string,
      options?: { workspaceId?: string },
    ): Promise<readonly AgentSessionUpdate[]> {
      if (!hasAgentsPermission()) {
        throw new Error(
          'ctx.agents.sessions.readJournal() needs the "agents" permission — add it to your extension\'s silo.permissions.',
        );
      }
      // `||`, not `??`: a caller that has no workspace to name passes an empty
      // string as readily as it omits the field (a dock panel reads its own
      // from the host, which answers `""` for a dock whose registration has not
      // landed yet), and treating that as an explicit choice fails the connect
      // outright rather than falling back to the active workspace.
      const workspaceId = options?.workspaceId || store.activeWorkspaceId || "";
      if (!workspaceId) return [];
      const lines = await readJournalLines(workspaceId, sessionId);
      return parseJournalLines(lines);
    },
  };
}

function toSdkPermission(
  req: AcpPermissionRequest,
  respond: (outcome: AcpPermissionOutcome) => void,
): AgentPermissionRequest {
  // The `toolCall` params are the same shape the update stream carries, so a
  // Chat UI can show the diff it is being asked to approve without reading
  // `raw` — the whole point of phase 3.8.
  const toolCall = parseToolCall(req.raw.toolCall);
  return {
    toolCallId: req.toolCallId,
    title: req.title,
    options: req.options,
    ...(toolCall ? { toolCall } : {}),
    raw: req.raw as Readonly<Record<string, unknown>>,
    respond(optionId: string) {
      const match = req.options.find((o) => o.optionId === optionId);
      respond(
        match ? { outcome: "selected", optionId } : { outcome: "cancelled" },
      );
    },
  };
}

/**
 * Map a protocol elicitation onto the public {@link AgentElicitationRequest}.
 *
 * The questions are already parsed (`elicitation-schema.ts`), so this is a
 * rename plus the three responders. `respond` runs the answers back through
 * {@link toElicitationContent} rather than letting a caller build `content`:
 * the coercion rules — a custom answer going to its companion's field, an
 * unparseable number being dropped rather than sent as `NaN` — are the
 * difference between an answer the agent reads and a payload its validating
 * guard discards wholesale.
 */
/** How a settled {@link AcpElicitationOutcome} reads in the transcript. The
 *  fourth resolution, `"interrupted"`, has no outcome: it is what Silo records
 *  when the session goes away with the question still open. */
function resolutionOf(
  outcome: AcpElicitationOutcome,
): AgentElicitationResolution {
  if (outcome.action === "accept") return "answered";
  if (outcome.action === "decline") return "skipped";
  return "cancelled";
}

/** The journalable half of a live request — everything but its three methods
 *  (see {@link AgentElicitationRecord}). */
function toElicitationRecord(
  id: string,
  req: AgentElicitationRequest,
): AgentElicitationRecord {
  return {
    id,
    message: req.message,
    questions: req.questions,
    acknowledgeOnly: req.acknowledgeOnly,
    ...(req.toolCallId !== undefined ? { toolCallId: req.toolCallId } : {}),
  };
}

function toSdkElicitation(
  req: AcpElicitationRequest,
  id: string,
  respond: (
    outcome: AcpElicitationOutcome,
    summary?: Record<string, string>,
  ) => void,
): AgentElicitationRequest {
  // First call wins, across all three methods. The protocol layer dedupes the
  // JSON-RPC reply on its own, but the guard belongs here too: this is the
  // surface that documents the three as idempotent and mutually exclusive, and
  // without it a second call would re-run the turn-adoption bookkeeping.
  let answered = false;
  const once = (
    outcome: AcpElicitationOutcome,
    summary?: Record<string, string>,
  ) => {
    if (answered) return;
    answered = true;
    respond(outcome, summary);
  };
  return {
    id,
    message: req.message,
    questions: req.questions,
    acknowledgeOnly: req.acknowledgeOnly,
    ...(req.toolCallId !== undefined ? { toolCallId: req.toolCallId } : {}),
    raw: req.raw as Readonly<Record<string, unknown>>,
    respond(answers) {
      const collected = { ...answers };
      once(
        {
          action: "accept",
          content: toElicitationContent(req.questions, collected),
        },
        // The same answers in the user's own words, for the transcript row —
        // see `AgentElicitationRecord.answers`.
        toAnswerSummary(req.questions, collected),
      );
    },
    decline() {
      once({ action: "decline" });
    },
    cancel() {
      once({ action: "cancel" });
    },
  };
}

/** Normalize a thrown value into an Error, keeping an {@link AcpRpcError}'s
 *  agent-supplied message rather than burying it under `fallback`. */
function asError(err: unknown, fallback: string): Error {
  if (err instanceof AcpRpcError)
    return new Error(`${fallback}: ${err.message}`);
  if (err instanceof Error) return err;
  return new Error(`${fallback}: ${String(err)}`);
}
