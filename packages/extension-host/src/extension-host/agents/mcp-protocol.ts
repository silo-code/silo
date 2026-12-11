/**
 * The MCP half of Silo's agent-tool endpoint: one JSON-RPC frame in, one frame
 * out (RFC 0070 phase 1).
 *
 * This is where the protocol lives. Rust (`commands/agent_mcp.rs`) owns the
 * socket, the token and the `Accept` header, and hands frames here without
 * interpreting them — the same split as the ACP layer, where Rust is a pipe and
 * every decision is TypeScript.
 *
 * **Pure on purpose.** No Tauri, no timers, no session lookup: the registry
 * arrives as {@link McpHandlerDeps}. Every branch worth testing — an unknown
 * method, an unknown tool, a throwing tool — is then reachable in a unit test,
 * which matters more here than usual because each of these failures is
 * otherwise *silent*: the agent reports that the tool does not exist and
 * nothing is logged anywhere.
 *
 * Three protocol details the probe behind RFC 0070 turned up, each of which
 * would look like "the tool is missing" if got wrong:
 *
 * - **An unknown method is answered `-32601`, never dropped.** Copilot's MCP
 *   client probes a non-standard `server/discover` before anything else and
 *   tolerates a method-not-found reply; a server that ignores the frame instead
 *   leaves it waiting.
 * - **A tool failure is a *result* with `isError`, not a JSON-RPC error.** The
 *   model can read the former and stops; it retries the latter.
 * - **The client's `protocolVersion` is echoed back** rather than asserted. The
 *   catalog spans several MCP client versions and none of them negotiated
 *   anything in the probe.
 * - **An error response carries the request's own `id`.** Answering `null` made
 *   a real agent report the whole tool channel as broken rather than this one
 *   call as failed.
 *
 * **There is no consent step in this path**, and that is deliberate — see
 * `agent-tool-registry.ts`. A `tools/call` is synchronous with a hard ceiling,
 * so it cannot wait for a human; consent for a tool that does something has to
 * be granted outside the call, which is phase 2's problem.
 */

import type { AgentMcpCaller, AgentTool } from "./agent-tool-registry";
import { SILO_MCP_SERVER_NAME } from "./mcp-session-binding";

/** The MCP revision Silo answers with when a client names none. */
const DEFAULT_PROTOCOL_VERSION = "2025-06-18";

/** JSON-RPC error codes this module produces. */
const METHOD_NOT_FOUND = -32601;
const INVALID_REQUEST = -32600;

/** One inbound frame, as loosely typed as the wire really is. */
export interface McpRequestFrame {
  readonly jsonrpc?: unknown;
  readonly id?: unknown;
  readonly method?: unknown;
  readonly params?: unknown;
}

/** One outbound frame. */
export type McpResponseFrame = {
  readonly jsonrpc: "2.0";
  readonly id: unknown;
} & (
  | { readonly result: Record<string, unknown> }
  | { readonly error: { readonly code: number; readonly message: string } }
);

export interface McpHandlerDeps {
  /** The tools this build serves. */
  readonly tools: readonly AgentTool[];
  /**
   * Who called, when the connection still has a live session behind it
   * (RFC 0070 phase 2a).
   *
   * Absent means the session went away while a frame was in flight. Nothing is
   * served in that case — `tools` is empty too — so a tool never has to handle
   * a missing caller.
   */
  readonly caller?: AgentMcpCaller;
  /** Silo's version, for `serverInfo`. */
  readonly serverVersion: string;
  /** Diagnostics, routed to the Output panel by the caller. */
  log?(message: string): void;
}

function ok(id: unknown, result: Record<string, unknown>): McpResponseFrame {
  return { jsonrpc: "2.0", id, result };
}

function err(id: unknown, code: number, message: string): McpResponseFrame {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/** A tool's answer to the model. `isError` is how a refusal or a failure is
 *  reported — see the module doc on why this is not a JSON-RPC error. */
function toolResult(
  id: unknown,
  text: string,
  isError: boolean,
): McpResponseFrame {
  return ok(id, { content: [{ type: "text", text }], isError });
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** What `tools/list` reports for one tool — MCP's shape, not Silo's. */
function describe(tool: AgentTool): Record<string, unknown> {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
  };
}

/**
 * Answer one frame.
 *
 * Only ever called with a request (something carrying an `id`): Rust answers a
 * notification `202` without a body, because a response to a frame that had no
 * `id` is a protocol violation.
 */
export async function handleMcpFrame(
  frame: McpRequestFrame,
  deps: McpHandlerDeps,
): Promise<McpResponseFrame> {
  const id = frame.id ?? null;
  const method = typeof frame.method === "string" ? frame.method : undefined;
  if (method === undefined) {
    return err(id, INVALID_REQUEST, "no method");
  }

  switch (method) {
    case "initialize": {
      const params = asRecord(frame.params);
      const version =
        typeof params.protocolVersion === "string"
          ? params.protocolVersion
          : DEFAULT_PROTOCOL_VERSION;
      return ok(id, {
        protocolVersion: version,
        // `listChanged: false` is honest: the registry is fixed for the life of
        // the process in phase 1, so there is no notification to send.
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: SILO_MCP_SERVER_NAME,
          version: deps.serverVersion,
        },
      });
    }

    case "tools/list":
      return ok(id, { tools: deps.tools.map(describe) });

    case "tools/call":
      return await handleToolCall(id, asRecord(frame.params), deps);

    default:
      // Copilot's `server/discover` lands here, and must.
      return err(id, METHOD_NOT_FOUND, `no method ${method}`);
  }
}

async function handleToolCall(
  id: unknown,
  params: Record<string, unknown>,
  deps: McpHandlerDeps,
): Promise<McpResponseFrame> {
  const name = typeof params.name === "string" ? params.name : "";
  const args = asRecord(params.arguments);
  const tool = deps.tools.find((t) => t.name === name);
  if (!tool) {
    // A result rather than an error: the model is told the tool is unknown and
    // moves on, instead of treating it as a transport fault and retrying.
    return toolResult(id, `Silo has no tool named "${name}".`, true);
  }

  if (!deps.caller) {
    // Only reachable for a frame that outlived its session: `tools` is empty
    // then, so this is belt-and-braces for a tool list that ever stops being
    // derived from the same lookup.
    return toolResult(id, "That Silo session is no longer open.", true);
  }

  try {
    const result = await tool.run(args, deps.caller);
    // A bare string is success; the object form is a tool reporting its own
    // failure, which is a result with `isError` rather than a thrown error.
    const text = typeof result === "string" ? result : result.text;
    const isError = typeof result === "string" ? false : result.isError;
    deps.log?.(`${tool.name}: ${isError ? "reported an error" : "ok"}`);
    return toolResult(id, text, isError);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    deps.log?.(`${tool.name}: threw: ${message}`);
    return toolResult(id, `${tool.name} failed: ${message}`, true);
  }
}
