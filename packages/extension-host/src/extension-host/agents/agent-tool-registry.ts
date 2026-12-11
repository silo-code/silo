/**
 * The tools Silo offers its Chat agents over MCP (RFC 0070 phase 1).
 *
 * Two tools, on different terms:
 *
 * - **`render_ui`** (RFC 0067) — the reason the endpoint exists. Ships in
 *   **every** build. See {@link RENDER_UI_TOOL}.
 * - **`silo_echo`** — the proof of path, kept because it is the one tool that
 *   can answer "is Silo's tool channel working at all". **Development builds
 *   only:** a junk tool is not free, since an MCP tool arrives behind Claude's
 *   `ToolSearch` and competes for discovery with the user's own MCP servers.
 *
 * **A Silo tool asks for no special privilege.** It appears in the agent's tool
 * list and is governed by the **agent's own** permission model, like every
 * other tool that agent holds; Silo raises no prompt of its own (RFC 0070 §5,
 * ADR 0061's amendment). A host-side per-call gate was built first and is not
 * merely unnecessary but unbuildable: an MCP `tools/call` is synchronous with a
 * hard 60s ceiling on Cursor, so it cannot wait for a human, and the one that
 * tried answered the agent with a transport error while the prompt was still on
 * screen.
 *
 * The gap that accepts, so it is not rediscovered here: claude and copilot do
 * ask per call for an MCP tool, but **codex, cursor and opencode ask nothing at
 * all**. `render_ui` is judged acceptable on those terms because its whole
 * effect is a block in the transcript the agent is already writing prose into
 * — it spends no tokens of the user's and touches no file. **A tool that
 * spends tokens or writes files remains a decision to take on the record in
 * ADR 0061**, not a line to add to the array below.
 */

import { RENDER_UI_PALETTE } from "./render-ui-palette.generated";
import { HANDOFF_TOOL } from "./tools/handoff";

/** JSON Schema for a tool's arguments, as MCP's `inputSchema`. */
export type AgentToolInputSchema = Readonly<Record<string, unknown>>;

/** Arguments as they arrive from the model — unvalidated by construction. */
export type AgentToolArgs = Readonly<Record<string, unknown>>;

/**
 * What a tool hands back. A bare string is success; the object form is how a
 * tool reports a failure it handled itself, which MCP sends as a result
 * carrying `isError` rather than as a transport error.
 */
export type AgentToolResult =
  | string
  | { readonly text: string; readonly isError: boolean };

/**
 * Who is on the other end of one connection — what a tool is allowed to know
 * about its caller (RFC 0070 phase 2a).
 *
 * **Facts, never handles.** A tool gets the ids it needs to act on the right
 * session and workspace; it does not get the session object, so it cannot
 * reach past what this type names. The first consumer is `silo_handoff`, which
 * must open a tab in the *caller's* workspace rather than whichever one happens
 * to be focused.
 */
export interface AgentMcpCaller {
  /** The workspace that owns the calling Chat tab, fixed for the session. */
  readonly workspaceId: string;
  /** The calling Chat session's own id, for logs and for a tool that needs to
   *  avoid acting on its own tab. */
  readonly sessionId: string;
  /**
   * The Agent Profile this tab is running. A tool that opens another tab
   * should default to **this** profile rather than the user's global default:
   * the profile the user picked for the work in hand is the right one for more
   * of it, and taking the default instead can silently cross accounts.
   */
  readonly profileId: string;
  /** The profile label, for a sentence a human will read. */
  readonly label: string;
  /**
   * The folder this session is actually running in — the one the user picked
   * when the tab was started (RFC 0046), which in a **multi-root workspace**
   * is often *not* the workspace's primary folder.
   *
   * Carried because a tool that opens another tab has no other way to get it,
   * and falling back to `workspace.folder` is wrong in exactly the case that
   * matters: a tab running in a second root or a worktree would hand its work
   * to a tab pointed somewhere else, silently — no picker, no error, just the
   * wrong directory.
   */
  readonly cwd: string;
}

export interface AgentTool {
  /** The MCP tool name. Agents namespace it per vendor (`mcp__silo__echo`,
   *  `mcp.silo.echo`, `silo-echo`), so it is user-visible in a transcript. */
  readonly name: string;
  readonly title: string;
  /** What the model reads to decide whether to call it. */
  readonly description: string;
  readonly inputSchema: AgentToolInputSchema;
  /**
   * Do the thing, and return the text the model sees.
   *
   * **Must return promptly.** Cursor cancels an MCP `tools/call` at a hard 60s
   * that progress notifications do not reset, and the agent then retries the
   * call once or twice — so slow work must be started and reported later
   * (phase 2's delivery queue), never awaited here.
   *
   * **Report a failure, do not throw it.** Return
   * `{ text, isError: true }` — MCP carries a tool failure as a *result* the
   * model can read and move on from, where a JSON-RPC error makes it retry
   * (see `mcp-protocol.ts`). A bare string is the success case, so the two
   * never get confused. Throwing still lands on `isError` because the protocol
   * catches it, but the model then reads a prefixed exception message instead
   * of a sentence written for it.
   */
  run(
    args: AgentToolArgs,
    caller: AgentMcpCaller,
  ): Promise<AgentToolResult> | AgentToolResult;
}

