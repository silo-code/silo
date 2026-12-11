import { describe, expect, it } from "vitest";
import {
  agentToolByName,
  agentToolsFor,
  ECHO_TOOL,
  RENDER_UI_TOOL,
  RENDER_UI_HELP_TOOL,
} from "./agent-tool-registry";

describe("agentToolsFor (RFC 0070 R9)", () => {
  it("serves render_ui, handoff and the echo tool in a development build", () => {
    expect(agentToolsFor(true).map((t) => t.name)).toEqual([
      "render_ui",
      "render_ui_help",
      "silo_handoff",
      "silo_echo",
    ]);
  });

  // `render_ui` is why the phase-1 endpoint exists (RFC 0067), so unlike
  // `silo_echo` it is not dev-gated. This replaces the earlier
  // "serves nothing in a release build" invariant, which held only while the
  // registry had nothing real in it.
  it("serves render_ui and handoff in a release build", () => {
    expect(agentToolsFor(false).map((t) => t.name)).toEqual([
      "render_ui",
      "render_ui_help",
      "silo_handoff",
    ]);
  });

  // A junk tool is not free: an MCP tool arrives behind Claude's ToolSearch,
  // so it competes for discovery with the user's own MCP servers. A tool that
  // does nothing therefore stays out of release builds.
  it("keeps the echo tool out of a release build", () => {
    expect(agentToolsFor(false)).not.toContain(ECHO_TOOL);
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

  it("finds render_ui, which a release build also serves", () => {
    expect(agentToolByName("render_ui", tools)).toBe(RENDER_UI_TOOL);
    expect(agentToolByName("render_ui", agentToolsFor(false))).toBe(
      RENDER_UI_TOOL,
    );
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

describe("RENDER_UI_TOOL (RFC 0067)", () => {
  /** The text the model receives. */
  function text(args: Record<string, unknown>): string {
    const r = RENDER_UI_TOOL.run(args);
    return typeof r === "string" ? r : r.text;
  }

  it("declares an object schema with a required source argument", () => {
    expect(RENDER_UI_TOOL.inputSchema).toMatchObject({
      type: "object",
      required: ["source"],
    });
  });

  // The panel draws the block from this call's INPUT, so the result is an
  // acknowledgement. Returning the source fenced made the model read its own
  // block back, and rendered nothing anyway — a correct call was observed
  // sitting at status "pending" with null content while the agent said the
  // summary was already above.
  it("acknowledges rather than echoing the source back", () => {
    const out = text({ source: 'root = Heading("Build")' });
    expect(out).not.toContain("Heading");
    expect(out).not.toContain("```");
    expect(out).toMatch(/Rendered/);
  });

  it("counts statements, so the model can tell its call landed", () => {
    expect(text({ source: 'root = Stack([a])\na = Text("x")' })).toContain(
      "2 statements",
    );
    expect(text({ source: 'root = Text("x")' })).toContain("1 statement");
  });

  // The description is a TRIGGER, not a manual. It enumerates what the user
  // will say, because a model scanning for relevance matches phrasings more
  // readily than it judges when "a visual communicates better than prose".
  it("enumerates the phrasings a user actually uses", () => {
    for (const phrase of [
      /visual summary/i,
      /dashboard/i,
      /chart/i,
      /show me/i,
    ])
      expect(RENDER_UI_TOOL.description).toMatch(phrase);
  });

  it("names the fallbacks it replaces", () => {
    for (const rival of [/ASCII/i, /markdown table/i, /HTML or image file/i])
      expect(RENDER_UI_TOOL.description).toMatch(rival);
  });

  it("points at the palette instead of repeating it", () => {
    expect(RENDER_UI_TOOL.description).toMatch(/render_ui_help/);
  });

  // An earlier version ran to 991 characters of usage instruction and did not
  // fire unprompted. Everything about *how* to use the tool lives in
  // `render_ui_help`'s body, which an agent reads before its first render, so
  // repeating it here only dilutes the trigger.
  it("stays short enough to read as a trigger", () => {
    expect(RENDER_UI_TOOL.description.length).toBeLessThan(600);
  });

  // The host assertion and the full ranking moved to the palette, where they
  // are read once by an agent that has already decided to draw.
  it("leaves the host assertion to the palette", () => {
    expect(RENDER_UI_HELP_TOOL.description).toMatch(/running inside Silo/i);
    expect(RENDER_UI_HELP_TOOL.run({}) as string).toMatch(
      /running inside Silo/i,
    );
  });

  it("tells the model not to restate the block in prose", () => {
    expect(text({ source: 'root = Text("x")' })).toMatch(/not repeat/i);
  });

  // The model is not a schema validator, and a failure must come back as a
  // readable result rather than an exception — a thrown error reads to the
  // agent as a broken channel and gets retried.
  it.each([
    ["a missing argument", {}],
    ["a non-string argument", { source: 42 }],
    ["a null argument", { source: null }],
    ["an empty string", { source: "" }],
    ["whitespace only", { source: "   \n  " }],
  ])("reports an error rather than throwing on %s", (_case, args) => {
    const result = RENDER_UI_TOOL.run(args);
    expect(result).toMatchObject({ isError: true });
    expect(text(args)).toMatch(/source/);
  });

  it("returns a bare string on success, so success is never isError", () => {
    expect(typeof RENDER_UI_TOOL.run({ source: 'root = Text("a")' })).toBe(
      "string",
    );
  });

  // Cursor cancels a tools/call at a hard 60s that progress notifications do
  // not reset, and the agent then calls again. This tool does no work.
  it("returns synchronously", () => {
    expect(
      RENDER_UI_TOOL.run({ source: 'root = Text("a")' }),
    ).not.toBeInstanceOf(Promise);
  });

  // RFC 0070 §5: a Silo tool is governed by the agent's own permission model;
  // Silo adds no prompt. Pinned so it cannot drift back.
  it("declares no consent step of its own", () => {
    expect(RENDER_UI_TOOL).not.toHaveProperty("gate");
    expect(RENDER_UI_TOOL).not.toHaveProperty("permissionTitle");
  });

  it("accepts opaque source without validating it", () => {
    // The host cannot parse OpenUI Lang — the parser and library are in
    // @silo-code/extensions-silo, which the host must not import. Garbage is
    // accepted here and explained by OpenUiBlock, the one place that can.
    expect(typeof RENDER_UI_TOOL.run({ source: "not openui at all" })).toBe(
      "string",
    );
  });
});

describe("RENDER_UI_HELP_TOOL (RFC 0067)", () => {
  const palette = RENDER_UI_HELP_TOOL.run({}) as string;

  it("takes no arguments, so there is nothing for a model to get wrong", () => {
    expect(RENDER_UI_HELP_TOOL.inputSchema).toMatchObject({
      type: "object",
      properties: {},
    });
    expect(RENDER_UI_HELP_TOOL.inputSchema).not.toHaveProperty("required");
  });

  it("returns the palette regardless of what it is handed", () => {
    // The model is not a schema validator; a no-arg tool still gets arguments.
    expect(RENDER_UI_HELP_TOOL.run({ junk: 1 })).toBe(palette);
  });

  // The point of the tool: the vocabulary is pulled once by an agent that has
  // decided it wants a visual, not pushed into every session or every turn.
  it("carries the component palette, not a pointer to it", () => {
    for (const component of ["Heading", "Metric", "Table", "BarChart", "Form"])
      expect(palette).toContain(component);
    expect(palette.length).toBeGreaterThan(5000);
  });

  // It must send the agent to the tool, not to a fenced block — and it must
  // not also teach the fence form, which is what OpenUI's `inlineMode` flag
  // used to append here. Two contradictory instructions in the one document
  // an agent about to draw is guaranteed to read is worse than either alone.
  it("directs the agent to render_ui rather than to a fence", () => {
    expect(palette).toContain("render_ui");
    expect(palette).toMatch(/do not paste it/i);
    expect(palette).not.toContain("```openui-lang");
    expect(palette).not.toContain("## Inline Mode");
    expect(palette).not.toMatch(/triple-backtick/i);
  });

  // Same reason as the tool descriptions: an agent that doubts the host
  // reaches for a fallback it believes is safer.
  it("asserts the host, so the agent does not hedge", () => {
    expect(palette).toMatch(/running inside Silo/i);
    expect(palette).toMatch(/ASCII/i);
  });

  it("returns synchronously and is never an error", () => {
    const r = RENDER_UI_HELP_TOOL.run({});
    expect(r).not.toBeInstanceOf(Promise);
    expect(typeof r).toBe("string");
  });

  // render_ui cannot validate source, so its only lever on a wrong call is to
  // name the tool that explains the syntax.
  it("is named by render_ui, in both its description and its failure", () => {
    expect(RENDER_UI_TOOL.description).toContain("render_ui_help");
    const failure = RENDER_UI_TOOL.run({});
    expect(failure).toMatchObject({ isError: true });
    expect((failure as { text: string }).text).toContain("render_ui_help");
  });
});
