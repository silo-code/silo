/**
 * The `mcpServers` entry Silo sends an agent, and the one place its shape is
 * decided (RFC 0070 phase 1).
 *
 * Silo hands its agents tools through the `mcpServers` parameter on ACP
 * `session/new` / `session/load` / `session/resume`. All three used to hardcode
 * `[]`. This module builds what they send instead — and it exists as its own
 * module, rather than as three inline literals, because every mistake available
 * here is **silent**: the agent reports no such tool, nothing errors, and
 * nothing is logged.
 *
 * Two of those mistakes are encoded in the types rather than left to memory:
 *
 * - **A stdio entry cannot omit `type: "stdio"`.** Copilot silently drops an
 *   entry without the discriminator — `session/new` succeeds, the server is
 *   never spawned, and the agent answers as though the tool does not exist.
 *   Phase 1 only ever sends the `http` arm, so the `stdio` arm is here purely
 *   so that trap is unrepresentable if one is ever added.
 * - **No binding means no servers.** {@link buildMcpServers} takes
 *   `null` and returns `[]`, so "the endpoint isn't listening" and "this agent
 *   isn't verified" both land on exactly today's behaviour instead of on a
 *   half-built entry.
 */

/** One `name`/`value` pair in an entry's `headers` array. */
export interface McpHeader {
  readonly name: string;
  readonly value: string;
}

/** One `name`/`value` pair in a stdio entry's `env` array. */
export interface McpEnv {
  readonly name: string;
  readonly value: string;
}

/**
 * One entry in ACP's `mcpServers` array.
 *
 * A discriminated union on `type`, and **required** on both arms. The protocol
 * tolerates a missing discriminator on some agents and silently ignores the
 * entry on others, which is the worst of both worlds; making it mandatory here
 * means the failure cannot be reintroduced by writing an object literal.
 */
export type McpServerEntry =
  | {
      readonly type: "http";
      readonly name: string;
      readonly url: string;
      readonly headers: readonly McpHeader[];
    }
  | {
      readonly type: "stdio";
      readonly name: string;
      readonly command: string;
      readonly args: readonly string[];
      readonly env: readonly McpEnv[];
    };

/**
 * What Rust's `agent_mcp_bind` hands back for one agent connection: where the
 * endpoint is, and the token that admits this connection and no other.
 */
export interface AgentMcpBinding {
  readonly url: string;
  readonly token: string;
}

/**
 * The server name the agent sees. Tools arrive namespaced by it — Claude shows
 * `mcp__silo__<tool>`, Codex `mcp.silo.<tool>`, Copilot `silo-<tool>` — so it
 * is user-visible prose in a transcript, and short matters.
 */
export const SILO_MCP_SERVER_NAME = "silo";

/**
 * Build the `mcpServers` value for one call.
 *
 * `null` → `[]`. That is the fail-safe the whole phase rests on: a bind
 * failure, an unverified agent, or a disposed connection all arrive here as
 * `null`, and the resulting session is byte-identical to one created before
 * this feature existed. An endpoint problem must never reach the user as a
 * failed `session/new`, which is how Silo reports that an agent needs signing
 * in.
 */
export function buildMcpServers(
  binding: AgentMcpBinding | null | undefined,
): McpServerEntry[] {
  if (!binding) return [];
  return [
    {
      type: "http",
      name: SILO_MCP_SERVER_NAME,
      url: binding.url,
      // The token goes in `headers` because that is the channel the probe
      // confirmed an HTTP entry honours. It is never a URL query parameter:
      // the agent may log its own server config.
      headers: [{ name: "Authorization", value: `Bearer ${binding.token}` }],
    },
  ];
}
