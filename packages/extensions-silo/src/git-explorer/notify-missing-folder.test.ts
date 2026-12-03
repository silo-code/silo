import type { ExtensionContext, Workspace } from "@silo-code/sdk";
import { describe, it, expect, vi } from "vitest";
import { notifyMissingFolder } from "./notify-missing-folder";

interface WsSpec {
  id: string;
  folder: string;
  extraFolders?: string[];
  name?: string;
}

function mockCtx(
  open: WsSpec[],
  opts: { activeId?: string | null } = {},
): {
  ctx: ExtensionContext;
  notify: ReturnType<typeof vi.fn>;
  removeFolder: ReturnType<typeof vi.fn>;
} {
  const notify = vi.fn();
  const removeFolder = vi.fn();
  const workspaces = open.map(
    (ws) => ({ name: "Test Workspace", ...ws }) as unknown as Workspace,
  );
  const ctx = {
    ui: { notify },
    workspaces: {
      get: (id: string) => workspaces.find((w) => w.id === id),
      removeFolder,
      getState: () => ({ open: workspaces, activeId: opts.activeId ?? null }),
    },
  } as unknown as ExtensionContext;
  return { ctx, notify, removeFolder };
}

// The de-dup set is module-level (session-lifetime) and keyed on the folder
// path, so each test uses a distinct folder to avoid cross-test interference.
let folderCounter = 0;
function folderPath(): string {
  folderCounter += 1;
  return `/w/gone${folderCounter}`;
}

describe("notifyMissingFolder", () => {
  it("notifies for a missing extra folder in the active workspace, offering to remove it", () => {
    const f = folderPath();
    const { ctx, notify, removeFolder } = mockCtx(
      [{ id: "ws1", folder: "/w/repo", extraFolders: [f] }],
      { activeId: "ws1" },
    );

    notifyMissingFolder(ctx, f);

    // Active workspace — no name suffix needed, it's unambiguous.
    expect(notify).toHaveBeenCalledWith(
      "warn",
      `"${f.slice("/w/".length)}" could not be found. Remove it from the workspace?`,
      expect.objectContaining({ title: "Workspace folder not found" }),
    );

    const options = notify.mock.calls[0]![2];
    options.actions[0].run();
    expect(removeFolder).toHaveBeenCalledWith("ws1", f);
  });

  it("names the workspace when it isn't the active one, so 'Remove folder' isn't ambiguous", () => {
    const f = folderPath();
    const { ctx, notify } = mockCtx(
      [
        {
          id: "ws1",
          folder: "/w/repo",
          extraFolders: [f],
          name: "Backend API",
        },
      ],
      { activeId: "some-other-workspace" },
    );

    notifyMissingFolder(ctx, f);

    expect(notify).toHaveBeenCalledWith(
      "warn",
      `"${f.slice("/w/".length)}" could not be found from "Backend API". Remove it from the workspace?`,
      expect.objectContaining({ title: "Workspace folder not found" }),
    );
  });

  it("notifies once when the folder is open in several workspaces, and removes it from all of them", () => {
    // The regression this guards: a worktree the user accepted into two
    // workspaces used to produce one "could not be found" toast per
    // workspace when it was deleted.
    const f = folderPath();
    const { ctx, notify, removeFolder } = mockCtx(
      [
        { id: "ws1", folder: "/w/repo", extraFolders: [f] },
        { id: "ws2", folder: "/w/other", extraFolders: [f] },
      ],
      { activeId: "ws1" },
    );

    notifyMissingFolder(ctx, f);

    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]![1]).toBe(
      `"${f.slice("/w/".length)}" could not be found. Remove it from all 2 workspaces?`,
    );

    notify.mock.calls[0]![2].actions[0].run();
    expect(removeFolder).toHaveBeenCalledWith("ws1", f);
    expect(removeFolder).toHaveBeenCalledWith("ws2", f);
  });

  it("never notifies for a workspace's primary folder", () => {
    const { ctx, notify } = mockCtx([{ id: "ws1", folder: "/w/repo" }], {
      activeId: "ws1",
    });
    notifyMissingFolder(ctx, "/w/repo");
    expect(notify).not.toHaveBeenCalled();
  });

  it("skips a folder that's already been removed from the workspace by the time this fires", () => {
    // Guards against the race in confirmAndRemoveWorktree: it calls
    // ctx.workspaces.removeFolder synchronously, before the disk removal
    // completes, so a read already in flight for that same folder can
    // resolve with `missing: true` afterward. Re-checking live
    // `extraFolders` membership means that in-flight resolution is a no-op
    // instead of a spurious "remove it?" toast for a folder already gone.
    const f = folderPath();
    const { ctx, notify } = mockCtx(
      [{ id: "ws1", folder: "/w/repo" }], // no extraFolders — already removed
      { activeId: "ws1" },
    );
    notifyMissingFolder(ctx, f);
    expect(notify).not.toHaveBeenCalled();
  });

  it("does not re-notify a folder already in the session set", () => {
    const f = folderPath();
    const { ctx, notify } = mockCtx(
      [{ id: "ws1", folder: "/w/repo", extraFolders: [f] }],
      { activeId: "ws1" },
    );
    notifyMissingFolder(ctx, f);
    notifyMissingFolder(ctx, f);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("notifies once per missing folder when there are several", () => {
    const a = folderPath();
    const b = folderPath();
    const { ctx, notify } = mockCtx(
      [{ id: "ws1", folder: "/w/repo", extraFolders: [a, b] }],
      { activeId: "ws1" },
    );
    notifyMissingFolder(ctx, a);
    notifyMissingFolder(ctx, b);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("de-dups per folder across workspaces, so a second workspace doesn't re-toast", () => {
    const f = folderPath();

    const a = mockCtx([{ id: "wsA", folder: "/w/repo", extraFolders: [f] }], {
      activeId: "wsA",
    });
    notifyMissingFolder(a.ctx, f);
    expect(a.notify).toHaveBeenCalledTimes(1);

    const b = mockCtx([{ id: "wsB", folder: "/w/repo", extraFolders: [f] }], {
      activeId: "wsB",
    });
    notifyMissingFolder(b.ctx, f);
    expect(b.notify).not.toHaveBeenCalled();
  });

  it("does nothing when no workspace is open", () => {
    const { ctx, notify } = mockCtx([]);
    notifyMissingFolder(ctx, folderPath());
    expect(notify).not.toHaveBeenCalled();
  });
});
