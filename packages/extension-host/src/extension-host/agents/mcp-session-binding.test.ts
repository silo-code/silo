import { describe, expect, it } from "vitest";
import {
  buildMcpServers,
  SILO_MCP_SERVER_NAME,
  type McpServerEntry,
} from "./mcp-session-binding";

describe("buildMcpServers (RFC 0070 R4, R7)", () => {
  const binding = { url: "http://127.0.0.1:51234/mcp", token: "tok-abc" };

  it("builds one http entry carrying the token as a bearer header", () => {
    // The `headers` array is the channel the probe confirmed an HTTP entry
    // honours; a query parameter would end up in whatever the agent logs about
    // its own server config.
    expect(buildMcpServers(binding)).toEqual([
      {
        type: "http",
        name: SILO_MCP_SERVER_NAME,
        url: "http://127.0.0.1:51234/mcp",
        headers: [{ name: "Authorization", value: "Bearer tok-abc" }],
      },
    ]);
  });

  it("always sets `type`, because an entry without it is silently dropped", () => {
    // Copilot drops an entry with no `type` discriminator: `session/new`
    // succeeds, no server is spawned, nothing errors, and the agent answers as
    // though the tool does not exist.
    const [entry] = buildMcpServers(binding);
    expect(entry.type).toBe("http");
  });

  // R7's fail-safe, and the reason it is a function rather than three inline
  // literals: every way this feature can be unavailable arrives here as null.
  it.each([
    ["the endpoint never bound", null],
    ["the caller has no binding yet", undefined],
  ])("sends no servers at all when %s", (_why, value) => {
    expect(buildMcpServers(value as null | undefined)).toEqual([]);
  });

  it("keeps the server name short, since agents namespace tools by it", () => {
    // Tools arrive as `mcp__silo__<tool>` / `mcp.silo.<tool>` / `silo-<tool>`
    // depending on the agent, and that name is user-visible in a transcript.
    expect(SILO_MCP_SERVER_NAME).toBe("silo");
  });

  it("types a stdio entry so the discriminator cannot be omitted", () => {
    // Phase 1 never builds one. This exists so the Copilot trap above is
    // unrepresentable if a stdio arm is ever added: dropping `type` here is a
    // compile error, not a silent runtime no-op.
    const stdio: McpServerEntry = {
      type: "stdio",
      name: SILO_MCP_SERVER_NAME,
      command: "node",
      args: ["server.mjs"],
      env: [{ name: "SILO_TOKEN", value: "tok-abc" }],
    };
    expect(stdio).toHaveProperty("type", "stdio");
  });
});
