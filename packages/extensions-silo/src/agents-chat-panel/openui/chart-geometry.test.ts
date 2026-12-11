import { describe, expect, it } from "vitest";
import { areaPath, linePath, plot, VIEW_H, VIEW_W } from "./chart-geometry";

const series = (...values: number[]) => values.map((value) => ({ value }));

describe("plot", () => {
  it("spreads points evenly across the full width", () => {
    const pts = plot(series(1, 2, 3));
    expect(pts.map((p) => p.x)).toEqual([0, VIEW_W / 2, VIEW_W]);
  });

  it("puts the lowest value at the bottom and the highest at the top, inside the padding", () => {
    const pts = plot(series(10, 30, 20));
    expect(pts[1]!.y).toBeLessThan(pts[2]!.y);
    expect(pts[2]!.y).toBeLessThan(pts[0]!.y);
    expect(Math.min(...pts.map((p) => p.y))).toBeGreaterThan(0);
    expect(Math.max(...pts.map((p) => p.y))).toBeLessThan(VIEW_H);
  });

  it("draws a flat series down the middle instead of dividing by zero", () => {
    const pts = plot(series(5, 5, 5));
    expect(pts.every((p) => p.y === VIEW_H / 2)).toBe(true);
  });

  it("handles the degenerate inputs", () => {
    expect(plot([])).toEqual([]);
    expect(plot(series(7))[0]!.x).toBe(VIEW_W / 2);
  });
});

describe("linePath / areaPath", () => {
  it("starts with a move and continues with lines", () => {
    const d = linePath(series(1, 2, 3));
    expect(d.startsWith("M0 ")).toBe(true);
    expect(d.split("L")).toHaveLength(3);
  });

  it("closes the area along the baseline", () => {
    const d = areaPath(series(1, 5));
    expect(d.endsWith("Z")).toBe(true);
    expect(d).toContain(`L${VIEW_W} ${VIEW_H}`);
    expect(d).toContain(`L0 ${VIEW_H}`);
  });

  it("draws nothing for a series too short to be a line", () => {
    expect(linePath(series(1))).toBe("");
    expect(areaPath([])).toBe("");
  });
});
