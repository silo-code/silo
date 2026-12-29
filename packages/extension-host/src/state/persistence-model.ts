// Pure persistence logic, factored out of `persistence.ts` so it can be unit
// tested without Tauri/`plugin-store` (the I/O glue stays in persistence.ts).
//
// Storage layout (ADR 0022, tier 1 "config"): under the identity-keyed config
// root (`~/.config/silo[-<id>]`), workspaces live one-per-file at
// `<root>/workspaces/<id>.json`, with global prefs + order/active in a single
// `<root>/app-state.json` index. These helpers own the migration
// fan-out from the legacy monolithic blob, the index shape, the active-workspace
// panel-state merge, and the write/delete reconciliation.

import { cloneTrees } from "./side-dock-tree";
import { recordedPanelId } from "./recorded-panel-id";
import { migrateAdapterPin } from "./acp-adapter-pin-migration";
import type {
  AgentProfile,
  AgentProfileLaunch,
  EditorSettings,
  GlobalPanelLayout,
  PanelStateSnapshot,
  SidePanelSlot,
  SidePanelTabDisplay,
  TerminalSettings,
  WorkspaceInternal,
  WorkspaceGroup,
  PersistedAgentInfo,
  PersistedChatSession,
} from "./types";

/** The global index blob — everything in the old store *except* the workspaces
 * map (which is now one file per workspace). */
export interface PersistedIndex {
  workspaceOrder: string[];
  activeWorkspaceId: string | null;
  uiFontSize?: number;
  activeThemeId?: string;
  editorSettings?: Partial<EditorSettings>;
  terminalSettings?: Partial<TerminalSettings>;
  // Global (not per-workspace) small-screen-mode preference — see
  // `small-screen-mode.ts`. Absent in older indexes: defaults applied at hydrate.
  smallScreenModeEnabled?: boolean;
  smallScreenThresholdPx?: number;
  // Peek overlay width — also global, independent of either layout mode's
  // column width. See `small-screen-mode.ts`.
  smallScreenPeekWidthLeftPx?: number;
  smallScreenPeekWidthRightPx?: number;
  // Per-extension global storage (`ctx.storage.global`), keyed by extension id.
  // Global (not per-workspace), so it lives in the index; absent in older
  // indexes, in which case extensions start from their defaults.
  globalExtensionState?: Record<string, Record<string, unknown>>;
  // Host-owned `ctx.agents` state, keyed by terminal id. Global for the same
  // reason globalExtensionState is: not per-workspace-scoped. Absent in
  // older indexes (pre-ctx.agents installs).
  agentState?: Record<string, PersistedAgentInfo>;
  // Host-owned last-known status of each Chat Agent Session, keyed by Agent
  // Session id (RFC 0042). Global for the same reason `agentState` is. Absent
  // in an older index, in which case a restored Chat session simply has no row
  // until its panel connects.
  chatSessionState?: Record<string, PersistedChatSession>;
  // User-defined Agent Profiles (RFC 0033). Global (not per-workspace), so it
  // lives in the index. Absent in an older index, in which case the list loads
  // empty. Order is the menu / settings-list order, preserved verbatim.
  agentProfiles?: AgentProfile[];
  // Legacy migration fields — stored globally in old installs, now per-workspace.
  leftPanelCollapsed?: boolean;
  rightPanelCollapsed?: boolean;
  // Workspace panel groups — absent in older indexes (pre-group installs).
  // Membership lives in each group's `workspaceOrder`; the reverse map is
  // derived at runtime, never persisted. `panelOrder` is the interleaved
  // top-level list (ungrouped workspace ids + group ids).
  groups?: Record<string, WorkspaceGroup>;
  panelOrder?: string[];
  // "Global Side Panel Layout" (ADR 0035) — global (not per-workspace), so it
  // lives in the index like `smallScreenModeEnabled`. Absent in older
  // indexes: defaults (both off, empty layout) applied at hydrate.
  // Whether side-dock widths are shared across workspaces. Absent in an older
  // index, where widths were always global — so it defaults to true at hydrate.
  sharedColumnWidthsEnabled?: boolean;
  globalPanelLayoutEnabled?: boolean;
  globalActiveTabEnabled?: boolean;
  globalPanelLayout?: GlobalPanelLayout;
  globalActiveSidePanelTabs?: Record<string, string>;
  // Per-tab SideDock tab display mode (icon / title / both), keyed by side
  // panel id. Global (not per-workspace) — ADR 0058. Absent in older indexes,
  // and absent whenever the user has changed nothing: every value defaults to
  // title-only at hydrate.
  sidePanelTabDisplay?: Record<string, SidePanelTabDisplay>;
}

