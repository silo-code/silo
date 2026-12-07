/**
 * The chat transcript's right-click menu. Pure builder so enablement is
 * unit-tested; the panel supplies clipboard / open / select-all actions.
 *
 * When the click lands on a detected URL or file path, Open / Copy link
 * sit above Copy / Select All — the same order as the terminal (ADR 0027).
 */

import type { MenuEntry } from "@silo-code/sdk";
import type { ChatLinkKind } from "./link-match";
import { linkMenuLabels } from "./link-policy";

export interface ChatSelectionMenuInput {
  readonly selection: string;
  readonly link?: { readonly kind: ChatLinkKind; readonly text: string };
  readonly cmdKey: string;
  readonly onCopy: () => void;
  readonly onSelectAll: () => void;
  readonly onOpenLink?: () => void;
  readonly onCopyLink?: () => void;
  /** **Clear Session** — the session reset (RFC 0048). Omitted while there is
   *  no session to reset, which hides the row rather than offering a no-op. */
  readonly onClear?: () => void;
  /** Accelerator label for the **Clear Session** row — `clearShortcutLabel()`.
   *  Passed in rather than composed from {@link cmdKey}, which carries no
   *  modifier separator and so can't spell a shifted binding on Windows. */
  readonly clearAccelerator?: string;
}

export function buildChatSelectionMenu(
  input: ChatSelectionMenuInput,
): MenuEntry[] {
  const generic: MenuEntry[] = [
    {
      label: "Copy",
      accelerator: `${input.cmdKey}C`,
      disabled: input.selection.length === 0,
      run: input.onCopy,
    },
    {
      label: "Select All",
      accelerator: `${input.cmdKey}A`,
      run: input.onSelectAll,
    },
    ...(input.onClear
      ? ([
          { type: "separator" },
          {
            // Destructive, and separated from the read-only actions above for
            // it: this ends the session and throws the transcript away. Named
            // for the *session*, not the view — "Clear" next to "Copy" and
            // "Select All" reads as a third thing done to the text on screen.
            label: "Clear Session",
            accelerator: input.clearAccelerator,
            run: input.onClear,
          },
        ] satisfies MenuEntry[])
      : []),
  ];
  if (!input.link || !input.onOpenLink || !input.onCopyLink) return generic;
  const labels = linkMenuLabels(input.link.kind);
  return [
    { label: labels.open, run: input.onOpenLink },
    { label: labels.copy, run: input.onCopyLink },
    // Extension rows for the "link" surface land here — same placement as the
    // terminal's link menu (RFC 0068). The host fills the placeholder in and
    // removes it, along with any separator it would strand, when nothing is
    // registered; this builder stays pure and never reads the registry.
    { type: "contributions" },
    { type: "separator" },
    ...generic,
  ];
}
