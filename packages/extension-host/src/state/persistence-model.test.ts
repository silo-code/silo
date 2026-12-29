import { describe, it, expect } from "vitest";
import { DEFAULT_SHARED_COLUMN_WIDTHS } from "./types";
import { PINNED_ADAPTER_VERSIONS } from "./acp-adapter-pin-migration";
import type { DockPanelRecord, WorkspaceInternal } from "./types";
import {
  buildIndex,
  diffWorkspaceWrites,
  loadAgentProfiles,
  normalizeLoadedWorkspace,
  reconcilePanelOrder,
  reconcileWorkspaceListing,
  splitPersistedState,
  withActivePanelState,
  withActiveNonGlobalPanelState,
  type LegacyPersisted,
  type PanelState,
  type PersistedIndex,
} from "./persistence-model";

function makeWorkspace(
  id: string,
  extra: Partial<WorkspaceInternal> = {},
): WorkspaceInternal {
  return {
    id,
    name: id,
    folder: `/ws/${id}`,
    createdAt: "",
    lastOpenedAt: "",
    terminals: [],
    editors: [],
    dockLayout: null,
    ...extra,
  };
}

function panelRecord(id: string): DockPanelRecord {
  return {
    id,
    panelId: `acp-chat:${id}`,
    kindId: "acp-chat",
    workspaceId: "a",
    state: { sessionId: "s-1" },
    createdAt: "2026-09-09T00:00:00.000Z",
    lastActiveAt: "2026-09-09T00:01:00.000Z",
  };
}

const PANEL: PanelState = {
  sidePanelLocations: { explorer: "left" },
  sidePanelOrder: { explorer: 0 },
  activeSidePanelTabs: { left: "explorer" },
  sidePanelScrollPositions: { explorer: 12 },
  sidePanelVisibility: { themes: false },
  extensionState: { "silo.explorer": { expanded: ["/a"] } },
  leftPanelCollapsed: true,
  rightPanelCollapsed: false,
};

describe("splitPersistedState", () => {
  it("extracts workspaces and carries order/active/settings into the index", () => {
    const legacy: LegacyPersisted = {
      workspaces: { a: makeWorkspace("a"), b: makeWorkspace("b") },
      workspaceOrder: ["b", "a"],
      activeWorkspaceId: "a",
      uiFontSize: 15,
      activeThemeId: "light",
      editorSettings: { tabSize: 4 },
      terminalSettings: { cursorStyle: "bar" },
    };
    const { index, workspaces } = splitPersistedState(legacy);
    expect(Object.keys(workspaces).sort()).toEqual(["a", "b"]);
    expect(index.workspaceOrder).toEqual(["b", "a"]);
    expect(index.activeWorkspaceId).toBe("a");
    expect(index.uiFontSize).toBe(15);
    expect(index.activeThemeId).toBe("light");
    expect(index.editorSettings).toEqual({ tabSize: 4 });
    expect(index.terminalSettings).toEqual({ cursorStyle: "bar" });
  });

  it("falls back order to the workspace keys when absent", () => {
    const legacy = {
      workspaces: { a: makeWorkspace("a") },
      activeWorkspaceId: null,
    } as unknown as LegacyPersisted;
    const { index } = splitPersistedState(legacy);
    expect(index.workspaceOrder).toEqual(["a"]);
    expect(index.activeWorkspaceId).toBeNull();
  });

  it("handles an empty/missing workspaces map", () => {
    const { index, workspaces } = splitPersistedState({
      activeWorkspaceId: null,
    } as unknown as LegacyPersisted);
    expect(workspaces).toEqual({});
    expect(index.workspaceOrder).toEqual([]);
  });

  it("carries legacy top-level panel state onto the active workspace only when it lacks its own", () => {
    const legacy: LegacyPersisted = {
      workspaces: { a: makeWorkspace("a"), b: makeWorkspace("b") },
      workspaceOrder: ["a", "b"],
      activeWorkspaceId: "a",
      sidePanelLocations: { explorer: "right" },
      sidePanelOrder: { explorer: 2 },
      activeSidePanelTabs: { right: "explorer" },
      sidePanelScrollPositions: { explorer: 9 },
      extensionState: { "silo.x": { k: 1 } },
    };
    const { workspaces } = splitPersistedState(legacy);
    expect(workspaces.a.sidePanelLocations).toEqual({ explorer: "right" });
    expect(workspaces.a.extensionState).toEqual({ "silo.x": { k: 1 } });
    // The non-active workspace is untouched.
    expect(workspaces.b.sidePanelLocations).toBeUndefined();
  });

  it("does not overwrite a workspace that already has its own panel state", () => {
    const legacy: LegacyPersisted = {
      workspaces: {
        a: makeWorkspace("a", { sidePanelLocations: { explorer: "left" } }),
      },
      workspaceOrder: ["a"],
      activeWorkspaceId: "a",
      sidePanelLocations: { explorer: "right" },
    };
    const { workspaces } = splitPersistedState(legacy);
    expect(workspaces.a.sidePanelLocations).toEqual({ explorer: "left" });
  });
});