/** The legacy monolithic blob (one `"state"` key in the app-data store) we
 * migrate *from*. Workspaces + global prefs + top-level panel state together. */
export interface LegacyPersisted {
  workspaces: Record<string, WorkspaceInternal>;
  workspaceOrder: string[];
  activeWorkspaceId: string | null;
  uiFontSize?: number;
  activeThemeId?: string;
  editorSettings?: Partial<EditorSettings>;
  terminalSettings?: Partial<TerminalSettings>;
  // Pre-per-workspace blobs kept panel state at the top level.
  sidePanelLocations?: Record<string, SidePanelSlot>;
  sidePanelOrder?: Record<string, number>;
  activeSidePanelTabs?: Record<string, string>;
  sidePanelScrollPositions?: Record<string, number>;
  extensionState?: Record<string, Record<string, unknown>>;
}

/** The active-workspace panel-state snapshot merged in at save time (the live
 * global store fields, which aren't mirrored onto the workspace until then).
 * Declared with the store shape it's captured from — see `state/types.ts`. */
export type PanelState = PanelStateSnapshot;

/** Deep-clone the two-level extension-state bag so a stored snapshot can't alias
 * (and later mutate via) the live store. */
export function cloneExtensionState(
  src: Record<string, Record<string, unknown>>,
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const k of Object.keys(src)) out[k] = { ...src[k] };
  return out;
}

/** Shallow-clone `ctx.agents` persisted state so the result doesn't alias
 * live state — each `PersistedAgentInfo` is a flat object, so a per-key
 * spread (like {@link cloneExtensionState}) is sufficient. */
export function cloneAgentState(
  src: Record<string, PersistedAgentInfo>,
): Record<string, PersistedAgentInfo> {
  const out: Record<string, PersistedAgentInfo> = {};
  for (const k of Object.keys(src)) out[k] = { ...src[k] };
  return out;
}

/** Shallow-clone the Chat-session status map, for the same reason and on the
 * same terms as {@link cloneAgentState}. */
export function cloneChatSessionState(
  src: Record<string, PersistedChatSession>,
): Record<string, PersistedChatSession> {
  const out: Record<string, PersistedChatSession> = {};
  for (const k of Object.keys(src)) out[k] = { ...src[k] };
  return out;
}

/**
 * Resolve an entry's {@link AgentProfileLaunch}, migrating the pre-RFC-0038
 * flat shape. Returns `null` when there is no usable launch command at all
 * (caller drops the whole entry).
 *
 * - New shape: `launch: { interface, command, ... }` — accepted for `terminal`
 *   (with optional `configDir`) and `chat` (with an `args` array; a missing or
 *   malformed `args` becomes `[]`). An unknown `interface` is rejected.
 * - Legacy shape: a top-level `command` string (+ optional `configDir`) is
 *   folded into the `terminal` arm — this is every profile written before
 *   RFC 0038.
 */
