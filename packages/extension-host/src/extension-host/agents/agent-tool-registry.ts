/**
 * The tools Silo offers its Chat agents over MCP (RFC 0070 phase 1).
 *
 * **Phase 1 ships no tool of consequence, on purpose.** The motivating
 * consumer is `render_ui` (RFC 0067), which needs the endpoint and none of the
 * session machinery; `handoff` and `spawn_thread` are phase 2. What is here is
 * one echo tool whose only job is proving the path end to end — agent sees it,
 * agent calls it, the gate asks, the answer comes back.
 *
 * **It is registered in development builds only.** A junk tool is not free: an
 * MCP tool arrives behind Claude's `ToolSearch`, so it competes for discovery
 * with the user's own MCP servers, and a gated one would also produce an
 * approval prompt for something that does nothing. A release build therefore
 * binds the endpoint, authenticates, and answers `tools/list` with an empty
 * list until phase 2 gives it something real to say.
 */

import type { AgentToolGate } from "./agent-tool-gate";

/** JSON Schema for a tool's arguments, as MCP's `inputSchema`. */
export type AgentToolInputSchema = Readonly<Record<string, unknown>>;

/** Arguments as they arrive from the model — unvalidated by construction. */
export type AgentToolArgs = Readonly<Record<string, unknown>>;

export interface AgentTool {
  /** The MCP tool name. Agents namespace it per vendor (`mcp__silo__echo`,
   *  `mcp.silo.echo`, `silo-echo`), so it is user-visible in a transcript. */
  readonly name: string;
  readonly title: string;
  /** What the model reads to decide whether to call it. */
  readonly description: string;
  readonly inputSchema: AgentToolInputSchema;
  readonly gate: AgentToolGate;
  /**
   * The sentence shown to the **user** when `gate` is `"ask"`.
   *
   * A function of the arguments, because a legible prompt is the whole reason
   * RFC 0070 splits tools by risk rather than by kind: "Silo wants to control
   * the Build tab" carries meaning, "Silo wants `workspace op=close`" does not.
   * Phase 1 has only a trivial tool, but the shape has to be right before a
   * tool that matters uses it.
   */
  permissionTitle(args: AgentToolArgs): string;
  /**
   * Do the thing, and return the text the model sees.
   *
   * **Must return promptly.** Cursor cancels an MCP `tools/call` at a hard 60s
   * that progress notifications do not reset, and the agent then retries the
   * call once or twice — so slow work must be started and reported later
   * (phase 2's delivery queue), never awaited here.
   */
  run(args: AgentToolArgs): Promise<string> | string;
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
  // Gated even though it is inert: the gate's delivery path is the part of
  // phase 1 most worth exercising, and a dev-only tool costs no user anything.
  gate: "ask",
  permissionTitle(args) {
    const text = str(args.text);
    return text === undefined
      ? "Silo wants to echo some text back to the agent"
      : `Silo wants to echo "${text}" back to the agent`;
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
  return isDev ? [ECHO_TOOL] : [];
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
