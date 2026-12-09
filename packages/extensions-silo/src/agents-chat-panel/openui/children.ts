/**
 * Normalizing a `children` argument (RFC 0067).
 *
 * Every container in the library takes a list, and the most common thing an
 * agent gets wrong is dropping the brackets when there is exactly one child —
 * `Section("Images", grid)` rather than `Section("Images", [grid])`. With a
 * strict `any[]` schema the parser rejects that with `type-mismatch` and the
 * whole subtree vanishes, which is what happened to a real card grid: three
 * identical `field "/children" expects array but got component "CardGrid"`
 * errors and no content.
 *
 * It is not worth failing a block over a pair of brackets. The schema accepts
 * either shape and this wraps a lone child, so the forgiving case renders and
 * the signature still leads with `any[]` to teach the habit.
 */

/** A `children` prop as a list, whatever shape it arrived in. */
export function childrenOf(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  // `null`/`undefined` is an empty container, not a child.
  if (value === null || value === undefined) return [];
  return [value];
}