function loadProfileLaunch(
  e: Record<string, unknown>,
): AgentProfileLaunch | null {
  const raw = e.launch;
  if (raw && typeof raw === "object") {
    const l = raw as Record<string, unknown>;
    if (
      l.interface === "terminal" &&
      typeof l.command === "string" &&
      l.command
    ) {
      const launch: AgentProfileLaunch = {
        interface: "terminal",
        command: l.command,
      };
      if (typeof l.configDir === "string" && l.configDir) {
        launch.configDir = l.configDir;
      }
      return launch;
    }
    if (l.interface === "chat" && typeof l.command === "string" && l.command) {
      const args = Array.isArray(l.args)
        ? l.args.filter((a): a is string => typeof a === "string")
        : [];
      const launch: AgentProfileLaunch = {
        interface: "chat",
        command: l.command,
        // Silo owns the adapter version it composed into this argv; the user
        // owns the rest of the line. Without this, a profile authored once
        // runs that month's vendored agent binary forever — see
        // `acp-adapter-pin-migration.ts`.
        args: migrateAdapterPin(l.command, args) ?? args,
      };
      if (l.env && typeof l.env === "object" && !Array.isArray(l.env)) {
        const env: Record<string, string> = {};
        for (const [k, v] of Object.entries(l.env as Record<string, unknown>)) {
          if (typeof v === "string") env[k] = v;
        }
        if (Object.keys(env).length > 0) launch.env = env;
      }
      if (
        l.sessionConfig &&
        typeof l.sessionConfig === "object" &&
        !Array.isArray(l.sessionConfig)
      ) {
        const sessionConfig: Record<string, string> = {};
        for (const [k, v] of Object.entries(
          l.sessionConfig as Record<string, unknown>,
        )) {
          if (typeof k === "string" && k && typeof v === "string" && v) {
            sessionConfig[k] = v;
          }
        }
        if (Object.keys(sessionConfig).length > 0) {
          launch.sessionConfig = sessionConfig;
        }
      }
      return launch;
    }
    return null;
  }
  // Legacy flat shape — migrate into the terminal arm.
  if (typeof e.command === "string" && e.command) {
    const launch: AgentProfileLaunch = {
      interface: "terminal",
      command: e.command,
    };
    if (typeof e.configDir === "string" && e.configDir) {
      launch.configDir = e.configDir;
    }
    return launch;
  }
  return null;
}

/**
 * Load Agent Profiles from a persisted index, defensively (RFC 0033; launch
 * union migration RFC 0038). An entry missing `id` / `label`, or with no usable
 * launch command (neither a `launch` object nor a legacy top-level `command`),
 * is dropped with a logged warning rather than failing hydration; the first
 * occurrence of a duplicate id wins; a non-array (or absent) value yields `[]`.
 *
 * A profile written before RFC 0038 (flat `command` / `configDir`) is migrated
 * into `launch: { interface: "terminal", ... }` here — see
 * {@link loadProfileLaunch}.
 *
 * `default` (phase 2) is copied only when strictly `true` — a truthy non-boolean
 * is dropped, not coerced. The "at most one default" invariant the runtime
 * mutators maintain is re-imposed here too: a hand-edited file with several
 * defaults keeps the flag on the first claiming entry and loses it on the rest.
 */
export function loadAgentProfiles(raw: unknown): AgentProfile[] {
  if (!Array.isArray(raw)) return [];
  const out: AgentProfile[] = [];
  const seen = new Set<string>();
  let defaultClaimed = false;
  for (const entry of raw) {
    const e = entry as Record<string, unknown> | null;
    if (
      !e ||
      typeof e.id !== "string" ||
      typeof e.label !== "string" ||
      !e.id ||
      !e.label
    ) {
      console.warn("dropping malformed persisted agent profile", entry);
      continue;
    }
    const launch = loadProfileLaunch(e);
    if (!launch) {
      console.warn("dropping malformed persisted agent profile", entry);
      continue;
    }
    if (seen.has(e.id)) {
      console.warn(`dropping duplicate agent profile id "${e.id}"`);
      continue;
    }
    seen.add(e.id);
    const profile: AgentProfile = {
      id: e.id,
      label: e.label,
      launch,
    };
    if (typeof e.assumedAgentId === "string" && e.assumedAgentId) {
      profile.assumedAgentId = e.assumedAgentId;
    }
    if (e.default === true) {
      if (defaultClaimed) {
        console.warn(
          `agent profile "${e.id}": dropping duplicate default flag`,
        );
      } else {
        profile.default = true;
        defaultClaimed = true;
      }
    }
    out.push(profile);
  }
  return out;
}

