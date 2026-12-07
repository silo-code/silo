import { describe, it, expect, vi } from "vitest";
import {
  registerContextMenuItem,
  listContextMenuItems,
  onContextMenuItemsChange,
  buildContextMenuEntries,
  contextMenuEntriesFor,
  expandContributionPlaceholders,
} from "./context-menu-items";
import type {
  ContextKeys,
  ContextMenuContribution,
  MenuContext,
  MenuEntry,
  MenuItem,
  Workspace,
} from "@silo-code/sdk";

/** Render entries as comparable strings — `<type>` for non-item rows. */
function entryLabels(entries: MenuEntry[]): string[] {
  return entries.map((e) => ("type" in e ? `<${e.type}>` : e.label));
}

function workspaceItem(
  command: string,
  extra?: Partial<ContextMenuContribution<"workspace">>,
): ContextMenuContribution<"workspace"> {
  return { surface: "workspace", command, ...extra };
}

describe("context-menu-items registry", () => {
  it("lists a registered contribution under its surface", () => {
    const d = registerContextMenuItem(workspaceItem("acme.refresh"));
    try {
      expect(listContextMenuItems("workspace").map((c) => c.command)).toContain(
        "acme.refresh",
      );
    } finally {
      d.dispose();
    }
  });

  it("does not leak contributions across surfaces", () => {
    const d = registerContextMenuItem(workspaceItem("acme.wsOnly"));
    try {
      expect(
        listContextMenuItems("explorer/item").map((c) => c.command),
      ).not.toContain("acme.wsOnly");
    } finally {
      d.dispose();
    }
  });

  it("removes the contribution on dispose", () => {
    const d = registerContextMenuItem(workspaceItem("acme.gone"));
    d.dispose();
    expect(
      listContextMenuItems("workspace").map((c) => c.command),
    ).not.toContain("acme.gone");
  });

  it("dispose is idempotent and only notifies once", () => {
    const d = registerContextMenuItem(workspaceItem("acme.once"));
    const fn = vi.fn();
    const sub = onContextMenuItemsChange(fn);
    d.dispose();
    d.dispose();
    expect(fn).toHaveBeenCalledTimes(1);
    sub.dispose();
  });

  it("preserves registration order within a surface", () => {
    const d1 = registerContextMenuItem(workspaceItem("acme.first"));
    const d2 = registerContextMenuItem(workspaceItem("acme.second"));
    try {
      const commands = listContextMenuItems("workspace").map((c) => c.command);
      expect(commands.indexOf("acme.first")).toBeLessThan(
        commands.indexOf("acme.second"),
      );
    } finally {
      d1.dispose();
      d2.dispose();
    }
  });

  it("notifies on register and stops after unsubscribe", () => {
    const fn = vi.fn();
    const sub = onContextMenuItemsChange(fn);
    const d1 = registerContextMenuItem(workspaceItem("acme.notify"));
    expect(fn).toHaveBeenCalledTimes(1);
    sub.dispose();
    const d2 = registerContextMenuItem(workspaceItem("acme.silent"));
    expect(fn).toHaveBeenCalledTimes(1);
    d1.dispose();
    d2.dispose();
  });

  it("carries when/checked predicates through to the listed entry", () => {
    const checked = (_ctx: unknown, ws: Workspace) => ws.id === "ws_1";
    const d = registerContextMenuItem(
      workspaceItem("acme.toggle", {
        checked: checked as ContextMenuContribution<"workspace">["checked"],
        group: "acme",
        order: 2,
      }),
    );
    try {
      const entry = listContextMenuItems("workspace").find(
        (c) => c.command === "acme.toggle",
      );
      expect(entry?.group).toBe("acme");
      expect(entry?.order).toBe(2);
      expect(entry?.checked).toBe(checked);
    } finally {
      d.dispose();
    }
  });
});

// ── buildContextMenuEntries (pure builder) ──────────────────────────────────

const keys = {} as ContextKeys;
const wsTarget = { id: "ws_1", name: "One" } as Workspace;

function contribution(
  command: string,
  extra?: Partial<ContextMenuContribution<"workspace">>,
): ContextMenuContribution<"workspace"> {
  return { surface: "workspace", command, ...extra };
}

