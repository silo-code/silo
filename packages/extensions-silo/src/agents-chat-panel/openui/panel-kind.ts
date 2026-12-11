/**
 * The "open in tab" dock panel's id and params (RFC 0067) — split from the
 * component so `index.tsx` and the Chat panel can name it without importing
 * the OpenUI runtime, which stays behind a lazy import.
 */

export const OPENUI_PANEL_KIND = "agents-chat-panel.openui";

export interface OpenUiPanelParams {
  /** The block's OpenUI Lang source, verbatim. */
  readonly source: string;
  readonly title?: string;
  /** Which workspace's folder a Card's `image` path resolves against. */
  readonly workspaceId?: string;
}
