/**
 * Part-to-whole arithmetic for `StackedBar` (RFC 0067).
 *
 * Two jobs the renderer should not be doing inline: turning raw values into
 * percentages that actually sum to 100, and holding the series to the
 * palette's eight slots. Past eight, the tail folds into one "Other" segment
 * rather than minting a ninth hue — a generated hue is indistinguishable from
 * an existing one under color-vision deficiency, which is the whole reason
 * the slot order is fixed.
 *
 * Pure, so the rounding is unit-tested.
 */

import { MAX_SERIES } from "./chart-palette";

export interface Slice {
  readonly label: string;
  readonly value: number;
  /** Width as a percentage of the whole, unrounded. */
  readonly percent: number;
  /** The percentage as shown, e.g. `"38%"` — or `"<1%"` for a sliver. */
  readonly percentLabel: string;
}

/** The label a folded tail is given. */
export const OTHER_LABEL = "Other";

function label(percent: number): string {
  if (percent <= 0) return "0%";
  if (percent < 1) return "<1%";
  return `${Math.round(percent)}%`;
}

/**
 * Shares of the whole, largest first, capped at the palette's slot count.
 * Negative and non-finite values are dropped: a stacked bar cannot show them,
 * and silently rendering a negative width would be worse than omitting it.
 */
export function shareOf(
  data: readonly { label: string; value: number }[],
  maxSlices: number = MAX_SERIES,
): Slice[] {
  const clean = data.filter((d) => Number.isFinite(d.value) && d.value > 0);
  const total = clean.reduce((sum, d) => sum + d.value, 0);
  if (total <= 0) return [];

  const sorted = [...clean].sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, Math.max(1, maxSlices - 1));
  const tail = sorted.slice(Math.max(1, maxSlices - 1));

  const kept =
    sorted.length <= maxSlices
      ? sorted
      : [
          ...head,
          {
            label: OTHER_LABEL,
            value: tail.reduce((sum, d) => sum + d.value, 0),
          },
        ];

  return kept.map((d) => {
    const percent = (d.value / total) * 100;
    return {
      label: d.label,
      value: d.value,
      percent,
      percentLabel: label(percent),
    };
  });
}
