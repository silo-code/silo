/**
 * Rich UI blocks in the transcript (RFC 0067).
 *
 * **The fence is now the fallback, not the route.** An agent draws a block by
 * calling the `render_ui` MCP tool; nothing teaches it the fence form any
 * more. This is kept because a fence still *renders* — an agent that writes
 * one anyway (having read the palette and ignored its instruction, or carrying
 * the habit from another client) gets a block rather than a wall of syntax.
 *
 * A fenced block is a **code block with a known info string**: ```` ```openui-lang ```` (the tag OpenUI's own inline-mode prompt
 * teaches) or the shorter ```` ```openui ````. The transcript's code-block
 * renderer hands any fence with one of these tags to the OpenUI renderer
 * instead of a `<pre>`; everything else is unchanged.
 *
 * Pure — the tag test and the prompt-priming rule live here so they are
 * unit-tested apart from the markdown pipeline and the panel.
 */

/** Fence info strings that mean "this is OpenUI Lang, render it". */
export const OPENUI_FENCE_LANGUAGES: ReadonlySet<string> = new Set([
  "openui-lang",
  "openui",
]);

/** Whether a fence's (lowercased) info string names an OpenUI block. */
export function isOpenUiFence(language: string | undefined): boolean {
  return language !== undefined && OPENUI_FENCE_LANGUAGES.has(language);
}
