import type { ExtensionContext, Workspace } from "@silo-code/sdk";
import { describe, it, expect, vi } from "vitest";
import type { GitWorktree } from "@silo-code/git-api";
import {
  clearSuppressedNewWorktreeNotification,
  notifyNewWorktree,
  suppressNewWorktreeNotification,
} from "./notify-new-worktree";

function wt(overrides: Partial<GitWorktree>): GitWorktree {
  return {
    path: "/repo",
    head: "abc",
    branch: "main",
    isMain: false,
    detached: false,
    bare: false,
    locked: null,
    prunable: null,
    ...overrides,
  };
}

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
  addFolder: ReturnType<typeof vi.fn>;
} {
  const notify = vi.fn();
  const addFolder = vi.fn();
  const workspaces = open.map(
    (ws) => ({ name: "Test Workspace", ...ws }) as unknown as Workspace,
  );
  const ctx = {
    ui: { notify },
    workspaces: {
      get: (id: string) => workspaces.find((w) => w.id === id),
      addFolder,
      getState: () => ({ open: workspaces, activeId: opts.activeId ?? null }),
    },
  } as unknown as ExtensionContext;
  return { ctx, notify, addFolder };
}

// The de-dup set is module-level (session-lifetime, internal to the module)
// and keyed on the worktree path, so each test uses a distinct worktree path
// to avoid cross-test interference.
let wtCounter = 0;
function wtPath(): string {
  wtCounter += 1;
  return `/w/repo-feat${wtCounter}`;
}

describe("notifyNewWorktree", () => {
  it("notifies for a newly appeared worktree in the active workspace, offering to add it", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify, addFolder } = mockCtx(
      [{ id: "ws1", folder: "/w/repo" }],
      { activeId: "ws1" },
    );

    notifyNewWorktree(ctx, "/w/repo", feat);

    // Active workspace — no name suffix needed, it's unambiguous.
    expect(notify).toHaveBeenCalledWith(
      "info",
      `"${p.slice("/w/".length)}" (feat) was created. Add it to your workspace?`,
      expect.objectContaining({ title: "New worktree detected" }),
    );

    const options = notify.mock.calls[0]![2];
    options.actions[0].run();
    expect(addFolder).toHaveBeenCalledWith("ws1", p);
  });

  it("names the workspace when it isn't the active one, so 'Add to workspace' isn't ambiguous", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify } = mockCtx(
      [{ id: "ws1", folder: "/w/repo", name: "Backend API" }],
      { activeId: "some-other-workspace" },
    );

    notifyNewWorktree(ctx, "/w/repo", feat);

    expect(notify).toHaveBeenCalledWith(
      "info",
      `"${p.slice("/w/".length)}" (feat) was created in "Backend API". Add it to your workspace?`,
      expect.objectContaining({ title: "New worktree detected" }),
    );
  });

  it("notifies once when several open workspaces can see the same repo", () => {
    // The regression this function exists to prevent: one `git worktree add`
    // in a repo that is the primary folder of one workspace and an extra
    // folder of another used to produce one toast per workspace.
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify } = mockCtx(
      [
        { id: "ws1", folder: "/w/repo", name: "Repo" },
        { id: "ws2", folder: "/w/other", extraFolders: ["/w/repo"] },
      ],
      { activeId: "ws2" },
    );

    notifyNewWorktree(ctx, "/w/repo", feat);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("targets the active workspace when it's one of the candidates", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify, addFolder } = mockCtx(
      [
        { id: "ws1", folder: "/w/repo", name: "Repo" },
        { id: "ws2", folder: "/w/other", extraFolders: ["/w/repo"] },
      ],
      { activeId: "ws2" },
    );

    notifyNewWorktree(ctx, "/w/repo", feat);

    notify.mock.calls[0]![2].actions[0].run();
    expect(addFolder).toHaveBeenCalledWith("ws2", p);
  });

  it("falls back to the first candidate (and names it) when no candidate is active", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify, addFolder } = mockCtx(
      [
        { id: "ws1", folder: "/w/repo", name: "Repo" },
        { id: "ws2", folder: "/w/other", extraFolders: ["/w/repo"] },
      ],
      { activeId: "ws-unrelated" },
    );

    notifyNewWorktree(ctx, "/w/repo", feat);

    expect(notify.mock.calls[0]![1]).toContain('in "Repo"');
    notify.mock.calls[0]![2].actions[0].run();
    expect(addFolder).toHaveBeenCalledWith("ws1", p);
  });

  it("skips a worktree already open as a workspace folder", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify } = mockCtx([
      { id: "ws1", folder: "/w/repo", extraFolders: [p] },
    ]);

    notifyNewWorktree(ctx, "/w/repo", feat);
    expect(notify).not.toHaveBeenCalled();
  });

  it("skips a worktree already open in a *different* workspace that sees the repo", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify } = mockCtx(
      [
        { id: "ws1", folder: "/w/repo" },
        { id: "ws2", folder: "/w/other", extraFolders: ["/w/repo", p] },
      ],
      { activeId: "ws1" },
    );

    notifyNewWorktree(ctx, "/w/repo", feat);
    expect(notify).not.toHaveBeenCalled();
  });

  it("does nothing when no open workspace can see the repo", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify } = mockCtx([{ id: "ws1", folder: "/w/elsewhere" }]);

    notifyNewWorktree(ctx, "/w/repo", feat);
    expect(notify).not.toHaveBeenCalled();
  });

  it("does not re-notify the same worktree twice in a session", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify } = mockCtx([{ id: "ws1", folder: "/w/repo" }], {
      activeId: "ws1",
    });

    notifyNewWorktree(ctx, "/w/repo", feat);
    notifyNewWorktree(ctx, "/w/repo", feat);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("de-dups per worktree path across workspaces, so a second workspace doesn't re-toast", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });

    const a = mockCtx([{ id: "wsA", folder: "/w/repo" }], { activeId: "wsA" });
    notifyNewWorktree(a.ctx, "/w/repo", feat);
    expect(a.notify).toHaveBeenCalledTimes(1);

    const b = mockCtx([{ id: "wsB", folder: "/w/repo" }], { activeId: "wsB" });
    notifyNewWorktree(b.ctx, "/w/repo", feat);
    expect(b.notify).not.toHaveBeenCalled();
  });

  it("suppresses a self-initiated creation (e.g. WorktreeManager.create()) once, then resumes for the next one", () => {
    // WorktreeManager.create() calls this before its own await store.addWorktree()
    // returns — the mutator's trailing refresh fires onWorktreeAdded (and thus
    // this function) before the caller's own ctx.workspaces.addFolder() line
    // ever runs, so the "already open" check below can't suppress it in time.
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify } = mockCtx([{ id: "ws1", folder: "/w/repo" }], {
      activeId: "ws1",
    });

    suppressNewWorktreeNotification(p);
    notifyNewWorktree(ctx, "/w/repo", feat);
    expect(notify).not.toHaveBeenCalled();

    // The suppression is consumed, not sticky — a later, genuinely external
    // creation at the same path (a different call, same session) still fires.
    notifyNewWorktree(ctx, "/w/repo", feat);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("clearSuppressedNewWorktreeNotification undoes a suppression that never fired (e.g. the create failed)", () => {
    const p = wtPath();
    const feat = wt({ path: p, branch: "feat" });
    const { ctx, notify } = mockCtx([{ id: "ws1", folder: "/w/repo" }], {
      activeId: "ws1",
    });

    suppressNewWorktreeNotification(p);
    clearSuppressedNewWorktreeNotification(p);

    notifyNewWorktree(ctx, "/w/repo", feat);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
