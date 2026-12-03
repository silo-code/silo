import type { ExtensionContext, Workspace } from "@silo-code/sdk";
import { path } from "@silo-code/sdk";
import type { GitWorktree } from "@silo-code/git-api";
import { normalizeFolderPath, samePath } from "../git/worktree-utils";

// The reverse of notify-missing-folder.ts: instead of noticing a workspace
// folder that vanished on disk, this notices a linked worktree that
// *appeared* on disk since the last check (e.g. `git worktree add` run from
// a terminal by a coding agent) and offers to add it as a workspace folder.
// Called from the GitRepoStore's own `onWorktreeAdded` event (ADR 0037),
// wired once per *repo folder* in git/index.ts's activate() — so this fires
// for any open workspace, whether or not its Git panel has ever been mounted.
//
// Toasts are global, not workspace-scoped, so this notifies **once per
// worktree** no matter how many open workspaces can see the repo it belongs
// to. The same repo is routinely reachable from several workspaces (its own,
// plus any workspace holding it as an extra folder, plus a workspace rooted
// at an ancestor directory); keying the notification per workspace is what
// used to produce one toast per workspace for a single `git worktree add`.
// Which workspace the offer *targets* is resolved here instead (see
// `pickTarget`), so it doesn't depend on which subscription happened to fire.

const notifiedNewWorktrees = new Set<string>();

// A caller that both creates a worktree *and* adds it to the workspace right
// after (WorktreeManager's `create()`) can't rely on the "already open" check
// below to suppress this notification for its own creation: the tracker's
// trailing refresh fires `onWorktreeAdded` — and thus this function —
// synchronously, before the `await store.addWorktree(...)` that triggered it
// ever returns control to the caller's own `ctx.workspaces.addFolder(...)`
// line. Such a caller marks the path here first instead.
const suppressedOnce = new Set<string>();

/** Suppress the next `notifyNewWorktree` call for `worktreePath` — call this
 *  immediately before creating a worktree you're about to add to the
 *  workspace yourself, so the toast doesn't fire for your own creation. */
export function suppressNewWorktreeNotification(worktreePath: string): void {
  suppressedOnce.add(normalizeFolderPath(worktreePath));
}

/** Undo a suppression that never got consumed (e.g. the create failed, so
 *  `onWorktreeAdded` never fired for this path). */
export function clearSuppressedNewWorktreeNotification(
  worktreePath: string,
): void {
  suppressedOnce.delete(normalizeFolderPath(worktreePath));
}

/** Every folder a workspace has open — its primary plus any extras. */
function foldersOf(ws: Workspace): string[] {
  return [ws.folder, ...(ws.extraFolders ?? [])];
}

/**
 * The workspace a one-click "Add to workspace" should target: the active one
 * when it's a candidate (that's the window the user is looking at), otherwise
 * the first candidate in the user's own workspace order. Deterministic on
 * purpose — the old per-workspace wiring let whichever subscription fired
 * first decide, which isn't a decision the firing order should be making.
 */
function pickTarget(
  candidates: readonly Workspace[],
  activeId: string | null,
): Workspace | null {
  return candidates.find((ws) => ws.id === activeId) ?? candidates[0] ?? null;
}

/**
 * Notify once per newly appeared worktree of `repoFolder`, with a one-click
 * "Add to workspace" action.
 */
export function notifyNewWorktree(
  ctx: ExtensionContext,
  repoFolder: string,
  wt: GitWorktree,
): void {
  if (suppressedOnce.delete(normalizeFolderPath(wt.path))) return;

  const state = ctx.workspaces.getState();
  // Every open workspace that can see this repo — any of them is a legitimate
  // home for the new worktree, and all of them would otherwise toast.
  const candidates = state.open.filter((ws) =>
    foldersOf(ws).some((f) => samePath(f, repoFolder)),
  );
  if (candidates.length === 0) return;
  // Already open as a folder somewhere — nothing to offer.
  if (
    candidates.some((ws) => foldersOf(ws).some((f) => samePath(f, wt.path)))
  ) {
    return;
  }

  const key = normalizeFolderPath(wt.path);
  if (notifiedNewWorktrees.has(key)) return;

  const target = pickTarget(candidates, state.activeId);
  if (!target) return;
  notifiedNewWorktrees.add(key);

  const branchSuffix = wt.branch ? ` (${wt.branch})` : "";
  // "Add to workspace" always targets `target`, which can be a workspace
  // other than the one on screen. Name it explicitly whenever it isn't the
  // one you're currently looking at, so the action's target is never
  // ambiguous.
  const workspaceSuffix =
    target.id === state.activeId ? "" : ` in "${target.name}"`;
  ctx.ui.notify(
    "info",
    `"${path.basename(wt.path)}"${branchSuffix} was created${workspaceSuffix}. Add it to your workspace?`,
    {
      title: "New worktree detected",
      actions: [
        {
          label: "Add to workspace",
          run: () => ctx.workspaces.addFolder(target.id, wt.path),
        },
      ],
    },
  );
}
