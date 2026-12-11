/**
 * What a rendered OpenUI block can ask of the panel around it (RFC 0067).
 *
 * The block renders deep inside `react-markdown`, which has no `ctx` and no
 * composer; the panel provides these two capabilities through context so
 * the block stays a presenter. Defaults are no-ops so a block rendered
 * outside the Chat panel (the "open in tab" dock panel) is still safe.
 */

import { createContext, useContext } from "react";
import type { ColorScheme } from "./chart-palette";

export interface OpenUiHost {
  /**
   * The active theme's light/dark scheme, which picks the chart palette's
   * steps (RFC 0067). Carried here rather than read per block: the block
   * renders deep inside `react-markdown`, which has no `ctx`.
   */
  readonly scheme: ColorScheme;
  /** Open the block's source in its own center-dock tab. */
  readonly openInTab: (source: string, title?: string) => void;
  /**
   * A `@ToAssistant("...")` action: the block wants to say something to the
   * agent. The POC puts the message in the composer rather than sending it,
   * so the user sees — and can edit — what a button is about to say.
   */
  readonly toAssistant: (message: string) => void;
  /**
   * A `data:` URI for an image inside the session's working directory, or
   * `null` for anything refused — see `image-source.ts` for the rules. The
   * panel supplies this because the block renders without `ctx`.
   */
  readonly loadImage: (relativePath: string) => Promise<string | null>;
  /**
   * A form inside the block was submitted. Unlike `toAssistant`, this **sends
   * immediately** rather than staging the text in the composer: the user
   * already pressed a button that said what it would do, and routing eight
   * answers through a composer they would have to re-read and re-send turns
   * a decision into a chore. The transcript still shows the exact text, the
   * way an agent question does (RFC 0062).
   */
  readonly submitForm: (message: string) => void;
}

export const noopOpenUiHost: OpenUiHost = {
  scheme: "dark",
  openInTab: () => {},
  toAssistant: () => {},
  loadImage: async () => null,
  submitForm: () => {},
};

export const OpenUiHostContext = createContext<OpenUiHost>(noopOpenUiHost);

export function useOpenUiHost(): OpenUiHost {
  return useContext(OpenUiHostContext);
}
