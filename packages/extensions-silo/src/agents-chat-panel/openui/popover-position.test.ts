import { describe, expect, it } from "vitest";
import { popoverPosition } from "./popover-position";

const viewport = { width: 800, height: 600 };
const pop = { width: 240, height: 260 };

describe("popoverPosition", () => {
  it("hangs below the anchor, left-aligned, by default", () => {
    const anchor = { top: 100, left: 50, bottom: 132, right: 250 };
    expect(popoverPosition(anchor, pop, viewport)).toEqual({
      top: 136,
      left: 50,
    });
  });

  it("flips above when the bottom would leave the viewport", () => {
    const anchor = { top: 450, left: 50, bottom: 482, right: 250 };
    expect(popoverPosition(anchor, pop, viewport)).toEqual({
      top: 186,
      left: 50,
    });
  });

  it("stays below when there is no room above either", () => {
    const small = { width: 800, height: 300 };
    const anchor = { top: 100, left: 50, bottom: 132, right: 250 };
    expect(popoverPosition(anchor, pop, small)).toEqual({ top: 136, left: 50 });
  });

  it("nudges left so the right edge stays on screen", () => {
    const anchor = { top: 100, left: 700, bottom: 132, right: 790 };
    expect(popoverPosition(anchor, pop, viewport)).toEqual({
      top: 136,
      left: 552,
    });
  });

  it("never pushes past the left padding on a viewport narrower than itself", () => {
    const anchor = { top: 100, left: 100, bottom: 132, right: 190 };
    expect(popoverPosition(anchor, pop, { width: 200, height: 600 }).left).toBe(
      8,
    );
  });
});
