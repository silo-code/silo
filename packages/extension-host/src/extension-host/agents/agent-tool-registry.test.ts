import { describe, expect, it } from "vitest";
import {
  agentToolByName,
  agentToolsFor,
  ECHO_TOOL,
} from "./agent-tool-registry";

describe("agentToolsFor (RFC 0070 R9)", () => {
  it("serves the echo tool in a development build", () => {
    expect(agentToolsFor(true).map((t) => t.name)).toEqual(["silo_echo"]);
  });

  // A junk tool is not free in a release build: an MCP tool arrives behind
  // Claude's ToolSearch, so it competes for discovery with the user's own MCP
  // servers, and a gated one would prompt for something that does nothing.
  it("serves nothing in a release build", () => {
    expect(agentToolsFor(false)).toEqual([]);
  });

  it("ships exactly one tool, so phase 1 cannot grow a surface", () => {
    expect(agentToolsFor(true)).toHaveLength(1);
  });
});

describe("agentToolByName", () => {
  const tools = agentToolsFor(true);

  it("finds a tool by the name the agent called", () => {
    expect(agentToolByName("silo_echo", tools)).toBe(ECHO_TOOL);
  });

  it("returns undefined for a name it does not serve", () => {
    // The model invents names; this must not throw.
    expect(agentToolByName("silo_handoff", tools)).toBeUndefined();
    expect(agentToolByName("", tools)).toBeUndefined();
  });
});

describe("ECHO_TOOL", () => {
  it("is gated, so phase 1 exercises the permission path", () => {
    expect(ECHO_TOOL.gate).toBe("ask");
  });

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

  it("names the text in its permission prompt, so the user sees what it is", () => {
    // A legible prompt is why RFC 0070 splits tools by risk: "Silo wants to
    // echo "x"" means something, "Silo wants to run a tool" does not.
    expect(ECHO_TOOL.permissionTitle({ text: "ZARQUON" })).toContain("ZARQUON");
  });

  it("still produces a prompt when the arguments are unusable", () => {
    expect(ECHO_TOOL.permissionTitle({})).toBeTruthy();
    expect(ECHO_TOOL.permissionTitle({ text: 42 })).toBeTruthy();
  });

  it("returns synchronously, since a slow tool is retried by the agent", () => {
    // Cursor cancels a tools/call at a hard 60s that progress notifications do
    // not reset, and the agent then calls again.
    expect(ECHO_TOOL.run({ text: "x" })).not.toBeInstanceOf(Promise);
  });
});
