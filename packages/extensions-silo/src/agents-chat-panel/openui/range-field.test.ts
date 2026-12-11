import { describe, expect, it } from "vitest";
import {
  clampTo,
  decimalsOf,
  formatAmount,
  formatBand,
  moveHigh,
  moveLow,
  normalizeBand,
  normalizeBounds,
  percentOf,
  snap,
} from "./range-field";

describe("normalizeBounds", () => {
  it("fills in what the agent left out", () => {
    expect(normalizeBounds()).toEqual({ min: 0, max: 100, step: 1 });
    expect(normalizeBounds(10)).toEqual({ min: 10, max: 110, step: 1 });
    expect(normalizeBounds(0, 5000, 50)).toEqual({
      min: 0,
      max: 5000,
      step: 50,
    });
  });

  it("repairs inverted, empty, and nonsense bounds", () => {
    expect(normalizeBounds(100, 0)).toEqual({ min: 0, max: 100, step: 1 });
    expect(normalizeBounds(5, 5, 0.5)).toEqual({ min: 5, max: 5.5, step: 0.5 });
    expect(normalizeBounds(0, 10, -1)).toEqual({ min: 0, max: 10, step: 1 });
    expect(normalizeBounds("a", NaN, Infinity)).toEqual({
      min: 0,
      max: 100,
      step: 1,
    });
  });
});

describe("snap", () => {
  const b = { min: 0, max: 5000, step: 50 };

  it("clamps and lands on the step grid", () => {
    expect(snap(-20, b)).toBe(0);
    expect(snap(9000, b)).toBe(5000);
    expect(snap(1234, b)).toBe(1250);
    expect(snap(1224, b)).toBe(1200);
  });

  it("counts steps from min, not from zero", () => {
    expect(snap(13, { min: 10, max: 20, step: 5 })).toBe(15);
    expect(snap(12, { min: 10, max: 20, step: 5 })).toBe(10);
  });

  it("does not leak float noise through a fractional step", () => {
    expect(snap(0.3, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
    expect(snap(0.35, { min: 0, max: 1, step: 0.25 })).toBe(0.25);
    expect(decimalsOf(0.25)).toBe(2);
    expect(decimalsOf(1)).toBe(0);
    expect(decimalsOf(1e-7)).toBe(7);
  });
});

describe("normalizeBand", () => {
  const b = { min: 0, max: 5000, step: 50 };

  it("takes a pre-selected [low, high] and snaps it", () => {
    expect(normalizeBand([1000, 2512], b)).toEqual([1000, 2500]);
  });

  it("orders a backwards pair rather than drawing a negative band", () => {
    expect(normalizeBand([2500, 1000], b)).toEqual([1000, 2500]);
  });

  it("falls back to the whole span for nothing or junk", () => {
    expect(normalizeBand(undefined, b)).toEqual([0, 5000]);
    expect(normalizeBand([1000], b)).toEqual([0, 5000]);
    expect(normalizeBand(["a", 2], b)).toEqual([0, 5000]);
    expect(normalizeBand("1000-2500", b)).toEqual([0, 5000]);
  });
});

describe("moving a handle", () => {
  const b = { min: 0, max: 100, step: 1 };

  it("stops each handle at the other instead of crossing", () => {
    expect(moveLow([20, 60], 80, b)).toEqual([60, 60]);
    expect(moveHigh([20, 60], 5, b)).toEqual([20, 20]);
  });

  it("otherwise moves freely within the bounds", () => {
    expect(moveLow([20, 60], 35, b)).toEqual([35, 60]);
    expect(moveHigh([20, 60], 95, b)).toEqual([20, 95]);
    expect(moveLow([20, 60], -10, b)).toEqual([0, 60]);
    expect(moveHigh([20, 60], 500, b)).toEqual([20, 100]);
  });
});

describe("clampTo", () => {
  it("honours whichever bounds are given", () => {
    expect(clampTo(5, 0, 3)).toBe(3);
    expect(clampTo(-5, 0)).toBe(0);
    expect(clampTo(500, undefined, 100)).toBe(100);
    expect(clampTo(7)).toBe(7);
  });
});

describe("percentOf", () => {
  it("places a value along the track", () => {
    const b = { min: 1000, max: 2000, step: 1 };
    expect(percentOf(1000, b)).toBe(0);
    expect(percentOf(1500, b)).toBe(50);
    expect(percentOf(2000, b)).toBe(100);
    expect(percentOf(9999, b)).toBe(100);
  });
});

describe("formatting", () => {
  it("groups digits and wears the agent's prefix and suffix", () => {
    expect(formatAmount(1250, { prefix: "$" })).toBe("$1,250");
    expect(formatAmount(40, { suffix: " ms" })).toBe("40 ms");
    expect(formatAmount(0.25, { step: 0.25 })).toBe("0.25");
    expect(formatAmount(2, { step: 0.25 })).toBe("2");
  });

  it("writes a band as one string with an en dash", () => {
    expect(formatBand([1000, 2500], { prefix: "$" })).toBe("$1,000 – $2,500");
    expect(formatBand([0, 5000])).toBe("0 – 5,000");
  });
});
