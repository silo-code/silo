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

  it("frames visuals as optional rather than the whole reply", () => {
    // OpenUI's default intro says the ENTIRE response must be openui-lang —
    // wrong for a coding agent, and the preamble replaces it.
    expect(primer).not.toContain("ENTIRE response");
    expect(primer).toContain("Most replies need no block at all");
    expect(primer).toContain("never put code you are proposing");
  });

  it("stays a one-time cost rather than a document", () => {
    // Measured 15,861 characters (~3,950 tokens) with 30 components, after
    // DateField and RangeField joined. Raise this deliberately when a
    // component earns its place, never to make the test pass.
    expect(primer.length).toBeLessThan(17000);
  });
});
