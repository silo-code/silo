import type { ExtensionContext, Workspace } from "@silo-code/sdk";
import { path } from "@silo-code/sdk";
import { normalizeFolderPath, samePath } from "../git/worktree-utils";

// Called from the GitRepoStore's own `onFolderMissing` event (ADR 0037),
// wired once per *folder* in git/index.ts's activate() — so this fires for
// any open workspace, whether or not its Git panel has ever been mounted,
// and it's edge-triggered (the store only fires this once per transition
// into "missing", not on every subsequent poll), which is what makes the
// de-dup below effectively just a safety net rather than the primary
// mechanism it used to be.
//
// Like notify-new-worktree.ts, this notifies **once per folder** however many
// open workspaces hold it: a worktree the user accepted into two workspaces
// is one folder that vanished, not two problems, and the toast layer is
// global. "Remove folder" drops it from every workspace that still lists it —
// the directory is gone from disk, so there is no workspace for which keeping
// it is the right end state.

const notifiedMissingFolders = new Set<string>();

/** Workspaces holding `folder` as an *extra* folder — the only ones
 *  {@link WorkspaceService.removeFolder} can act on (it no-ops on a
 *  workspace's primary folder). */
function holdersOf(
  open: readonly Workspace[],
  folder: string,
): readonly Workspace[] {
  return open.filter((ws) =>
    (ws.extraFolders ?? []).some((f) => samePath(f, folder)),
  );
}

/**
 * Notify once per missing folder, with a one-click "Remove folder" action.
 * Only fires for a folder still in some open workspace's `extraFolders` —
 * never a workspace's primary folder ({@link WorkspaceService.removeFolder}
 * no-ops there), and never a folder that's already been removed by the time
 * this fires (e.g. the read that produced `onFolderMissing` was in flight
 * when the user removed this same folder via the Worktree Manager's own
 * Remove action, which drops it from the workspace before the disk delete
 * even finishes — re-checking live membership here avoids re-offering to
 * remove a folder that's already gone).
 */
export function notifyMissingFolder(
  ctx: ExtensionContext,
  folder: string,
): void {
  const state = ctx.workspaces.getState();
  const holders = holdersOf(state.open, folder);
  if (holders.length === 0) return;

  const key = normalizeFolderPath(folder);
  if (notifiedMissingFolders.has(key)) return;
  notifiedMissingFolders.add(key);

  // "Remove folder" can act on a workspace other than the one on screen — and
  // on more than one — so say what it will touch whenever that isn't
  // unambiguous from context.
  const multiple = holders.length > 1;
  const foundSuffix =
    !multiple && holders[0]!.id !== state.activeId
      ? ` from "${holders[0]!.name}"`
      : "";
  const question = multiple
    ? `Remove it from all ${holders.length} workspaces?`
    : "Remove it from the workspace?";
  ctx.ui.notify(
    "warn",
    `"${path.basename(folder)}" could not be found${foundSuffix}. ${question}`,
    {
      title: "Workspace folder not found",
      actions: [
        {
          label: "Remove folder",
          run: () => {
            for (const ws of holders)
              ctx.workspaces.removeFolder(ws.id, folder);
          },
        },
      ],
    },
  );
}
