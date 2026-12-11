/**
 * The chart palette for rich blocks (RFC 0067).
 *
 * **Why a block ships its own colors at all.** Silo's theming contract has no
 * data-visualization ramp. The design tokens an extension may consume are UI
 * chrome — one accent, four status hues, and a set of surfaces — and they are
 * measurably wrong for charts: in Core Dark `--silo-color-accent` is `#a0a0a0`,
 * OKLCH chroma **0**, so every bar drawn with it is literally gray; and
 * `--silo-color-ok` against `--silo-color-warn` separates by ΔE 0.8 under
 * deuteranopia (11.7 unsimulated), so two series painted with them are the
 * same color to a reader. Status tokens are also reserved meaning — a series
 * must never impersonate "this is an error".
 *
 * So the series colors come from a documented, validated palette instead, the
 * way VS Code ships `charts.*` theme colors separately from its chrome. Chart
 * **chrome** — axis text, gridlines, surfaces, borders — stays on `--silo-*`
 * tokens, so a block still sits in the user's theme.
 *
 * **Provenance.** Values are the `dataviz` skill's documented default palette,
 * re-validated against Silo's own surfaces rather than the skill's:
 *
 * ```
 * node scripts/validate_palette.js \
 *   "#2a78d6,#eb6834,#1baf7a,#eda100,#e87ba4,#008300,#4a3aa7,#e34948" \
 *   --mode light --surface "#ffffff"
 * node scripts/validate_palette.js \
 *   "#3987e5,#d95926,#199e70,#c98500,#d55181,#008300,#9085e9,#e66767" \
 *   --mode dark --surface "#0f1115"
 * ```
 *
 * `scripts/validate_palette.js` ships **with the `dataviz` skill**, not with
 * this repo — the path above is relative to that skill's own directory, so
 * load the skill to get the script rather than looking for it here.
 *
 * Both pass all checks. Light carries one WARN — three slots sit under 3:1 on
 * white — which obliges the relief rule: every chart here ships direct value
 * labels, so no value is reachable by color alone. Re-run both commands if a
 * slot is ever edited; do not eyeball a replacement.
 *
 * The order is fixed and assigned in sequence, never cycled: it is the
 * CVD-safety mechanism. A ninth series folds into "Other" rather than minting
 * a hue.
 *
 * Longer term this belongs in the SDK as `--silo-chart-*` tokens so a theme
 * author can restyle charts — see the RFC's open questions.
 */

export type ColorScheme = "dark" | "light";

/** Categorical slots 1..8, in their fixed order. */
const CATEGORICAL: Record<ColorScheme, readonly string[]> = {
  light: [
    "#2a78d6", // blue
    "#eb6834", // orange
    "#1baf7a", // aqua
    "#eda100", // yellow
    "#e87ba4", // magenta
    "#008300", // green
    "#4a3aa7", // violet
    "#e34948", // red
  ],
  dark: [
    "#3987e5",
    "#d95926",
    "#199e70",
    "#c98500",
    "#d55181",
    "#008300",
    "#9085e9",
    "#e66767",
  ],
};

/**
 * The sequential ramp — one hue, light to dark — for magnitude. Used for the
 * track-and-fill pair so a bar's unfilled remainder is a lighter step of the
 * same hue rather than a gray, which is what makes a meter read as one object.
 * Anchors flip by mode: more-is-darker on light, more-is-lighter on dark.
 */
const SEQUENTIAL: Record<
  ColorScheme,
  { readonly fill: string; readonly track: string }
> = {
  light: { fill: "#2a78d6", track: "#cde2fb" },
  dark: { fill: "#3987e5", track: "#184f95" },
};

/** How many series the palette seats before the caller must fold to "Other". */
export const MAX_SERIES = CATEGORICAL.light.length;

/**
 * The palette as CSS custom properties, to set on a block's root element.
 * Components then reference `var(--acp-series-1)` and never a literal, so
 * there is one place a color is chosen and one place to re-validate.
 */
export function paletteVars(scheme: ColorScheme): Record<string, string> {
  const vars: Record<string, string> = {};
  CATEGORICAL[scheme].forEach((hex, i) => {
    vars[`--acp-series-${i + 1}`] = hex;
  });
  vars["--acp-seq-fill"] = SEQUENTIAL[scheme].fill;
  vars["--acp-seq-track"] = SEQUENTIAL[scheme].track;
  return vars;
}

/**
 * The CSS variable naming series `index`, wrapping is deliberately absent:
 * past the eighth slot the caller has already been told to fold the tail into
 * "Other", so an out-of-range index is a bug and falls back to slot 1 rather
 * than silently minting a duplicate-looking hue.
 */
export function seriesVar(index: number): string {
  const slot = index >= 0 && index < MAX_SERIES ? index + 1 : 1;
  return `var(--acp-series-${slot})`;
}
