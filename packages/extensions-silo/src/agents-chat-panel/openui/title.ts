/**
 * A tab title for a rich block (RFC 0067): the first `Heading("…")` in its
 * source, since that is what the agent chose to call it. Falls back to a
 * generic label when there is none. Pure and textual — no parse — so it is
 * cheap enough to run on the click that opens the tab.
 */

export const DEFAULT_OPENUI_TITLE = "Visual";

/** Longest title worth putting on a tab before it gets elided anyway. */
const MAX_TITLE = 60;

export function titleFromSource(source: string): string {
  const match = /^\s*\w+\s*=\s*Heading\(\s*"((?:[^"\\]|\\.)*)"/m.exec(source);
  if (!match) return DEFAULT_OPENUI_TITLE;
  const raw = match[1]!.replace(/\\(.)/g, "$1").trim();
  if (raw.length === 0) return DEFAULT_OPENUI_TITLE;
  return raw.length > MAX_TITLE ? `${raw.slice(0, MAX_TITLE - 1)}…` : raw;
}
