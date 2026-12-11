import { describe, expect, it, vi } from "vitest";
import {
  HANDOFF_TOOL,
  handoffText,
  resolveHandoffTarget,
  runHandoff,
  type HandoffDeps,
} from "./handoff";
import type { AgentProfile } from "../../../state/types";
import type { AgentMcpCaller } from "../agent-tool-registry";

function profile(over: Partial<AgentProfile> = {}): AgentProfile {
  return {
    id: "claude-chat",
    label: "Claude (chat)",
    launch: { interface: "chat", command: "npx", args: ["claude-acp"] },
    assumedAgentId: "claude",
    ...over,
  } as AgentProfile;
}

const CHAT = profile();
const CODEX = profile({
  id: "codex-chat",
  label: "Codex CLI (chat)",
  assumedAgentId: "codex",
});
const TERMINAL = profile({
  id: "claude-term",
  label: "Claude",
  launch: { interface: "terminal", command: "claude" },
} as Partial<AgentProfile>);

/** Unwrap a tool result: a bare string is success, the object form a refusal. */
function out(r: unknown): { text: string; isError: boolean } {
  return typeof r === "string"
    ? { text: r, isError: false }
    : (r as { text: string; isError: boolean });
}

const CALLER: AgentMcpCaller = {
  workspaceId: "ws_1",
  sessionId: "s1",
  label: "Claude (chat)",
};