/**
 * Split the legacy monolithic blob into the new index + per-workspace map.
 *
 * Also performs the one-time carry of *top-level* panel state onto the active
 * workspace: the oldest blobs stored panel state globally rather than
 * per-workspace, so a workspace that predates that migration gets the global
 * fields folded in here (mirrors the old runtime fallback, now done once at
 * migration time so each workspace file is self-contained).
 */
export function splitPersistedState(legacy: LegacyPersisted): {
  index: PersistedIndex;
  workspaces: Record<string, WorkspaceInternal>;
} {
  const workspaces: Record<string, WorkspaceInternal> = {
    ...(legacy.workspaces ?? {}),
  };
  const activeId = legacy.activeWorkspaceId ?? null;

  if (
    activeId &&
    workspaces[activeId] &&
    workspaces[activeId].sidePanelLocations === undefined
  ) {
    workspaces[activeId] = {
      ...workspaces[activeId],
      sidePanelLocations: { ...(legacy.sidePanelLocations ?? {}) },
      sidePanelOrder: { ...(legacy.sidePanelOrder ?? {}) },
      activeSidePanelTabs: { ...(legacy.activeSidePanelTabs ?? {}) },
      sidePanelScrollPositions: { ...(legacy.sidePanelScrollPositions ?? {}) },
      extensionState: cloneExtensionState(legacy.extensionState ?? {}),
    };
  }

  const index: PersistedIndex = buildIndex({
    workspaceOrder: legacy.workspaceOrder ?? Object.keys(workspaces),
    activeWorkspaceId: activeId,
    uiFontSize: legacy.uiFontSize,
    activeThemeId: legacy.activeThemeId,
    editorSettings: legacy.editorSettings,
    terminalSettings: legacy.terminalSettings,
  });

  return { index, workspaces };
}

/** Assemble the index blob from a store-shaped snapshot, copying containers so
 * the result doesn't alias live state. */
export function buildIndex(snapshot: PersistedIndex): PersistedIndex {
  return {
    workspaceOrder: [...snapshot.workspaceOrder],
    activeWorkspaceId: snapshot.activeWorkspaceId,
    uiFontSize: snapshot.uiFontSize,
    activeThemeId: snapshot.activeThemeId,
    editorSettings: snapshot.editorSettings
      ? { ...snapshot.editorSettings }
      : undefined,
    terminalSettings: snapshot.terminalSettings
      ? { ...snapshot.terminalSettings }
      : undefined,
    smallScreenModeEnabled: snapshot.smallScreenModeEnabled,
    smallScreenThresholdPx: snapshot.smallScreenThresholdPx,
    smallScreenPeekWidthLeftPx: snapshot.smallScreenPeekWidthLeftPx,
    smallScreenPeekWidthRightPx: snapshot.smallScreenPeekWidthRightPx,
    globalExtensionState: snapshot.globalExtensionState
      ? cloneExtensionState(snapshot.globalExtensionState)
      : undefined,
    agentState: snapshot.agentState
      ? cloneAgentState(snapshot.agentState)
      : undefined,
    chatSessionState: snapshot.chatSessionState
      ? cloneChatSessionState(snapshot.chatSessionState)
      : undefined,
    agentProfiles: snapshot.agentProfiles
      ? snapshot.agentProfiles.map((p) => ({ ...p }))
      : undefined,
    groups: snapshot.groups ? cloneGroups(snapshot.groups) : undefined,
    panelOrder: snapshot.panelOrder ? [...snapshot.panelOrder] : undefined,
    sharedColumnWidthsEnabled: snapshot.sharedColumnWidthsEnabled,
    globalPanelLayoutEnabled: snapshot.globalPanelLayoutEnabled,
    globalActiveTabEnabled: snapshot.globalActiveTabEnabled,
    globalPanelLayout: snapshot.globalPanelLayout
      ? cloneGlobalPanelLayout(snapshot.globalPanelLayout)
      : undefined,
    globalActiveSidePanelTabs: snapshot.globalActiveSidePanelTabs
      ? { ...snapshot.globalActiveSidePanelTabs }
      : undefined,
    // Copied, not aliased, and omitted while empty so an untouched install
    // writes no key at all.
    sidePanelTabDisplay:
      snapshot.sidePanelTabDisplay &&
      Object.keys(snapshot.sidePanelTabDisplay).length > 0
        ? { ...snapshot.sidePanelTabDisplay }
        : undefined,
  };
}

