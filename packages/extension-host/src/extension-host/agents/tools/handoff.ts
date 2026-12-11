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
import { getAgentProfiles } from "../../../state/agent-profiles";
import type { AgentProfile } from "../../../state/types";
import { startAgentProfile } from "../agent-profile-start";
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
 * Pure, so the resolution rules are testable without a dock or a store.
 */
export function resolveHandoffTarget(input: {
  readonly hint?: string;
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
    // No preference: the user's default Chat profile, else the first one.
    const fallback =
      candidates.find((p) => p.default) ?? (candidates[0] as AgentProfile);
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
  wrongWorkspace:
    "Nothing was handed off: the user has switched to a different workspace " +
    "since this turn began, and Silo will not open a tab in the wrong one. " +
    "Tell the user what you wanted to hand off so they can ask again.",
  refused: (message: string): string => `Nothing was handed off: ${message}`,
  /** The success case, worded so the model does not claim work has started. */
  opened: (label: string): string =>
    `Opened a new ${label} tab with your text in its composer. ` +
    `**It has not been sent** — the user has to press send, and may edit it ` +
    `first. Do not report this work as in progress or wait for a result.`,
} as const;

/** Everything `run` reaches for, injected so the tool is testable. */
export interface HandoffDeps {
  readonly profiles: () => readonly AgentProfile[];
  readonly activeWorkspaceId: () => string | null;
  readonly start: typeof startAgentProfile;
  readonly openPanel: (kindId: string, params: Record<string, unknown>) => void;
  readonly log: (message: string) => void;
}

const liveDeps: HandoffDeps = {
  profiles: () => getAgentProfiles(),
  activeWorkspaceId: () => store.activeWorkspaceId,
  start: startAgentProfile,
  openPanel: (kindId, params) => getLayoutService().openPanel(kindId, params),
  log: (message) => agentsChannel.info(`silo_handoff: ${message}`),
};

/** A refusal the model can read and act on, never a thrown error. */
function refuse(text: string): AgentToolResult {
  return { text, isError: true };
}

/** The tool body. `deps` is injected only by tests. */
export async function runHandoff(
  args: AgentToolArgs,
  caller: AgentMcpCaller,
  deps: HandoffDeps = liveDeps,
): Promise<AgentToolResult> {
  const prompt = str(args.prompt)?.trim();
  if (!prompt) {
    deps.log("refused — no prompt text");
    return refuse(handoffText.noPrompt);
  }

  const target = resolveHandoffTarget({
    hint: str(args.agent),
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

  // The caller's workspace, not the focused one. A turn outlives the user's
  // attention, and `openPanel` targets whichever dock is active *now* — the
  // same race `profile-commands.ts` guards after it once opened a panel in the
  // wrong workspace for real. Checked here and again after the await below.
  if (deps.activeWorkspaceId() !== caller.workspaceId) {
    deps.log("refused — caller's workspace is no longer active");
    return refuse(handoffText.wrongWorkspace);
  }

  const start = await deps.start(target.profile, caller.workspaceId);
  if (deps.activeWorkspaceId() !== caller.workspaceId) {
    deps.log("refused — workspace changed while resolving the profile");
    return refuse(handoffText.wrongWorkspace);
  }
  if (start.outcome === "refused") {
    deps.log(`refused — ${start.message}`);
    return refuse(handoffText.refused(start.message));
  }
  if (start.outcome !== "panel") {
    // `cancelled` (no workspace, or a folder prompt the user dismissed) and
    // `terminal` (impossible: `chatProfiles` filtered those out) both land
    // here. Neither opens a Chat composer, so neither is a handoff.
    deps.log(`refused — start outcome was "${start.outcome}"`);
    return refuse(handoffText.refused("Silo could not open a Chat tab."));
  }

  deps.openPanel(start.panelKindId, { ...start.params, draft: prompt });
  deps.log(`opened a ${target.profile.label} tab (unsent)`);
  return handoffText.opened(target.profile.label);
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
