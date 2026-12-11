import { describe, expect, it } from "vitest";
import { OTHER_LABEL, shareOf } from "./chart-share";

describe("shareOf", () => {
  it("returns percentages of the whole, largest first", () => {
    const out = shareOf([
      { label: "b", value: 25 },
      { label: "a", value: 75 },
    ]);
    expect(out.map((s) => s.label)).toEqual(["a", "b"]);
    expect(out.map((s) => s.percentLabel)).toEqual(["75%", "25%"]);
    expect(out.reduce((n, s) => n + s.percent, 0)).toBeCloseTo(100);
  });

  it("folds a long tail into one Other slice rather than minting a ninth hue", () => {
    const data = Array.from({ length: 12 }, (_, i) => ({
      label: `s${i}`,
      value: 12 - i,
    }));
    const out = shareOf(data);
    expect(out).toHaveLength(8);
    expect(out[7]!.label).toBe(OTHER_LABEL);
    // The tail keeps its weight: nothing is dropped, only merged.
    expect(out.reduce((n, s) => n + s.value, 0)).toBe(
      data.reduce((n, d) => n + d.value, 0),
    );
  });

  it("labels a sliver rather than rounding it away to 0%", () => {
    const out = shareOf([
      { label: "big", value: 1000 },
      { label: "sliver", value: 3 },
    ]);
    expect(out[1]!.percentLabel).toBe("<1%");
  });

  it("drops values a stacked bar cannot show, and gives up on an empty whole", () => {
    const out = shareOf([
      { label: "ok", value: 10 },
      { label: "neg", value: -5 },
      { label: "nan", value: Number.NaN },
    ]);
    expect(out.map((s) => s.label)).toEqual(["ok"]);
    expect(shareOf([])).toEqual([]);
    expect(shareOf([{ label: "z", value: 0 }])).toEqual([]);
  });
});
