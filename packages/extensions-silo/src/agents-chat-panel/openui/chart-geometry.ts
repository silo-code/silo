/**
 * SVG path geometry for the rich block's LineChart (RFC 0067).
 *
 * Hand-rolled rather than pulled from d3: two paths over a normalized
 * `0 0 100 40` viewBox is a dozen lines of arithmetic, and the alternative
 * (`d3-scale` + `d3-shape`, which is what OpenUI's own prebuilt library
 * uses) is a real dependency on the Chat panel's bundle for one chart.
 * Revisit if the library grows charts that actually need scales and axes.
 *
 * Pure, so the arithmetic is unit-tested without rendering anything.
 */

/** One point in an ordered series. The x position is its index. */
export interface Point {
  readonly value: number;
}

/** The viewBox the paths are drawn against. */
export const VIEW_W = 100;
export const VIEW_H = 40;
/** Breathing room so a peak or a trough is not clipped by the stroke. */
const PAD = 2;

/**
 * Map a series onto the viewBox. A flat series (every value equal) would
 * divide by zero, so it is drawn down the middle instead of at the top.
 */
export function plot(points: readonly Point[]): { x: number; y: number }[] {
  const n = points.length;
  if (n === 0) return [];
  const values = points.map((p) => p.value);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min;
  const usable = VIEW_H - PAD * 2;
  return points.map((p, i) => ({
    x: n === 1 ? VIEW_W / 2 : (i / (n - 1)) * VIEW_W,
    y:
      span === 0
        ? VIEW_H / 2
        : VIEW_H - PAD - ((p.value - min) / span) * usable,
  }));
}

function round(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

/** The trend line itself. Empty string for a series too short to draw. */
export function linePath(points: readonly Point[]): string {
  const pts = plot(points);
  if (pts.length < 2) return "";
  return pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${round(p.x)} ${round(p.y)}`)
    .join(" ");
}

/** The soft fill under the line — the same path, closed along the baseline. */
export function areaPath(points: readonly Point[]): string {
  const pts = plot(points);
  if (pts.length < 2) return "";
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  return `${linePath(points)} L${round(last.x)} ${VIEW_H} L${round(first.x)} ${VIEW_H} Z`;
}

/**
 * A sparkline inside a stat tile: the same shape as {@link linePath} against
 * the shorter `0 0 100 24` box a metric card gives it. Its own function
 * rather than a parameter on `plot` because the two differ only in height,
 * and threading a viewBox through every caller to save six lines would be
 * the worse trade.
 */
export function sparkPath(points: readonly Point[]): string {
  if (points.length < 2) return "";
  const values = points.map((p) => p.value);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min;
  const h = 24;
  const pad = 3;
  return points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * VIEW_W;
      const y =
        span === 0 ? h / 2 : h - pad - ((p.value - min) / span) * (h - pad * 2);
      return `${i === 0 ? "M" : "L"}${round(x)} ${round(y)}`;
    })
    .join(" ");
}