/** Deep-clone a {@link GlobalPanelLayout} record so a stored snapshot can't
 * alias (and later mutate via) the live store. Exported: also used by
 * `persistence.ts` to hydrate `store.globalPanelLayout` from the index. */
export function cloneGlobalPanelLayout(
  g: GlobalPanelLayout,
): GlobalPanelLayout {
  return {
    // Left absent when absent, so a pre-RFC-0027 index still migrates from
    // `sidePanelLocations` instead of silently adopting a default tree.
    ...(g.sideDockTrees ? { sideDockTrees: cloneTrees(g.sideDockTrees) } : {}),
    sidePanelLocations: { ...g.sidePanelLocations },
    sidePanelOrder: { ...g.sidePanelOrder },
    sidePanelVisibility: { ...g.sidePanelVisibility },
    leftPanelCollapsed: g.leftPanelCollapsed,
    rightPanelCollapsed: g.rightPanelCollapsed,
    ...(g.smallScreenCollapsed
      ? { smallScreenCollapsed: { ...g.smallScreenCollapsed } }
      : {}),
  };
}

function cloneGroups(
  src: Record<string, WorkspaceGroup>,
): Record<string, WorkspaceGroup> {
  const out: Record<string, WorkspaceGroup> = {};
  for (const [id, group] of Object.entries(src)) {
    out[id] = {
      ...group,
      workspaceOrder: [...group.workspaceOrder],
      ...(group.closedMemberIds
        ? { closedMemberIds: [...group.closedMemberIds] }
        : {}),
    };
  }
  return out;
}

/**
 * Rebuild the interleaved top-level panel order defensively from a saved order:
 * keep saved entries that still exist (in saved order), drop stale ids, and
 * append any top-level entry the saved order missed — so a partial or
 * pre-`panelOrder` index can never hide a workspace or group. Top-level entries
 * are the ungrouped workspaces (in `workspaceOrder`) plus the group ids;
 * grouped workspaces live inside their group and are not top-level.
 */
export function reconcilePanelOrder(
  saved: readonly string[] | undefined,
  groups: Record<string, { workspaceOrder: readonly string[] }>,
  workspaceOrder: readonly string[],
): string[] {
  const grouped = new Set<string>();
  for (const g of Object.values(groups))
    for (const w of g.workspaceOrder) grouped.add(w);
  const topLevel = [
    ...workspaceOrder.filter((id) => !grouped.has(id)),
    ...Object.keys(groups),
  ];
  const valid = new Set(topLevel);
  const savedList = saved ?? [];
  const savedSet = new Set(savedList);
  return [
    ...savedList.filter((id) => valid.has(id)),
    ...topLevel.filter((id) => !savedSet.has(id)),
  ];
}

/** Return a copy of `ws` with the live panel state merged in — used for the
 * active workspace at save time. Non-active workspaces are persisted as-is. */
export function withActivePanelState(
  ws: WorkspaceInternal,
  panel: PanelState,
): WorkspaceInternal {
  // `PanelState` is by definition the record's panel fields, so the merge is
  // the spread — no field list to keep in step. The containers are already
  // copies (`capturePanelState` clones them off the live store), so the result
  // can't alias state anyone still mutates.
  return { ...ws, ...panel };
}

/**
 * Like {@link withActivePanelState}, but for when "Global Side Panel Layout"
 * (ADR 0035) is on: merges only the fields that stay per-workspace even
 * then — `extensionState`, `sidePanelScrollPositions`, and
 * `activeSidePanelTabs` (unless its own sub-flag is also global). The
 * workspace's arrangement fields (locations/order/visibility/collapse) are
 * left exactly as they are on disk — the frozen snapshot from before the
 * flag was enabled — since `store.globalPanelLayout` governs them instead.
 */
