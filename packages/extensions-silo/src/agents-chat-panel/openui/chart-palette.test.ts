import { describe, expect, it } from "vitest";
import { MAX_SERIES, paletteVars, seriesVar } from "./chart-palette";

describe("paletteVars", () => {
  it("names one variable per slot, plus the sequential pair", () => {
    const vars = paletteVars("dark");
    expect(Object.keys(vars)).toHaveLength(MAX_SERIES + 2);
    expect(vars["--acp-series-1"]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(vars["--acp-seq-fill"]).toBeTruthy();
    expect(vars["--acp-seq-track"]).toBeTruthy();
  });

  it("gives the two modes different steps, not the same palette", () => {
    expect(paletteVars("light")["--acp-series-1"]).not.toBe(
      paletteVars("dark")["--acp-series-1"],
    );
  });

  it("never repeats a hue inside one mode", () => {
    for (const mode of ["light", "dark"] as const) {
      const hues = Object.entries(paletteVars(mode))
        .filter(([k]) => k.startsWith("--acp-series-"))
        .map(([, v]) => v);
      expect(new Set(hues).size).toBe(hues.length);
    }
  });
});

describe("seriesVar", () => {
  it("maps a zero-based index onto its slot", () => {
    expect(seriesVar(0)).toBe("var(--acp-series-1)");
    expect(seriesVar(MAX_SERIES - 1)).toBe(`var(--acp-series-${MAX_SERIES})`);
  });

  it("falls back to slot 1 rather than cycling past the last slot", () => {
    expect(seriesVar(MAX_SERIES)).toBe("var(--acp-series-1)");
    expect(seriesVar(-1)).toBe("var(--acp-series-1)");
  });
});