function build(
  items: ContextMenuContribution<"workspace">[],
  dispatch: (command: string, target: Workspace) => void = () => {},
) {
  return buildContextMenuEntries(
    items,
    keys,
    wsTarget,
    (c) => `label:${c}`,
    dispatch,
  );
}

function labels(entries: ReturnType<typeof build>): string[] {
  return entries.map((e) => ("label" in e ? e.label : "—"));
}

describe("buildContextMenuEntries", () => {
  it("hides items whose when returns false and keeps those without when", () => {
    const entries = build([
      contribution("a.show"),
      contribution("a.hide", { when: () => false }),
    ]);
    expect(labels(entries)).toEqual(["label:a.show"]);
  });

  it("passes keys and the target to when", () => {
    const when = vi.fn().mockReturnValue(true);
    build([contribution("a.x", { when })]);
    expect(when).toHaveBeenCalledWith(keys, wsTarget);
  });

  it("prefers the explicit label, falling back to resolveLabel", () => {
    const entries = build([
      contribution("a.explicit", { label: "Explicit" }),
      contribution("a.fallback"),
    ]);
    expect(labels(entries)).toEqual(["Explicit", "label:a.fallback"]);
  });

  it("separates groups, sorted lexically, with default group 9_default last", () => {
    const entries = build([
      contribution("a.default"), // no group → 9_default
      contribution("a.early", { group: "1_first" }),
    ]);
    expect(
      entries.map((e) => ("type" in e ? e.type : "label" in e ? e.label : "")),
    ).toEqual(["label:a.early", "separator", "label:a.default"]);
  });

  it("does not separate items within the same group and sorts them by order", () => {
    const entries = build([
      contribution("a.second", { group: "g", order: 2 }),
      contribution("a.first", { group: "g", order: 1 }),
    ]);
    expect(labels(entries)).toEqual(["label:a.first", "label:a.second"]);
  });

  it("evaluates checked per row and leaves it undefined when absent", () => {
    const entries = build([
      contribution("a.on", { checked: (_k, ws) => ws.id === "ws_1" }),
      contribution("a.plain"),
    ]) as MenuItem[];
    expect(entries[0].checked).toBe(true);
    expect(entries[1].checked).toBeUndefined();
  });

  it("carries the icon through and leaves it undefined when absent", () => {
    const icon = "globe-icon" as unknown as ContextMenuContribution["icon"];
    const entries = build([
      contribution("a.icon", { icon }),
      contribution("a.plain"),
    ]) as MenuItem[];
    expect(entries[0].icon).toBe(icon);
    expect(entries[1].icon).toBeUndefined();
  });

  it("dispatches the command with the target when a row runs", () => {
    const dispatch = vi.fn();
    const entries = build([contribution("a.run")], dispatch) as MenuItem[];
    entries[0].run?.();
    expect(dispatch).toHaveBeenCalledWith("a.run", wsTarget);
  });

  it("returns no leading separator when the first group is empty after when-filtering", () => {
    const entries = build([
      contribution("a.hidden", { group: "1_first", when: () => false }),
      contribution("a.visible", { group: "2_second" }),
    ]);
    expect(labels(entries)).toEqual(["label:a.visible"]);
  });
});

