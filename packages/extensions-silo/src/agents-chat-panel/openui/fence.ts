/**
 * Rich UI blocks in the transcript (RFC 0067, proof of concept).
 *
 * The agent has no channel for "render this" other than the markdown it
 * already writes, so a rich block is a **fenced code block with a known info
 * string**: ```` ```openui-lang ```` (the tag OpenUI's own inline-mode prompt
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

/**
 * The agent can only write OpenUI Lang it has been told about, and Silo
 * controls no system prompt — the agent is an external ACP process. The
 * component library's generated instructions therefore ride in the **first
 * prompt of a session** as a preamble to the user's text, and never again
 * for that session: once per session keeps the cost to one prompt rather
 * than every turn, and the agent's own context carries it from there.
 *
 * The transcript still shows only what the user typed — the primer is in the
 * wire block, not the message entry.
 */
export function primePromptText(input: {
  /** What the user typed (may be empty when only attachments are sent). */
  readonly text: string;
  /** The "Rich UI blocks" setting. */
  readonly enabled: boolean;
  /** Whether this session already received the primer. */
  readonly alreadyPrimed: boolean;
  /** The generated instructions — see `openUiPrimer`. */
  readonly primer: string;
}): { readonly text: string; readonly primed: boolean } {
  if (!input.enabled || input.alreadyPrimed) {
    return { text: input.text, primed: false };
  }
  const body = input.text.length > 0 ? `\n\n---\n\n${input.text}` : "";
  return { text: `${input.primer}${body}`, primed: true };
}
