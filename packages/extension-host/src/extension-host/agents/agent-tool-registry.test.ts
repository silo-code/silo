import { describe, expect, it } from "vitest";
import {
  agentToolByName,
  agentToolsFor,
  ECHO_TOOL,
  RENDER_UI_TOOL,
  RENDER_UI_HELP_TOOL,
} from "./agent-tool-registry";

describe("agentToolsFor (RFC 0070 R9)", () => {
  it("serves render_ui and the echo tool in a development build", () => {
    expect(agentToolsFor(true).map((t) => t.name)).toEqual([
      "render_ui",
      "render_ui_help",
      "silo_echo",
    ]);
  });

  // `render_ui` is why the phase-1 endpoint exists (RFC 0067), so unlike
  // `silo_echo` it is not dev-gated. This replaces the earlier
  // "serves nothing in a release build" invariant, which held only while the
  // registry had nothing real in it.
  it("serves render_ui in a release build", () => {
    expect(agentToolsFor(false).map((t) => t.name)).toEqual([
      "render_ui",
      "render_ui_help",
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
    expect(agentToolByName("silo_handoff", tools)).toBeUndefined();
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
  /** The text the transcript and the model both receive. */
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

  // The whole mechanism: tool output reaches the renderer only because the
  // transcript sends output containing a fence through TranscriptMarkdown
  // (`toolOutputIsMarkdown` is `text.includes("\`\`\`")`), which hands an
  // `openui-lang` fence to OpenUiBlock. Lose the fence and the block silently
  // renders as plain text.
  it("wraps the source in an openui-lang fence", () => {
    expect(text({ source: 'root = Heading("Build")' })).toBe(
      '```openui-lang\nroot = Heading("Build")\n```',
    );
  });

  it("emits a fence, which is what makes the transcript render it", () => {
    expect(text({ source: 'root = Text("hi")' })).toContain("```");
  });

  // The agent has been taught the *fence* form by the primer, so it will
  // sometimes paste a whole fenced block in. Nesting that inside another fence
  // renders a code block instead of a visual — puzzling and silent.
  it.each([
    ["a tagged fence", '```openui-lang\nroot = Text("hi")\n```'],
    ["an untagged fence", '```\nroot = Text("hi")\n```'],
  ])("unwraps source the model already fenced — %s", (_case, source) => {
    expect(text({ source })).toBe('```openui-lang\nroot = Text("hi")\n```');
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
    // Nothing half-rendered: no fence, so the transcript shows the sentence.
    expect(text(args)).not.toContain("```");
  });

  it("returns a bare string on success, so success is never isError", () => {
    expect(typeof RENDER_UI_TOOL.run({ source: 'root = Text("a")' })).toBe(
      "string",
    );
  });

  // Cursor cancels a tools/call at a hard 60s that progress notifications do
  // not reset, and the agent then calls again. This tool is a pipe; it has no
  // reason to await anything.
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

  // The host cannot parse OpenUI Lang — the parser and library are in
  // @silo-code/extensions-silo, which the host must not import. Garbage goes
  // through and OpenUiBlock explains it, which is the one place that can.
  it("passes opaque source through without validating it", () => {
    expect(text({ source: "not openui at all" })).toContain(
      "not openui at all",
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

  // It must send the agent to the tool, not to a fenced block — this text is
  // generated with the "tool" transport for exactly that reason.
  it("directs the agent to render_ui rather than to a fence", () => {
    expect(palette).toContain("render_ui");
    expect(palette).toContain("do not paste it");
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