describe("normalizeLoadedWorkspace (RFC 0041)", () => {
  it("fills in an absent panels list (pre-0041 record)", () => {
    const ws = makeWorkspace("a");
    // simulate a file written before `panels` existed
    delete (ws as Partial<WorkspaceInternal>).panels;
    expect(normalizeLoadedWorkspace(ws).panels).toEqual([]);
  });

  it("keeps an existing panels list's records (round-trips through the store)", () => {
    const panels = [panelRecord("p1")];
    const ws = makeWorkspace("a", { panels });
    expect(normalizeLoadedWorkspace(ws).panels).toEqual([
      { ...panels[0], panelId: "acp-chat:p1" },
    ]);
  });

  it("replaces a non-array panels value", () => {
    const ws = makeWorkspace("a");
    (ws as { panels: unknown }).panels = null;
    expect(normalizeLoadedWorkspace(ws).panels).toEqual([]);
  });

  // `panelId` is the supported bridge from `Workspace.panels` to `ctx.panels`
  // (RFC 0046). It rides to disk because a record is persisted whole, but the
  // stored copy is never authoritative — restamping on load is what keeps the
  // format host-owned rather than something an old file can pin.
  it("stamps panelId onto a record written before the field existed", () => {
    const rec = panelRecord("p1");
    delete (rec as Partial<DockPanelRecord>).panelId;
    const [out] = normalizeLoadedWorkspace(
      makeWorkspace("a", { panels: [rec] }),
    ).panels;
    expect(out.panelId).toBe("acp-chat:p1");
  });

  it("restamps a stale persisted panelId rather than trusting it", () => {
    const rec = { ...panelRecord("p1"), panelId: "old-format/p1" };
    const [out] = normalizeLoadedWorkspace(
      makeWorkspace("a", { panels: [rec] }),
    ).panels;
    expect(out.panelId).toBe("acp-chat:p1");
  });
});

describe("withActivePanelState", () => {
  it("merges the live panel state onto the workspace", () => {
    const merged = withActivePanelState(makeWorkspace("a"), PANEL);
    expect(merged.sidePanelLocations).toEqual({ explorer: "left" });
    expect(merged.sidePanelScrollPositions).toEqual({ explorer: 12 });
    expect(merged.sidePanelVisibility).toEqual({ themes: false });
    expect(merged.extensionState).toEqual({
      "silo.explorer": { expanded: ["/a"] },
    });
    expect(merged.leftPanelCollapsed).toBe(true);
    expect(merged.rightPanelCollapsed).toBe(false);
  });

  it("does not mutate the source workspace", () => {
    const ws = makeWorkspace("a");
    withActivePanelState(ws, PANEL);
    expect(ws.sidePanelLocations).toBeUndefined();
  });

  // Isolation from the *live store* — the property that actually protects a
  // saved record — is `capturePanelState`'s, and is covered in
  // panel-state.test.ts. The merge itself is a spread of an already-copied
  // snapshot, so there is nothing left here to alias.
});

