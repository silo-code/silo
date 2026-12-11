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
  profileId: "claude-chat",
  label: "Claude (chat)",
  // Single-root case: the session is running in the workspace's own folder.
  cwd: "/ws",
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

  // Observed in testing before this rule existed: a tab on a personal Claude
  // profile handed off to the *work* one, because that happened to be the
  // global default. Crossing accounts is not something the user asked for.
  it("prefers the caller's own profile over the user's default", () => {
    const DEFAULT = profile({
      id: "d",
      assumedAgentId: "cursor",
      default: true,
    } as Partial<AgentProfile>);
    const r = resolveHandoffTarget({
      callerProfileId: "claude-chat",
      profiles: [CHAT, DEFAULT],
    });
    expect(r.ok && r.profile.id).toBe("claude-chat");
  });

  it("falls back to the user's default when the caller's profile is gone", () => {
    const DEFAULT = profile({
      id: "d",
      assumedAgentId: "cursor",
      default: true,
    } as Partial<AgentProfile>);
    const r = resolveHandoffTarget({
      callerProfileId: "deleted-since",
      profiles: [CODEX, DEFAULT],
    });
    expect(r.ok && r.profile.id).toBe("d");
  });

  it("an explicit agent still beats the caller's own profile", () => {
    const r = resolveHandoffTarget({
      hint: "codex",
      callerProfileId: "claude-chat",
      profiles: [CHAT, CODEX],
    });
    expect(r.ok && r.profile.id).toBe("codex-chat");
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
      chatHost: () => ({ id: "agents-chat-panel" }),
      workspace: () => ({ name: "silo", folder: "/ws" }),
      openPanel: vi.fn(),
      addRecord: vi.fn(),
      log: vi.fn(),
      ...over,
    };
  }

  it("opens a Chat tab with the prompt in its composer", () => {
    const openPanel = vi.fn();
    const r = out(
      runHandoff(
        { prompt: "finish the migration" },
        CALLER,
        deps({ openPanel }),
      ),
    );
    expect(openPanel).toHaveBeenCalledTimes(1);
    expect(openPanel.mock.calls[0][0]).toBe("agents-chat-panel");
    expect(openPanel.mock.calls[0][1]).toMatchObject({
      profileId: "claude-chat",
      cwd: "/ws",
      draft: "finish the migration",
    });
    expect(r).toEqual({
      text: handoffText.opened("Claude (chat)"),
      isError: false,
    });
  });

  // R2 is partly a wording requirement: an agent that reads this as "it is
  // running" will tell the user work is in progress that has not started.
  it("tells the model the work has not been sent", () => {
    const r = out(runHandoff({ prompt: "x" }, CALLER, deps()));
    expect(r.text).toMatch(/not been sent/i);
    expect(r.text).toMatch(/press send/i);
  });

  it("returns synchronously — a tool call is on a 60s clock", () => {
    expect(runHandoff({ prompt: "x" }, CALLER, deps())).not.toBeInstanceOf(
      Promise,
    );
  });

  it("trims the prompt before seeding it", () => {
    const openPanel = vi.fn();
    runHandoff({ prompt: "  spaced  " }, CALLER, deps({ openPanel }));
    expect(openPanel.mock.calls[0][1]).toMatchObject({ draft: "spaced" });
  });

  it("honours the agent hint", () => {
    const openPanel = vi.fn();
    const r = out(
      runHandoff({ prompt: "x", agent: "codex" }, CALLER, deps({ openPanel })),
    );
    expect(openPanel.mock.calls[0][1]).toMatchObject({
      profileId: "codex-chat",
    });
    expect(r.text).toContain("Codex CLI (chat)");
  });

  it("defaults to the caller's own profile", () => {
    const openPanel = vi.fn();
    runHandoff({ prompt: "x" }, CALLER, deps({ openPanel }));
    expect(openPanel.mock.calls[0][1]).toMatchObject({
      profileId: "claude-chat",
    });
  });

  // A multi-root workspace (a second root, a worktree) is the case where
  // "the workspace's folder" and "the folder this tab is working in" come
  // apart — and the folder picker is suppressed here, so taking the wrong one
  // is silent. The handoff has to inherit the caller's answer.
  describe("in a multi-root workspace", () => {
    const WORKTREE: AgentMcpCaller = { ...CALLER, cwd: "/ws/.worktrees/fix" };

    it("opens the tab in the caller's folder, not the workspace's primary", () => {
      const openPanel = vi.fn();
      runHandoff({ prompt: "x" }, WORKTREE, deps({ openPanel }));
      expect(openPanel.mock.calls[0][1]).toMatchObject({
        cwd: "/ws/.worktrees/fix",
      });
    });

    it("carries the caller's folder into a backgrounded tab too", () => {
      const addRecord = vi.fn();
      runHandoff(
        { prompt: "x" },
        WORKTREE,
        deps({ activeWorkspaceId: () => "ws_other", addRecord }),
      );
      expect(addRecord.mock.calls[0][2]).toMatchObject({
        cwd: "/ws/.worktrees/fix",
      });
    });

    it("falls back to the workspace folder for a caller with no cwd", () => {
      const openPanel = vi.fn();
      runHandoff({ prompt: "x" }, { ...CALLER, cwd: "" }, deps({ openPanel }));
      expect(openPanel.mock.calls[0][1]).toMatchObject({ cwd: "/ws" });
    });
  });

  // The behaviour that replaced a refusal: the user has moved on, so the tab
  // is recorded where it belongs and floats in when they come back.
  describe("when the caller's workspace is not the active one", () => {
    const elsewhere = (over: Partial<HandoffDeps> = {}) =>
      deps({ activeWorkspaceId: () => "ws_other", ...over });

    it("records the tab in the caller's workspace instead of refusing", () => {
      const addRecord = vi.fn();
      const openPanel = vi.fn();
      const r = out(
        runHandoff(
          { prompt: "x" },
          CALLER,
          elsewhere({ addRecord, openPanel }),
        ),
      );
      expect(openPanel).not.toHaveBeenCalled();
      expect(addRecord).toHaveBeenCalledTimes(1);
      expect(addRecord.mock.calls[0][0]).toBe("ws_1");
      expect(addRecord.mock.calls[0][1]).toBe("agents-chat-panel");
      expect(addRecord.mock.calls[0][2]).toMatchObject({ draft: "x" });
      expect(r.isError).toBe(false);
    });

    // Reporting "opened a tab" when the user cannot see one is telling them
    // something false.
    it("says the tab is waiting, and where", () => {
      const r = out(runHandoff({ prompt: "x" }, CALLER, elsewhere()));
      expect(r.text).toContain("silo");
      expect(r.text).toMatch(/will not see it|switch back/i);
      expect(r.text).toMatch(/not.*been sent/i);
    });

    it("never opens a panel in the workspace the user moved to", () => {
      const openPanel = vi.fn();
      runHandoff({ prompt: "x" }, CALLER, elsewhere({ openPanel }));
      expect(openPanel).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["no prompt at all", {}],
    ["a blank prompt", { prompt: "   " }],
    ["a non-string prompt", { prompt: 42 }],
  ])("refuses %s without opening anything", (_case, args) => {
    const openPanel = vi.fn();
    const addRecord = vi.fn();
    const r = out(runHandoff(args, CALLER, deps({ openPanel, addRecord })));
    expect(openPanel).not.toHaveBeenCalled();
    expect(addRecord).not.toHaveBeenCalled();
    expect(r).toEqual({ text: handoffText.noPrompt, isError: true });
  });

  it("refuses an unknown agent and names the real ones", () => {
    const openPanel = vi.fn();
    const r = out(
      runHandoff({ prompt: "x", agent: "gpt" }, CALLER, deps({ openPanel })),
    );
    expect(openPanel).not.toHaveBeenCalled();
    expect(r.isError).toBe(true);
    expect(r.text).toContain("claude");
    expect(r.text).toContain("codex");
  });

  it("refuses when no Chat profile exists at all", () => {
    const r = out(
      runHandoff({ prompt: "x" }, CALLER, deps({ profiles: () => [] })),
    );
    expect(r).toEqual({ text: handoffText.noChatProfile, isError: true });
  });

  it("refuses when no Chat panel is installed to host one", () => {
    const r = out(
      runHandoff({ prompt: "x" }, CALLER, deps({ chatHost: () => undefined })),
    );
    expect(r).toEqual({ text: handoffText.noChatProfile, isError: true });
  });

  it("refuses when the caller's workspace has been deleted", () => {
    const addRecord = vi.fn();
    const r = out(
      runHandoff(
        { prompt: "x" },
        CALLER,
        deps({ workspace: () => null, addRecord }),
      ),
    );
    expect(addRecord).not.toHaveBeenCalled();
    expect(r.isError).toBe(true);
  });

  it("logs every outcome", () => {
    const log = vi.fn();
    runHandoff({ prompt: "x" }, CALLER, deps({ log }));
    expect(log).toHaveBeenCalled();
    log.mockClear();
    runHandoff({}, CALLER, deps({ log }));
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
