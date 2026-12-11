/**
 * The arithmetic behind `RangeField`'s two-handle slider (RFC 0067), kept
 * out of the component so it can be tested as plain functions.
 *
 * A band is `[low, high]` and that is what form state holds — two numbers,
 * not a formatted string, so the agent gets values it can compute with. The
 * label the user reads, and the answer that goes back under the field's
 * label, both come from `formatBand`.
 */

export interface Bounds {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export type Band = readonly [number, number];

const finite = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n);

/**
 * The agent's `min`/`max`/`step` as something a slider can use: inverted
 * bounds are swapped, an empty span is widened, and a missing or non-positive
 * step is 1.
 */
export function normalizeBounds(
  min?: unknown,
  max?: unknown,
  step?: unknown,
): Bounds {
  let lo = finite(min) ? min : 0;
  let hi = finite(max) ? max : lo + 100;
  if (hi < lo) [lo, hi] = [hi, lo];
  const s = finite(step) && step > 0 ? step : 1;
  if (hi === lo) hi = lo + s;
  return { min: lo, max: hi, step: s };
}

/** Decimal places a step needs, so a 0.25 step does not print 0.30000000000000004. */
export function decimalsOf(step: number): number {
  const text = String(step);
  const e = text.indexOf("e-");
  if (e >= 0) return Number(text.slice(e + 2));
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : text.length - dot - 1;
}

/** Clamped into the bounds and on the step grid counted from `min`. */
export function snap(value: number, b: Bounds): number {
  const clamped = Math.min(b.max, Math.max(b.min, value));
  const steps = Math.round((clamped - b.min) / b.step);
  const snapped = b.min + steps * b.step;
  return Number(Math.min(b.max, snapped).toFixed(decimalsOf(b.step)));
}

/**
 * The agent's pre-selected band, or the whole span when it gave none or
 * gave junk. A slider always shows *some* band, so the store must always hold
 * one — the form bug that motivated the interactive harness was fields that
 * displayed a default without storing it.
 */
export function normalizeBand(values: unknown, b: Bounds): Band {
  if (Array.isArray(values) && values.length === 2 && values.every(finite)) {
    const a = snap(values[0], b);
    const c = snap(values[1], b);
    return a <= c ? [a, c] : [c, a];
  }
  return [b.min, b.max];
}

/** The low handle moved; it stops at the high one rather than crossing it. */
export function moveLow(band: Band, next: number, b: Bounds): Band {
  return [Math.min(snap(next, b), band[1]), band[1]];
}

/** The high handle moved; it stops at the low one rather than crossing it. */
export function moveHigh(band: Band, next: number, b: Bounds): Band {
  return [band[0], Math.max(snap(next, b), band[0])];
}

/** Into `[min, max]`, either bound optional — the stepper's open-ended case. */
export function clampTo(value: number, min?: number, max?: number): number {
  let n = value;
  if (typeof min === "number") n = Math.max(n, min);
  if (typeof max === "number") n = Math.min(n, max);
  return n;
}

/** Where a value sits along the track, 0–100. */
export function percentOf(value: number, b: Bounds): number {
  const span = b.max - b.min;
  if (span <= 0) return 0;
  return Math.min(100, Math.max(0, ((value - b.min) / span) * 100));
}

export interface AmountFormat {
  readonly prefix?: string;
  readonly suffix?: string;
  readonly step?: number;
}

/** "$1,250" / "40 ms" — grouping and fraction digits from the step. */
export function formatAmount(
  n: number,
  f: AmountFormat = {},
  locale = "en-US",
): string {
  const digits = decimalsOf(f.step ?? 1);
  const text = n.toLocaleString(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
  return `${f.prefix ?? ""}${text}${f.suffix ?? ""}`;
}

/** "$1,000 – $2,500", the one string the label and the answer both use. */
export function formatBand(
  band: Band,
  f: AmountFormat = {},
  locale = "en-US",
): string {
  return `${formatAmount(band[0], f, locale)} – ${formatAmount(band[1], f, locale)}`;
}
