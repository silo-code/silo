import { describe, expect, it } from "vitest";
import {
  isRenderUiCall,
  isRenderUiHelpCall,
  renderUiSource,
  RENDER_UI_SERVER_NAME,
  RENDER_UI_SYSTEM_PROMPT_POINTER,
} from "./render-ui-call";

describe("isRenderUiCall", () => {
  // Every spelling below was seen on the wire; the separator is what varies.
  it.each([
    ["claude", "mcp__silo__render_ui"],
    ["codex", "mcp.silo.render_ui"],
    ["copilot", "silo-render_ui"],
    ["opencode", "silo_render_ui"],
    ["unnamespaced", "render_ui"],
  ])("matches the %s namespacing", (_vendor, title) => {
    expect(isRenderUiCall(title)).toBe(true);
  });

  // The help tool's palette must never render as a block.
  it.each([
    "mcp__silo__render_ui_help",
    "silo-render_ui_help",
    "silo_render_ui_help",
    "render_ui_help",
  ])("does not match the help tool: %s", (title) => {
    expect(isRenderUiCall(title)).toBe(false);
  });

  it("does not match another tool that merely mentions it", () => {
    expect(isRenderUiCall("render_ui_preview")).toBe(false);
    expect(isRenderUiCall("Shell")).toBe(false);
    expect(isRenderUiCall("my_render_uix")).toBe(false);
  });

  it("survives a missing or blank title", () => {
    expect(isRenderUiCall(undefined)).toBe(false);
    expect(isRenderUiCall("")).toBe(false);
  });

  // Cursor's real spelling, from the wire — the separator is ": ".
  it("matches cursor's colon-space namespacing", () => {
    expect(isRenderUiCall("silo: render_ui")).toBe(true);
    expect(isRenderUiCall("silo: render_ui_help")).toBe(false);
  });

  // A match is drawn as a Silo block *and* its tool row is suppressed, so a
  // foreign namespace must not match: that would let another MCP server draw
  // into Chat with the row that would explain it hidden. A missing match only
  // degrades to a legible tool row; a foreign match does not degrade at all.
  it.each([
    ["mcp__ prefixed", "mcp__chalk__render_ui"],
    ["dot separated", "mcp.other.render_ui"],
    ["hyphenated", "chalk-render_ui"],
    ["underscored", "other_render_ui"],
    ["colon-space", "chalk: render_ui"],
    ["silo only a substring of the segment", "mcp__silohub__render_ui"],
    ["silo only a suffix of the segment", "mcp__notsilo__render_ui"],
  ])("rejects a foreign namespace — %s", (_case, title) => {
    expect(isRenderUiCall(title)).toBe(false);
    expect(isRenderUiHelpCall(`${title}_help`)).toBe(false);
  });

  // The segment may sit anywhere in the namespace, not just last — vendors
  // order their qualifiers differently.
  it("accepts silo as any segment of the namespace", () => {
    expect(isRenderUiCall("mcp__silo__v1__render_ui")).toBe(true);
    expect(isRenderUiCall("Silo: render_ui")).toBe(true);
  });

  // The tool name still has to be separated from the namespace, or
  // `silorender_ui` from some other server would read as ours.
  it("requires a separator between the namespace and the tool name", () => {
    expect(isRenderUiCall("silorender_ui")).toBe(false);
  });
});

describe("RENDER_UI_SERVER_NAME", () => {
  // The host registers the MCP server under this same literal
  // (`SILO_MCP_SERVER_NAME`, pinned by its own test). This package depends on
  // `@silo-code/sdk` alone, so the host's constant is unreachable from here by
  // design — importing it would be a boundary violation. Both sides pin the
  // literal instead, and this is the extension's half of that agreement.
  it("is the name the host registers the MCP server under", () => {
    expect(RENDER_UI_SERVER_NAME).toBe("silo");
  });

  it("is the segment a namespaced title must carry", () => {
    expect(isRenderUiCall(`mcp__${RENDER_UI_SERVER_NAME}__render_ui`)).toBe(
      true,
    );
  });
});