/** A string argument, or `undefined` for anything else. The model is not a
 *  schema validator and sometimes sends neither. */
function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * The proof-of-path tool. Not a feature — do not build on it, and do not add a
 * second tool here without the phase that justifies it.
 */
export const ECHO_TOOL: AgentTool = {
  name: "silo_echo",
  title: "Silo echo",
  description:
    "Returns the text you pass back to you, through Silo. A diagnostic for " +
    "checking that Silo's own tool channel is working; it has no other effect.",
  inputSchema: {
    type: "object",
    properties: {
      text: { type: "string", description: "The text to echo back." },
    },
    required: ["text"],
  },
  run(args) {
    const text = str(args.text);
    if (text === undefined) {
      return "No text was supplied. Call silo_echo with a string `text`.";
    }
    return `silo_echo: ${text}`;
  },
};

/**
 * `render_ui_help` — the component palette, pulled rather than pushed.
 *
 * **Why a second tool instead of teaching up front.** The vocabulary is ~4,000
 * tokens. As a session primer it is paid whether or not the agent ever draws
 * anything; in `render_ui`'s own description it is paid on *every* turn. As a
 * tool result it is paid **once, by an agent that has already decided it wants
 * a visual** — which is the only time it is worth anything. It also means Silo
 * needs no channel into the agent's prompt at all, so this works on every
 * agent that honours `mcpServers`, not just the one that honours
 * `_meta.systemPrompt`.
 *
 * **The description is a trigger, not a manual — deliberately.** It enumerates
 * what the *user* will say ("asks for a visual… a dashboard… says 'show me'")
 * rather than asking the model to judge when "a visual communicates better
 * than prose". A model scanning for relevance matches phrasings far more
 * readily than it evaluates aesthetics. Everything about *how* to use the tool
 * lives in `render_ui_help`'s body, which an agent reliably reads before its
 * first render — so repeating it here only dilutes the trigger. An earlier
 * version ran to 991 characters of usage instruction and did not fire; this
 * one is a third of that.
 *
 * **What a description cannot fix.** On claude, MCP tools arrive behind
 * `ToolSearch` while skills are listed in the system prompt — so a skill is in
 * the room when the plan is formed and a tool is not. That is structural. If
 * this trigger still does not fire unprompted, the answer is a skill install
 * per agent, not more words here.
 *
 * **The differentiator still leads the sentence, and that is not padding.**
 * A Silo tool competes for selection against whatever MCP servers the user has
 * installed, and against the model's own habits. Observed live (2026-12-09)
 * with a diagramming MCP installed, the agent decided before it had considered
 * anything else — "let me render them as a diagram with Chalk" — then spent
 * **2m59s** fighting a radial layout, read rendered PNGs back to check its
 * work, fell back to a different layout, and left an image in the repo root.
 * One `render_ui` call would have been ~20s with nothing written to disk. The
 * model cannot know that, so the one thing it can act on is stated first:
 * this draws **in the conversation**, with nothing to open.
 *
 * **Both descriptions assert the host, and that is not filler.** Observed live
 * (2026-12-09), cursor reasoned "the render_ui output only shows up in the
 * Silo chat transcript and the user seems to be working in Cursor… I'm leaning
 * toward a plain markdown or ASCII visual so it's guaranteed to display". It
 * nearly declined a tool it could see, because it could not tell whose UI it
 * was drawing into. Two of three agents in that round fell back to ASCII or to
 * writing an HTML file. The tool's presence *is* the proof of the host, so the
 * description says so.
 *
 * **The open question this exists to answer:** models routinely ignore "call X
 * first". If agents reliably read this before calling `render_ui`, the whole
 * primer path can go. If they do not, `render_ui` needs a nudge — refusing a
 * first call on a connection that has not read the palette, which wants the
 * caller context phase 2a is already planning to pass to `run`.
 */
export const RENDER_UI_HELP_TOOL: AgentTool = {
  name: "render_ui_help",
  title: "How to write a UI block",
  description:
    "Returns the component palette and syntax for `render_ui` — the " +
    "available components, their arguments, and the rules for composing " +
    "them. Call this once before your first `render_ui` call in a session. " +
    "You are running inside Silo, so a block you render will display to the " +
    "user. Takes no arguments.",
  inputSchema: { type: "object", properties: {} },
  run() {
    return RENDER_UI_PALETTE;
  },
};

