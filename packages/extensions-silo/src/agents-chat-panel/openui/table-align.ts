/**
 * Column alignment for a rich block's table (RFC 0067).
 *
 * Numbers belong on the right, in tabular figures — it is the single thing
 * that most separates a table you can scan from a table you have to read.
 * The agent is not asked to declare this: it is read off the cells, so a
 * table is aligned correctly whether or not the model thought about it.
 *
 * Pure, and unit-tested apart from the renderer.
 */

export type ColumnAlign = "left" | "right";

/** Cells that carry no value and so vote for neither alignment. */
const BLANK = /^(|—|–|-|n\/a|na|null|none)$/i;

/**
 * A single quantity: an optional sign and currency mark, digits with
 * thousands separators or a decimal, and an optional unit from a closed set.
 * Deliberately strict — `"2-3 h"` (a range) and `"1 major"` (prose) are not
 * quantities, and right-aligning them would be worse than leaving them.
 */
const QUANTITY =
  /^[-+]?[$€£]?\d[\d,]*(\.\d+)?\s?(%|[KMB]|ms|s|m|h|d|kb|mb|gb|x)?$/i;

function isQuantity(cell: string): boolean {
  return QUANTITY.test(cell.trim());
}

function isBlank(cell: string): boolean {
  return BLANK.test(cell.trim());
}

/**
 * One alignment per column. A column goes right when it has at least one
 * value and every value in it is a quantity; blanks are skipped rather than
 * counted against it, so one `"—"` placeholder does not un-align a column of
 * dollar figures.
 */
export function columnAlignments(
  columns: readonly string[],
  rows: readonly (readonly string[])[],
): ColumnAlign[] {
  return columns.map((_, i) => {
    let seen = 0;
    for (const row of rows) {
      const cell = row[i];
      if (cell === undefined || isBlank(cell)) continue;
      if (!isQuantity(cell)) return "left";
      seen += 1;
    }
    return seen > 0 ? "right" : "left";
  });
}
