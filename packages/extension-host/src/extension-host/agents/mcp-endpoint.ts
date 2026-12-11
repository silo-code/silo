/**
 * The webview half of the agent MCP endpoint (RFC 0070 phase 1, ADR 0061).
 *
 * Rust owns the socket, the per-connection token and the `Accept` header
 * (`commands/agent_mcp.rs`); this owns the protocol and the tools. Frames
 * arrive as `agent-mcp://request` events and are answered on
 * `agent-mcp://reply` with the host's correlation id — the same round-trip
 * shape as the Control API (ADR 0012's pattern), but living in the extension
 * host rather than in `apps/desktop`, because a Silo tool's whole purpose is
 * reaching agent-session state.
 *
 * ## Why the bridge starts lazily
 *
 * Nothing attaches at app startup: the first {@link bindAgentMcp} does it. The
 * endpoint is only interesting once a Chat session exists, and a session is
 * what binds — so lazy attachment keeps this out of the app's composition root
 * with no ordering to get wrong. The cost is that Rust's own bind line, emitted
 * before any listener exists, is not seen here; it goes to stderr, and the URL
 * a reader actually wants is logged from {@link bindAgentMcp} instead.
 */

import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { appVersion } from "../../services/tauri-app";
import { agentsChannel } from "./agents-channel";
import { agentTools } from "./agent-tool-registry";
import type { AgentMcpCaller } from "./agent-tool-registry";
import { handleMcpFrame } from "./mcp-protocol";
import type { McpRequestFrame } from "./mcp-protocol";
import type { AgentMcpBinding } from "./mcp-session-binding";

interface RequestEvent {
  readonly id: number;
  readonly connectionId: string;
  readonly frame: McpRequestFrame;
}

/**
 * Live connections, as resolved by Rust from a request's token.
 *
 * The value is a **provider, not a snapshot**, for the same reason the
 * `mcpServers` entry is: a connection is registered before its ACP session id
 * exists (the token has to be in the request that mints that id), and a
 * `session/load` can replace it afterwards. Reading the facts per frame means a
 * tool always sees the session the caller actually has now.
 *
 * Membership is still the load-bearing part: a frame whose connection is not in
 * here is served no tools. That is not redundant with the token — a token is
 * revoked on dispose, but a frame may already be in Rust's hands when it is, so
 * this is what makes that frame harmless rather than racy.
 */
const connections = new Map<string, () => AgentMcpCaller>();

let bridge: Promise<void> | null = null;
let version: Promise<string> | null = null;

/**
 * Record the Chat session behind one connection id. Call this **before**
 * handing the binding to the agent, and dispose it on teardown.
 */
export function registerAgentMcpConnection(
  connectionId: string,
  caller: () => AgentMcpCaller,
): { dispose: () => void } {
  connections.set(connectionId, caller);
  return {
    dispose: () => {
      connections.delete(connectionId);
    },
  };
}

/**
 * Mint a binding for one agent connection: the endpoint URL and the token that
 * admits this connection and no other.
 *
 * **Resolves `null` rather than throwing on any failure** — the endpoint never
 * bound, the command is unavailable, the invoke rejected. That is the fail-safe
 * the phase rests on: the caller passes the result straight to
 * `buildMcpServers`, which turns `null` into `[]`, and the session is created
 * exactly as it was before this feature existed. An endpoint problem must not
 * reach the user as a failed `session/new`, which is how Silo reports that an
 * agent needs signing in.
 */
export async function bindAgentMcp(
  connectionId: string,
): Promise<AgentMcpBinding | null> {
  try {
    await startBridge();
    const binding = await invoke<AgentMcpBinding>("agent_mcp_bind", {
      connectionId,
    });
    agentsChannel.debug(
      `agent MCP endpoint bound for ${connectionId} at ${binding.url}`,
    );
    return binding;
  } catch (error) {
    // Not an error-level line: a build with no endpoint is a working build.
    agentsChannel.info(
      `agent MCP endpoint unavailable (${String(error)}); this session gets no Silo tools`,
    );
    return null;
  }
}

/** Revoke every token for a connection. Idempotent; safe during teardown. */
export async function releaseAgentMcp(connectionId: string): Promise<void> {
  connections.delete(connectionId);
  try {
    await invoke("agent_mcp_release", { connectionId });
  } catch {
    // The process is going away, or the command does not exist. Either way the
    // token dies with the process.
  }
}

async function startBridge(): Promise<void> {
  // A *failed* attach must not be cached: caching the rejected promise would
  // turn one transient failure into a permanently toolless app, with every
  // later bind failing for a reason that no longer applies.
  bridge ??= attach().catch((error) => {
    bridge = null;
    throw error;
  });
  return bridge;
}

async function attach(): Promise<void> {
  await listen<{ level?: string; message?: string }>(
    "agent-mcp://log",
    (event) => {
      const message = event.payload?.message ?? "";
      if (!message) return;
      if (event.payload?.level === "error") {
        agentsChannel.error(`agent MCP endpoint: ${message}`);
      } else {
        agentsChannel.debug(`agent MCP endpoint: ${message}`);
      }
    },
  );
  await listen<RequestEvent>("agent-mcp://request", (event) => {
    void answer(event.payload);
  });
}

/**
 * Answer one frame. Never throws and never leaves a frame unanswered: Rust is
 * blocking an HTTP request on the reply, and an agent that is left waiting
 * retries the call.
 */
async function answer(request: RequestEvent): Promise<void> {
  const { id, connectionId, frame } = request;
  try {
    // A frame for a connection whose session is gone is served no tools, so it
    // answers "no such tool" rather than running anything against stale state.
    const caller = connections.get(connectionId)?.();
    const result = await handleMcpFrame(frame, {
      tools: caller ? agentTools() : [],
      serverVersion: await hostVersion(),
      ...(caller ? { caller } : {}),
      log: (message) => agentsChannel.debug(`[${connectionId}] ${message}`),
    });
    await emit("agent-mcp://reply", { id, frame: result });
  } catch (error) {
    agentsChannel.error(`agent MCP frame failed: ${String(error)}`);
    await emit("agent-mcp://reply", {
      id,
      frame: {
        jsonrpc: "2.0",
        id: frame?.id ?? null,
        error: { code: -32603, message: "Silo could not handle the request" },
      },
    }).catch(() => {});
  }
}

async function hostVersion(): Promise<string> {
  version ??= appVersion().catch(() => "unknown");
  return version;
}

/** Test seam: forget the lazily attached bridge and every live connection. */
export function resetAgentMcpEndpointForTests(): void {
  connections.clear();
  bridge = null;
  version = null;
}