/**
 * `render_ui` — the agent's channel for putting a rich visual block in the
 * transcript (RFC 0067), as a Silo tool rather than a tagged fence.
 *
 * **Why a tool at all, when the fence already works.** The fence route needs
 * the agent to have been *taught* the component vocabulary, and Silo's only
 * channels for that are `_meta.systemPrompt` — verified on **claude alone** —
 * or a preamble bolted onto the user's first prompt. A tool is offered by the
 * protocol to every agent that honours `mcpServers`, which is five of six in
 * the catalog. It also makes "render this" an explicit call instead of a hope
 * that the model tagged its fence correctly.
 *
 * **This tool is transport, not teaching.** The syntax primer stays where it
 * is; the description below only has to say *that* the channel exists and what
 * to put through it. Moving ~3,700 tokens of component vocabulary into a tool
 * description would pay it on every turn rather than once per session, which
 * is worse, not better.
 *
 * **It is a pipe, and deliberately cannot validate.** The parser, the
 * component library and the renderer are all in
 * `@silo-code/extensions-silo`, which the host must not import (`AGENTS.md`,
 * "Architecture boundaries") — and should not, since the host has no business
 * knowing the OpenUI language. So `source` is opaque here; `OpenUiBlock`
 * already re-parses on every streamed chunk and renders what it has, so a
 * malformed block degrades in the one place that can explain it. The only
 * failure this tool can detect is a missing or empty argument.
 *
 * **How it reaches the screen.** The panel renders the block from this call's
 * **input**, not from what this function returns — `rawInput.source` is on the
 * opening `tool_call` frame, so the block appears as the agent asks for it and
 * never depends on a result round trip. See
 * `agents-chat-panel/openui/render-ui-call.ts`; the host needs no channel into
 * the panel at all.
 *
 * That is why the result below is a short acknowledgement. Returning the
 * source fenced made the model read its own block back — paying for it twice —
 * and rendered nothing regardless: observed live (2026-12-09), a correct call
 * sat at `status: "pending"` with `content: null` in the journal while the
 * agent went on to say "the visual summary is above".
 */
export const RENDER_UI_TOOL: AgentTool = {
  name: "render_ui",
  title: "Render a UI block",
  description:
    "Draws a chart, metric row, table, status list, comparison, or form " +
    "inline in the Silo chat transcript, instead of ASCII art, a markdown " +
    "table, or writing an HTML or image file. Use whenever the user asks for " +
    "a visual, a visual summary, a dashboard, a chart, a breakdown, or says " +
    '"show me" — and whenever a picture would communicate better than prose. ' +
    "Call `render_ui_help` first for the component palette and syntax.",
  inputSchema: {
    type: "object",
    properties: {
      source: {
        type: "string",
        description:
          "OpenUI Lang source, as described by `render_ui_help`. One " +
          "statement per line, starting from " +
          '`root = ...` — e.g. `root = Stack([h])` / `h = Heading("Build")`.',
      },
    },
    required: ["source"],
  },
  run(args) {
    const source = str(args.source)?.trim();
    if (!source) {
      // A result the model can act on, not an exception: it is told exactly
      // what was wrong and can call again in the same turn.
      return {
        text:
          "render_ui needs a non-empty `source` string of OpenUI Lang. " +
          "Nothing was rendered. Call `render_ui_help` for the component " +
          "palette and syntax.",
        isError: true,
      };
    }
    // The block is drawn from this call's *input*, which the panel already
    // has — so the result is an acknowledgement, not the source echoed back.
    // Returning the fence made the model read its own block again, and it
    // rendered nothing anyway: observed live (2026-12-09), a correct call sat
    // at `status: "pending"` with `content: null` while the agent said "the
    // visual summary is above".
    const lines = source.split("\n").filter((l) => l.trim().length > 0).length;
    return `Rendered a block of ${lines} statement${lines === 1 ? "" : "s"} in the transcript. Do not repeat it in prose.`;
  },
};

/**
 * Which tools exist.
 *
 * Takes the dev flag rather than reading `import.meta.env` so the release
 * behaviour — an empty registry — is a unit test rather than an assumption.
 */
export function agentToolsFor(isDev: boolean): AgentTool[] {
  // `render_ui` and `silo_handoff` ship in every build: the first is the
  // phase-1 endpoint's reason to exist (RFC 0070 §Status), the second is phase
  // 2a's feature. `silo_echo` stays dev-only — a tool that does nothing still
  // competes for discovery behind Claude's `ToolSearch`.
  const tools = [RENDER_UI_TOOL, RENDER_UI_HELP_TOOL, HANDOFF_TOOL];
  return isDev ? [...tools, ECHO_TOOL] : tools;
}

/** The registry this build actually serves. */
export function agentTools(): AgentTool[] {
  return agentToolsFor(import.meta.env.DEV);
}

/** Look one up by the name the agent called. */
export function agentToolByName(
  name: string,
  tools: readonly AgentTool[] = agentTools(),
): AgentTool | undefined {
  return tools.find((t) => t.name === name);
}