describe("expandContributionPlaceholders", () => {
  const row = (label: string): MenuItem => ({ label, run: () => {} });

  it("splices contributed rows in at the placeholder", () => {
    const out = expandContributionPlaceholders(
      [
        row("Open"),
        { type: "contributions" },
        { type: "separator" },
        row("Copy"),
      ],
      [row("Open in Viewer")],
    );
    expect(entryLabels(out)).toEqual([
      "Open",
      "Open in Viewer",
      "<separator>",
      "Copy",
    ]);
  });

  it("appends after a separator when the caller left no placeholder", () => {
    const out = expandContributionPlaceholders(
      [row("Open"), row("Copy")],
      [row("Open in Viewer")],
    );
    expect(entryLabels(out)).toEqual([
      "Open",
      "Copy",
      "<separator>",
      "Open in Viewer",
    ]);
  });

  it("removes the placeholder but keeps the caller's own separator", () => {
    // The separator divides the caller's *own* groups (link actions from
    // clipboard actions), so an empty expansion must leave the menu looking
    // exactly as it did before contributions existed.
    const out = expandContributionPlaceholders(
      [
        row("Open"),
        { type: "contributions" },
        { type: "separator" },
        row("Copy"),
      ],
      [],
    );
    expect(entryLabels(out)).toEqual(["Open", "<separator>", "Copy"]);
  });

  it("collapses the doubled separator an empty expansion leaves behind", () => {
    const out = expandContributionPlaceholders(
      [
        row("Open"),
        { type: "separator" },
        { type: "contributions" },
        { type: "separator" },
        row("Copy"),
      ],
      [],
    );
    expect(entryLabels(out)).toEqual(["Open", "<separator>", "Copy"]);
  });

  it("never leaves two separators in a row, or one at either end", () => {
    const out = expandContributionPlaceholders(
      [
        { type: "separator" },
        row("Open"),
        { type: "separator" },
        { type: "contributions" },
        { type: "separator" },
        row("Copy"),
        { type: "separator" },
      ],
      [],
    );
    expect(entryLabels(out)).toEqual(["Open", "<separator>", "Copy"]);
  });

  it("leaves a menu with neither placeholder nor contributions untouched", () => {
    const items: MenuEntry[] = [
      row("Open"),
      { type: "separator" },
      row("Copy"),
    ];
    expect(entryLabels(expandContributionPlaceholders(items, []))).toEqual([
      "Open",
      "<separator>",
      "Copy",
    ]);
  });
});

describe('contextMenuEntriesFor: deprecated "terminal/link" shim', () => {
  function linkTarget(
    source: MenuContext["link"]["source"],
  ): MenuContext["link"] {
    return { kind: "url", text: "https://example.com", source };
  }

  it("fires a legacy terminal/link contribution for a terminal-sourced link", () => {
    const d = registerContextMenuItem({
      surface: "terminal/link",
      command: "legacy.open",
      label: "Legacy Open",
    });
    try {
      const entries = contextMenuEntriesFor(
        "link",
        linkTarget({ surface: "terminal", terminalId: "t1" }),
      );
      expect(entryLabels(entries)).toEqual(["Legacy Open"]);
    } finally {
      d.dispose();
    }
  });

  it("does not fire it for a link sourced anywhere else", () => {
    const d = registerContextMenuItem({
      surface: "terminal/link",
      command: "legacy.open",
      label: "Legacy Open",
    });
    try {
      const entries = contextMenuEntriesFor(
        "link",
        linkTarget({ surface: "chat", sessionId: "s1" }),
      );
      expect(entries).toEqual([]);
    } finally {
      d.dispose();
    }
  });

  it("passes the legacy target shape, not the new one, to a legacy when()", () => {
    const seen: unknown[] = [];
    const d = registerContextMenuItem({
      surface: "terminal/link",
      command: "legacy.open",
      label: "Legacy Open",
      when: (_keys, target) => {
        seen.push(target);
        return true;
      },
    });
    try {
      contextMenuEntriesFor(
        "link",
        linkTarget({ surface: "terminal", terminalId: "t7" }),
      );
      expect(seen).toEqual([
        { terminalId: "t7", kind: "url", text: "https://example.com" },
      ]);
    } finally {
      d.dispose();
    }
  });

  it("separates migrated rows from legacy ones, migrated first", () => {
    const migrated = registerContextMenuItem({
      surface: "link",
      command: "new.open",
      label: "New Open",
    });
    const legacy = registerContextMenuItem({
      surface: "terminal/link",
      command: "legacy.open",
      label: "Legacy Open",
    });
    try {
      const entries = contextMenuEntriesFor(
        "link",
        linkTarget({ surface: "terminal", terminalId: "t1" }),
      );
      expect(entryLabels(entries)).toEqual([
        "New Open",
        "<separator>",
        "Legacy Open",
      ]);
    } finally {
      migrated.dispose();
      legacy.dispose();
    }
  });
});
