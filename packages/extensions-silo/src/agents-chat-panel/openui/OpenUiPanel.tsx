/**
 * A rich block opened in its own center-dock tab (RFC 0067). The same
 * renderer and library as the inline block, given the whole tab. `source`
 * rides in the dock params so the tab survives a workspace close/reopen.
 */

import { useEffect, useMemo } from "react";
import { Renderer } from "@openuidev/react-lang";
import type { DockPanelProps, ExtensionContext } from "@silo-code/sdk";
import { useServiceState } from "@silo-code/sdk";
import { paletteVars } from "./chart-palette";
import {
  OpenUiHostContext,
  noopOpenUiHost,
  type OpenUiHost,
} from "./host-context";
import { loadImage } from "./image-source";
import { openUiLibrary } from "./library";
import type { OpenUiPanelParams } from "./panel-kind";
import { titleFromSource } from "./title";
import "./openui.css";

export function OpenUiPanel({
  api,
  params,
  ctx,
}: DockPanelProps<OpenUiPanelParams> & { ctx: ExtensionContext }) {
  const theme = useServiceState(ctx.theme);
  // A tab reopened after a restart has only the block's source, so its images
  // resolve against the workspace folder rather than a live session's cwd.
  const cwd =
    ctx.workspaces.getState().all.find((w) => w.id === params.workspaceId)
      ?.folder ?? "";
  const host = useMemo<OpenUiHost>(
    () => ({
      ...noopOpenUiHost,
      scheme: ctx.theme.resolve(theme.activeId).colorScheme,
      loadImage: (p) => loadImage(p, cwd, ctx.files),
    }),
    [ctx, cwd, theme.activeId],
  );
  useEffect(() => {
    api.setTitle(params.title ?? titleFromSource(params.source));
  }, [api, params.title, params.source]);
  return (
    <div
      className="acp-openui-panel"
      style={
        paletteVars(
          ctx.theme.resolve(theme.activeId).colorScheme,
        ) as React.CSSProperties
      }
    >
      <div className="acp-openui-panel__canvas">
        <OpenUiHostContext.Provider value={host}>
          <Renderer response={params.source} library={openUiLibrary} />
        </OpenUiHostContext.Provider>
      </div>
    </div>
  );
}

export default OpenUiPanel;