describe("resolveHandoffTarget (RFC 0070 R4)", () => {
  it("matches a catalog agent id", () => {
    const r = resolveHandoffTarget({ hint: "codex", profiles: [CHAT, CODEX] });
    expect(r.ok && r.profile.id).toBe("codex-chat");
  });

  it("matches case-insensitively and ignores padding", () => {
    const r = resolveHandoffTarget({
      hint: "  CODEX ",
      profiles: [CHAT, CODEX],
    });
    expect(r.ok && r.profile.id).toBe("codex-chat");
  });

  it("falls back to the user's default when no agent is named", () => {
    const r = resolveHandoffTarget({
      profiles: [
        CHAT,
        profile({
          id: "d",
          assumedAgentId: "cursor",
          default: true,
        } as Partial<AgentProfile>),
      ],
    });
    expect(r.ok && r.profile.id).toBe("d");
  });

  it("falls back to the first Chat profile when none is marked default", () => {
    const r = resolveHandoffTarget({ profiles: [CHAT, CODEX] });
    expect(r.ok && r.profile.id).toBe("claude-chat");
  });

  // A Terminal profile has no composer, so it can never receive a handoff.
  it("never picks a Terminal profile", () => {
    const r = resolveHandoffTarget({ profiles: [TERMINAL, CODEX] });
    expect(r.ok && r.profile.id).toBe("codex-chat");
  });

  it("reports failure when the only profiles are Terminal ones", () => {
    const r = resolveHandoffTarget({ profiles: [TERMINAL] });
    expect(r.ok).toBe(false);
  });

  it("reports failure with nothing configured at all", () => {
    const r = resolveHandoffTarget({ profiles: [] });
    expect(r).toEqual({ ok: false, available: [] });
  });

  // The list-first rule: a miss has to be actionable, or the agent guesses
  // again and burns another turn.
  it("lists the agent ids that are available on a miss", () => {
    const r = resolveHandoffTarget({
      hint: "gpt",
      profiles: [CHAT, CODEX, TERMINAL],
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && [...r.available].sort()).toEqual(["claude", "codex"]);
  });

  it("does not list a Terminal profile's agent as available", () => {
    const r = resolveHandoffTarget({
      hint: "gpt",
      profiles: [TERMINAL, CODEX],
    });
    expect(!r.ok && r.available).toEqual(["codex"]);
  });

  it("dedupes two profiles on the same agent", () => {
    const r = resolveHandoffTarget({
      hint: "gpt",
      profiles: [CHAT, profile({ id: "claude-work" })],
    });
    expect(!r.ok && r.available).toEqual(["claude"]);
  });
});

describe("runHandoff", () => {
  function deps(over: Partial<HandoffDeps> = {}): HandoffDeps {
    return {
      profiles: () => [CHAT, CODEX],
      activeWorkspaceId: () => "ws_1",
      start: vi.fn(async () => ({
        outcome: "panel" as const,
        panelKindId: "agents-chat-panel",
        title: "Claude (chat)",
        params: { profileId: "claude-chat", cwd: "/ws" },
      })),
      openPanel: vi.fn(),
      log: vi.fn(),
      ...over,
    };
  }

  it("opens a Chat tab with the prompt in its composer", async () => {
    const openPanel = vi.fn();
    const text = await runHandoff(
      { prompt: "finish the migration" },
      CALLER,
      deps({ openPanel }),
    );
    expect(openPanel).toHaveBeenCalledWith("agents-chat-panel", {
      profileId: "claude-chat",
      cwd: "/ws",
      draft: "finish the migration",
    });
    expect(text).toBe(handoffText.opened("Claude (chat)"));
  });

  // R2 is partly a wording requirement: an agent that reads this as "it is
  // running" will tell the user work is in progress that has not started.
  it("tells the model the work has not been sent", async () => {
    const text = await runHandoff({ prompt: "x" }, CALLER, deps());
    expect(text).toMatch(/not been sent/i);
    expect(text).toMatch(/press send/i);
  });

  it("trims the prompt before seeding it", async () => {
    const openPanel = vi.fn();
    await runHandoff({ prompt: "  spaced  " }, CALLER, deps({ openPanel }));
    expect(openPanel.mock.calls[0][1]).toMatchObject({ draft: "spaced" });
  });

  it("honours the agent hint", async () => {
    const start = vi.fn(async () => ({
      outcome: "panel" as const,
      panelKindId: "agents-chat-panel",
      title: "t",
      params: {},
    }));
    const text = await runHandoff(
      { prompt: "x", agent: "codex" },
      CALLER,
      deps({ start }),
    );
    // Assert on the profile actually started, not on mocked panel params.
    expect(start).toHaveBeenCalledWith(CODEX, "ws_1");
    expect(text).toContain("Codex CLI (chat)");
  });

  it.each([
    ["no prompt at all", {}],
    ["a blank prompt", { prompt: "   " }],
    ["a non-string prompt", { prompt: 42 }],
  ])("refuses %s without opening anything", async (_case, args) => {
    const openPanel = vi.fn();
    const r = out(await runHandoff(args, CALLER, deps({ openPanel })));
    expect(openPanel).not.toHaveBeenCalled();
    expect(r).toEqual({ text: handoffText.noPrompt, isError: true });
  });

  it("refuses an unknown agent and names the real ones", async () => {
    const openPanel = vi.fn();
    const r = out(
      await runHandoff(
        { prompt: "x", agent: "gpt" },
        CALLER,
        deps({ openPanel }),
      ),
    );
    expect(openPanel).not.toHaveBeenCalled();
    expect(r.isError).toBe(true);
    expect(r.text).toContain("claude");
    expect(r.text).toContain("codex");
  });

  it("refuses when no Chat profile exists at all", async () => {
    const r = out(
      await runHandoff({ prompt: "x" }, CALLER, deps({ profiles: () => [] })),
    );
    expect(r).toEqual({ text: handoffText.noChatProfile, isError: true });
  });

  // R3. `openPanel` targets whichever dock is active now, and an agent's turn
  // outlives the user's attention.
  it("refuses before opening when the caller's workspace is not active", async () => {
    const openPanel = vi.fn();
    const start = vi.fn();
    const r = out(
      await runHandoff(
        { prompt: "x" },
        CALLER,
        deps({ activeWorkspaceId: () => "ws_other", openPanel, start }),
      ),
    );
    expect(start).not.toHaveBeenCalled();
    expect(openPanel).not.toHaveBeenCalled();
    expect(r).toEqual({ text: handoffText.wrongWorkspace, isError: true });
  });

  it("re-checks the workspace after resolving the profile", async () => {
    // The user switches during the await — the hole a single check leaves.
    let active = "ws_1";
    const openPanel = vi.fn();
    const text = await runHandoff({ prompt: "x" }, CALLER, {
      ...deps({ openPanel }),
      activeWorkspaceId: () => active,
      start: vi.fn(async () => {
        active = "ws_other";
        return {
          outcome: "panel" as const,
          panelKindId: "agents-chat-panel",
          title: "t",
          params: {},
        };
      }),
    });
    expect(openPanel).not.toHaveBeenCalled();
    expect(out(text)).toEqual({
      text: handoffText.wrongWorkspace,
      isError: true,
    });
  });

  it("passes the caller's workspace to the profile start, not the active one", async () => {
    const start = vi.fn(async () => ({
      outcome: "panel" as const,
      panelKindId: "k",
      title: "t",
      params: {},
    }));
    await runHandoff({ prompt: "x" }, CALLER, deps({ start }));
    expect(start).toHaveBeenCalledWith(CHAT, "ws_1");
  });

  it("surfaces a refusal from the profile start", async () => {
    const text = await runHandoff(
      { prompt: "x" },
      CALLER,
      deps({
        start: vi.fn(async () => ({
          outcome: "refused" as const,
          message: "no Chat panel is installed",
        })),
      }),
    );
    expect(out(text)).toEqual({
      text: handoffText.refused("no Chat panel is installed"),
      isError: true,
    });
  });

  it("refuses a cancelled start rather than opening an empty tab", async () => {
    const openPanel = vi.fn();
    const text = await runHandoff(
      { prompt: "x" },
      CALLER,
      deps({
        openPanel,
        start: vi.fn(async () => ({ outcome: "cancelled" as const })),
      }),
    );
    expect(openPanel).not.toHaveBeenCalled();
    expect(out(text).isError).toBe(true);
    expect(out(text).text).toMatch(/Nothing was handed off/);
  });

  it("logs every outcome", async () => {
    const log = vi.fn();
    await runHandoff({ prompt: "x" }, CALLER, deps({ log }));
    expect(log).toHaveBeenCalled();
    log.mockClear();
    await runHandoff({}, CALLER, deps({ log }));
    expect(log).toHaveBeenCalled();
  });
});

describe("HANDOFF_TOOL", () => {
  it("requires a prompt and leaves the agent optional", () => {
    expect(HANDOFF_TOOL.inputSchema).toMatchObject({
      type: "object",
      required: ["prompt"],
    });
  });

  it("names no panel, profile id or workspace in its schema", () => {
    // R3 and R4: the agent names a target, never a viewer, and is never given
    // the concept of a workspace.
    const schema = JSON.stringify(HANDOFF_TOOL.inputSchema);
    for (const leak of ["workspace", "panel", "profileId", "kindId"]) {
      expect(schema).not.toContain(leak);
    }
  });

  // The description is what decides whether the model waits for a result it
  // will never get.
  it("tells the model the user sends it and not to wait", () => {
    expect(HANDOFF_TOOL.description).toMatch(/user/i);
    expect(HANDOFF_TOOL.description).toMatch(/not wait|do not wait/i);
  });
});