describe("withActiveNonGlobalPanelState", () => {
  it("merges only extensionState/sidePanelScrollPositions/activeSidePanelTabs, leaving arrangement fields alone", () => {
    const ws = makeWorkspace("a", {
      sidePanelLocations: { explorer: "right" },
      sidePanelOrder: { explorer: 3 },
      sidePanelVisibility: { themes: true },
      leftPanelCollapsed: false,
      rightPanelCollapsed: true,
    });
    const merged = withActiveNonGlobalPanelState(ws, PANEL, false);

    // Arrangement fields are untouched — they stay whatever `ws` already had.
    expect(merged.sidePanelLocations).toEqual({ explorer: "right" });
    expect(merged.sidePanelOrder).toEqual({ explorer: 3 });
    expect(merged.sidePanelVisibility).toEqual({ themes: true });
    expect(merged.leftPanelCollapsed).toBe(false);
    expect(merged.rightPanelCollapsed).toBe(true);

    // These three merge in from the live panel snapshot.
    expect(merged.extensionState).toEqual({
      "silo.explorer": { expanded: ["/a"] },
    });
    expect(merged.sidePanelScrollPositions).toEqual({ explorer: 12 });
    expect(merged.activeSidePanelTabs).toEqual({ left: "explorer" });
  });

  it("omits activeSidePanelTabs from the merge when it's global too", () => {
    const ws = makeWorkspace("a", {
      activeSidePanelTabs: { left: "search" },
    });
    const merged = withActiveNonGlobalPanelState(ws, PANEL, true);
    expect(merged.activeSidePanelTabs).toEqual({ left: "search" }); // ws's own, untouched
  });
});

describe("diffWorkspaceWrites", () => {
  it("flags new and changed ids to write, removed ids to delete, leaves unchanged", () => {
    const prev = new Map([
      ["a", "1"],
      ["b", "2"],
      ["c", "3"],
    ]);
    const next = new Map([
      ["a", "1"], // unchanged
      ["b", "9"], // changed
      ["d", "4"], // new
    ]);
    const { toWrite, toDelete } = diffWorkspaceWrites(prev, next);
    expect(toWrite.sort()).toEqual(["b", "d"]);
    expect(toDelete).toEqual(["c"]);
  });

  it("is a no-op when snapshots match", () => {
    const m = new Map([["a", "1"]]);
    expect(diffWorkspaceWrites(m, new Map([["a", "1"]]))).toEqual({
      toWrite: [],
      toDelete: [],
    });
  });

  it("writes everything from empty and deletes everything to empty", () => {
    const full = new Map([["a", "1"]]);
    expect(diffWorkspaceWrites(new Map(), full).toWrite).toEqual(["a"]);
    expect(diffWorkspaceWrites(full, new Map()).toDelete).toEqual(["a"]);
  });
});

describe("reconcileWorkspaceListing", () => {
  const idx = (over: Partial<PersistedIndex>): PersistedIndex => ({
    workspaceOrder: [],
    activeWorkspaceId: null,
    ...over,
  });

  it("keeps the index order for listed workspaces and the active id", () => {
    const r = reconcileWorkspaceListing(
      idx({ workspaceOrder: ["b", "a"], activeWorkspaceId: "a" }),
      ["a", "b"],
    );
    expect(r.workspaceOrder).toEqual(["b", "a"]);
    expect(r.activeWorkspaceId).toBe("a");
  });

  it("recovers on-disk workspaces missing from the index order (self-healing)", () => {
    // A lost/empty index order must NOT hide workspace files that exist on disk;
    // they're appended back rather than orphaned.
    const r = reconcileWorkspaceListing(
      idx({ workspaceOrder: [], activeWorkspaceId: null }),
      ["a", "b", "c", "d"],
    );
    expect(r.workspaceOrder).toEqual(["a", "b", "c", "d"]);
  });

  it("appends orphans after the ordered entries, preserving index order first", () => {
    const r = reconcileWorkspaceListing(
      idx({ workspaceOrder: ["b"], activeWorkspaceId: "b" }),
      ["a", "b", "c"],
    );
    // "b" keeps its index position; "a" and "c" (on disk, not in order) follow.
    expect(r.workspaceOrder).toEqual(["b", "a", "c"]);
    expect(r.activeWorkspaceId).toBe("b");
  });

  it("drops ordered ids whose file didn't load, and reseats a dangling active", () => {
    const r = reconcileWorkspaceListing(
      idx({ workspaceOrder: ["a", "gone", "b"], activeWorkspaceId: "gone" }),
      ["a", "b"],
    );
    expect(r.workspaceOrder).toEqual(["a", "b"]);
    expect(r.activeWorkspaceId).toBe("a");
  });

  it("active falls to null when nothing is left", () => {
    const r = reconcileWorkspaceListing(
      idx({ workspaceOrder: ["gone"], activeWorkspaceId: "gone" }),
      [],
    );
    expect(r.workspaceOrder).toEqual([]);
    expect(r.activeWorkspaceId).toBeNull();
  });

  it("with no index, derives order from loaded ids and leaves active null", () => {
    const r = reconcileWorkspaceListing(null, ["a", "b"]);
    expect(r.workspaceOrder).toEqual(["a", "b"]);
    expect(r.activeWorkspaceId).toBeNull();
  });
});

