/**
 * `silo.agents-chat-panel` — the **Chat panel** (RFC 0038 / 0039): a
 * center-dock transcript for one ACP Chat session, opened by starting a Chat
 * Agent Profile (the + menu's agent-profile section, the "New Agent"
 * watermark action, or `core.newAgent`).
 *
 * It was the bundled `core.acp-chat` until RFC 0039 moved it to
 * `examples/extensions/acp-chat` (`silo.acp-chat`) so it could be iterated
 * without shipping a Silo release; Session 8 of the Agent Sessions sprint
 * relocated it again, into this bundled `silo.*` package, for the same
 * release-free iteration with a faster Vite-HMR inner loop. The panel drives
 * `ctx.agents.sessions` — and gets its chrome strip — entirely through the
 * public SDK, with nothing from `@silo-code/extension-host/internal`.
 *
 * It declares `chatProfileHost: true` (so a Chat Agent Profile opens here).
 * `ctx.agents.sessions.connect()` needs the `"agents"` permission; as a
 * trusted built-in this extension is exempt from declaring it.
 */

// First import on purpose: it sets the flag that suppresses OpenUI's
// auto-mounting devtools widget before `@openuidev/react-lang` can evaluate.
// See the module for the contract and why this placement is structural.
import "./openui/devtools-off";
import { lazy, Suspense } from "react";
import type {
  DockPanelProps,
  Extension,
  ExtensionContext,
} from "@silo-code/sdk";
import { AcpChatPanel, type AcpChatPanelParams } from "./AcpChatPanel";
import { OPENUI_PANEL_KIND, type OpenUiPanelParams } from "./openui/panel-kind";
import { DEMO_SOURCE, DEMO_TITLE } from "./openui/demo-source";
import type { ChatPanelExtensionAPI } from "./chat-panel-api";
import {
  ChatPanelSettingsPanel,
  clearChatPanelSettingsListeners,
  initChatPanelSettings,
} from "./settings";
import "./acp-chat.css";

function activate(ctx: ExtensionContext): ChatPanelExtensionAPI {
  // The Clear Session confirmation preference (RFC 0048). Global, not
  // per-workspace — "ask me before throwing a conversation away" is a
  // behavior preference, not a property of a project.
  ctx.subscriptions.push(initChatPanelSettings(ctx.storage.global));

  ctx.subscriptions.push(
    ctx.registerDockPanelKind({
      id: "agents-chat-panel",
      component: (props: DockPanelProps<AcpChatPanelParams>) => (
        <AcpChatPanel {...props} ctx={ctx} />
      ),
      // Host-drawn chrome (RFC 0039): the dock frame draws the cwd breadcrumb
      // strip and the panel fills it via `api.setBreadcrumb`. No chrome
      // component is imported here.
      toolbar: { breadcrumb: true },
      // Recorded (RFC 0041): each open Chat panel becomes a DockPanelRecord on
      // its workspace, so it reopens on restart rather than surviving only as
      // dock-layout geometry. `{ sessionId, profileId, cwd }` rides in that
      // record's `state` (RFC 0042) — see `AcpChatPanel`'s restore flow.
      persistence: "recorded",
      // Claims the Chat half of the Agent Profile list: picking a Chat profile
      // from a dock's + menu, or running its `core.newAgent.<id>` command,
      // opens this panel with that profile's id. A declaration, not a
      // privilege — the same one the bundled panel used to make.
      chatProfileHost: true,
      // No generic entry point (`addMenuItem`, a `silo.agentsChatPanel.new`
      // command, a toolbar "+"): a Chat session starts from a *profile* — the
      // agent-profile section of the + menu, the "New Agent" watermark action,
      // or `core.newAgent` — never a profile-less picker.
    }),
  );

  // A rich block opened in its own tab (RFC 0067). Lazy for the same reason
  // the inline block is: the OpenUI runtime loads only when a block is shown.
  ctx.subscriptions.push(
    ctx.registerDockPanelKind<OpenUiPanelParams>({
      id: OPENUI_PANEL_KIND,
      component: (props: DockPanelProps<OpenUiPanelParams>) => (
        <Suspense fallback={null}>
          <OpenUiPanel {...props} ctx={ctx} />
        </Suspense>
      ),
    }),
  );

  // A way to see the component library without spending an agent turn on it
  // (RFC 0067) — the fastest loop for judging a change to the components
  // themselves, and the answer to "what can a block actually draw?".
  ctx.subscriptions.push(
    ctx.registerCommand({
      id: "silo.agentsChatPanel.openRichUiDemo",
      label: "Rich UI Blocks Demo",
      run: () =>
        ctx.layout.openPanel(
          OPENUI_PANEL_KIND,
          { source: DEMO_SOURCE, title: DEMO_TITLE },
          { singleton: true },
        ),
    }),
    // Silo has no command palette, so a command needs a surface to be
    // reachable at all. View is where the other "open a panel" entries live
    // (`core.openOutput` and friends), and this is one of those.
    ctx.registerMenuItem({
      id: "silo.agentsChatPanel.menu.openRichUiDemo",
      menu: "view",
      command: "silo.agentsChatPanel.openRichUiDemo",
      group: "2_panels",
      order: 20,
    }),
  );

  return { SettingsPanel: ChatPanelSettingsPanel };
}

const OpenUiPanel = lazy(() => import("./openui/OpenUiPanel"));

export const extension: Extension<ChatPanelExtensionAPI> = {
  id: "silo.agents-chat-panel",
  manifest: {
    name: "Agents Chat Panel",
    description:
      "The chat panel for talking with an agent — streaming responses, tool calls, and permission requests, all in one transcript.",
  },
  activate,
  deactivate() {
    clearChatPanelSettingsListeners();
  },
};
