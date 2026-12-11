import { describe, expect, it } from "vitest";
import { openUiPrimer } from "./primer";
import { OPENUI_COMPONENTS, OPENUI_GROUPS } from "./library";

describe("openUiPrimer", () => {
  const primer = openUiPrimer();

  // The palette is the one document an agent about to draw is guaranteed to
  // read, and the tool route needs it to say exactly one thing. OpenUI's
  // `inlineMode` flag appends an "## Inline Mode" section that teaches the
  // fence form — directly contradicting the preamble two paragraphs up — so
  // the flag is off and the fence instructions must stay absent.
  it("never teaches the fence form, which would contradict the preamble", () => {
    expect(primer).not.toContain("```openui-lang");
    expect(primer).not.toContain("## Inline Mode");
    expect(primer).not.toMatch(/triple-backtick/i);
    expect(primer).not.toMatch(/output ONLY the changed/i);
  });

  it("lists a signature for every component in the library", () => {
    for (const c of OPENUI_COMPONENTS) {
      expect(primer).toMatch(new RegExp(`^${c.name}\\(`, "m"));
    }
  });

  it("carries the grouped palette, so the agent picks a shape per question", () => {
    for (const group of OPENUI_GROUPS) {
      expect(primer).toContain(group.name);
    }
    expect(primer).toContain("a ranking is a BarChart");
  });

  // The palette now only ever ships with the tool preamble: it is read by an
  // agent that has already decided to draw, via `render_ui_help`.
  it("sends the agent to render_ui rather than to a fenced block", () => {
    const p = openUiPrimer();
    expect(p).toContain("render_ui");
    expect(p).toMatch(/do not paste it/i);
  });

  it("stays a one-time cost rather than a document", () => {
    // Measured 15,122 characters (~3,780 tokens) with 30 components, after
    // dropping OpenUI's `inlineMode` section. Raise this deliberately when a
    // component earns its place, never to make the test pass.
    expect(primer.length).toBeLessThan(15500);
  });
});
