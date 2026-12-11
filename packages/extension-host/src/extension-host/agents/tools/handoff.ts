/**
 * `silo_handoff` — hand work to a new Chat tab (RFC 0070 phase 2a).
 *
 * The agent supplies prompt text and, optionally, which agent should get it.
 * Silo opens a Chat tab with that text **already in the composer** and returns
 * at once. The user presses send.
 *
 * ## Why it stops short of sending
 *
 * This is the design decision the whole phase turns on, so it is worth stating
 * where someone will find it.
 *
 * Silo asks no permission for its own tools (RFC 0070 §5), and the agent's own
 * permission flow is not a substitute — claude and copilot ask before an MCP
 * tool call, but **codex, cursor and opencode ask nothing at all** and have no
 * setting a user can switch on. A tool that *started* another agent's turn
 * would therefore spend the user's money with nobody in the loop, on three of
 * five agents.
 *
 * Seeding a tab spends a **local CLI process** — `startAgentProfile` resolves a
 * Chat profile to panel parameters without creating a session, and the panel
 * creates one on mount without prompting it. No model is reached until a human
 * acts. That is what makes this tool safe to ship under a no-consent policy,
 * and it is why `spawn_thread` (which does prompt a model unattended) is a
 * separate phase with its own decision to take.
 *
 * ## What it deliberately does not do
 *
 * - **No session Silo owns**, so no registry, no depth cap, no parent chain,
 *   no lifecycle rule. The tab is an ordinary Chat panel and inherits
 *   everything one gets, including reopening after a restart.
 * - **No tab id returned.** There is nothing useful an agent can do with one
 *   until it can address tabs, which is a later phase.
 */

import { getLayoutService } from "../../layout-service";
import { store } from "../../../state/store";
import { addPanelRecord } from "../../../state/workspaces";
import { getAgentProfiles } from "../../../state/agent-profiles";
import type { AgentProfile } from "../../../state/types";
import {
  chatProfileHostParams,
  resolveChatProfileHost,
} from "../chat-profile-host";
import { agentsChannel } from "../agents-channel";
import type {
  AgentMcpCaller,
  AgentTool,
  AgentToolArgs,
  AgentToolResult,
} from "../agent-tool-registry";

/** A string argument, or `undefined` for anything else. */
function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** Only Chat profiles can host a handoff; a Terminal profile has no composer. */
function chatProfiles(
  profiles: readonly AgentProfile[],
): readonly AgentProfile[] {
  return profiles.filter((p) => p.launch?.interface === "chat");
}

/**
 * Which profile should receive the handoff.
 *
 * `hint` is a **catalog agent id** (`"claude"`, `"codex"`, …), never a profile
 * id and never a panel: an agent that has to know the user's profile names — or
 * that a panel called `agents-chat-panel` exists — is coupled to a
 * configuration it cannot see. On a miss the caller is told what *is* available
 * rather than being left to guess, which is the same list-first rule the
 * workspace tools will use.
 *
 * **With no hint the caller's own profile wins, not the user's default.** A
 * handoff is most often "continue this in a separate conversation", and the
 * profile the user picked for the work in hand is the right one for more of it.
 * Taking the global default instead can silently cross accounts — observed in
 * testing, where a tab on a personal Claude profile handed off to a work one —
 * and the user never asked for that.
 *
 * Pure, so the resolution rules are testable without a dock or a store.
 */