describe("isRenderUiHelpCall", () => {
  it.each(["mcp__silo__render_ui_help", "silo-render_ui_help"])(
    "recognises %s",
    (title) => {
      expect(isRenderUiHelpCall(title)).toBe(true);
    },
  );

  it("does not treat the renderer as the help tool", () => {
    expect(isRenderUiHelpCall("silo-render_ui")).toBe(false);
  });
});

describe("renderUiSource", () => {
  it("pulls the source the agent passed", () => {
    expect(renderUiSource({ source: 'root = Heading("x")' })).toBe(
      'root = Heading("x")',
    );
  });

  // Cursor wraps the call: {providerIdentifier, toolName, args}. Seen live
  // 2026-12-09 — reading only the top level rendered nothing for it.
  it("pulls the source out of cursor's nested args", () => {
    expect(
      renderUiSource({
        providerIdentifier: "silo",
        toolName: "render_ui",
        args: { source: 'root = Heading("x")' },
      }),
    ).toBe('root = Heading("x")');
  });

  it("prefers a top-level source when both are present", () => {
    expect(renderUiSource({ source: "top", args: { source: "nested" } })).toBe(
      "top",
    );
  });

  // The palette the model just read talks about fences, so it sometimes
  // passes a whole fenced block. Rendering that draws a code block, not a
  // visual.
  it.each([
    ["a tagged fence", '```openui-lang\nroot = Text("a")\n```'],
    ["an untagged fence", '```\nroot = Text("a")\n```'],
  ])("unwraps source the model already fenced — %s", (_case, source) => {
    expect(renderUiSource({ source })).toBe('root = Text("a")');
  });

  it("leaves an unfenced source alone", () => {
    expect(renderUiSource({ source: 'root = Text("a")' })).toBe(
      'root = Text("a")',
    );
  });

  it("trims, so stray whitespace never decides whether a block renders", () => {
    expect(renderUiSource({ source: '  root = Text("a")\n ' })).toBe(
      'root = Text("a")',
    );
  });

  // The block renders from the opening frame, where rawInput may not have
  // arrived yet — and a blank block reads as a Silo bug, not a model mistake.
  it.each([
    ["no arguments yet", {}],
    ["an empty string", { source: "" }],
    ["whitespace only", { source: "   \n " }],
    ["a non-string", { source: 42 }],
    ["null rawInput", null],
    ["undefined rawInput", undefined],
    ["a primitive", 'root = Text("a")'],
  ])("returns undefined for %s", (_case, rawInput) => {
    expect(renderUiSource(rawInput)).toBeUndefined();
  });
});

describe("RENDER_UI_SYSTEM_PROMPT_POINTER", () => {
  const p = RENDER_UI_SYSTEM_PROMPT_POINTER;

  // It rides the system prompt, where every token is paid on every turn for
  // the life of the session. The ~4,000-token palette stays pulled on demand.
  it("is a pointer, not a primer", () => {
    expect(p.length).toBeLessThan(500);
    for (const component of ["Stack(", "Heading(", "Metric(", "root ="])
      expect(p).not.toContain(component);
  });

  it("names both tools, in the order they must be called", () => {
    expect(p.indexOf("render_ui_help")).toBeGreaterThan(-1);
    expect(p.indexOf("render_ui_help")).toBeLessThan(
      p.lastIndexOf("render_ui"),
    );
  });

  // Same trigger phrasings as the tool description: the model matches what the
  // user says far more readily than it judges when a visual would be better.
  it("enumerates the phrasings that should trigger it", () => {
    for (const phrase of [/visual/i, /summary/i, /chart/i, /breakdown/i])
      expect(p).toMatch(phrase);
  });

  it("names the fallbacks it displaces", () => {
    for (const rival of [/ASCII/i, /markdown table/i, /HTML or image file/i])
      expect(p).toMatch(rival);
  });
});
