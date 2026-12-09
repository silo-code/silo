/**
 * The tools Silo offers its Chat agents over MCP (RFC 0070 phase 1).
 *
 * Phase 1 shipped only `silo_echo`, a proof of path. Phase 2a adds
 * `silo_handoff`, the first real one. `spawn_thread` is phase 2b and is the
 * point at which the no-consent policy below has to be revisited, because it
 * prompts a model with nobody in the loop.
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
 * all**. Adding a tool that spends tokens or writes files is therefore a
 * decision to take on the record in ADR 0061, not a line to add to the array
 * below.
 *
 * **`silo_echo` is registered in development builds only.** A junk tool is not
 * free: an MCP tool arrives behind Claude's `ToolSearch`, so it competes for
 * discovery with the user's own MCP servers, for a tool that does nothing.
 * `silo_handoff` (phase 2a) is a real feature and ships in every build, so a
 * release `tools/list` is no longer empty.
 */

import { HANDOFF_TOOL } from "./tools/handoff";

/** JSON Schema for a tool's arguments, as MCP's `inputSchema`. */
export type AgentToolInputSchema = Readonly<Record<string, unknown>>;

/** Arguments as they arrive from the model — unvalidated by construction. */
export type AgentToolArgs = Readonly<Record<string, unknown>>;

/**
 * Who is on the other end of one connection id — what a tool is allowed to know
 * about its caller.
 *
 * **Facts, never handles.** A tool gets the ids it needs to act on the right
 * session and workspace; it does not get the session object, so it cannot reach
 * past what this type names. The first consumer is `silo_handoff`, which has to
 * open a tab in the *caller's* workspace rather than whichever one happens to
 * be focused.
 */
export interface AgentMcpCaller {
  /** The workspace that owns the calling Chat tab, fixed for the session. */
  readonly workspaceId: string;
  /** The calling Chat session's own id, for logs and for a tool that needs to
   *  avoid acting on its own tab. */
  readonly sessionId: string;
  /** The profile label, for a sentence a human will read. */
  readonly label: string;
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
   */
  run(args: AgentToolArgs, caller: AgentMcpCaller): Promise<string> | string;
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
 * Which tools exist.
 *
 * Takes the dev flag rather than reading `import.meta.env` so the release
 * behaviour — an empty registry — is a unit test rather than an assumption.
 */
export function agentToolsFor(isDev: boolean): AgentTool[] {
  // `silo_handoff` is a feature and ships everywhere. `silo_echo` is a
  // proof-of-path and stays out of release builds — an MCP tool arrives behind
  // Claude's `ToolSearch`, so a useless one costs real users discovery budget.
  return isDev ? [HANDOFF_TOOL, ECHO_TOOL] : [HANDOFF_TOOL];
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
