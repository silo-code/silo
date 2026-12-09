import { describe, expect, it } from "vitest";
import {
  isRenderUiCall,
  isRenderUiHelpCall,
  renderUiSource,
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

  // Documented gap, pinned so it is a decision rather than a surprise.
  it("does not match cursor's generic title", () => {
    expect(isRenderUiCall("MCP: tool")).toBe(false);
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
