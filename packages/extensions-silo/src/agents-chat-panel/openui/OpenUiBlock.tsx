/**
 * One rendered OpenUI block in the transcript (RFC 0067, proof of concept).
 *
 * Takes the fence's literal text — possibly still streaming — and hands it to
 * OpenUI's `Renderer`, which re-parses on every change and renders the
 * structure it has so far. A gutter down the right edge, matching the code
 * block's, offers "Open in tab" and a source toggle; parse errors show under
 * the block rather than replacing it, since a partially valid block usually
 * still renders.
 */

import { useCallback, useState } from "react";
import { Renderer } from "@openuidev/react-lang";
import type { ActionEvent, OpenUIError } from "@openuidev/lang-core";
import { ArrowSquareOut, Code } from "@phosphor-icons/react";
import { IconButton, Tooltip } from "@silo-code/sdk";
import { openUiLibrary } from "./library";
import { paletteVars } from "./chart-palette";
import { useOpenUiHost } from "./host-context";
import { titleFromSource } from "./title";
import "./openui.css";

/** The message a `@ToAssistant` action carries, however the runtime phrased it. */
export function assistantMessageFromAction(event: {
  readonly type: string;
  readonly params: Record<string, unknown>;
  readonly humanFriendlyMessage: string;
}): string | undefined {
  if (event.type !== "continue_conversation") return undefined;
  const fromParams = event.params["context"] ?? event.params["message"];
  const text =
    typeof fromParams === "string" && fromParams.length > 0
      ? fromParams
      : event.humanFriendlyMessage;
  return text.trim().length > 0 ? text : undefined;
}

export function OpenUiBlock({ source }: { source: string }) {
  const host = useOpenUiHost();
  const [errors, setErrors] = useState<readonly OpenUIError[]>([]);
  const [showSource, setShowSource] = useState(false);

  const onAction = useCallback(
    (event: ActionEvent) => {
      const message = assistantMessageFromAction(event);
      if (!message) return;
      // `formName` is the discriminator: only a submit inside a `Form`
      // carries one. A plain Button stages its message in the composer so
      // the user can edit it; a form already asked them to press "Do X".
      if (event.formName) host.submitForm(message);
      else host.toAssistant(message);
    },
    [host],
  );

  // One line per distinct problem. The parser reports per offending node, so
  // the same mistake repeated across three statements arrived as three
  // identical lines and read like three separate failures.
  const messages = [...new Set(errors.map((e) => e.message))];

  const sourceLabel = showSource ? "Hide source" : "Show source";
  return (
    <div
      className="acp-openui"
      data-errors={messages.length > 0 ? "" : undefined}
      // The validated chart palette, as custom properties, scoped to this
      // block. Set here rather than in the stylesheet so one module owns the
      // colors and the light/dark choice (RFC 0067).
      style={paletteVars(host.scheme) as React.CSSProperties}
    >
      <div className="acp-openui__body">
        {/* Source stands in for the visual rather than under it — the toggle
            is "look at this block another way", not "add more below". */}
        {showSource ? (
          <pre className="acp-openui__source">{source}</pre>
        ) : (
          <div className="acp-openui__canvas">
            <Renderer
              response={source}
              library={openUiLibrary}
              onAction={onAction}
              onError={setErrors}
            />
          </div>
        )}
        {messages.length > 0 ? (
          <ul className="acp-openui__errors">
            {messages.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="acp-openui__actions">
        <Tooltip content="Open in tab">
          <IconButton
            size="sm"
            variant="toolbar"
            aria-label="Open in tab"
            onClick={() => host.openInTab(source, titleFromSource(source))}
          >
            <ArrowSquareOut size="1em" aria-hidden="true" />
          </IconButton>
        </Tooltip>
        <Tooltip content={sourceLabel}>
          <IconButton
            size="sm"
            variant="toolbar"
            aria-label={sourceLabel}
            aria-pressed={showSource}
            onClick={() => setShowSource((on) => !on)}
          >
            <Code size="1em" aria-hidden="true" />
          </IconButton>
        </Tooltip>
      </div>
    </div>
  );
}

export default OpenUiBlock;