export function withActiveNonGlobalPanelState(
  ws: WorkspaceInternal,
  panel: PanelState,
  activeTabIsGlobal: boolean,
): WorkspaceInternal {
  return {
    ...ws,
    extensionState: panel.extensionState,
    sidePanelScrollPositions: panel.sidePanelScrollPositions,
    ...(activeTabIsGlobal
      ? {}
      : { activeSidePanelTabs: panel.activeSidePanelTabs }),
    // Widths have their own sharing flag, so they stay per-workspace even while
    // the *layout* is global — sharing an arrangement while sizing each dock
    // separately is exactly what the two independent switches are for.
    // `capturePanelState` already omits this while widths are shared, so the
    // spread leaves the frozen value alone in that case.
    ...(panel.columnWidths ? { columnWidths: panel.columnWidths } : {}),
  };
}

/**
 * Bring a workspace record loaded from disk up to the current shape. Mutates
 * and returns `ws`. Two fixes, both about {@link WorkspaceInternal.panels}
 * (RFC 0041):
 *
 * 1. Fill in the list itself — absent from every file written before RFC 0041 —
 *    so callers can iterate it unconditionally, the same guarantee
 *    `terminals` / `editors` already give.
 * 2. **Restamp** every record's `panelId`. It rides along to disk because a
 *    record is persisted whole, but the stored copy is never authoritative:
 *    recomputing it on load is what keeps the dockview id format host-owned, so
 *    changing it takes effect for records written by any older version rather
 *    than stranding them on a stale string.
 */
export function normalizeLoadedWorkspace(
  ws: WorkspaceInternal,
): WorkspaceInternal {
  if (!Array.isArray(ws.panels)) ws.panels = [];
  else
    ws.panels = ws.panels.map((p) => ({
      ...p,
      panelId: recordedPanelId(p.kindId, p.id),
    }));
  return ws;
}

/**
 * Reconcile the persisted order/active against the workspaces that actually
 * loaded from disk, **self-healingly**.
 *
 * The index's `workspaceOrder` sets the order for the workspaces it lists (so the
 * user's arrangement is preserved), but it is not the sole authority on
 * existence: a soft-closed workspace stays in the order (closing never removes
 * it), so any workspace *file on disk* that the index order omits is treated as
 * an **orphan and appended** rather than left invisible. This means a transient
 * read failure (or a partial/empty index) can't permanently hide workspaces —
 * the next clean boot pulls them back in. Order entries whose file didn't load
 * are dropped; the active id is kept unless its workspace is gone, in which case
 * it falls to the first workspace (or null).
 */
export function reconcileWorkspaceListing(
  index: PersistedIndex | null,
  loadedIds: string[],
): { workspaceOrder: string[]; activeWorkspaceId: string | null } {
  const have = new Set(loadedIds);
  const ordered = (index?.workspaceOrder ?? []).filter((id) => have.has(id));
  const inOrder = new Set(ordered);
  const orphans = loadedIds.filter((id) => !inOrder.has(id));
  const workspaceOrder = [...ordered, ...orphans];

  let activeWorkspaceId = index?.activeWorkspaceId ?? null;
  if (activeWorkspaceId && !have.has(activeWorkspaceId)) {
    activeWorkspaceId = workspaceOrder[0] ?? null;
  }
  return { workspaceOrder, activeWorkspaceId };
}

/**
 * Reconcile two snapshots of serialized workspace JSON keyed by id: which files
 * to (re)write (new or changed) and which to delete (present before, gone now).
 * Unchanged ids appear in neither list, so a flush only touches what moved.
 */
export function diffWorkspaceWrites(
  prev: Map<string, string>,
  next: Map<string, string>,
): { toWrite: string[]; toDelete: string[] } {
  const toWrite: string[] = [];
  for (const [id, json] of next) {
    if (prev.get(id) !== json) toWrite.push(id);
  }
  const toDelete: string[] = [];
  for (const id of prev.keys()) {
    if (!next.has(id)) toDelete.push(id);
  }
  return { toWrite, toDelete };
}