export function resolveHandoffTarget(input: {
  readonly hint?: string;
  readonly callerProfileId?: string;
  readonly profiles: readonly AgentProfile[];
}):
  | { readonly ok: true; readonly profile: AgentProfile }
  | { readonly ok: false; readonly available: readonly string[] } {
  const candidates = chatProfiles(input.profiles);
  const available = [
    ...new Set(
      candidates
        .map((p) => p.assumedAgentId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  if (candidates.length === 0) return { ok: false, available };

  const hint = input.hint?.trim().toLowerCase();
  if (!hint) {
    // The caller's own profile first, then the user's default, then anything.
    // The caller's profile may have been deleted or switched to the Terminal
    // arm mid-session, which is why this falls through rather than failing.
    const fallback =
      candidates.find((p) => p.id === input.callerProfileId) ??
      candidates.find((p) => p.default) ??
      (candidates[0] as AgentProfile);
    return { ok: true, profile: fallback };
  }

  const match = candidates.find(
    (p) => p.assumedAgentId?.toLowerCase() === hint,
  );
  return match ? { ok: true, profile: match } : { ok: false, available };
}

/**
 * The sentences the **model** reads. Exported because they are the tool's real
 * interface: a refusal that does not name the thing to fix produces a retry
 * loop, and a success that reads as "it is running now" makes the agent lie to
 * the user about work that has not started.
 */
export const handoffText = {
  noPrompt:
    "Nothing was handed off: call silo_handoff with a `prompt` string " +
    "containing the work to pass on.",
  noChatProfile:
    "Nothing was handed off: this Silo install has no Chat agent profile to " +
    "open. The user can add one in Settings → Agents.",
  unknownAgent: (hint: string, available: readonly string[]): string =>
    available.length === 0
      ? `No Chat agent profile matches "${hint}", and none are configured.`
      : `No Chat agent profile matches "${hint}". Available: ` +
        `${available.join(", ")}. Call silo_handoff again with one of those, ` +
        `or omit \`agent\` to use the user's default.`,
  refused: (message: string): string => `Nothing was handed off: ${message}`,
  /** The success case, worded so the model does not claim work has started. */
  opened: (label: string): string =>
    `Opened a new ${label} tab with your text in its composer. ` +
    `**It has not been sent** — the user has to press send, and may edit it ` +
    `first. Do not report this work as in progress or wait for a result.`,
  /**
   * The user is in a different workspace, so the tab is waiting rather than in
   * front of them. Said plainly: an agent that reports "opened a tab" when the
   * user cannot see one has told them something false.
   */
  openedInBackground: (label: string, workspace: string): string =>
    `Queued a new ${label} tab in the "${workspace}" workspace, with your ` +
    `text in its composer. The user is in a different workspace right now, ` +
    `so **they will not see it until they switch back** — and it has not ` +
    `been sent either way. Tell them where it is. Do not wait for a result.`,
} as const;

/** Everything `run` reaches for, injected so the tool is testable. */
export interface HandoffDeps {
  readonly profiles: () => readonly AgentProfile[];
  readonly activeWorkspaceId: () => string | null;
  /** The dock-panel kind that hosts a Chat profile, or `undefined` if none is
   *  installed. */
  readonly chatHost: () => { id: string } | undefined;
  /** A workspace's name and primary folder. `null` when it is gone. */
  readonly workspace: (id: string) => { name: string; folder: string } | null;
  /** Put the tab in front of the user — the caller's workspace is active. */
  readonly openPanel: (kindId: string, params: Record<string, unknown>) => void;
  /** Leave the tab waiting in a workspace the user is not looking at. */
  readonly addRecord: (
    workspaceId: string,
    kindId: string,
    params: Record<string, unknown>,
  ) => void;
  readonly log: (message: string) => void;
}

const liveDeps: HandoffDeps = {
  profiles: () => getAgentProfiles(),
  activeWorkspaceId: () => store.activeWorkspaceId,
  chatHost: () => resolveChatProfileHost(),
  workspace: (id) => {
    const ws = store.workspaces[id];
    return ws ? { name: ws.name, folder: ws.folder } : null;
  },
  openPanel: (kindId, params) => getLayoutService().openPanel(kindId, params),
  // A recorded panel with no saved geometry is floated in when its workspace's
  // dock next mounts (RFC 0041), which is how a tab lands in a workspace whose
  // dock does not exist right now. The same route a background agent launch
  // already uses for a terminal.
  addRecord: (workspaceId, kindId, params) => {
    addPanelRecord(workspaceId, {
      id: crypto.randomUUID(),
      kindId,
      state: params,
    });
  },
  log: (message) => agentsChannel.info(`silo_handoff: ${message}`),
};

/** A refusal the model can read and act on, never a thrown error. */
function refuse(text: string): AgentToolResult {
  return { text, isError: true };
}

/**
 * The tool body. `deps` is injected only by tests.
 *
 * **Synchronous on purpose.** An earlier version routed through
 * `startAgentProfile`, which resolves the folder to run in — and prompts the
 * user with a modal when a workspace has more than one. That is wrong for a tab
 * nobody asked for: a picker would appear over whatever the user is doing, for
 * a workspace they may not even be in. So the folder is taken directly, which
 * also removes the `await` and with it a race the previous version needed two
 * workspace checks to cover.
 *
 * **Which folder, corrected.** This first took the workspace's *primary*
 * folder, which is right only in a single-root workspace. With a second root or
 * a worktree in play, a handoff from a tab working in one of those opened a tab
 * pointed at the primary — and because the picker is suppressed here, it did so
 * with nothing to tell the user. The caller's own `cwd` is taken instead, so a
 * handoff stays in the folder the work is in. Suppressing the picker is still
 * right; it just has to mean "inherit the caller's answer", not "ignore the
 * question".
 */
export function runHandoff(
  args: AgentToolArgs,
  caller: AgentMcpCaller,
  deps: HandoffDeps = liveDeps,
): AgentToolResult {
  const prompt = str(args.prompt)?.trim();
  if (!prompt) {
    deps.log("refused — no prompt text");
    return refuse(handoffText.noPrompt);
  }

  const target = resolveHandoffTarget({
    hint: str(args.agent),
    callerProfileId: caller.profileId,
    profiles: deps.profiles(),
  });
  if (!target.ok) {
    const hint = str(args.agent)?.trim();
    deps.log(`refused — no profile for ${hint ?? "(default)"}`);
    return refuse(
      hint
        ? handoffText.unknownAgent(hint, target.available)
        : handoffText.noChatProfile,
    );
  }

  const kind = deps.chatHost();
  if (!kind) {
    deps.log("refused — no Chat panel kind is registered");
    return refuse(handoffText.noChatProfile);
  }

  const ws = deps.workspace(caller.workspaceId);
  if (!ws) {
    deps.log("refused — the caller's workspace is gone");
    return refuse(handoffText.refused("that workspace no longer exists."));
  }

  // The **caller's own folder**, not the workspace's primary one. In a
  // multi-root workspace (a second root, a worktree) those differ, and the
  // primary is wrong in precisely the case the user would most want carried
  // over: a tab working in a worktree hands off to a tab working in the same
  // worktree. The failure this replaces was silent — the folder picker is
  // suppressed here on purpose (see `runHandoff`'s header), so a handoff that
  // took the primary folder opened a tab pointed somewhere else with nothing
  // to tell the user it had. `caller.cwd` is the folder the session was
  // actually launched in; `ws.folder` remains the backstop for a caller
  // predating the field.
  const params = {
    ...chatProfileHostParams(target.profile, caller.cwd || ws.folder),
    draft: prompt,
  };
  const label = target.profile.label;

  // The caller's workspace, never the focused one. If the user has moved on,
  // the tab is recorded where it belongs and appears when they come back —
  // rather than being refused, or worse, opened in front of them in a
  // workspace it has nothing to do with.
  if (deps.activeWorkspaceId() === caller.workspaceId) {
    deps.openPanel(kind.id, params);
    deps.log(`opened a ${label} tab (unsent)`);
    return handoffText.opened(label);
  }

  deps.addRecord(caller.workspaceId, kind.id, params);
  deps.log(`queued a ${label} tab in "${ws.name}" (background, unsent)`);
  return handoffText.openedInBackground(label, ws.name);
}

export const HANDOFF_TOOL: AgentTool = {
  name: "silo_handoff",
  title: "Hand off to another agent",
  description:
    "Hand work to a new Silo Chat tab. Opens a tab with your text already in " +
    "its composer and returns immediately; the USER presses send, so the work " +
    "does not start until they do. Use it to pass a task to a different agent " +
    "or to split work into a separate conversation. Do not use it to run " +
    "something yourself, and do not wait for or report a result.",
  inputSchema: {
    type: "object",
    properties: {
      prompt: {
        type: "string",
        description: "The text to put in the new tab's composer.",
      },
      agent: {
        type: "string",
        description:
          'Optional. Which agent should receive it, e.g. "claude", ' +
          '"codex", "cursor". Omit for the user\'s default. If the name is ' +
          "not configured, the error lists what is.",
      },
    },
    required: ["prompt"],
  },
  run: (args, caller) => runHandoff(args, caller),
};