describe("buildIndex", () => {
  it("copies containers so the result doesn't alias the input", () => {
    const order = ["a", "b"];
    const editorSettings = { tabSize: 2 };
    const index = buildIndex({
      workspaceOrder: order,
      activeWorkspaceId: "a",
      editorSettings,
    });
    order.push("c");
    editorSettings.tabSize = 8;
    expect(index.workspaceOrder).toEqual(["a", "b"]);
    expect(index.editorSettings).toEqual({ tabSize: 2 });
  });

  it("preserves undefined optional fields", () => {
    const index = buildIndex({ workspaceOrder: [], activeWorkspaceId: null });
    expect(index.editorSettings).toBeUndefined();
    expect(index.terminalSettings).toBeUndefined();
    expect(index.uiFontSize).toBeUndefined();
    expect(index.smallScreenModeEnabled).toBeUndefined();
    expect(index.smallScreenThresholdPx).toBeUndefined();
    expect(index.globalPanelLayoutEnabled).toBeUndefined();
    expect(index.globalActiveTabEnabled).toBeUndefined();
    expect(index.globalPanelLayout).toBeUndefined();
    expect(index.globalActiveSidePanelTabs).toBeUndefined();
  });

  it("round-trips small-screen-mode settings when provided", () => {
    const index = buildIndex({
      workspaceOrder: [],
      activeWorkspaceId: null,
      smallScreenModeEnabled: false,
      smallScreenThresholdPx: 1600,
      smallScreenPeekWidthLeftPx: 320,
      smallScreenPeekWidthRightPx: 260,
    });
    expect(index.smallScreenModeEnabled).toBe(false);
    expect(index.smallScreenThresholdPx).toBe(1600);
    expect(index.smallScreenPeekWidthLeftPx).toBe(320);
    expect(index.smallScreenPeekWidthRightPx).toBe(260);
  });

  it("round-trips global panel layout settings when provided, copying the layout container", () => {
    const globalPanelLayout = {
      sidePanelLocations: { explorer: "left" as const },
      sidePanelOrder: { explorer: 0 },
      sidePanelVisibility: { themes: false },
      leftPanelCollapsed: true,
      rightPanelCollapsed: false,
    };
    const index = buildIndex({
      workspaceOrder: [],
      activeWorkspaceId: null,
      globalPanelLayoutEnabled: true,
      globalActiveTabEnabled: true,
      globalPanelLayout,
      globalActiveSidePanelTabs: { left: "explorer" },
    });
    expect(index.globalPanelLayoutEnabled).toBe(true);
    expect(index.globalActiveTabEnabled).toBe(true);
    expect(index.globalPanelLayout).toEqual(globalPanelLayout);
    expect(index.globalPanelLayout).not.toBe(globalPanelLayout);
    expect(index.globalActiveSidePanelTabs).toEqual({ left: "explorer" });

    globalPanelLayout.sidePanelVisibility.themes = true;
    expect(index.globalPanelLayout!.sidePanelVisibility).toEqual({
      themes: false,
    });
  });

  it("round-trips group fields when provided", () => {
    const groups = {
      grp_1: {
        id: "grp_1",
        name: "Work",
        collapsed: false,
        workspaceOrder: ["ws_a"],
      },
    };
    const index = buildIndex({
      workspaceOrder: ["ws_a"],
      activeWorkspaceId: "ws_a",
      groups,
      panelOrder: ["grp_1", "ws_a"],
    });
    expect(index.groups).toEqual(groups);
    expect(index.panelOrder).toEqual(["grp_1", "ws_a"]);
    // Must be copies, not the same references
    expect(index.groups).not.toBe(groups);
    expect(index.panelOrder).not.toBe(["grp_1", "ws_a"]);
  });

  it("deep-clones group workspaceOrder arrays", () => {
    const workspaceOrder = ["ws_a"];
    const groups = {
      grp_1: { id: "grp_1", name: "G", collapsed: false, workspaceOrder },
    };
    const index = buildIndex({
      workspaceOrder: [],
      activeWorkspaceId: null,
      groups,
    });
    workspaceOrder.push("ws_b");
    expect(index.groups!["grp_1"].workspaceOrder).toEqual(["ws_a"]);
  });

  it("omits group fields when not provided", () => {
    const index = buildIndex({ workspaceOrder: [], activeWorkspaceId: null });
    expect(index.groups).toBeUndefined();
    expect(index.panelOrder).toBeUndefined();
  });

  it("round-trips closedAt and closedMemberIds on a closed group", () => {
    const groups = {
      grp_1: {
        id: "grp_1",
        name: "Xerro",
        collapsed: false,
        workspaceOrder: ["ws_a", "ws_b"],
        closedAt: "2026-01-01T00:00:00.000Z",
        closedMemberIds: ["ws_a"],
      },
    };
    const index = buildIndex({
      workspaceOrder: ["ws_a", "ws_b"],
      activeWorkspaceId: null,
      groups,
    });
    expect(index.groups!["grp_1"].closedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(index.groups!["grp_1"].closedMemberIds).toEqual(["ws_a"]);
  });

  it("deep-clones closedMemberIds so mutating the source doesn't alias the snapshot", () => {
    const closedMemberIds = ["ws_a"];
    const groups = {
      grp_1: {
        id: "grp_1",
        name: "G",
        collapsed: false,
        workspaceOrder: ["ws_a"],
        closedAt: "2026-01-01T00:00:00.000Z",
        closedMemberIds,
      },
    };
    const index = buildIndex({
      workspaceOrder: [],
      activeWorkspaceId: null,
      groups,
    });
    closedMemberIds.push("ws_b");
    expect(index.groups!["grp_1"].closedMemberIds).toEqual(["ws_a"]);
  });

  it("omits closedMemberIds on an open group", () => {
    const groups = {
      grp_1: { id: "grp_1", name: "G", collapsed: false, workspaceOrder: [] },
    };
    const index = buildIndex({
      workspaceOrder: [],
      activeWorkspaceId: null,
      groups,
    });
    expect(index.groups!["grp_1"].closedMemberIds).toBeUndefined();
  });
});

describe("reconcilePanelOrder", () => {
  const groups = { grp_1: { workspaceOrder: ["ws_b"] } };

  it("reconstructs ungrouped-then-groups when no saved order (pre-panelOrder index)", () => {
    // ws_b is grouped, so it's excluded from the top level.
    expect(
      reconcilePanelOrder(undefined, groups, ["ws_a", "ws_b", "ws_c"]),
    ).toEqual(["ws_a", "ws_c", "grp_1"]);
  });

  it("keeps the saved order and excludes grouped workspaces", () => {
    expect(
      reconcilePanelOrder(["grp_1", "ws_a", "ws_c"], groups, [
        "ws_a",
        "ws_b",
        "ws_c",
      ]),
    ).toEqual(["grp_1", "ws_a", "ws_c"]);
  });

  it("drops stale saved ids and appends any top-level entry the saved order missed", () => {
    // saved references ws_gone (deleted) and omits ws_c and grp_1.
    expect(
      reconcilePanelOrder(["ws_gone", "ws_a"], groups, [
        "ws_a",
        "ws_b",
        "ws_c",
      ]),
    ).toEqual(["ws_a", "ws_c", "grp_1"]);
  });

  it("never lists a grouped workspace at the top level even if saved does", () => {
    expect(
      reconcilePanelOrder(["ws_b", "ws_a"], groups, ["ws_a", "ws_b"]),
    ).toEqual(["ws_a", "grp_1"]);
  });

  it("keeps a closed group at its saved position — closedAt doesn't affect placement", () => {
    const closedGroups = {
      grp_1: { workspaceOrder: ["ws_b"], closedAt: "2026-01-01T00:00:00.000Z" },
    };
    expect(
      reconcilePanelOrder(["ws_a", "grp_1"], closedGroups, ["ws_a", "ws_b"]),
    ).toEqual(["ws_a", "grp_1"]);
  });
});

describe("sharedColumnWidthsEnabled in the index", () => {
  // The setting is on unless an index explicitly says otherwise: widths were
  // global before it existed, so an upgraded install must not silently switch
  // to per-workspace widths.
  it("is absent from an index written before the setting existed", () => {
    const index = buildIndex({
      workspaceOrder: [],
      activeWorkspaceId: null,
    });
    expect(index.sharedColumnWidthsEnabled).toBeUndefined();
    expect(
      index.sharedColumnWidthsEnabled ?? DEFAULT_SHARED_COLUMN_WIDTHS,
    ).toBe(true);
  });

  it("defaults to on, and round-trips an explicit off", () => {
    expect(DEFAULT_SHARED_COLUMN_WIDTHS).toBe(true);
    const index = buildIndex({
      workspaceOrder: [],
      activeWorkspaceId: null,
      sharedColumnWidthsEnabled: false,
    });
    expect(index.sharedColumnWidthsEnabled).toBe(false);
    expect(
      index.sharedColumnWidthsEnabled ?? DEFAULT_SHARED_COLUMN_WIDTHS,
    ).toBe(false);
  });
});

describe("sidePanelTabDisplay in the index (ADR 0058)", () => {
  it("is omitted entirely while the user has changed nothing", () => {
    // An untouched install writes no key, so an upgrade adds nothing to the
    // blob and the absent-field default stays the one source of the mode.
    expect(
      buildIndex({ workspaceOrder: [], activeWorkspaceId: null })
        .sidePanelTabDisplay,
    ).toBeUndefined();
    expect(
      buildIndex({
        workspaceOrder: [],
        activeWorkspaceId: null,
        sidePanelTabDisplay: {},
      }).sidePanelTabDisplay,
    ).toBeUndefined();
  });

  it("round-trips the modes the user did set", () => {
    const index = buildIndex({
      workspaceOrder: [],
      activeWorkspaceId: null,
      sidePanelTabDisplay: { git: "icon", files: "both" },
    });
    expect(index.sidePanelTabDisplay).toEqual({ git: "icon", files: "both" });
  });

  it("copies rather than aliases the live map", () => {
    const live: Record<string, "icon" | "title" | "both"> = { git: "icon" };
    const index = buildIndex({
      workspaceOrder: [],
      activeWorkspaceId: null,
      sidePanelTabDisplay: live,
    });
    live.files = "both";
    expect(index.sidePanelTabDisplay).toEqual({ git: "icon" });
  });
});

describe("loadAgentProfiles (RFC 0033 R2)", () => {
  it("returns [] for an absent or non-array value", () => {
    expect(loadAgentProfiles(undefined)).toEqual([]);
    expect(loadAgentProfiles(null)).toEqual([]);
    expect(loadAgentProfiles({})).toEqual([]);
  });

  it("drops entries missing id/label or with no usable launch command", () => {
    const out = loadAgentProfiles([
      { id: "ok", label: "OK", command: "claude" },
      { id: "no-cmd", label: "X" },
      { label: "no id", command: "c" },
      { id: "", label: "empty id", command: "c" },
      { id: "bad-launch", label: "Y", launch: { interface: "nope" } },
      null,
    ]);
    expect(out.map((p) => p.id)).toEqual(["ok"]);
  });

  it("migrates a legacy flat profile into the terminal launch arm (RFC 0038)", () => {
    const out = loadAgentProfiles([
      { id: "p", label: "P", command: "claude-work", configDir: "/x" },
    ]);
    expect(out[0].launch).toEqual({
      interface: "terminal",
      command: "claude-work",
      configDir: "/x",
    });
    // The flat fields do not linger at the top level.
    expect(out[0]).not.toHaveProperty("command");
    expect(out[0]).not.toHaveProperty("configDir");
  });

  it("accepts an already-migrated terminal launch object verbatim", () => {
    const out = loadAgentProfiles([
      {
        id: "p",
        label: "P",
        launch: { interface: "terminal", command: "claude" },
      },
    ]);
    expect(out[0].launch).toEqual({ interface: "terminal", command: "claude" });
  });

  it("loads a chat launch, coercing a missing/garbled args to []", () => {
    const out = loadAgentProfiles([
      {
        id: "a",
        label: "A",
        launch: { interface: "chat", command: "cursor-agent", args: ["acp"] },
      },
      { id: "b", label: "B", launch: { interface: "chat", command: "gemini" } },
      {
        id: "c",
        label: "C",
        launch: { interface: "chat", command: "x", args: [1, "ok", null] },
      },
    ]);
    expect(out[0].launch).toEqual({
      interface: "chat",
      command: "cursor-agent",
      args: ["acp"],
    });
    expect(out[1].launch).toEqual({
      interface: "chat",
      command: "gemini",
      args: [],
    });
    expect(out[2].launch).toEqual({
      interface: "chat",
      command: "x",
      args: ["ok"],
    });
  });

  // The field fix for a retired model: a profile authored months ago stores
  // the adapter version literally, and nothing in the UI can change it. If
  // hydration does not re-pin it, bumping the catalog reaches new profiles
  // only and every existing install keeps running the stale vendored agent.
  it("re-pins a saved adapter launch to the catalog version", () => {
    const out = loadAgentProfiles([
      {
        id: "claude-chat",
        label: "Claude",
        launch: {
          interface: "chat",
          command: "npx",
          args: ["-y", "@agentclientprotocol/claude-agent-acp@0.75.1"],
          env: { CLAUDE_CONFIG_DIR: "/home/me/.claude" },
          sessionConfig: { mode: "bypassPermissions" },
        },
      },
    ]);
    expect(out[0].launch).toEqual({
      interface: "chat",
      command: "npx",
      args: [
        "-y",
        `@agentclientprotocol/claude-agent-acp@${PINNED_ADAPTER_VERSIONS["@agentclientprotocol/claude-agent-acp"]}`,
      ],
      // Everything else about the user's line survives untouched.
      env: { CLAUDE_CONFIG_DIR: "/home/me/.claude" },
      sessionConfig: { mode: "bypassPermissions" },
    });
  });

  it("leaves a hand-authored chat launch alone when re-pinning", () => {
    const out = loadAgentProfiles([
      {
        id: "custom",
        label: "Custom",
        launch: {
          interface: "chat",
          command: "npx",
          args: ["-y", "some-fork-of-claude-acp@0.1.0", "--flag"],
        },
      },
    ]);
    expect(out[0].launch).toEqual({
      interface: "chat",
      command: "npx",
      args: ["-y", "some-fork-of-claude-acp@0.1.0", "--flag"],
    });
  });

  it("keeps the first of a duplicate id", () => {
    const out = loadAgentProfiles([
      { id: "dup", label: "first", command: "a" },
      { id: "dup", label: "second", command: "b" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].label).toBe("first");
  });

  it("preserves optional fields and drops empty optionals", () => {
    const out = loadAgentProfiles([
      {
        id: "p",
        label: "P",
        command: "claude",
        configDir: "/x",
        assumedAgentId: "claude",
      },
      { id: "q", label: "Q", command: "c", configDir: "", assumedAgentId: "" },
    ]);
    expect(out[0].assumedAgentId).toBe("claude");
    expect(out[0].launch).toMatchObject({ configDir: "/x" });
    expect((out[1].launch as { configDir?: string }).configDir).toBeUndefined();
    expect(out[1].assumedAgentId).toBeUndefined();
  });

  it("round-trips a strictly-true default flag (RFC 0033 phase 2)", () => {
    const out = loadAgentProfiles([
      { id: "a", label: "A", command: "c" },
      { id: "b", label: "B", command: "c", default: true },
    ]);
    expect(out[0].default).toBeUndefined();
    expect(out[1].default).toBe(true);
  });

  it("keeps default on the first claiming entry when several claim it", () => {
    const out = loadAgentProfiles([
      { id: "a", label: "A", command: "c", default: true },
      { id: "b", label: "B", command: "c", default: true },
    ]);
    expect(out[0].default).toBe(true);
    expect(out[1].default).toBeUndefined();
  });

  it("drops a non-boolean default without dropping the profile", () => {
    const out = loadAgentProfiles([
      { id: "a", label: "A", command: "c", default: 1 },
      { id: "b", label: "B", command: "c", default: "yes" },
    ]);
    expect(out.map((p) => p.id)).toEqual(["a", "b"]);
    expect(out.every((p) => p.default === undefined)).toBe(true);
  });
});
