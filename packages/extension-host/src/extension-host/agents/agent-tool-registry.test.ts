import { describe, expect, it } from "vitest";
import {
  agentToolByName,
  agentToolsFor,
  ECHO_TOOL,
} from "./agent-tool-registry";

describe("agentToolsFor (RFC 0070 R9)", () => {
  it("serves the handoff tool and the echo tool in a development build", () => {
    expect(agentToolsFor(true).map((t) => t.name)).toEqual([
      "silo_handoff",
      "silo_echo",
    ]);
  });

  // A junk tool is not free in a release build: an MCP tool arrives behind
  // Claude's ToolSearch, so it competes for discovery with the user's own MCP
  // servers, for a tool that does nothing. `silo_handoff` is a real feature and
  // does ship.
  it("serves only the handoff tool in a release build", () => {
    expect(agentToolsFor(false).map((t) => t.name)).toEqual(["silo_handoff"]);
  });
});

describe("agentToolByName", () => {
  const tools = agentToolsFor(true);

  it("finds a tool by the name the agent called", () => {
    expect(agentToolByName("silo_echo", tools)).toBe(ECHO_TOOL);
  });

  it("returns undefined for a name it does not serve", () => {
    // The model invents names; this must not throw.
    expect(agentToolByName("silo_spawn_thread", tools)).toBeUndefined();
    expect(agentToolByName("", tools)).toBeUndefined();
  });
});

describe("ECHO_TOOL", () => {
  it("declares an object schema with a required text argument", () => {
    expect(ECHO_TOOL.inputSchema).toMatchObject({
      type: "object",
      required: ["text"],
    });
  });

  it("echoes the text back", () => {
    expect(ECHO_TOOL.run({ text: "ZARQUON" })).toBe("silo_echo: ZARQUON");
  });

  // The model is not a schema validator. Every tool has to survive arguments
  // that do not match its own `inputSchema`.
  it.each([
    ["a missing argument", {}],
    ["a non-string argument", { text: 42 }],
    ["a null argument", { text: null }],
  ])("explains itself rather than throwing on %s", (_case, args) => {
    const result = ECHO_TOOL.run(args);
    expect(typeof result).toBe("string");
    expect(result).toMatch(/text/);
  });

  // RFC 0070 §5 called a per-call host gate mandatory; a real run showed a
  // synchronous tools/call cannot wait for a human (Cursor cancels at a hard
  // 60s). Consent for a tool that does something has to be granted outside the
  // call, which is phase 2's problem — so a tool declares no gate at all, and
  // this pins that rather than leaving it to drift back.
  it("declares no consent step of its own", () => {
    expect(ECHO_TOOL).not.toHaveProperty("gate");
    expect(ECHO_TOOL).not.toHaveProperty("permissionTitle");
  });

  it("returns synchronously, since a slow tool is retried by the agent", () => {
    // Cursor cancels a tools/call at a hard 60s that progress notifications do
    // not reset, and the agent then calls again.
    expect(ECHO_TOOL.run({ text: "x" })).not.toBeInstanceOf(Promise);
  });
});
