// Must stay the first import: it sets a flag that OpenUI's auto-mounting
// devtools widget reads at import time. See the module for why.
import "./openui-devtools-off";
import ReactDOM from "react-dom/client";
import App from "./App";
import {
  hydrate,
  persistImmediately,
  flushEditorBackups,
  userConfigDir,
  initStorageRoot,
  getExtensionManager,
  initUserKeybindings,
  setExtensionsReady,
  initGlobalErrorCapture,
  initAgentCloseGuard,
  initLoginShell,
  beginStartupStatus,
  markStartupHydrated,
  markStartupExtensionsReady,
} from "@silo-code/extension-host";
import { activateBuiltins } from "./builtins";
import { initCliOpenHandler } from "./cli";
import { initControlHandler } from "./control";

// Install global error/rejection capture before anything else runs so boot
// errors and extension errors are routed to the silo:errors Output channel.
initGlobalErrorCapture();

// Confirm before a close/quit cancels a running chat agent (see the note near
// `flushBackgroundState` below on why this is a narrow, agent-only exception
// to "don't gate the OS close button").
initAgentCloseGuard();

// StatusBar startup sequence (RFC 0026) — before hydrate / extension races.
beginStartupStatus();

// Resolve the extension-storage root (RFC 0032) before anything can ask for a
// path inside it. Built-ins activate synchronously below and are trusted (their
// `ctx.files` isn't scoped at all); the load-bearing case is `loadInstalled`
// below, which awaits this itself so a third-party extension's own-dir paths are
// allowed from the first line of `activate()` — including a path it cached in a
// previous session and uses before calling `globalDir()`. A rejection is logged
// to the Output panel inside; own-dir paths then deny through the normal rules.
void initStorageRoot().catch(() => {});

// Resolve the user's login shell once (RFC 0033 phase 3) so every consumer can
// read it synchronously — `ctx.agents.profiles.launch()` returns a result
// rather than a promise, and the value never changes for the life of the
// process. A failure leaves it unknown, which makes an opening prompt refuse
// with `unsupported-shell` rather than be typed into a shell Silo can't quote.
void initLoginShell();

// Activate built-ins synchronously, before render — the dock needs their panel
// kinds present when it deserializes the saved layout.
activateBuiltins();

// Then, asynchronously: apply the user's persisted built-in disables (tears the
// chosen ones down live, no re-persist), and load installed third-party
// extensions (registries + shared deps are ready first). Chained so the
// disabled set is applied before refresh reflects the list.
const mgr = getExtensionManager();
mgr
  .applyDisabledBuiltins()
  .catch((err) => console.error("applyDisabledBuiltins failed", err))
  .finally(() => {
    void mgr
      .loadInstalled()
      .catch((err) => console.error("loadInstalled failed", err))
      .finally(() => {
        setExtensionsReady();
        markStartupExtensionsReady();
        // Kick off one background update check so the status bar / settings
        // rail can show a badge without anyone having opened the Extensions
        // page first (which does its own check on mount).
        void mgr.checkUpdates().catch((err) => {
          console.error("checkUpdates failed", err);
        });
      });
  });

userConfigDir()
  .then(hydrate)
  .then(() => {
    markStartupHydrated();
    // Both after hydration: a directory open must match an existing workspace
    // instead of creating a duplicate, and the Control ops read
    // `store.workspaces` — answering `ws list` against an unhydrated store would
    // report "no workspaces" to a caller that acts on it (RFC 0034 R10).
    // Registering the Control handler is also what tells the host its webview is
    // **ready**, which `silo status` reports and `--launch` waits on.
    return Promise.all([initCliOpenHandler(), initControlHandler()]);
  })
  .catch((err) => {
    // Unblock the StatusBar sequence even if hydrate/cli fails.
    markStartupHydrated();
    console.error("hydrate / cli handler failed", err);
  });

// Best-effort flush of unsaved-edit backups + workspace/layout state when the
// window is being hidden or torn down. We deliberately do NOT intercept the close
// (no `onCloseRequested`/`preventDefault`) *for this*: gating the OS close button
// on async work is fragile — programmatic `close()` needs a capability and a
// denied/slow close wedges the window shut. Durability instead comes from the
// debounced backup writes made *while editing* (which survive even a hard
// kill); this is just a fire-and-forget catch for the last in-flight edit on a
// normal close. `pagehide` covers teardown; `visibilitychange→hidden` covers
// minimize/hide.
//
// `initAgentCloseGuard` above is a narrow, deliberate exception to this: a
// running chat agent has no backup equivalent (killing it mid-turn just loses
// that turn), so the Rust side (`apps/desktop/src-tauri/src/lib.rs`) does gate
// close/quit — but only when an agent is actually alive, checked synchronously
// against the ACP connection registry before ever preventing the close. With
// no agent running, close/quit is exactly as fast and ungated as the reasoning
// above intends.
function flushBackgroundState(): void {
  void flushEditorBackups();
  void persistImmediately();
}
window.addEventListener("pagehide", flushBackgroundState);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushBackgroundState();
});

// Load keybindings.json overrides and live-reload on save. Runs after
// activateBuiltins so menu defaults are recorded first; loading overrides
// triggers a menu re-sync via onKeymapChange.
initUserKeybindings().catch((err) =>
  console.error("initUserKeybindings failed", err),
);

// UI freeze probe (rAF hitch detector). Bundled in release too — Prod stays
// off until Help → "Toggle UI Freeze Probe" (persists in localStorage). Dev
// defaults on.
import("./dev/ui-freeze-probe")
  .then((m) => m.initUiFreezeProbe())
  .catch((err) => console.error("ui freeze probe failed", err));

// Dev-only automation bridge (paired with the Cargo `automation` feature on the
// Rust side). The static `import.meta.env.DEV` guard keeps this dynamic import
// out of release bundles entirely.
if (import.meta.env.DEV) {
  import("./automation/bridge")
    .then((m) => m.initAutomationBridge())
    .catch((err) => console.error("automation bridge failed", err));
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <App />,
);
