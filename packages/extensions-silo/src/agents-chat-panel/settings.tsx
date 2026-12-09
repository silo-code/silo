/**
 * The Chat panel's settings-page component. Split from `settings-store.ts` so
 * the pure store (and its unit tests) never has to load the real
 * `@silo-code/sdk` runtime — this file is the only place that does, via
 * `useServiceState`.
 *
 * Embedded in Settings → Agents → **Chat** by `core.agents-settings`, which
 * reaches it through this extension's published API (see `chat-panel-api.ts`).
 */

import { Section, SettingRow, Switch, useServiceState } from "@silo-code/sdk";
import { chatPanelSettingsService } from "./settings-store";

export {
  chatPanelSettingsService,
  initChatPanelSettings,
  clearChatPanelSettingsListeners,
  DEFAULT_CONFIRM_BEFORE_CLEAR,
  DEFAULT_RICH_UI_BLOCKS,
  type ChatPanelSettings,
} from "./settings-store";

export function ChatPanelSettingsPanel() {
  const settings = useServiceState(chatPanelSettingsService);
  return (
    <>
      <Section label="Clearing a session">
        <SettingRow
          label="Confirm before clearing a session"
          hint="Clear Session ends the conversation and permanently discards its transcript. Turn this off to skip the confirmation — the same thing the confirmation's “Don't ask again” box does."
        >
          <Switch
            checked={settings.confirmBeforeClear}
            onChange={(confirmBeforeClear) =>
              chatPanelSettingsService.set({ confirmBeforeClear })
            }
            aria-label="Confirm before clearing a session"
          />
        </SettingRow>
      </Section>
      <Section label="Rich UI blocks (experimental)">
        <SettingRow
          label="Let the agent draw charts, tables, and metrics"
          hint="Teaches the agent a palette of visual components at the start of each session (about 3,700 tokens, once per session). A reply can then include a visual block — metrics, tables, charts, checklists — rendered inline with an option to open it in its own tab. Takes effect on the next new session."
        >
          <Switch
            checked={settings.richUiBlocks}
            onChange={(richUiBlocks) =>
              chatPanelSettingsService.set({ richUiBlocks })
            }
            aria-label="Let the agent draw charts, tables, and metrics"
          />
        </SettingRow>
      </Section>
    </>
  );
}
