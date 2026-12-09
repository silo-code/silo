import { describe, expect, it } from "vitest";
import { openUiPrimer } from "./primer";
import { OPENUI_COMPONENTS, OPENUI_GROUPS } from "./library";

describe("openUiPrimer", () => {
  const primer = openUiPrimer();

  it("teaches the fence tag the transcript renders", () => {
    expect(primer).toContain("```openui-lang");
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
    // Measured 15,861 characters (~3,950 tokens) with 30 components, after
    // DateField and RangeField joined. Raise this deliberately when a
    // component earns its place, never to make the test pass.
    expect(primer.length).toBeLessThan(17000);
  });
});
