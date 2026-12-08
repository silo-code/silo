import { describe, it, expect, beforeEach, vi } from "vitest";
import type { AcpClientCallbacks } from "./acp-jsonrpc";

// --- mock the JSON-RPC client + transport ---------------------------------
const fakeClient = {
  initialize: vi.fn(),
  newSession: vi.fn(),
  loadSession: vi.fn(),
  resumeSession: vi.fn(),
  closeSession: vi.fn(),
  listSessions: vi.fn(),
  prompt: vi.fn(),
  cancel: vi.fn(),
  setConfigOption: vi.fn(),
  setMode: vi.fn(),
  setModel: vi.fn(),
  dispose: vi.fn(),
};
let captured: AcpClientCallbacks;
let capturedOptions: { mcpServers?: () => unknown[] } | undefined;

// --- mock Silo's own MCP endpoint (RFC 0070) -------------------------------
// The real one invokes Rust. What a unit test needs is the connection object
// the service registers, so the gate it hands over can be driven directly.
const mcpBind = vi.fn(async (_id: string) => mcpBinding);
let mcpBinding: { url: string; token: string } | null = {
  url: "http://127.0.0.1:5/mcp",
  token: "tok",
};
let registeredConnection:
  | {
      requestGate: (input: {
        tool: unknown;
        args: Record<string, unknown>;
      }) => Promise<string | undefined>;
    }
  | undefined;
const mcpRelease = vi.fn(async (_id: string) => {});
vi.mock("./mcp-endpoint", () => ({
  bindAgentMcp: (id: string) => mcpBind(id),
  registerAgentMcpConnection: (id: string, conn: never) => {
    registeredConnection = conn;
    return { dispose: () => (registeredConnection = undefined) };
  },
  releaseAgentMcp: (id: string) => mcpRelease(id),
}));

const transportCalls: Record<string, unknown>[] = [];
vi.mock("./acp-transport", () => ({
  createAcpTransport: vi.fn((opts: Record<string, unknown>) => {
    transportCalls.push(opts);
    // The spawn reports the effective value of every variable the caller
    // asked about — here, whatever `env` says, else the "inherited" one the
    // fake stands in for.
    const report = (opts.reportEnv as string[] | undefined) ?? [];
    const env = (opts.env as Record<string, string> | undefined) ?? {};
    const values: Record<string, string> = {};
    for (const name of report) {
      const value = env[name] ?? inheritedEnv[name];
      if (value) values[name] = value;
    }
    (opts.onEnvReport as ((v: Record<string, string>) => void) | undefined)?.(
      values,
    );
    return {};
  }),
}));
/** Stands in for the environment Silo itself was launched with. */
const inheritedEnv: Record<string, string> = {};
vi.mock("./acp-jsonrpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./acp-jsonrpc")>();
  return {
    ...actual,
    createAcpClient: vi.fn(
      (
        _t: unknown,
        cb: AcpClientCallbacks,
        opts?: { mcpServers?: () => unknown[] },
      ) => {
        captured = cb;
        capturedOptions = opts;
        return fakeClient;
      },
    ),
  };
});

// --- mock the transcript journal — real disk I/O has no place in a unit test,
// and every `connect()` now creates a writer regardless of a restore. Kept as
// an in-memory fake per (workspaceId, sessionId) rather than plain `vi.fn()`s
// so a test can seed a prior journal and assert what got appended to it.
const journalFiles = new Map<string, string[]>();
function journalKey(workspaceId: string, sessionId: string): string {
  return `${workspaceId}:${sessionId}`;
}
vi.mock("./chat-session-journal", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./chat-session-journal")>();
  return {
    ...actual,
    readJournalLines: vi.fn(
      async (workspaceId: string, sessionId: string) =>
        journalFiles.get(journalKey(workspaceId, sessionId)) ?? [],
    ),
    createJournalWriter: vi.fn(
      (workspaceId: string, sessionId: string, seed: readonly string[]) => {
        const key = journalKey(workspaceId, sessionId);
        const lines = [...seed];
        // Mirrors the real writer's abandoned state, which is the whole point
        // of the discard path: once abandoned, neither an append nor a flush
        // may put the file back.
        let abandoned = false;
        // A real flush awaits `workspaceStateDir()` and an fs write — Tauri
        // IPC, a full turn of the event loop, not a microtask. That is the
        // window the discard races: a fake that resolved synchronously (or
        // even on a microtask) would always land its write *before* the
        // unlink and hide the bug entirely. So the write takes a tick, and
        // `abandon()` waits out whatever is in flight the way the real
        // writer does.
        let inflight: Promise<void> | null = null;
        return {
          append: vi.fn((update: unknown) => {
            if (abandoned) return;
            lines.push(JSON.stringify(update));
            journalFiles.set(key, lines);
          }),
          flush: vi.fn(async () => {
            // Entry check only, like the real writer: a write that already
            // started does land, and `abandon()` waits it out rather than
            // cancelling it, so the unlink that follows cannot lose the race.
            if (abandoned) return;
            const write = new Promise<void>((resolve) =>
              setTimeout(() => {
                journalFiles.set(key, lines);
                resolve();
              }, 0),
            );
            inflight = write;
            await write;
            if (inflight === write) inflight = null;
          }),
          dropSeed: vi.fn((n: number) => {
            lines.splice(0, n);
            journalFiles.set(key, lines);
          }),
          replaceLines: vi.fn((newLines: readonly string[]) => {
            lines.length = 0;
            lines.push(...newLines);
            journalFiles.set(key, lines);
          }),
          snapshotLines: vi.fn(() => [...lines]),
          dispose: vi.fn(),
          abandon: vi.fn(async () => {
            abandoned = true;
            await inflight;
          }),
        };
      },
    ),
    deleteJournalFile: vi.fn(async (workspaceId: string, sessionId: string) => {
      journalFiles.delete(journalKey(workspaceId, sessionId));
    }),
  };
});

import { store } from "../../state/store";
import type { WorkspaceInternal } from "../../state/types";
import { replaceAgentProfiles } from "../../state/agent-profiles";
import { outputStore } from "../output-store";
import {
  chatAgentInfos,
  getChatAgentEntry,
  resetChatAgentRegistry,
} from "./chat-agent-registry";
import { createAgentSessionsService } from "./acp-sessions-service";
import { TURN_QUIESCENCE_MS, TURN_BACKSTOP_MS } from "./chat-turn-signals";
import {
  _resetDormantChatSessionsForTests,
  startChatSessionStatusPersistence,
} from "./chat-session-restore";
import {
  _resetAgentSurfaceRegistryForTests,
  setPanelAgentSession,
} from "./agent-surface-registry";
import { setActiveDockPanel } from "../active-dock-panel-registry";

function ws(id: string): WorkspaceInternal {
  return {
    id,
    name: id,
    folder: `/ws/${id}`,
    createdAt: "",
    lastOpenedAt: "",
    terminals: [],
    editors: [],
    dockLayout: null,
    previewEditorId: null,
  };
}

let hasAgentsPermission = true;
const service = createAgentSessionsService(() => hasAgentsPermission);

beforeEach(() => {
  resetChatAgentRegistry();
  _resetAgentSurfaceRegistryForTests();
  journalFiles.clear();
  store.workspaces = { active: ws("active"), other: ws("other") };
  store.chatSessionState = {};
  store.activeWorkspaceId = "active";
  transportCalls.length = 0;
  for (const k of Object.keys(inheritedEnv)) delete inheritedEnv[k];
  _resetDormantChatSessionsForTests();
  // The status rows a restore reads back are written by this listener; without
  // it the service would look like it persists nothing.
  startChatSessionStatusPersistence();
  hasAgentsPermission = true;
  replaceAgentProfiles([
    {
      id: "claude-chat",
      label: "Claude (chat)",
      launch: { interface: "chat", command: "npx", args: ["claude-acp"] },
      assumedAgentId: "claude",
    },
    {
      id: "claude-term",
      label: "Claude (terminal)",
      launch: { interface: "terminal", command: "claude" },
    },
  ]);
  fakeClient.initialize.mockReset().mockResolvedValue({
    agentInfo: { title: "Claude Code" },
    agentCapabilities: { loadSession: true },
    authMethods: [],
    raw: {},
  });
  fakeClient.newSession
    .mockReset()
    .mockResolvedValue({ sessionId: "s1", configOptions: [], raw: {} });
  fakeClient.loadSession
    .mockReset()
    .mockResolvedValue({ sessionId: "s1", configOptions: [] });
  fakeClient.resumeSession.mockReset().mockResolvedValue({ configOptions: [] });
  fakeClient.closeSession.mockReset().mockResolvedValue(undefined);
  fakeClient.listSessions.mockReset().mockResolvedValue({ sessions: [] });
  fakeClient.prompt.mockReset().mockResolvedValue({ stopReason: "end_turn" });
  fakeClient.cancel.mockReset();
  fakeClient.setConfigOption.mockReset().mockResolvedValue(null);
  fakeClient.setMode.mockReset().mockResolvedValue(undefined);
  fakeClient.setModel.mockReset().mockResolvedValue(undefined);
  fakeClient.dispose.mockReset();
  mcpBinding = { url: "http://127.0.0.1:5/mcp", token: "tok" };
  mcpBind.mockClear();
  mcpRelease.mockClear();
  registeredConnection = undefined;
  capturedOptions = undefined;
});

describe("connect() gating", () => {
  it('rejects without the "agents" permission', async () => {
    hasAgentsPermission = false;
    await expect(service.connect("claude-chat")).rejects.toThrow(
      /"agents" permission/i,
    );
  });

  it("rejects an unknown profile id", async () => {
    await expect(service.connect("nope")).rejects.toThrow(/no agent profile/i);
  });

  it("rejects a Terminal profile", async () => {
    await expect(service.connect("claude-term")).rejects.toThrow(
      /Terminal profile/i,
    );
  });

  it("rejects when there is no target workspace", async () => {
    store.activeWorkspaceId = null;
    await expect(service.connect("claude-chat")).rejects.toThrow(
      /no workspace/i,
    );
  });
});

describe("connect() success", () => {
  it("registers a Chat AgentInfo with declared identity and resume capability", async () => {
    const handle = await service.connect("claude-chat");
    expect(handle.id).toBe("chat:s1");
    expect(handle.agentName).toBe("Claude Code");
    expect(handle.canResume).toBe(true);

    const infos = chatAgentInfos();
    expect(infos).toHaveLength(1);
    expect(infos[0]).toMatchObject({
      id: "chat:s1",
      kind: "chat",
      workspaceId: "active",
      isAgent: true,
      activity: "idle",
      needsAttention: false,
      canResume: true,
      sessionId: "s1",
      agentName: "Claude Code",
      agentId: "claude",
    });
    expect(infos[0].terminalId).toBeUndefined();
  });

  it("falls back to the profile label when the agent declares no identity", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: null,
      agentCapabilities: {},
      authMethods: [],
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    expect(handle.agentName).toBe("Claude (chat)");
    expect(handle.canResume).toBe(false);
  });

  it("rejects with the agent's own message when session/new fails", async () => {
    const { AcpRpcError } =
      await vi.importActual<typeof import("./acp-jsonrpc")>("./acp-jsonrpc");
    fakeClient.newSession.mockRejectedValue(
      new AcpRpcError({ code: -32000, message: "please sign in" }),
    );
    await expect(service.connect("claude-chat")).rejects.toThrow(
      /please sign in/,
    );
    expect(chatAgentInfos()).toEqual([]);
    expect(fakeClient.dispose).toHaveBeenCalled();
  });
});

describe("AgentInfo.title — the agent's own words, when it volunteers them", () => {
  it("falls back to the user's profile label, not the agent's declared name", async () => {
    // `agentInfo.title` is "Claude Code" here, but for an adapter that string
    // is the adapter's product name ("pi ACP adapter") — never what the user
    // chose. The tab shows the profile label until the agent volunteers a real
    // title; `agentName` still carries the declared name for consumers.
    const handle = await service.connect("claude-chat");
    expect(chatAgentInfos()[0].title).toBe("Claude (chat)");
    expect(handle.agentName).toBe("Claude Code");
  });

  it("a session_info_update replaces it", async () => {
    await service.connect("claude-chat");
    captured.onUpdate({
      sessionUpdate: "session_info_update",
      title: "Refactor the dock registry",
    } as never);
    expect(chatAgentInfos()[0].title).toBe("Refactor the dock registry");
  });

  it("reads a nested info object too, and ignores an empty title", async () => {
    await service.connect("claude-chat");
    captured.onUpdate({
      sessionUpdate: "session_info_update",
      info: { title: "  Wire up the badge  " },
    } as never);
    expect(chatAgentInfos()[0].title).toBe("Wire up the badge");

    captured.onUpdate({
      sessionUpdate: "session_info_update",
      title: "   ",
    } as never);
    expect(chatAgentInfos()[0].title).toBe("Wire up the badge");
  });

  it("a session that never gets one keeps the profile label — no synthesised summary", async () => {
    await service.connect("claude-chat");
    captured.onUpdate({
      sessionUpdate: "agent_message_chunk",
      content: { text: "hello" },
    } as never);
    expect(chatAgentInfos()[0].title).toBe("Claude (chat)");
  });
});

describe("turn lifecycle → ctx.agents status", () => {
  it("prompt() drives working → idle and raises attention on every finish", async () => {
    const handle = await service.connect("claude-chat", {
      workspaceId: "other",
    });
    let resolvePrompt!: (v: { stopReason: string }) => void;
    fakeClient.prompt.mockReturnValue(
      new Promise((r) => {
        resolvePrompt = r;
      }),
    );

    const p = handle.prompt([{ type: "text", text: "hi" }]);
    expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

    resolvePrompt({ stopReason: "end_turn" });
    await p;
    expect(chatAgentInfos()[0]).toMatchObject({
      activity: "idle",
      needsAttention: true,
    });
  });

  // The one attention rule, from `agent-turn-model.ts`: a finish nobody
  // witnessed raises. `witnessed` means "the user is looking at *this
  // session's tab*" — not "its workspace is active", which was the drift that
  // left a Chat turn finishing in a background tab of the foreground
  // workspace with no badge at all.
  it("raises attention for a finish nobody was looking at", async () => {
    const handle = await service.connect("claude-chat");
    await handle.prompt([{ type: "text", text: "hi" }]);
    expect(chatAgentInfos()[0]).toMatchObject({
      activity: "idle",
      needsAttention: true,
    });
  });

  it("raises no attention for a finish the user watched — the host knows which tab is active", async () => {
    const handle = await service.connect("claude-chat");
    // Exactly what the Chat panel's `api.setAgentSession(id)` produces, plus
    // the dock reporting that panel as active. No help from the panel needed.
    setPanelAgentSession("acp-chat:p1", handle.id);
    setActiveDockPanel("acp-chat:p1");
    await handle.prompt([{ type: "text", text: "hi" }]);
    expect(chatAgentInfos()[0]).toMatchObject({
      activity: "idle",
      needsAttention: false,
    });
  });

  it("a cancelled turn raises no attention — the user is already there", async () => {
    const handle = await service.connect("claude-chat");
    fakeClient.prompt.mockResolvedValue({ stopReason: "cancelled" });
    await handle.prompt([{ type: "text", text: "hi" }]);
    expect(chatAgentInfos()[0]).toMatchObject({
      activity: "idle",
      needsAttention: false,
    });
  });

  // A turn an agent handles entirely on its own — a retry loop it never
  // reports as a JSON-RPC error, ending in an ordinary `stopReason` — leaves
  // nothing else in this channel to diagnose from (recon 2026-09-10: pi-acp's
  // own auto-retry surfaces only as prose in the transcript). The duration is
  // the one signal Silo can log for free, regardless of what the agent chose
  // to report.
  it("logs a session/prompt turn's outcome and duration to the Agents channel", async () => {
    const handle = await service.connect("claude-chat");
    fakeClient.prompt.mockResolvedValue({ stopReason: "end_turn" });
    outputStore.channels["silo:agents"]!.entries.length = 0;

    await handle.prompt([{ type: "text", text: "hi" }]);

    const entries = outputStore.channels["silo:agents"]!.entries;
    const line = entries.find((e) =>
      e.message.includes(`session/prompt for ${handle.sessionId}`),
    );
    expect(line?.message).toMatch(
      /session\/prompt for .+ finished \(end_turn\) in \d+ms\./,
    );
  });

  it("logs a session/prompt failure to the Agents channel, not just to the caller", async () => {
    const handle = await service.connect("claude-chat");
    fakeClient.prompt.mockRejectedValue(new Error("Internal error"));
    outputStore.channels["silo:agents"]!.entries.length = 0;

    await expect(
      handle.prompt([{ type: "text", text: "hi" }]),
    ).rejects.toThrow();

    const entries = outputStore.channels["silo:agents"]!.entries;
    const line = entries.find((e) =>
      e.message.includes(`session/prompt failed for ${handle.sessionId}`),
    );
    expect(line?.message).toContain("Internal error");
  });

  it("a permission request raises attention; answering clears it", async () => {
    const handle = await service.connect("claude-chat");
    const seen = vi.fn();
    handle.onPermission(seen);

    const respondSpy = vi.fn();
    captured.onPermission(
      {
        toolCallId: "tc1",
        title: "Write a file",
        options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }],
        raw: {},
      },
      respondSpy,
    );
    expect(chatAgentInfos()[0]).toMatchObject({
      needsAttention: true,
      activity: "blocked",
    });
    expect(seen).toHaveBeenCalledOnce();

    seen.mock.calls[0][0].respond("allow");
    expect(respondSpy).toHaveBeenCalledWith({
      outcome: "selected",
      optionId: "allow",
    });
    expect(chatAgentInfos()[0]).toMatchObject({
      needsAttention: false,
      activity: "working",
    });
  });

  it("a permission request answered synchronously by a listener never raises attention or activity: blocked", async () => {
    // Mirrors a chat panel's Auto Accept: the listener calls `respond()`
    // before `onPermission` returns, so the turn was never actually
    // blocked on the user — it must not flash the "blocked" sound/chrome.
    const handle = await service.connect("claude-chat");
    handle.onPermission((request) => request.respond("allow"));

    const respondSpy = vi.fn();
    captured.onPermission(
      {
        toolCallId: "tc1",
        title: "Write a file",
        options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }],
        raw: {},
      },
      respondSpy,
    );

    expect(respondSpy).toHaveBeenCalledWith({
      outcome: "selected",
      optionId: "allow",
    });
    expect(chatAgentInfos()[0]).toMatchObject({
      needsAttention: false,
      activity: "working",
    });
  });

  it("a permission request sets activity: blocked even on the active session, unlike needsAttention", async () => {
    const handle = await service.connect("claude-chat");
    handle.onPermission(vi.fn());
    setPanelAgentSession("acp-chat:p1", handle.id);
    setActiveDockPanel("acp-chat:p1");

    captured.onPermission(
      {
        toolCallId: "tc1",
        title: "Write a file",
        options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }],
        raw: {},
      },
      vi.fn(),
    );
    expect(chatAgentInfos()[0]).toMatchObject({
      needsAttention: false,
      activity: "blocked",
    });
  });

  it("answers a permission request cancelled when no listener is registered", async () => {
    await service.connect("claude-chat");
    const respondSpy = vi.fn();
    captured.onPermission(
      { toolCallId: "tc1", title: "x", options: [], raw: {} },
      respondSpy,
    );
    expect(respondSpy).toHaveBeenCalledWith({ outcome: "cancelled" });
  });

  it("answers a permission request cancelled after dispose, and never calls the stale listener", async () => {
    // Two mechanisms enforce this — `dispose()` clears the listener set *and*
    // `onPermission` checks `disposed` — so neither assertion below isolates
    // one of them. What it pins is the contract they exist to guarantee: a
    // request arriving after teardown is answered, not dropped, and a
    // listener whose panel is gone is never handed one.
    const handle = await service.connect("claude-chat");
    const seen = vi.fn();
    handle.onPermission(seen);
    handle.dispose();

    const respondSpy = vi.fn();
    captured.onPermission(
      { toolCallId: "tc1", title: "x", options: [], raw: {} },
      respondSpy,
    );
    expect(respondSpy).toHaveBeenCalledWith({ outcome: "cancelled" });
    expect(seen).not.toHaveBeenCalled();
  });

  /**
   * A parsed two-question elicitation, as `acp-jsonrpc.ts` hands one over: one
   * single-select with its own custom-answer companion, one multi-select.
   */
  function elicitationRequest() {
    return {
      message: "Please answer the following questions.",
      acknowledgeOnly: false,
      toolCallId: "tc9",
      raw: { toolCallId: "tc9" },
      questions: [
        {
          id: "question_0",
          kind: "select" as const,
          prompt: "Which database?",
          options: [
            { value: "PostgreSQL", label: "PostgreSQL" },
            { value: "SQLite", label: "SQLite" },
          ],
          custom: { field: "question_0_custom", label: "Other" },
        },
        {
          id: "question_1",
          kind: "multi-select" as const,
          prompt: "Which features?",
          options: [
            { value: "Auth", label: "Auth" },
            { value: "Billing", label: "Billing" },
          ],
        },
      ],
    };
  }

  it("a question raises attention; answering serializes the content and clears it", async () => {
    const handle = await service.connect("claude-chat");
    const seen = vi.fn();
    handle.onElicitation(seen);

    const respondSpy = vi.fn();
    captured.onElicitation!(elicitationRequest(), respondSpy);
    // A question blocks the turn exactly as a permission request does — the
    // same shared helpers, no second copy of the rules.
    expect(chatAgentInfos()[0]).toMatchObject({
      needsAttention: true,
      activity: "blocked",
    });
    expect(seen).toHaveBeenCalledOnce();

    seen.mock.calls[0][0].respond({
      question_0: { value: "PostgreSQL" },
      question_1: { value: ["Auth", "Billing"] },
    });
    expect(respondSpy).toHaveBeenCalledWith({
      action: "accept",
      content: {
        question_0: "PostgreSQL",
        question_1: ["Auth", "Billing"],
      },
    });
    expect(chatAgentInfos()[0]).toMatchObject({
      needsAttention: false,
      activity: "working",
    });
  });

  it("routes a typed custom answer to its companion field, not the question's", async () => {
    // The agent reads the two keys separately and prefers the typed one, so an
    // extension must not have to know that rule — `respond` applies it.
    const handle = await service.connect("claude-chat");
    const seen = vi.fn();
    handle.onElicitation(seen);
    const respondSpy = vi.fn();
    captured.onElicitation!(elicitationRequest(), respondSpy);

    seen.mock.calls[0][0].respond({
      question_0: { value: "PostgreSQL", custom: "Cloudflare D1" },
    });
    expect(respondSpy).toHaveBeenCalledWith({
      action: "accept",
      content: { question_0_custom: "Cloudflare D1" },
    });
  });

  it("declines and cancels without content, and answers only once", async () => {
    const handle = await service.connect("claude-chat");
    const seen = vi.fn();
    handle.onElicitation(seen);
    const respondSpy = vi.fn();
    captured.onElicitation!(elicitationRequest(), respondSpy);

    const request = seen.mock.calls[0][0];
    request.decline();
    // Mutually exclusive and idempotent: the skip the user chose stands.
    request.cancel();
    request.respond({ question_0: { value: "SQLite" } });
    expect(respondSpy).toHaveBeenCalledTimes(1);
    expect(respondSpy).toHaveBeenCalledWith({ action: "decline" });
  });

  it("a question answered synchronously never raises attention or activity: blocked", async () => {
    const handle = await service.connect("claude-chat");
    handle.onElicitation((request) => request.decline());

    const respondSpy = vi.fn();
    captured.onElicitation!(elicitationRequest(), respondSpy);
    expect(respondSpy).toHaveBeenCalledWith({ action: "decline" });
    expect(chatAgentInfos()[0]).toMatchObject({
      needsAttention: false,
      activity: "working",
    });
  });

  it("a question sets activity: blocked even on the active session", async () => {
    const handle = await service.connect("claude-chat");
    handle.onElicitation(vi.fn());
    setPanelAgentSession("acp-chat:p1", handle.id);
    setActiveDockPanel("acp-chat:p1");

    captured.onElicitation!(elicitationRequest(), vi.fn());
    expect(chatAgentInfos()[0]).toMatchObject({
      needsAttention: false,
      activity: "blocked",
    });
  });

  // RFC 0062 follow-up. Before this, a question lived only in the panel's
  // React state: a reload erased it with no trace in the transcript, and the
  // session came back looking idle with the turn still waiting on the user.
  describe("a question as a durable transcript row", () => {
    function journalOf(sessionId: string): Record<string, unknown>[] {
      return (journalFiles.get(journalKey("active", sessionId)) ?? []).map(
        (l) => JSON.parse(l) as Record<string, unknown>,
      );
    }

    it("journals the ask, and publishes it to the session's update listeners", async () => {
      const handle = await service.connect("claude-chat");
      const updates = vi.fn();
      handle.onUpdate(updates);
      handle.onElicitation(vi.fn());

      captured.onElicitation!(elicitationRequest(), vi.fn());

      const rows = journalOf("s1");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        kind: "elicitation",
        elicitation: {
          message: "Please answer the following questions.",
          acknowledgeOnly: false,
        },
      });
      expect(updates).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "elicitation" }),
      );
    });

    it("gives the live request the same id as its row, so a UI can join them", async () => {
      const handle = await service.connect("claude-chat");
      const seen = vi.fn();
      handle.onElicitation(seen);
      captured.onElicitation!(elicitationRequest(), vi.fn());

      const row = journalOf("s1")[0].elicitation as { id: string };
      expect(seen.mock.calls[0][0].id).toBe(row.id);
    });

    it.each([
      ["respond", "answered", { question_0: { value: "SQLite" } }],
      ["decline", "skipped", undefined],
      ["cancel", "cancelled", undefined],
    ] as const)(
      "records how the user settled it: %s → %s",
      async (method, resolution, answers) => {
        const handle = await service.connect("claude-chat");
        const seen = vi.fn();
        handle.onElicitation(seen);
        captured.onElicitation!(elicitationRequest(), vi.fn());

        const request = seen.mock.calls[0][0];
        if (method === "respond") request.respond(answers);
        else if (method === "decline") request.decline();
        else request.cancel();

        const rows = journalOf("s1");
        expect(rows).toHaveLength(2);
        expect(rows[1]).toMatchObject({
          kind: "elicitation_resolution",
          elicitation: { resolution },
        });
      },
    );

    it("writes one resolution however many times the request is answered", async () => {
      const handle = await service.connect("claude-chat");
      const seen = vi.fn();
      handle.onElicitation(seen);
      captured.onElicitation!(elicitationRequest(), vi.fn());

      const request = seen.mock.calls[0][0];
      request.decline();
      request.cancel();
      expect(journalOf("s1")).toHaveLength(2);
    });

    // The graceful half of the fix: closing the panel, switching profiles.
    // A webview reload runs none of this, which is what the connect-time
    // sweep below is for.
    it("strands an open question as interrupted on dispose, and cancels the request so the agent is not left blocking", async () => {
      const handle = await service.connect("claude-chat");
      handle.onElicitation(vi.fn());
      const respondSpy = vi.fn();
      captured.onElicitation!(elicitationRequest(), respondSpy);
      expect(respondSpy).not.toHaveBeenCalled();

      handle.dispose();

      expect(respondSpy).toHaveBeenCalledWith({ action: "cancel" });
      const rows = journalOf("s1");
      expect(rows[rows.length - 1]).toMatchObject({
        kind: "elicitation_resolution",
        elicitation: { resolution: "interrupted" },
      });
    });

    it("leaves an already-answered question alone on dispose", async () => {
      const handle = await service.connect("claude-chat");
      const seen = vi.fn();
      handle.onElicitation(seen);
      captured.onElicitation!(elicitationRequest(), vi.fn());
      seen.mock.calls[0][0].decline();
      handle.dispose();

      const resolutions = journalOf("s1").filter(
        (r) => r.kind === "elicitation_resolution",
      );
      expect(resolutions).toHaveLength(1);
      expect(resolutions[0]).toMatchObject({
        elicitation: { resolution: "skipped" },
      });
    });
  });

  it("answers a question cancelled when no listener is registered", async () => {
    await service.connect("claude-chat");
    const respondSpy = vi.fn();
    captured.onElicitation!(elicitationRequest(), respondSpy);
    expect(respondSpy).toHaveBeenCalledWith({ action: "cancel" });
  });

  it("answers a question cancelled after dispose, and never calls the stale listener", async () => {
    const handle = await service.connect("claude-chat");
    const seen = vi.fn();
    handle.onElicitation(seen);
    handle.dispose();

    const respondSpy = vi.fn();
    captured.onElicitation!(elicitationRequest(), respondSpy);
    expect(respondSpy).toHaveBeenCalledWith({ action: "cancel" });
    expect(seen).not.toHaveBeenCalled();
  });

  it("keeps showing a question to the other listeners when one throws", async () => {
    const handle = await service.connect("claude-chat");
    const good = vi.fn();
    handle.onElicitation(() => {
      throw new Error("bad extension");
    });
    handle.onElicitation(good);

    const respondSpy = vi.fn();
    captured.onElicitation!(elicitationRequest(), respondSpy);
    expect(good).toHaveBeenCalledOnce();
    // Nobody answered, so the turn is genuinely waiting on a human.
    expect(chatAgentInfos()[0]).toMatchObject({ activity: "blocked" });
  });

  it("disposing an onElicitation subscription stops delivery", async () => {
    const handle = await service.connect("claude-chat");
    const seen = vi.fn();
    const sub = handle.onElicitation(seen);
    sub.dispose();

    const respondSpy = vi.fn();
    captured.onElicitation!(elicitationRequest(), respondSpy);
    expect(seen).not.toHaveBeenCalled();
    expect(respondSpy).toHaveBeenCalledWith({ action: "cancel" });
  });

  it("an abnormal connection close moves the session to error, without stacking an attention flag on it", async () => {
    // Terminal parity: `activity: "error"` is a loud state every consumer
    // renders on its own, so the shared turn core leaves attention alone.
    await service.connect("claude-chat");
    captured.onClosed(new Error("agent died"));
    expect(chatAgentInfos()[0]).toMatchObject({
      activity: "error",
      needsAttention: false,
    });
  });

  it("dispose() kills the client and drops the session", async () => {
    const handle = await service.connect("claude-chat");
    handle.dispose();
    expect(fakeClient.dispose).toHaveBeenCalled();
    expect(chatAgentInfos()).toEqual([]);
    handle.dispose(); // idempotent
  });

  it("cancel() forwards to the client", async () => {
    const handle = await service.connect("claude-chat");
    handle.cancel();
    expect(fakeClient.cancel).toHaveBeenCalledWith("s1");
  });
});

// An **agent-initiated turn**: the agent starts working with no `session/prompt`
// from Silo. Real and routine, not a corner case — Claude Code's harness
// re-invokes the agent in-process when a background task notifies (a monitor
// firing, an async subagent finishing), and the adapter streams that whole turn
// at us as ordinary `session/update` notifications. Observed in prod on
// 2026-10-06: a PR-monitor notification drove four turns and dispatched a
// subagent while the tab kept the "Finished" badge from the last turn the user
// had actually sent.
describe("agent-initiated turns — activity the host never asked for", () => {
  it("flips to working when an update arrives with no prompt in flight", async () => {
    const handle = await service.connect("claude-chat");
    // A turn the user really did send, so the session is idle-with-attention —
    // exactly the state the prod tab was stuck in.
    await handle.prompt([{ type: "text", text: "hi" }]);
    expect(chatAgentInfos()[0]).toMatchObject({
      activity: "idle",
      needsAttention: true,
    });

    // The agent starts talking again on its own.
    captured.onUpdate({
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "A background task just notified me." },
    } as never);

    expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });
  });

  it("does not treat its own prompt turn's updates as a second turn", async () => {
    const handle = await service.connect("claude-chat");
    let resolvePrompt!: (v: { stopReason: string }) => void;
    fakeClient.prompt.mockReturnValue(
      new Promise((r) => {
        resolvePrompt = r;
      }),
    );
    const p = handle.prompt([{ type: "text", text: "hi" }]);
    captured.onUpdate({
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "working on it" },
    } as never);
    expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

    resolvePrompt({ stopReason: "end_turn" });
    await p;
    // The prompt owns this turn's end. An inbound update during it must not
    // have opened a second, un-endable one.
    expect(chatAgentInfos()[0]).toMatchObject({
      activity: "idle",
      needsAttention: true,
    });
  });

  it("ends an agent-initiated turn once the updates stop", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      await handle.prompt([{ type: "text", text: "hi" }]);

      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "notified" },
      } as never);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      await vi.advanceTimersByTimeAsync(60_000);
      expect(chatAgentInfos()[0]).toMatchObject({
        activity: "idle",
        needsAttention: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  // The frames an agent that marks its own turn ends actually sends, lifted
  // from the dev app's journal for session c5d278e1 (2026-10-06). One
  // `usage_update` per turn carries a `cost` and the provenance; the eight
  // others in that session carry neither.
  const endMarker = (kind: "human" | "task-notification") => ({
    sessionUpdate: "usage_update",
    used: 26523,
    size: 200000,
    cost: { amount: 0.0610429, currency: "USD" },
    _meta: { "_claude/origin": { kind } },
  });

  it("ends an agent-initiated turn the moment the agent marks it, with no timer", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      await handle.prompt([{ type: "text", text: "hi" }]);
      // The prompt turn's own marker. Information only — it also teaches the
      // host that this agent marks its turns.
      captured.onUpdate(endMarker("human") as never);

      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "The background command completed." },
      } as never);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      captured.onUpdate(endMarker("task-notification") as never);
      // No clock advanced: the marker is the signal, not a hint.
      expect(chatAgentInfos()[0]).toMatchObject({
        activity: "idle",
        needsAttention: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("adopts the turn when an answered permission is the only sign one is running", async () => {
    // No `prompt()` in flight, so this permission belongs to a turn the agent
    // started itself and nothing else has told the host a turn is open.
    // Answering sets `"working"` — a state only a turn end can clear — so if
    // the answer did not also adopt the turn, there would be no turn to end
    // and the session would read "working" until its process died.
    const handle = await service.connect("claude-chat");
    const seen = vi.fn();
    handle.onPermission(seen);

    captured.onPermission(
      {
        toolCallId: "tc1",
        title: "Write a file",
        options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }],
        raw: {},
      },
      vi.fn(),
    );
    seen.mock.calls[0][0].respond("allow");
    expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

    captured.onUpdate(endMarker("task-notification") as never);
    expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
  });

  it("never lets a marker end a turn the host prompted — that turn is prompt()'s", async () => {
    const handle = await service.connect("claude-chat");
    let resolvePrompt!: (v: { stopReason: string }) => void;
    fakeClient.prompt.mockReturnValue(
      new Promise((r) => {
        resolvePrompt = r;
      }),
    );
    const p = handle.prompt([{ type: "text", text: "hi" }]);

    captured.onUpdate(endMarker("human") as never);
    // Still the host's turn: the stream may not have finished delivering it,
    // and `session/prompt` has not answered yet.
    expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

    resolvePrompt({ stopReason: "end_turn" });
    await p;
    expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
  });

  it("holds an agent-initiated turn open while a tool call is still running", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      await handle.prompt([{ type: "text", text: "hi" }]);

      captured.onUpdate({
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        status: "pending",
        title: "npm run test",
      } as never);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      // The real case this guards: a test suite that ran for over a minute with
      // nothing else on the wire. An intermediate update carries no status at
      // all and must not be read as the call settling.
      await vi.advanceTimersByTimeAsync(90_000);
      captured.onUpdate({
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        title: "npm run test",
      } as never);
      await vi.advanceTimersByTimeAsync(90_000);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      captured.onUpdate({
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        status: "completed",
      } as never);
      await vi.advanceTimersByTimeAsync(TURN_QUIESCENCE_MS + 1_000);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not reopen the turn it just ended when the agent regenerates the title", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      await handle.prompt([{ type: "text", text: "hi" }]);
      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "done" },
      } as never);
      captured.onUpdate(endMarker("task-notification") as never);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });

      // `claude-agent-acp` regenerates the conversation title from its own
      // turn-over hook, so this lands right after the marker. Treating it as
      // work would re-promote the session with nothing left to demote it.
      captured.onUpdate({
        sessionUpdate: "session_info_update",
        title: "Background task follow-up",
      } as never);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
    } finally {
      vi.useRealTimers();
    }
  });

  // A `session/load` replays the entire prior transcript as live
  // `session/update`s, indistinguishable from fresh ones. Reading them as work
  // would open a turn and then badge the tab for a "finish" that is only
  // history being painted. `connect()`'s own handshake is incidentally covered
  // by the registration that follows it; an in-place `resume()` has no such
  // backstop, so that is where this is observable.
  it("does not read a session/load replay as a turn on an in-place resume", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      // The user is looking at this tab, so a finish raises no badge and the
      // baseline going into the resume is clean.
      setPanelAgentSession("acp-chat:p1", handle.id);
      setActiveDockPanel("acp-chat:p1");
      await handle.prompt([{ type: "text", text: "hi" }]);
      expect(chatAgentInfos()[0]).toMatchObject({ needsAttention: false });

      // Sampled *inside* the replay, which is the only place this is visible:
      // the cleanup after `session/load` returns would otherwise hide it, and
      // the shared core's idle-from-idle rule keeps the stray finish from
      // badging anything. What is left is a tab that flashes "working" while a
      // restore paints history — so assert on the flash itself.
      const duringReplay: string[] = [];
      fakeClient.loadSession.mockImplementation(async () => {
        // Arrives while `session/load` is still in flight — the whole reason
        // the journal writer is created before the call.
        captured.onUpdate({
          sessionUpdate: "user_message_chunk",
          content: { type: "text", text: "a turn from last week" },
        } as never);
        duringReplay.push(chatAgentInfos()[0].activity);
        captured.onUpdate({
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "and its answer" },
        } as never);
        duringReplay.push(chatAgentInfos()[0].activity);
        return { sessionId: "s1", configOptions: [] };
      });

      await getChatAgentEntry(handle.id)!.controls.resume!();
      expect(fakeClient.loadSession).toHaveBeenCalled();
      expect(duringReplay).toEqual(["idle", "idle"]);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });

      // And no clock left running behind it.
      await vi.advanceTimersByTimeAsync(60_000);
      expect(chatAgentInfos()[0]).toMatchObject({
        activity: "idle",
        needsAttention: false,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  // Two notification turns can arrive as one burst — a subagent finishing and
  // then reporting again lands both in the same tick. Verified against the
  // frames a real session recorded (2026-10-06): the second turn's `tool_call`
  // is the very next frame after the first turn's marker, so a turn that only
  // ever opens once would leave the rest of the burst untracked.
  it("tracks a second back-to-back agent-initiated turn", async () => {
    const handle = await service.connect("claude-chat");
    await handle.prompt([{ type: "text", text: "hi" }]);
    captured.onUpdate(endMarker("human") as never);

    // Turn A
    captured.onUpdate({
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "notification 1" },
    } as never);
    expect(chatAgentInfos()[0].activity, "turn A opens").toBe("working");
    captured.onUpdate(endMarker("task-notification") as never);
    expect(chatAgentInfos()[0].activity, "turn A ends").toBe("idle");

    // Turn B — the very next frame, exactly as observed in the app
    captured.onUpdate({
      sessionUpdate: "tool_call",
      toolCallId: "tc-b",
      status: "pending",
      title: "ToolSearch",
    } as never);
    expect(chatAgentInfos()[0].activity, "turn B opens").toBe("working");
    captured.onUpdate(endMarker("task-notification") as never);
    expect(chatAgentInfos()[0].activity, "turn B ends").toBe("idle");
  });

  it("leaves no session wedged in working after a permission answered mid-turn", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      const seen = vi.fn();
      handle.onPermission(seen);

      // A permission request arriving outside any prompt — the subagent in the
      // prod session asked to run a test command. Answering it patches
      // `activity: "working"`, and before the fix nothing could ever clear it:
      // `finishTurn` only ran from `prompt()`'s promise or `onClosed`.
      const respondSpy = vi.fn();
      captured.onPermission(
        {
          toolCallId: "tc1",
          title: "Run the tests",
          options: [{ optionId: "allow", name: "Allow", kind: "allow_once" }],
          raw: {},
        },
        respondSpy,
      );
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "blocked" });

      seen.mock.calls[0][0].respond("allow");
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      await vi.advanceTimersByTimeAsync(60_000);
      expect(chatAgentInfos()[0].activity).not.toBe("working");
    } finally {
      vi.useRealTimers();
    }
  });

  // The frame that wedged a production tab: the last line of prod journal
  // 2c4ce3fd (`claude-agent-acp@0.75.1`, 2026-10-20). An agent-initiated turn
  // ends with the per-turn `cost` and no `_meta` whatsoever.
  const unmarkedEnd = () => ({
    sessionUpdate: "usage_update",
    used: 190027,
    size: 1000000,
    cost: { amount: 4.631994800000001, currency: "USD" },
  });

  it("ends an agent-initiated turn whose end frame carries a cost but no provenance", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      await handle.prompt([{ type: "text", text: "hi" }]);
      // The prompt turn's marker teaches the host this agent marks its ends.
      captured.onUpdate(endMarker("human") as never);

      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "Let me know if you want me to run" },
      } as never);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      captured.onUpdate(unmarkedEnd() as never);
      // No clock advanced: the `cost` is the boundary, origin or no origin.
      expect(chatAgentInfos()[0]).toMatchObject({
        activity: "idle",
        needsAttention: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("backstops a turn that never gets an end frame at all, even once the agent has marked one", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      await handle.prompt([{ type: "text", text: "hi" }]);
      captured.onUpdate(endMarker("human") as never);

      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "a background task notified me" },
      } as never);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      // Well past the quiescence window an unmarked agent would get. A marking
      // agent is trusted for far longer — it just isn't trusted forever.
      await vi.advanceTimersByTimeAsync(TURN_QUIESCENCE_MS + 1_000);
      expect(chatAgentInfos()[0], "still trusted").toMatchObject({
        activity: "working",
      });

      await vi.advanceTimersByTimeAsync(TURN_BACKSTOP_MS);
      expect(chatAgentInfos()[0], "backstop fired").toMatchObject({
        activity: "idle",
        needsAttention: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds the backstop open for as long as a tool call runs", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      await handle.prompt([{ type: "text", text: "hi" }]);
      captured.onUpdate(endMarker("human") as never);

      captured.onUpdate({
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        status: "pending",
        title: "npm run test",
      } as never);
      // The backstop re-arms rather than firing while a call is outstanding,
      // so a long one is never cut short however many windows it spans.
      await vi.advanceTimersByTimeAsync(TURN_BACKSTOP_MS * 3);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      captured.onUpdate({
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        status: "completed",
      } as never);
      await vi.advanceTimersByTimeAsync(TURN_BACKSTOP_MS + 1_000);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("reopens the turn when the agent speaks again after a backstop fired", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      await handle.prompt([{ type: "text", text: "hi" }]);
      captured.onUpdate(endMarker("human") as never);

      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "thinking" },
      } as never);
      await vi.advanceTimersByTimeAsync(TURN_BACKSTOP_MS + 1_000);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });

      // Why firing early is the cheap mistake and never firing is the
      // expensive one: a premature finish costs one badge and heals itself.
      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "...done" },
      } as never);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      captured.onUpdate(unmarkedEnd() as never);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("never lets the backstop end a turn the host prompted", async () => {
    vi.useFakeTimers();
    try {
      const handle = await service.connect("claude-chat");
      await handle.prompt([{ type: "text", text: "hi" }]);
      captured.onUpdate(endMarker("human") as never);

      let resolvePrompt!: (v: { stopReason: string }) => void;
      fakeClient.prompt.mockReturnValue(
        new Promise((r) => {
          resolvePrompt = r;
        }),
      );
      const p = handle.prompt([{ type: "text", text: "take your time" }]);
      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "working on it" },
      } as never);

      // A `session/prompt` turn is owned by its own promise start to finish —
      // no clock of any width gets a say in it.
      await vi.advanceTimersByTimeAsync(TURN_BACKSTOP_MS * 5);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });

      resolvePrompt({ stopReason: "end_turn" });
      await p;
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("session config options (RFC 0038 Session 3.1)", () => {
  const cursorConfig = [
    {
      id: "mode",
      name: "Mode",
      category: "mode",
      type: "select",
      currentValue: "agent",
      options: [
        { value: "agent", name: "Agent" },
        { value: "plan", name: "Plan" },
      ],
    },
    {
      id: "model",
      name: "Model",
      category: "model",
      type: "select",
      currentValue: "auto",
      options: [
        { value: "auto", name: "Auto" },
        { value: "opus", name: "Opus" },
      ],
    },
  ];

  it("surfaces whatever configOptions the agent advertised", async () => {
    fakeClient.newSession.mockResolvedValue({
      sessionId: "s1",
      configOptions: cursorConfig,
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    expect(handle.configOptions.map((o) => o.id)).toEqual(["mode", "model"]);
    expect(handle.configOptions[1]).toMatchObject({
      category: "model",
      currentValue: "auto",
    });
  });

  it("is empty when the agent advertised none", async () => {
    const handle = await service.connect("claude-chat");
    expect(handle.configOptions).toEqual([]);
  });

  const withConfig = (configOptions: unknown[]) =>
    fakeClient.newSession.mockResolvedValue({
      sessionId: "s1",
      configOptions,
      raw: {},
    });

  it("writes through the generic session/set_config_option", async () => {
    withConfig(cursorConfig);
    const handle = await service.connect("claude-chat");
    const changed = vi.fn();
    handle.onConfigOptionsChanged(changed);

    await handle.setConfigOption("mode", "plan");
    expect(fakeClient.setConfigOption).toHaveBeenCalledWith(
      "s1",
      "mode",
      "plan",
    );
    expect(fakeClient.setMode).not.toHaveBeenCalled();
    expect(
      handle.configOptions.find((o) => o.id === "mode")!.currentValue,
    ).toBe("plan");
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("works for a category Silo has no typed method for", async () => {
    withConfig([
      {
        id: "effort",
        name: "Effort",
        category: "thought_level",
        type: "select",
        currentValue: "default",
        options: [
          { value: "default", name: "Default" },
          { value: "high", name: "High" },
        ],
      },
    ]);
    const handle = await service.connect("claude-chat");
    await handle.setConfigOption("effort", "high");
    expect(fakeClient.setConfigOption).toHaveBeenCalledWith(
      "s1",
      "effort",
      "high",
    );
    expect(handle.configOptions[0].currentValue).toBe("high");
  });

  it("replaces the whole snapshot from the agent's response", async () => {
    withConfig(cursorConfig);
    // Setting the model moved the mode too — the agent is authoritative.
    fakeClient.setConfigOption.mockResolvedValue([
      { ...cursorConfig[0], currentValue: "plan" },
      { ...cursorConfig[1], currentValue: "opus" },
    ]);
    const handle = await service.connect("claude-chat");
    await handle.setConfigOption("model", "opus");
    expect(handle.configOptions.map((o) => o.currentValue)).toEqual([
      "plan",
      "opus",
    ]);
  });

  it("falls back to the typed setter when the agent has no generic one", async () => {
    const { AcpRpcError } =
      await vi.importActual<typeof import("./acp-jsonrpc")>("./acp-jsonrpc");
    withConfig(cursorConfig);
    fakeClient.setConfigOption.mockRejectedValue(
      new AcpRpcError({ code: -32601, message: "Method not found" }),
    );
    const handle = await service.connect("claude-chat");

    await handle.setConfigOption("mode", "plan");
    expect(fakeClient.setMode).toHaveBeenCalledWith("s1", "plan");
    await handle.setConfigOption("model", "opus");
    expect(fakeClient.setModel).toHaveBeenCalledWith("s1", "opus");
  });

  it("surfaces an agent-side refusal rather than swallowing it", async () => {
    const { AcpRpcError } =
      await vi.importActual<typeof import("./acp-jsonrpc")>("./acp-jsonrpc");
    withConfig(cursorConfig);
    // Not -32601: the agent has the method and rejected this option.
    fakeClient.setConfigOption.mockRejectedValue(
      new AcpRpcError({
        code: -32603,
        message: "Unknown config option: model",
      }),
    );
    const handle = await service.connect("claude-chat");
    await expect(handle.setConfigOption("model", "opus")).rejects.toThrow(
      /Unknown config option/,
    );
    expect(fakeClient.setModel).not.toHaveBeenCalled();
    // and the stale value is not optimistically moved
    expect(
      handle.configOptions.find((o) => o.id === "model")!.currentValue,
    ).toBe("auto");
  });

  it("rejects an unknown id or a value outside the entry's options", async () => {
    withConfig(cursorConfig);
    const handle = await service.connect("claude-chat");
    await expect(handle.setConfigOption("nope", "x")).rejects.toThrow(
      /no session config option/i,
    );
    await expect(handle.setConfigOption("mode", "bogus")).rejects.toThrow(
      /not a choice/i,
    );
    expect(fakeClient.setConfigOption).not.toHaveBeenCalled();
  });

  it("applies profile sessionConfig defaults on a fresh connect", async () => {
    replaceAgentProfiles([
      {
        id: "claude-chat",
        label: "Claude (chat)",
        launch: {
          interface: "chat",
          command: "npx",
          args: ["claude-acp"],
          sessionConfig: { mode: "plan", model: "opus" },
        },
        assumedAgentId: "claude",
      },
    ]);
    withConfig(cursorConfig);
    fakeClient.setConfigOption
      .mockResolvedValueOnce([
        { ...cursorConfig[0], currentValue: "plan" },
        cursorConfig[1],
      ])
      .mockResolvedValueOnce([
        { ...cursorConfig[0], currentValue: "plan" },
        { ...cursorConfig[1], currentValue: "opus" },
      ]);
    const handle = await service.connect("claude-chat");
    expect(fakeClient.setConfigOption).toHaveBeenCalledWith(
      "s1",
      "mode",
      "plan",
    );
    expect(fakeClient.setConfigOption).toHaveBeenCalledWith(
      "s1",
      "model",
      "opus",
    );
    expect(handle.configOptions.map((o) => o.currentValue)).toEqual([
      "plan",
      "opus",
    ]);
  });

  it("does not apply profile sessionConfig when resuming a session", async () => {
    replaceAgentProfiles([
      {
        id: "claude-chat",
        label: "Claude (chat)",
        launch: {
          interface: "chat",
          command: "npx",
          args: ["claude-acp"],
          sessionConfig: { mode: "plan" },
        },
        assumedAgentId: "claude",
      },
    ]);
    fakeClient.loadSession.mockResolvedValue({
      sessionId: "prior",
      configOptions: cursorConfig,
    });
    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "prior" },
    });
    expect(handle.resumeOutcome).toBe("resumed");
    expect(fakeClient.setConfigOption).not.toHaveBeenCalled();
  });

  it("folds a current_mode_update the agent sent itself back into currentValue", async () => {
    fakeClient.newSession.mockResolvedValue({
      sessionId: "s1",
      configOptions: cursorConfig,
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    const changed = vi.fn();
    handle.onConfigOptionsChanged(changed);

    captured.onUpdate({
      sessionUpdate: "current_mode_update",
      currentModeId: "plan",
    });
    expect(
      handle.configOptions.find((o) => o.id === "mode")!.currentValue,
    ).toBe("plan");
    expect(changed).toHaveBeenCalledTimes(1);
  });

  /** The modes `claude-agent-acp` advertises, unlike the Cursor fixture above. */
  const claudeConfig = [
    {
      id: "mode",
      name: "Mode",
      category: "mode",
      type: "select",
      currentValue: "plan",
      options: [
        { value: "default", name: "Manual" },
        { value: "acceptEdits", name: "Accept edits" },
        { value: "plan", name: "Plan" },
      ],
    },
  ];

  /** Answer an `ExitPlanMode` permission request with `optionId` and hand
   *  back the `mode` option's value afterwards. */
  async function approvePlanWith(optionId: string, toolName = "ExitPlanMode") {
    fakeClient.newSession.mockResolvedValue({
      sessionId: "s1",
      configOptions: claudeConfig,
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    const changed = vi.fn();
    handle.onConfigOptionsChanged(changed);
    const seen = vi.fn();
    handle.onPermission(seen);

    captured.onPermission(
      {
        toolCallId: "tc1",
        title: "Ready to code?",
        options: [
          { optionId, name: "Yes", kind: "allow_always" },
          {
            optionId: "reject",
            name: "No, keep planning",
            kind: "reject_once",
          },
        ],
        raw: { toolCall: { toolCallId: "tc1", name: toolName } },
      },
      vi.fn(),
    );
    seen.mock.calls[0][0].respond(optionId);
    return {
      mode: handle.configOptions.find((o) => o.id === "mode")!.currentValue,
      changed,
    };
  }

  it("leaves plan mode when the user approves the plan without clearing context", async () => {
    // The gap this closes: `claude-agent-acp` moves the session to
    // acceptEdits via `updatedPermissions` and sends no `current_mode_update`,
    // so without this the picker would still read "plan".
    const { mode, changed } = await approvePlanWith("exit-plan-accept-edits");
    expect(mode).toBe("acceptEdits");
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("drops back to manual approval when the user picks that accept", async () => {
    const { mode } = await approvePlanWith("exit-plan-default");
    expect(mode).toBe("default");
  });

  it("stays in plan mode when the user keeps planning", async () => {
    const { mode, changed } = await approvePlanWith("reject");
    expect(mode).toBe("plan");
    expect(changed).not.toHaveBeenCalled();
  });

  it("ignores a plan-shaped option id on some other tool", async () => {
    const { mode, changed } = await approvePlanWith(
      "exit-plan-accept-edits",
      "Write",
    );
    expect(mode).toBe("plan");
    expect(changed).not.toHaveBeenCalled();
  });

  it("never pushes the mode back to the agent — it already made the change", async () => {
    await approvePlanWith("exit-plan-accept-edits");
    expect(fakeClient.setConfigOption).not.toHaveBeenCalled();
  });
});

// RFC 0040 — commands (skills included, unsplit) and prompt capabilities.
describe("session commands and prompt capabilities (RFC 0040)", () => {
  it("is empty until the agent's first available_commands_update", async () => {
    const handle = await service.connect("claude-chat");
    expect(handle.commands).toEqual([]);
  });

  it("surfaces commands from available_commands_update, skills included", async () => {
    const handle = await service.connect("claude-chat");
    const changed = vi.fn();
    handle.onCommandsChanged(changed);

    captured.onUpdate({
      sessionUpdate: "available_commands_update",
      availableCommands: [
        {
          name: "compact",
          description: "Manually compact the session context",
          input: { hint: "optional custom instructions" },
        },
        { name: "skill:code-review", description: "Review the changes" },
      ],
    });

    expect(handle.commands).toEqual([
      {
        name: "compact",
        description: "Manually compact the session context",
        input: { hint: "optional custom instructions" },
      },
      { name: "skill:code-review", description: "Review the changes" },
    ]);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("replaces the whole list on a later available_commands_update", async () => {
    const handle = await service.connect("claude-chat");
    captured.onUpdate({
      sessionUpdate: "available_commands_update",
      availableCommands: [{ name: "compact" }],
    });
    captured.onUpdate({
      sessionUpdate: "available_commands_update",
      availableCommands: [{ name: "review" }],
    });
    expect(handle.commands.map((c) => c.name)).toEqual(["review"]);
  });

  it("defaults every promptCapabilities field to false when the agent sent none", async () => {
    const handle = await service.connect("claude-chat");
    expect(handle.promptCapabilities).toEqual({
      image: false,
      audio: false,
      embeddedContext: false,
    });
  });

  it("reads promptCapabilities from initialize, defaulting an absent field to false", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: true },
      promptCapabilities: { image: true, embeddedContext: true },
      authMethods: [],
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    expect(handle.promptCapabilities).toEqual({
      image: true,
      audio: false,
      embeddedContext: true,
    });
  });
});

// RFC 0038 phase 3: the extension owns its UI, so `ctx.agents.reveal(id)` can
// only focus a Chat session's transcript if the extension said how.
describe("connect({ reveal })", () => {
  it("registers the caller's reveal as the session's host control", async () => {
    const reveal = vi.fn();
    await service.connect("claude-chat", { reveal });
    getChatAgentEntry("chat:s1")!.controls.reveal!();
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  it("registers no reveal control when the caller supplied none", async () => {
    await service.connect("claude-chat");
    expect(getChatAgentEntry("chat:s1")!.controls.reveal).toBeUndefined();
  });

  it("swallows a throwing reveal callback — a click must not break reveal()", async () => {
    await service.connect("claude-chat", {
      reveal: () => {
        throw new Error("panel is gone");
      },
    });
    expect(() =>
      getChatAgentEntry("chat:s1")!.controls.reveal!(),
    ).not.toThrow();
  });
});

// RFC 0042 Phase 1 — the restore flow: resume → load → journal.
describe("connect({ resume }) — Chat session resurrection", () => {
  function seedJournal(sessionId: string, updates: Record<string, unknown>[]) {
    journalFiles.set(
      journalKey("active", sessionId),
      updates.map((u) => JSON.stringify(u)),
    );
  }

  it("a plain connect (no resume) is resumeOutcome 'new' with an empty journal and chatResumeState 'live'", async () => {
    const handle = await service.connect("claude-chat");
    expect(handle.resumeOutcome).toBe("new");
    expect(handle.journal).toEqual([]);
    expect(handle.sessionId).toBe("s1");
    expect(chatAgentInfos()[0].chatResumeState).toBe("live");
    expect(fakeClient.resumeSession).not.toHaveBeenCalled();
    expect(fakeClient.loadSession).not.toHaveBeenCalled();
  });

  // Dave's report (2026-09-09): after a restart, the tab reads a generic
  // fallback until reconnect finishes, even though the agent's own title was
  // already known before the app closed. `initialize` alone measured
  // 3.7–6.5s live, well before `resume`/`load` even starts.
  describe("the placeholder registered before the handshake resolves", () => {
    it("shows the last-known title immediately, before initialize() resolves", async () => {
      let resolveInit!: (v: unknown) => void;
      fakeClient.initialize.mockReturnValue(
        new Promise((r) => {
          resolveInit = r;
        }),
      );

      const connectPromise = service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
        title: "Refactor the dock registry",
      });

      // Still mid-handshake — nothing has resolved yet.
      expect(chatAgentInfos()).toEqual([
        expect.objectContaining({
          id: "chat:old-id",
          workspaceId: "active",
          title: "Refactor the dock registry",
          kind: "chat",
          sessionId: "old-id",
          chatResumeState: "resuming",
        }),
      ]);

      resolveInit({
        agentInfo: { title: "Claude Code" },
        agentCapabilities: {},
        sessionCapabilities: {},
        authMethods: [],
        raw: {},
      });
      await connectPromise;
    });

    it("falls back to the profile label when no title was passed", () => {
      let resolveInit!: (v: unknown) => void;
      fakeClient.initialize.mockReturnValue(
        new Promise((r) => {
          resolveInit = r;
        }),
      );
      void service.connect("claude-chat", { resume: { sessionId: "old-id" } });
      expect(chatAgentInfos()[0]).toMatchObject({ title: "Claude (chat)" });
      resolveInit({
        agentInfo: {},
        agentCapabilities: {},
        sessionCapabilities: {},
        authMethods: [],
        raw: {},
      });
    });

    it("registers nothing for a plain connect with no resume target", () => {
      let resolveInit!: (v: unknown) => void;
      fakeClient.initialize.mockReturnValue(
        new Promise((r) => {
          resolveInit = r;
        }),
      );
      void service.connect("claude-chat");
      expect(chatAgentInfos()).toEqual([]);
      resolveInit({
        agentInfo: {},
        agentCapabilities: {},
        sessionCapabilities: {},
        authMethods: [],
        raw: {},
      });
    });

    it("is removed, not left dangling, when initialize() itself fails", async () => {
      fakeClient.initialize.mockRejectedValue(new Error("spawn failed"));
      await expect(
        service.connect("claude-chat", { resume: { sessionId: "old-id" } }),
      ).rejects.toThrow();
      expect(chatAgentInfos()).toEqual([]);
    });

    it("is overwritten in place, not duplicated, once the real registration lands under the same id", async () => {
      // `loadSession` keeps the same id here (no adoption) — the case where
      // the placeholder's id and the final id coincide.
      fakeClient.loadSession.mockResolvedValue({
        sessionId: "old-id",
        configOptions: [],
      });
      const handle = await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
        title: "Was working on the CSS surface",
      });
      expect(chatAgentInfos()).toHaveLength(1);
      expect(handle.id).toBe("chat:old-id");
      expect(chatAgentInfos()[0].chatResumeState).not.toBe("resuming");
    });

    // Dave's report (2026-09-09, second round): the restored tab painted the
    // right title, then snapped back to "Claude Agent" the moment the
    // handshake finished — and stayed there until the next message. The
    // placeholder was right; the *real* registration overwrote it with the
    // agent's product name, and the panel then persisted that over the good
    // title.
    it("keeps the last-known title after the handshake resolves, rather than reverting to the agent's product name", async () => {
      fakeClient.loadSession.mockResolvedValue({
        sessionId: "old-id",
        configOptions: [],
      });
      await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
        title: "Was working on the CSS surface",
      });
      expect(chatAgentInfos()[0]).toMatchObject({
        title: "Was working on the CSS surface",
        // The product name is still reported — as the agent's name, which is
        // what that field is for.
        agentName: "Claude Code",
      });
    });

    it("keeps the last-known title across a session/load id adoption too", async () => {
      fakeClient.initialize.mockResolvedValue({
        agentInfo: { title: "Claude Code" },
        agentCapabilities: { loadSession: true },
        sessionCapabilities: {},
        authMethods: [],
        raw: {},
      });
      fakeClient.loadSession.mockResolvedValue({
        sessionId: "adopted-id",
        configOptions: [],
      });
      await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
        title: "Was working on the CSS surface",
      });
      expect(chatAgentInfos()[0]).toMatchObject({
        id: "chat:adopted-id",
        title: "Was working on the CSS surface",
      });
    });

    // Same in-flight ordering that lost the journal's replay lines: a
    // `session_info_update` inside a `session/load` replay is patched onto
    // whatever id the session is filed under *at that moment*. With `infoId`
    // still empty until after the handshake, every one of them was dropped —
    // and the title the agent had just volunteered was then overwritten by
    // the persisted one.
    it("takes a title the agent volunteers mid-handshake over the persisted one", async () => {
      fakeClient.initialize.mockResolvedValue({
        agentInfo: { title: "Claude Code" },
        agentCapabilities: { loadSession: true },
        sessionCapabilities: {},
        authMethods: [],
        raw: {},
      });
      fakeClient.loadSession.mockImplementation(async () => {
        captured.onUpdate({
          sessionUpdate: "session_info_update",
          title: "Fix the dock panel merge",
        } as never);
        return { sessionId: "old-id", configOptions: [] };
      });

      await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
        title: "Was working on the CSS surface",
      });

      expect(chatAgentInfos()).toHaveLength(1);
      expect(chatAgentInfos()[0].title).toBe("Fix the dock panel merge");
    });

    // The panel's own copy of the title lives in its persisted panel state,
    // which can go missing (a stale layout snapshot overwriting the record —
    // seen live 2026-09-10). Silo's own record of the session is the backstop.
    it("falls back to the title Silo itself remembers when the caller passes none", async () => {
      store.chatSessionState = {
        "chat:old-id": {
          workspaceId: "active",
          sessionId: "old-id",
          title: "Refactor the dock registry",
          canResume: true,
          lastLiveAt: "2026-09-09T00:00:00.000Z",
        },
      };
      fakeClient.loadSession.mockResolvedValue({
        sessionId: "old-id",
        configOptions: [],
      });

      await service.connect("claude-chat", { resume: { sessionId: "old-id" } });

      expect(chatAgentInfos()[0].title).toBe("Refactor the dock registry");
    });

    it("prefers the caller's title over the remembered one — the panel is closer to the session", async () => {
      store.chatSessionState = {
        "chat:old-id": {
          workspaceId: "active",
          sessionId: "old-id",
          title: "An older title",
          canResume: true,
          lastLiveAt: "2026-09-09T00:00:00.000Z",
        },
      };
      fakeClient.loadSession.mockResolvedValue({
        sessionId: "old-id",
        configOptions: [],
      });

      await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
        title: "Was working on the CSS surface",
      });

      expect(chatAgentInfos()[0].title).toBe("Was working on the CSS surface");
    });

    // Dave's report (2026-10-06): after a restart the duration on a restored
    // row appeared for a second and then vanished. The dormant entry carried
    // `idleSince`; connecting replaced it with a freshly-built AgentInfo that
    // did not. Reconnecting does not change when the last turn ended
    // (RFC 0056).
    it("carries idleSince across the reconnect instead of blanking the row's age", async () => {
      store.chatSessionState = {
        "chat:old-id": {
          workspaceId: "active",
          sessionId: "old-id",
          title: "Refactor the dock registry",
          canResume: true,
          activity: "idle",
          needsAttention: false,
          idleSince: "2026-10-01T16:15:17.012Z",
          lastLiveAt: "2026-10-01T16:20:00.000Z",
        },
      };
      fakeClient.loadSession.mockResolvedValue({
        sessionId: "old-id",
        configOptions: [],
      });

      await service.connect("claude-chat", { resume: { sessionId: "old-id" } });

      expect(chatAgentInfos()[0].idleSince).toBe("2026-10-01T16:15:17.012Z");
    });

    it("gives the pre-handshake placeholder the same age, so it never flashes", () => {
      store.chatSessionState = {
        "chat:old-id": {
          workspaceId: "active",
          sessionId: "old-id",
          title: "Refactor the dock registry",
          canResume: true,
          activity: "idle",
          needsAttention: false,
          idleSince: "2026-10-01T16:15:17.012Z",
          lastLiveAt: "2026-10-01T16:20:00.000Z",
        },
      };
      let resolveInit!: (v: unknown) => void;
      fakeClient.initialize.mockReturnValue(
        new Promise((r) => {
          resolveInit = r;
        }),
      );

      void service.connect("claude-chat", { resume: { sessionId: "old-id" } });

      expect(chatAgentInfos()[0].idleSince).toBe("2026-10-01T16:15:17.012Z");
      resolveInit({
        agentInfo: {},
        agentCapabilities: {},
        sessionCapabilities: {},
        authMethods: [],
        raw: {},
      });
    });

    it("estimates from lastLiveAt for a record written before idleSince existed", async () => {
      store.chatSessionState = {
        "chat:old-id": {
          workspaceId: "active",
          sessionId: "old-id",
          title: "Refactor the dock registry",
          canResume: true,
          activity: "idle",
          needsAttention: false,
          lastLiveAt: "2026-10-01T16:20:00.000Z",
        },
      };
      fakeClient.loadSession.mockResolvedValue({
        sessionId: "old-id",
        configOptions: [],
      });

      await service.connect("claude-chat", { resume: { sessionId: "old-id" } });

      expect(chatAgentInfos()[0].idleSince).toBe("2026-10-01T16:20:00.000Z");
    });

    it("leaves a fresh session with no age — there is no prior turn to date", async () => {
      await service.connect("claude-chat");
      expect(chatAgentInfos()[0].idleSince).toBeUndefined();
    });

    it("a fresh session ignores options.title and falls back to the profile label", async () => {
      await service.connect("claude-chat", { title: "stale leftover" });
      expect(chatAgentInfos()[0].title).toBe("Claude (chat)");
    });

    // Dave's report (2026-10-21): the panel resets its own title the instant
    // Clear fires, but it came back once the reconnect finished. Root cause —
    // this backstop (meant for an ordinary resume whose caller-side title
    // went missing) was firing for Clear too, pulling the discarded
    // conversation's title back out of `chatSessionState` even though the
    // panel now deliberately passes no `options.title` of its own.
    it("a Clear reset ignores the remembered title along with options.title", async () => {
      store.chatSessionState = {
        "chat:old-id": {
          workspaceId: "active",
          sessionId: "old-id",
          title: "Refactor the dock registry",
          canResume: true,
          lastLiveAt: "2026-09-09T00:00:00.000Z",
        },
      };

      const handle = await service.connect("claude-chat", {
        resume: {
          sessionId: "old-id",
          startFresh: true,
          transcript: "discard",
        },
      });

      expect(handle.sessionId).toBe("s1");
      expect(chatAgentInfos()[0].title).toBe("Claude (chat)");
    });

    // Unlike Clear, "Continue in a new session" carries the old journal into
    // the new session's file — it is the same conversation under a new id —
    // so the remembered title comes along too.
    it("Continue in a new session still falls back to the remembered title", async () => {
      store.chatSessionState = {
        "chat:old-id": {
          workspaceId: "active",
          sessionId: "old-id",
          title: "Refactor the dock registry",
          canResume: true,
          lastLiveAt: "2026-09-09T00:00:00.000Z",
        },
      };

      const handle = await service.connect("claude-chat", {
        resume: { sessionId: "old-id", startFresh: true },
      });

      expect(handle.sessionId).toBe("s1");
      expect(chatAgentInfos()[0].title).toBe("Refactor the dock registry");
    });

    it("is removed, not left dangling, when session/load adopts a different id", async () => {
      fakeClient.initialize.mockResolvedValue({
        agentInfo: { title: "Claude Code" },
        agentCapabilities: { loadSession: true },
        sessionCapabilities: {},
        authMethods: [],
        raw: {},
      });
      fakeClient.loadSession.mockResolvedValue({
        sessionId: "adopted-id",
        configOptions: [],
      });
      await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
        title: "Was working on the CSS surface",
      });
      // Only the final, adopted-id entry remains — the placeholder registered
      // under "old-id" must not survive as an orphan.
      expect(chatAgentInfos()).toHaveLength(1);
      expect(chatAgentInfos()[0].id).toBe("chat:adopted-id");
    });
  });

  // The shape a real `claude-agent-acp` sends: capabilities as details objects,
  // nested under `agentCapabilities`. Read as booleans, every one of them looked
  // unsupported — so `session/resume` was never attempted against claude and
  // every restore went through `session/load` (a fork on that adapter).
  it("takes session/resume when the agent advertises capabilities as objects, not booleans", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: {} },
      sessionCapabilities: { resume: {}, close: {}, list: {} },
      authMethods: [],
      raw: {},
    });
    seedJournal("old-id", [{ kind: "agent_message_chunk", text: "hi" }]);

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id" },
    });

    expect(fakeClient.resumeSession).toHaveBeenCalledWith(
      "old-id",
      "/ws/active",
    );
    expect(fakeClient.loadSession).not.toHaveBeenCalled();
    expect(handle.resumeOutcome).toBe("resumed");
    expect(handle.canResume).toBe(true);
  });

  it("still calls session/close on teardown when close is advertised as an object", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: {} },
      sessionCapabilities: { close: {} },
      authMethods: [],
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    await handle.dispose();
    expect(fakeClient.closeSession).toHaveBeenCalledWith("s1");
  });

  // RFC 0062 follow-up — the defect this whole change exists for. A webview
  // reload runs no cleanup at all, so the journal is the only thing that knows
  // the agent was waiting on an answer. The sweep on the way back in is what
  // turns that into something the user can see.
  describe("a question left unanswered when the session went away", () => {
    const askedRow = {
      kind: "elicitation",
      elicitation: {
        id: "q1",
        message: "Which branch?",
        questions: [{ id: "branch", kind: "select", prompt: "Which branch?" }],
        acknowledgeOnly: false,
      },
      raw: { synthesized: true },
    };

    /** A fresh ask, as the protocol layer hands one over. */
    const freshAsk = () => ({
      message: "Which file?",
      questions: [
        {
          id: "file",
          kind: "select" as const,
          prompt: "Which file?",
          options: [{ value: "a.ts", label: "a.ts" }],
        },
      ],
      acknowledgeOnly: false,
      raw: {},
    });

    beforeEach(() => {
      fakeClient.initialize.mockResolvedValue({
        agentInfo: { title: "Claude Code" },
        agentCapabilities: {},
        sessionCapabilities: { resume: true },
        authMethods: [],
        raw: {},
      });
    });

    it("comes back marked interrupted in the transcript", async () => {
      seedJournal("old-id", [
        { kind: "agent_message_chunk", text: "hi" },
        askedRow,
      ]);

      const handle = await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
      });

      const rows = handle.journal;
      expect(rows[rows.length - 1]).toMatchObject({
        kind: "elicitation_resolution",
        elicitation: { id: "q1", resolution: "interrupted" },
      });
      // The ask itself survives too — the row has to say *what* was asked.
      expect(rows.some((r) => r.kind === "elicitation")).toBe(true);
    });

    it("comes back blocked and stale — still waiting on the user, but not a fresh ask", async () => {
      seedJournal("old-id", [askedRow]);

      await service.connect("claude-chat", { resume: { sessionId: "old-id" } });

      expect(chatAgentInfos()[0]).toMatchObject({
        activity: "blocked",
        stale: true,
      });
    });

    // RFC 0056's rule, applied to a restored block: when the agent started
    // waiting is a fact about the past. Re-stamping it on reconnect made every
    // restart relabel an hours-old question as seconds old.
    it("keeps the original attention timestamp rather than re-dating it to the restart", async () => {
      seedJournal("old-id", [askedRow]);
      store.chatSessionState["chat:old-id"] = {
        workspaceId: "active",
        sessionId: "old-id",
        title: "Was waiting on you",
        canResume: true,
        activity: "blocked",
        blockedOnQuestion: true,
        needsAttention: true,
        attentionSince: "2026-10-18T09:00:00.000Z",
        lastLiveAt: "2026-10-18T09:00:00.000Z",
      };

      await service.connect("claude-chat", { resume: { sessionId: "old-id" } });

      expect(chatAgentInfos()[0].attentionSince).toBe(
        "2026-10-18T09:00:00.000Z",
      );
    });

    it("comes back idle when every question was answered", async () => {
      seedJournal("old-id", [
        askedRow,
        {
          kind: "elicitation_resolution",
          elicitation: { id: "q1", resolution: "answered" },
          raw: {},
        },
      ]);

      const handle = await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
      });

      expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
      expect(
        handle.journal.filter((r) => r.kind === "elicitation_resolution"),
      ).toHaveLength(1);
    });

    it("does not re-close it on the next restore — interrupted is settled", async () => {
      seedJournal("old-id", [askedRow]);
      const first = await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
      });
      first.dispose();

      const again = await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
      });
      expect(
        again.journal.filter((r) => r.kind === "elicitation_resolution"),
      ).toHaveLength(1);
    });

    // The hole the id collision hid in: every test asked once. A counter reset
    // per connection mints `q1` over a journal that already holds a `q1`, and
    // the new question inherits the old row — dropped by the transcript's
    // idempotency guard, and answered into the *wrong* row.
    it("gives a question asked after a restore an id the restored journal has never used", async () => {
      seedJournal("old-id", [askedRow]);
      const handle = await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
      });
      const seen = vi.fn();
      handle.onElicitation(seen);

      captured.onElicitation!(freshAsk(), vi.fn());

      const restoredIds = handle.journal
        .filter((r) => r.elicitation?.id)
        .map((r) => r.elicitation!.id);
      expect(restoredIds).toContain("q1");
      expect(restoredIds).not.toContain(seen.mock.calls[0][0].id);
    });

    it("does not re-answer the restored question when the new one is answered", async () => {
      seedJournal("old-id", [askedRow]);
      const handle = await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
      });
      const seen = vi.fn();
      handle.onElicitation(seen);
      captured.onElicitation!(freshAsk(), vi.fn());
      seen.mock.calls[0][0].decline();

      const lines = (
        journalFiles.get(journalKey("active", "old-id")) ?? []
      ).map(
        (l) =>
          JSON.parse(l) as {
            kind: string;
            elicitation?: { id: string; resolution?: string };
          },
      );
      const forRestored = lines.filter(
        (r) =>
          r.kind === "elicitation_resolution" && r.elicitation?.id === "q1",
      );
      // The old question keeps its own outcome; the new one gets its own row.
      expect(forRestored).toHaveLength(1);
      expect(forRestored[0].elicitation?.resolution).toBe("interrupted");
      expect(
        lines.filter((r) => r.kind === "elicitation_resolution"),
      ).toHaveLength(2);
    });

    // `session/load` *replaces* the journal with the agent's own replay, which
    // contains no questions — ACP never echoes `elicitation/create` into the
    // session stream. Without the carry-over, the restore meant to bring the
    // conversation back is what erased the unanswered question.
    it("survives a session/load replay, which rewrites the journal wholesale", async () => {
      fakeClient.initialize.mockResolvedValue({
        agentInfo: { title: "Claude Code" },
        agentCapabilities: { loadSession: true },
        sessionCapabilities: {},
        authMethods: [],
        raw: {},
      });
      fakeClient.loadSession.mockImplementation(async () => {
        // The wire shape, as the surrounding load tests use — this callback
        // sits below `toSdkUpdate`, not above it.
        captured.onUpdate({
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "replayed" },
        } as never);
        return { sessionId: "old-id", configOptions: [] };
      });
      seedJournal("old-id", [
        { kind: "agent_message_chunk", text: "hi" },
        askedRow,
      ]);

      const handle = await service.connect("claude-chat", {
        resume: { sessionId: "old-id" },
      });

      expect(handle.journal.map((r) => r.kind)).toEqual([
        "agent_message_chunk",
        "elicitation",
        "elicitation_resolution",
      ]);
      expect(chatAgentInfos()[0]).toMatchObject({ activity: "blocked" });
    });
  });

  it("prefers session/resume when both capabilities are advertised, and paints the journal (no replay)", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: true },
      sessionCapabilities: { resume: true, close: true },
      authMethods: [],
      raw: {},
    });
    seedJournal("old-id", [{ kind: "agent_message_chunk", text: "hi" }]);

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id" },
    });

    expect(fakeClient.resumeSession).toHaveBeenCalledWith(
      "old-id",
      "/ws/active",
    );
    expect(fakeClient.loadSession).not.toHaveBeenCalled();
    expect(fakeClient.newSession).not.toHaveBeenCalled();
    expect(handle.resumeOutcome).toBe("resumed");
    expect(handle.sessionId).toBe("old-id");
    // `raw` is backfilled empty — the journal does not persist it.
    expect(handle.journal).toEqual([
      { kind: "agent_message_chunk", text: "hi", raw: {} },
    ]);
    expect(chatAgentInfos()[0].chatResumeState).toBe("resumed");
  });

  it("falls back to session/load when resume isn't advertised, and adopts a returned sessionId", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: true },
      sessionCapabilities: {},
      authMethods: [],
      raw: {},
    });
    fakeClient.loadSession.mockResolvedValue({
      sessionId: "adopted-id",
      configOptions: [],
    });
    seedJournal("old-id", [{ kind: "agent_message_chunk", text: "stale" }]);

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id" },
    });

    expect(fakeClient.loadSession).toHaveBeenCalledWith("old-id", "/ws/active");
    expect(handle.resumeOutcome).toBe("resumed");
    // `load` replays the whole transcript itself — the pre-existing journal
    // is not also seeded in, or the replay would duplicate every turn.
    expect(handle.journal).toEqual([]);
    expect(handle.sessionId).toBe("adopted-id");
    expect(chatAgentInfos()[0]).toMatchObject({
      id: "chat:adopted-id",
      sessionId: "adopted-id",
    });
  });

  // Caught live (2026-09-09, real `claude`): a `session/load` replay's own
  // `session/update`s arrive on `callbacks.onUpdate` *while `loadSession()` is
  // still in flight* — well before `connect()` sees the result. A journal
  // writer created only after that call resolves silently misses all of it,
  // and a restored panel comes back with an empty transcript. This pins the
  // ordering the fix depends on: the writer must already be listening before
  // `loadSession`/`resumeSession` is called, not after.
  it("captures a load replay that streams in mid-call, not just what arrives after", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: true },
      sessionCapabilities: {},
      authMethods: [],
      raw: {},
    });
    seedJournal("old-id", []); // no prior journal — isolates the replay itself
    fakeClient.loadSession.mockImplementation(async () => {
      // Simulate the agent replaying before its RPC response comes back —
      // exactly the order every catalog agent uses (recon §5.2).
      captured.onUpdate({
        sessionUpdate: "user_message_chunk",
        content: { type: "text", text: "are you there?" },
      } as never);
      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "yes, still here" },
      } as never);
      return { sessionId: "old-id", configOptions: [] };
    });

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id" },
    });

    expect(handle.resumeOutcome).toBe("resumed");
    expect(handle.journal.map((u) => u.kind)).toEqual([
      "user_message_chunk",
      "agent_message_chunk",
    ]);
    const lines = journalFiles.get(journalKey("active", "old-id")) ?? [];
    expect(lines.map((l) => JSON.parse(l).kind)).toEqual([
      "user_message_chunk",
      "agent_message_chunk",
    ]);
  });

  // Reported live (2026-09-25): a Chat panel's hover timestamp on a user
  // message would show right after sending, then vanish on the very next
  // reconnect. Root cause — `session/load` replays the whole transcript
  // itself, straight off the wire, and ACP carries no timestamp field, so
  // the replay's own `user_message_chunk` always lands with none; the old
  // seed (which *did* have one, from `journalUserPromptUpdate` at send time)
  // was then dropped outright in favor of it. This pins the fix: the seed's
  // timestamp must survive onto the replayed line before the seed is gone.
  it("keeps a user turn's timestamp across a session/load reconnect, even though the replay itself carries none", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: true },
      sessionCapabilities: {},
      authMethods: [],
      raw: {},
    });
    seedJournal("old-id", [
      {
        kind: "user_message_chunk",
        text: "what model is this?",
        timestamp: "2026-09-07T19:38:00.000Z",
      },
      { kind: "agent_message_chunk", text: "Haiku 4.5" },
    ]);
    fakeClient.loadSession.mockImplementation(async () => {
      // The replay itself — no `timestamp`, since ACP has no such field.
      captured.onUpdate({
        sessionUpdate: "user_message_chunk",
        content: { type: "text", text: "what model is this?" },
      } as never);
      captured.onUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "Haiku 4.5" },
      } as never);
      return { sessionId: "old-id", configOptions: [] };
    });

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id" },
    });

    const userUpdate = handle.journal.find(
      (u) => u.kind === "user_message_chunk",
    );
    expect(userUpdate?.timestamp).toBe("2026-09-07T19:38:00.000Z");
    const lines = journalFiles.get(journalKey("active", "old-id")) ?? [];
    const persistedUser = lines
      .map((l) => JSON.parse(l))
      .find((u) => u.kind === "user_message_chunk");
    expect(persistedUser?.timestamp).toBe("2026-09-07T19:38:00.000Z");
  });

  it("resume failing falls through to load", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: true },
      sessionCapabilities: { resume: true },
      authMethods: [],
      raw: {},
    });
    fakeClient.resumeSession.mockRejectedValue(new Error("stale session"));

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id" },
    });

    expect(fakeClient.resumeSession).toHaveBeenCalled();
    expect(fakeClient.loadSession).toHaveBeenCalledWith("old-id", "/ws/active");
    expect(handle.resumeOutcome).toBe("resumed");
  });

  it("neither capability working, with a journal on disk, goes journal-only — never refuses to open", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: {},
      sessionCapabilities: {},
      authMethods: [],
      raw: {},
    });
    seedJournal("old-id", [
      { kind: "user_message_chunk", text: "are you there?" },
    ]);

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id" },
    });

    expect(fakeClient.newSession).not.toHaveBeenCalled();
    expect(fakeClient.dispose).toHaveBeenCalled(); // the unused initialized client is freed
    expect(handle.resumeOutcome).toBe("journal-only");
    expect(handle.sessionId).toBe("old-id");
    expect(handle.journal).toEqual([
      { kind: "user_message_chunk", text: "are you there?", raw: {} },
    ]);
    expect(chatAgentInfos()[0]).toMatchObject({
      chatResumeState: "journal-only",
      activity: "dead",
    });

    await expect(
      handle.prompt([{ type: "text", text: "hello?" }]),
    ).rejects.toThrow(/journal-only/i);
    expect(() => handle.cancel()).not.toThrow();
  });

  it("neither capability working, with no journal at all, falls through to a fresh session", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: {},
      sessionCapabilities: {},
      authMethods: [],
      raw: {},
    });

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "never-existed" },
    });

    expect(fakeClient.newSession).toHaveBeenCalled();
    expect(handle.resumeOutcome).toBe("new");
    expect(handle.sessionId).toBe("s1");
  });

  it("neither capability working, with a metadata-only journal (available_commands_update etc.), falls through to a fresh session — not journal-only", async () => {
    // Regression: an empty chat session (no user messages sent) still gets
    // journal entries like available_commands_update and session_info_update
    // written immediately after the handshake. On restart, resume fails (the
    // agent has no record of the session) and the host used to hit the
    // journal-only branch because priorLines.length > 0 — locking the panel
    // in read-only mode with an empty transcript and a "reconnect" button.
    // The correct behaviour is to treat metadata-only journals as empty and
    // fall through to a fresh session.
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: {},
      sessionCapabilities: {},
      authMethods: [],
      raw: {},
    });
    seedJournal("empty-session-id", [
      { kind: "available_commands_update", raw: {} },
      { kind: "session_info_update", raw: {} },
      { kind: "current_mode_update", raw: {} },
    ]);

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "empty-session-id" },
    });

    expect(fakeClient.newSession).toHaveBeenCalled();
    expect(handle.resumeOutcome).toBe("new");
    expect(handle.sessionId).toBe("s1");
    expect(handle.journal).toEqual([]); // metadata lines not surfaced as content
  });

  it("startFresh skips resume/load entirely, adopts the new id, and carries the journal over", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: true },
      sessionCapabilities: { resume: true },
      authMethods: [],
      raw: {},
    });
    seedJournal("old-id", [
      { kind: "user_message_chunk", text: "earlier turn" },
    ]);

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id", startFresh: true },
    });

    expect(fakeClient.resumeSession).not.toHaveBeenCalled();
    expect(fakeClient.loadSession).not.toHaveBeenCalled();
    expect(fakeClient.newSession).toHaveBeenCalled();
    expect(handle.resumeOutcome).toBe("new");
    // Caught live (2026-09-09): keeping the *original*, already-known-dead id
    // instead means every future restore keeps retrying an id the agent has
    // never heard of, forever — even while the live conversation under the
    // new id works fine turn after turn. Adopt the new id, same as a
    // `session/load` id-adoption does, and carry the old journal into it.
    expect(handle.sessionId).toBe("s1");
    expect(handle.journal).toEqual([
      { kind: "user_message_chunk", text: "earlier turn", raw: {} },
    ]);
  });

  it("transcript 'discard' throws the prior journal away and starts the new session empty", async () => {
    seedJournal("old-id", [
      { kind: "user_message_chunk", text: "earlier turn" },
    ]);

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id", startFresh: true, transcript: "discard" },
    });

    expect(fakeClient.resumeSession).not.toHaveBeenCalled();
    expect(fakeClient.loadSession).not.toHaveBeenCalled();
    expect(handle.sessionId).toBe("s1");
    expect(handle.journal).toEqual([]);
    expect(journalFiles.has(journalKey("active", "old-id"))).toBe(false);
  });

  it("transcript 'carry' is the default behaviour, stated explicitly", async () => {
    seedJournal("old-id", [
      { kind: "user_message_chunk", text: "earlier turn" },
    ]);

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id", startFresh: true, transcript: "carry" },
    });

    expect(handle.journal).toEqual([
      { kind: "user_message_chunk", text: "earlier turn", raw: {} },
    ]);
  });

  it("a live writer cannot resurrect a discarded journal on its teardown flush", async () => {
    // The bug a service-level unlink cannot fix on its own: the writer is a
    // closure of the *previous* connection and holds every line in memory, so
    // its (unawaited) teardown flush lands after the delete and rewrites the
    // whole file. The service tracks live writers precisely so the discard can
    // abandon this one first.
    const first = await service.connect("claude-chat");
    await first.prompt([{ type: "text", text: "hello there" }]);
    expect(journalFiles.has(journalKey("active", "s1"))).toBe(true);

    // **Dispose first, then reconnect** — the order the panel actually
    // produces. React runs an effect's cleanup (`handle.dispose()`) before
    // the effect body re-runs (`connect()`), so the outgoing writer is always
    // already tearing down by the time the discard looks for it. The reverse
    // order is the one arrangement in which a `dispose()` that unregistered
    // its writer synchronously still passes.
    first.dispose();

    fakeClient.newSession.mockResolvedValue({ sessionId: "s2", raw: {} });
    const second = await service.connect("claude-chat", {
      resume: { sessionId: "s1", startFresh: true, transcript: "discard" },
    });
    expect(journalFiles.has(journalKey("active", "s1"))).toBe(false);

    // Let every unawaited teardown continuation drain — the deferred flush is
    // the one that used to rewrite the file after the unlink.
    await new Promise((r) => setTimeout(r, 0));
    expect(journalFiles.has(journalKey("active", "s1"))).toBe(false);
    expect(second.sessionId).toBe("s2");
  });

  it("transcript 'discard' without startFresh deletes nothing", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: true },
      sessionCapabilities: {},
      authMethods: [],
      raw: {},
    });
    fakeClient.loadSession.mockResolvedValue({ sessionId: "old-id", raw: {} });
    seedJournal("old-id", [
      { kind: "user_message_chunk", text: "earlier turn" },
    ]);

    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id", transcript: "discard" },
    });

    expect(handle.resumeOutcome).toBe("resumed");
    expect(journalFiles.has(journalKey("active", "old-id"))).toBe(true);
  });

  it("appends the user's own prompt to the journal (the stream never echoes it)", async () => {
    const handle = await service.connect("claude-chat");
    await handle.prompt([{ type: "text", text: "hello there" }]);
    const lines = journalFiles.get(journalKey("active", "s1")) ?? [];
    const parsed = lines.map((l) => JSON.parse(l));
    expect(parsed).toContainEqual(
      expect.objectContaining({
        kind: "user_message_chunk",
        text: "hello there",
      }),
    );
  });

  it("stamps the journaled prompt with a timestamp — the one place a Chat UI can recover 'when' after a journal replay", async () => {
    const before = Date.now();
    const handle = await service.connect("claude-chat");
    await handle.prompt([{ type: "text", text: "hello there" }]);
    const lines = journalFiles.get(journalKey("active", "s1")) ?? [];
    const parsed = lines.map((l) => JSON.parse(l)) as {
      kind: string;
      timestamp?: string;
    }[];
    const entry = parsed.find((u) => u.kind === "user_message_chunk");
    expect(entry?.timestamp).toBeDefined();
    const stamped = Date.parse(entry!.timestamp!);
    expect(stamped).toBeGreaterThanOrEqual(before);
    expect(stamped).toBeLessThanOrEqual(Date.now());
  });

  it("calls session/close on a clean dispose when advertised, before killing the process", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: {},
      sessionCapabilities: { close: true },
      authMethods: [],
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    handle.dispose();
    await vi.waitFor(() => {
      expect(fakeClient.closeSession).toHaveBeenCalledWith("s1");
      expect(fakeClient.dispose).toHaveBeenCalled();
    });
  });

  it("does not call session/close when the agent doesn't advertise it", async () => {
    const handle = await service.connect("claude-chat"); // default mock: no sessionCapabilities
    handle.dispose();
    expect(fakeClient.closeSession).not.toHaveBeenCalled();
    expect(fakeClient.dispose).toHaveBeenCalled();
  });
});

// Session Discovery (RFC 0051) — `AgentSessionHandle.canList`/`listSessions()`,
// backed by ACP `session/list` (v1 stable, gated on `sessionCapabilities.list`).
describe("Session Discovery — canList / listSessions()", () => {
  function seedJournal(sessionId: string, updates: Record<string, unknown>[]) {
    journalFiles.set(
      journalKey("active", sessionId),
      updates.map((u) => JSON.stringify(u)),
    );
  }

  it("canList is true when the agent advertises list as a details object", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: {},
      sessionCapabilities: { list: {} },
      authMethods: [],
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    expect(handle.canList).toBe(true);
  });

  it("canList is true when the agent advertises list as a bare boolean", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: {},
      sessionCapabilities: { list: true },
      authMethods: [],
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    expect(handle.canList).toBe(true);
  });

  it("canList is false when the agent does not advertise it", async () => {
    const handle = await service.connect("claude-chat"); // default mock: no sessionCapabilities
    expect(handle.canList).toBe(false);
  });

  it("listSessions() resolves the mapped summaries, carrying the raw entry", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: {},
      sessionCapabilities: { list: {} },
      authMethods: [],
      raw: {},
    });
    fakeClient.listSessions.mockResolvedValue({
      sessions: [
        { sessionId: "other-1", cwd: "/ws/active", title: "Fix the bug" },
        { sessionId: "other-2" },
      ],
    });
    const handle = await service.connect("claude-chat");

    const sessions = await handle.listSessions();

    expect(sessions).toEqual([
      {
        sessionId: "other-1",
        cwd: "/ws/active",
        title: "Fix the bug",
        raw: { sessionId: "other-1", cwd: "/ws/active", title: "Fix the bug" },
      },
      { sessionId: "other-2", raw: { sessionId: "other-2" } },
    ]);
  });

  it("listSessions() rejects without calling the transport when the agent does not support it", async () => {
    const handle = await service.connect("claude-chat"); // default mock: no sessionCapabilities
    await expect(handle.listSessions()).rejects.toThrow(
      /does not support session\/list/i,
    );
    expect(fakeClient.listSessions).not.toHaveBeenCalled();
  });

  it("listSessions() rejects on a journal-only handle", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: {},
      sessionCapabilities: { list: {} },
      authMethods: [],
      raw: {},
    });
    seedJournal("old-id", [
      { kind: "user_message_chunk", text: "are you there?" },
    ]);
    const handle = await service.connect("claude-chat", {
      resume: { sessionId: "old-id" },
    });
    expect(handle.resumeOutcome).toBe("journal-only");

    await expect(handle.listSessions()).rejects.toThrow(
      /journal-only.*no live connection/i,
    );
  });

  it("listSessions() wraps an agent RPC error with its own message", async () => {
    const { AcpRpcError } =
      await vi.importActual<typeof import("./acp-jsonrpc")>("./acp-jsonrpc");
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: {},
      sessionCapabilities: { list: {} },
      authMethods: [],
      raw: {},
    });
    fakeClient.listSessions.mockRejectedValue(
      new AcpRpcError({ code: -32000, message: "boom" }),
    );
    const handle = await service.connect("claude-chat");

    await expect(handle.listSessions()).rejects.toThrow(
      /could not list its sessions.*boom/i,
    );
  });

  it("listSessions() keeps working after an in-place resume() swaps the live client", async () => {
    fakeClient.initialize.mockResolvedValue({
      agentInfo: { title: "Claude Code" },
      agentCapabilities: { loadSession: true },
      sessionCapabilities: { resume: true, list: {} },
      authMethods: [],
      raw: {},
    });
    const handle = await service.connect("claude-chat");
    expect(handle.canList).toBe(true);

    // Simulate the agent process dying and Silo's in-place `ctx.agents.resume`
    // reconnecting it — `getChatAgentEntry(...).controls.resume` is exactly
    // what that call invokes.
    fakeClient.resumeSession.mockResolvedValue({ configOptions: [] });
    await getChatAgentEntry("chat:s1")!.controls.resume!();

    fakeClient.listSessions.mockResolvedValue({
      sessions: [{ sessionId: "other-1" }],
    });
    await expect(handle.listSessions()).resolves.toEqual([
      { sessionId: "other-1", raw: { sessionId: "other-1" } },
    ]);
  });
});

// The "paint from journal" half of the restore flow, independent of
// connect()'s "reconnect the agent" half (RFC 0042) — so a panel can read a
// session's journal without paying for a resume/load round trip first.
describe("readJournal()", () => {
  it('rejects without the "agents" permission', async () => {
    hasAgentsPermission = false;
    await expect(service.readJournal("s1")).rejects.toThrow(
      /"agents" permission/i,
    );
  });

  it("resolves [] for a session with no journal", async () => {
    await expect(service.readJournal("nope")).resolves.toEqual([]);
  });

  it("resolves [] when there is no target workspace, rather than rejecting", async () => {
    store.activeWorkspaceId = null;
    await expect(service.readJournal("s1")).resolves.toEqual([]);
  });

  it("reads the active workspace's journal for the given session id", async () => {
    journalFiles.set(
      journalKey("active", "s1"),
      [{ kind: "agent_message_chunk", text: "hi" }].map((u) =>
        JSON.stringify(u),
      ),
    );
    // `raw` comes back empty: the journal does not persist the untouched
    // protocol frame (it duplicated `toolCall` and was 69% of a real 94.6 MB
    // journal). Every modelled field is replayed intact.
    await expect(service.readJournal("s1")).resolves.toEqual([
      { kind: "agent_message_chunk", text: "hi", raw: {} },
    ]);
  });

  it("reads a named workspace's journal, not just the active one", async () => {
    journalFiles.set(journalKey("other", "s2"), [
      JSON.stringify({ kind: "plan", plan: [] }),
    ]);
    await expect(
      service.readJournal("s2", { workspaceId: "other" }),
    ).resolves.toEqual([{ kind: "plan", plan: [], raw: {} }]);
  });
});

// Caught live (2026-09-10): a real conversation was reported unresumable purely
// because the app had been relaunched from a shell exporting a different
// `CLAUDE_CONFIG_DIR`. An agent keeps its sessions inside its config directory,
// so which directory the child got at creation is part of the session's
// identity — not an environmental detail to re-derive on every launch.
describe("the config directory a session lives in", () => {
  it("records the directory the child actually ran with", async () => {
    inheritedEnv.CLAUDE_CONFIG_DIR = "/Users/dave/.claude-personal";

    await service.connect("claude-chat");

    expect(transportCalls[0].reportEnv).toEqual(["CLAUDE_CONFIG_DIR"]);
    expect(store.chatSessionState["chat:s1"].configDir).toBe(
      "/Users/dave/.claude-personal",
    );
  });

  it("spawns a restore against the recorded directory, not the ambient one", async () => {
    store.chatSessionState = {
      "chat:old-id": {
        workspaceId: "active",
        sessionId: "old-id",
        title: "Refactor the dock registry",
        canResume: true,
        activity: "idle",
        needsAttention: false,
        configDir: "/Users/dave/.claude-personal",
        lastLiveAt: "2026-09-10T00:00:00.000Z",
      },
    };
    // The app was relaunched somewhere else this time.
    inheritedEnv.CLAUDE_CONFIG_DIR = "/Users/dave/.claude";
    fakeClient.loadSession.mockResolvedValue({
      sessionId: "old-id",
      configOptions: [],
    });

    await service.connect("claude-chat", { resume: { sessionId: "old-id" } });

    expect(transportCalls[0].env).toMatchObject({
      CLAUDE_CONFIG_DIR: "/Users/dave/.claude-personal",
    });
    expect(store.chatSessionState["chat:old-id"].configDir).toBe(
      "/Users/dave/.claude-personal",
    );
  });

  it("leaves the environment alone for an agent with no config-dir variable", async () => {
    replaceAgentProfiles([
      {
        id: "claude-chat",
        label: "Claude (chat)",
        launch: { interface: "chat", command: "npx", args: ["acp"] },
        assumedAgentId: "cursor-agent",
      },
    ]);

    await service.connect("claude-chat");

    expect(transportCalls[0].reportEnv).toBeUndefined();
    expect(store.chatSessionState["chat:s1"].configDir).toBeUndefined();
  });
});

// A CLI can gate a feature on *being hosted* rather than on anything the user
// chose: Claude Code turns its `Artifact` tool off under the Agent SDK, which
// is what an ACP adapter is, so Chat silently lost a feature the same account
// has at the `claude` prompt. The catalog states the environment that closes
// that gap; the profile still outranks it, because the profile is the user's.
describe("the environment the catalog contributes", () => {
  it("spawns a catalog agent with the environment its ACP launch declares", async () => {
    await service.connect("claude-chat");

    expect(transportCalls[0].env).toMatchObject({
      CLAUDE_CODE_ARTIFACT: "1",
    });
  });

  it("lets the profile's own environment override the catalog's", async () => {
    replaceAgentProfiles([
      {
        id: "claude-chat",
        label: "Claude (chat)",
        launch: {
          interface: "chat",
          command: "npx",
          args: ["claude-acp"],
          env: { CLAUDE_CODE_ARTIFACT: "0" },
        },
        assumedAgentId: "claude",
      },
    ]);

    await service.connect("claude-chat");

    expect(transportCalls[0].env).toMatchObject({
      CLAUDE_CODE_ARTIFACT: "0",
    });
  });

  it("contributes nothing for an agent whose catalog entry declares none", async () => {
    replaceAgentProfiles([
      {
        id: "claude-chat",
        label: "Codex (chat)",
        launch: { interface: "chat", command: "codex", args: ["acp"] },
        assumedAgentId: "codex",
      },
    ]);

    await service.connect("claude-chat");

    expect(transportCalls[0].env?.CLAUDE_CODE_ARTIFACT).toBeUndefined();
  });

  it("keeps the recorded config directory winning over both", async () => {
    store.chatSessionState = {
      "chat:old-id": {
        workspaceId: "active",
        sessionId: "old-id",
        title: "Refactor the dock registry",
        canResume: true,
        activity: "idle",
        needsAttention: false,
        configDir: "/Users/dave/.claude-personal",
        lastLiveAt: "2026-09-10T00:00:00.000Z",
      },
    };
    fakeClient.loadSession.mockResolvedValue({
      sessionId: "old-id",
      configOptions: [],
    });

    await service.connect("claude-chat", { resume: { sessionId: "old-id" } });

    expect(transportCalls[0].env).toMatchObject({
      CLAUDE_CODE_ARTIFACT: "1",
      CLAUDE_CONFIG_DIR: "/Users/dave/.claude-personal",
    });
  });
});

// A dock panel reads its own workspace from the host, which answers `""` until
// that dock's registration lands. Treating an empty string as a deliberate
// choice failed the connect outright — "No workspace to connect the Chat
// session in" on a panel sitting in a perfectly good workspace (2026-09-10).
describe("which workspace a session is filed under", () => {
  it("files the session under the workspace the caller names", async () => {
    await service.connect("claude-chat", { workspaceId: "other" });
    expect(chatAgentInfos()[0].workspaceId).toBe("other");
  });

  it("falls back to the active workspace for a blank one, rather than failing", async () => {
    await service.connect("claude-chat", { workspaceId: "" });
    expect(chatAgentInfos()[0].workspaceId).toBe("active");
  });

  it("still rejects when there is no workspace at all", async () => {
    store.activeWorkspaceId = null;
    await expect(
      service.connect("claude-chat", { workspaceId: "" }),
    ).rejects.toThrow(/no workspace/i);
  });
});

/**
 * RFC 0057. Once Silo advertises the subagent capability, a subagent's own
 * tool calls and prose arrive on a **child** session id down the same pipe.
 * Deciding what a child frame means is this service's job — the transport only
 * reports the id — and the failure this routing exists to prevent is the one
 * where a frame nobody can place is attributed to whichever session happens to
 * be live.
 *
 * The session id the fakes use is `"s1"`; `"a26fef4c40ae0ac1d"` is the child
 * id from the committed capability-on capture.
 */
describe("subagent session routing", () => {
  const CHILD = "a26fef4c40ae0ac1d";

  /** `subagent_spawned` as the capture sends it — on the **parent's** id. */
  const spawn = (id = CHILD) => ({
    sessionUpdate: "subagent_spawned",
    subagentSessionId: id,
    name: "Background sleep task",
    task: "Run `sleep 30`, then reply FINISHED.",
  });

  const agentsEntries = () => outputStore.channels["silo:agents"]!.entries;

  /** `claude-agent-acp`'s own turn-end marker, as the sibling suite spells it. */
  const turnEnd = () => ({
    sessionUpdate: "usage_update",
    used: 26523,
    size: 200000,
    _meta: { "_claude/origin": { kind: "human" } },
  });

  const updates = async (handle: { onUpdate: Function }) => {
    const seen: Record<string, unknown>[] = [];
    handle.onUpdate((u: Record<string, unknown>) => seen.push(u));
    return seen;
  };

  it("delivers a child's frames to the parent, tagged with the worker", async () => {
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    captured.onUpdate(spawn() as never, "s1");
    captured.onUpdate(
      {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "Command running in the background." },
      } as never,
      CHILD,
    );
    // Attributed, not dropped and not mistaken for the parent's own prose.
    expect(seen).toContainEqual(
      expect.objectContaining({
        kind: "agent_message_chunk",
        text: "Command running in the background.",
        subagentId: CHILD,
      }),
    );
  });

  it("leaves the parent's own frames untagged", async () => {
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    captured.onUpdate(
      {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "Task finished." },
      } as never,
      "s1",
    );
    const own = seen.find((u) => u.text === "Task finished.");
    expect(own).toBeDefined();
    expect("subagentId" in own!).toBe(false);
  });

  it("treats a frame carrying no session id as the session's own", async () => {
    // Every agent before this change, and most still. Their frames must be
    // handled exactly as they always were.
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    captured.onUpdate({
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "no id here" },
    } as never);
    expect(seen).toContainEqual(
      expect.objectContaining({ kind: "agent_message_chunk" }),
    );
    expect("subagentId" in seen[seen.length - 1]!).toBe(false);
  });

  it("drops a frame on an unrecognised session, warning once", async () => {
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    agentsEntries().length = 0;
    for (let i = 0; i < 3; i++) {
      captured.onUpdate(
        {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "not ours" },
        } as never,
        "someone-elses-session",
      );
    }
    // Never attributed to the live session — that is strictly worse than
    // losing it, since it would put another conversation in this transcript.
    expect(seen).toEqual([]);
    const warnings = agentsEntries().filter(
      (e) => e.level === "warn" && e.message.includes("someone-elses-session"),
    );
    expect(warnings).toHaveLength(1);
  });

  it("registers the child before its first frame can arrive", async () => {
    // The capture's ordering: `subagent_spawned` at +15.1s, the child's first
    // `tool_call` at +16.9s. Registering while dispatching the spawn frame is
    // what makes that always safe.
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    captured.onUpdate(spawn() as never, "s1");
    captured.onUpdate(
      {
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        title: "sleep 30",
      } as never,
      CHILD,
    );
    expect(seen).toContainEqual(
      expect.objectContaining({ kind: "tool_call", subagentId: CHILD }),
    );
  });

  it("drops a child frame that arrives before its spawn", async () => {
    // Inventing a parent would be exactly the guess this change removes. The
    // capture shows spawn first, so this is the shape that should not happen.
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    captured.onUpdate(
      { sessionUpdate: "tool_call", toolCallId: "t1" } as never,
      CHILD,
    );
    expect(seen).toEqual([]);
  });

  it("recognises a child announced with a generation suffix", async () => {
    // The worker's frames arrive on the un-suffixed id, so the registration
    // has to be normalised or the second announcement registers a ghost.
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    captured.onUpdate(spawn(`${CHILD}:generation:2`) as never, "s1");
    captured.onUpdate(
      { sessionUpdate: "tool_call", toolCallId: "t1" } as never,
      CHILD,
    );
    expect(seen).toContainEqual(
      expect.objectContaining({ kind: "tool_call", subagentId: CHILD }),
    );
  });

  it("surfaces the lifecycle as a modelled delegation on the parent's frame", async () => {
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    captured.onUpdate(spawn() as never, "s1");
    captured.onUpdate(
      {
        sessionUpdate: "subagent_state_update",
        subagentSessionId: CHILD,
        state: "completed",
      } as never,
      "s1",
    );
    expect(seen).toContainEqual(
      expect.objectContaining({
        delegation: {
          subagentId: CHILD,
          name: "Background sleep task",
          task: "Run `sleep 30`, then reply FINISHED.",
          state: "started",
        },
      }),
    );
    expect(seen).toContainEqual(
      expect.objectContaining({
        delegation: { subagentId: CHILD, state: "completed" },
      }),
    );
  });

  // RFC 0058. The seam, not the parse: that `async_task_*` reaches a consumer
  // as a modelled `backgroundTask` rather than only in `raw`.
  it("surfaces a backgrounded command's lifecycle as a modelled field", async () => {
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    captured.onUpdate(
      {
        sessionUpdate: "async_task_spawned",
        asyncTaskId: "bp9m0jkzd",
        name: "Background probe shell command",
        taskType: "shell",
        showInTranscript: false,
        canStop: true,
      } as never,
      "s1",
    );
    captured.onUpdate(
      {
        sessionUpdate: "async_task_state_update",
        asyncTaskId: "bp9m0jkzd",
        state: "completed",
        toolCallId: "toolu_bg1",
      } as never,
      "s1",
    );
    expect(seen).toContainEqual(
      expect.objectContaining({
        backgroundTask: {
          asyncTaskId: "bp9m0jkzd",
          state: "running",
          name: "Background probe shell command",
          taskType: "shell",
          canStop: true,
        },
      }),
    );
    expect(seen).toContainEqual(
      expect.objectContaining({
        backgroundTask: {
          asyncTaskId: "bp9m0jkzd",
          state: "completed",
          toolCallId: "toolu_bg1",
        },
      }),
    );
  });

  it("does not treat a background task as a subagent's frame", async () => {
    // The lifecycle is published on the root session even for a shell
    // backgrounded inside a subagent, so it must never be routed as delegated
    // work — `subagentId` would mis-attribute it to a worker.
    const handle = await service.connect("claude-chat");
    const seen = await updates(handle);
    captured.onUpdate(
      {
        sessionUpdate: "async_task_state_update",
        asyncTaskId: "bp9m0jkzd",
        state: "completed",
      } as never,
      "s1",
    );
    const frame = seen.find((u) => u.backgroundTask !== undefined);
    expect(frame?.subagentId).toBeUndefined();
    expect(frame?.delegation).toBeUndefined();
  });

  it("journals a child's frames into the parent's file", async () => {
    // One file per parent session (RFC 0057 R9): a subagent's transcript has
    // no meaning apart from the turn that spawned it, and a file per child
    // would orphan on delete.
    await service.connect("claude-chat");
    captured.onUpdate(spawn() as never, "s1");
    captured.onUpdate(
      {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "child says" },
      } as never,
      CHILD,
    );
    const parsed = (journalFiles.get(journalKey("active", "s1")) ?? []).map(
      (l) => JSON.parse(l),
    );
    expect(parsed).toContainEqual(
      expect.objectContaining({ text: "child says", subagentId: CHILD }),
    );
    expect(journalFiles.has(journalKey("active", CHILD))).toBe(false);
  });

  describe("a child's frames do not drive the parent's turn", () => {
    it("does not open an agent-initiated turn", async () => {
      vi.useFakeTimers();
      try {
        await service.connect("claude-chat");
        captured.onUpdate(spawn() as never, "s1");
        // A subagent working on after the parent's turn ended must not reopen
        // it — the capture has one finishing 25s into that quiet.
        captured.onUpdate(
          {
            sessionUpdate: "tool_call",
            toolCallId: "t1",
            status: "pending",
          } as never,
          CHILD,
        );
        expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not hold the parent's turn open with its own tool call", async () => {
      vi.useFakeTimers();
      try {
        const handle = await service.connect("claude-chat");
        await handle.prompt([{ type: "text", text: "delegate this" }]);
        captured.onUpdate(spawn() as never, "s1");
        // The parent opens a turn of its own, then the child starts a call and
        // never settles it. A child's in-flight call is not the parent's work,
        // so quiescence must still land.
        captured.onUpdate(
          {
            sessionUpdate: "agent_message_chunk",
            content: { text: "x" },
          } as never,
          "s1",
        );
        captured.onUpdate(
          {
            sessionUpdate: "tool_call",
            toolCallId: "child-1",
            status: "pending",
          } as never,
          CHILD,
        );
        await vi.advanceTimersByTimeAsync(TURN_QUIESCENCE_MS + 1_000);
        expect(chatAgentInfos()[0]).toMatchObject({ activity: "idle" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not end the parent's turn with a turn-end marker of its own", async () => {
      vi.useFakeTimers();
      try {
        const handle = await service.connect("claude-chat");
        await handle.prompt([{ type: "text", text: "hi" }]);
        captured.onUpdate(spawn() as never, "s1");
        captured.onUpdate(
          {
            sessionUpdate: "agent_message_chunk",
            content: { text: "working" },
          } as never,
          "s1",
        );
        expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });
        // The child finishing its own turn says nothing about the parent's.
        captured.onUpdate(turnEnd() as never, CHILD);
        expect(chatAgentInfos()[0]).toMatchObject({ activity: "working" });
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it("logs once when routing first engages, as the runtime opt-in signal", async () => {
    // A silently-failed opt-in is indistinguishable from capability-off, so
    // the first routed frame is the one observable confirmation (R7).
    const handle = await service.connect("claude-chat");
    await updates(handle);
    agentsEntries().length = 0;
    captured.onUpdate(spawn() as never, "s1");
    for (let i = 0; i < 3; i++) {
      captured.onUpdate(
        { sessionUpdate: "tool_call", toolCallId: `t${i}` } as never,
        CHILD,
      );
    }
    const logs = agentsEntries().filter((e) =>
      e.message.includes("routing subagent frames"),
    );
    expect(logs).toHaveLength(1);
  });
});

// RFC 0070 phase 1 / ADR 0061. Silo hands a verified agent its own MCP tools,
// and gates each call itself — three of the five agents that support
// `mcpServers` ask nothing of their own before calling one, so without this a
// Silo tool would run with nobody consulted.
describe("Silo-owned agent tools (RFC 0070)", () => {
  it("offers the endpoint to a verified agent", async () => {
    await service.connect("claude-chat");
    expect(mcpBind).toHaveBeenCalledTimes(1);
    // The id is Silo's own, never the ACP session id: the token has to exist
    // in the request that mints that id.
    expect(mcpBind.mock.calls[0][0]).not.toBe("s1");
    expect(capturedOptions?.mcpServers?.()).toEqual([
      {
        type: "http",
        name: "silo",
        url: "http://127.0.0.1:5/mcp",
        headers: [{ name: "Authorization", value: "Bearer tok" }],
      },
    ]);
  });

  // R7. A dead endpoint must look like the app did before this feature, not
  // like an agent that needs signing in.
  it("starts the session with no servers when the endpoint is unavailable", async () => {
    mcpBinding = null;
    const handle = await service.connect("claude-chat");
    expect(handle.id).toBe("chat:s1");
    expect(capturedOptions?.mcpServers?.()).toEqual([]);
  });

  it("offers nothing to an agent whose support is unverified", async () => {
    replaceAgentProfiles([
      {
        id: "pi-chat",
        label: "pi (chat)",
        launch: { interface: "chat", command: "npx", args: ["pi-acp"] },
        assumedAgentId: "pi",
      },
    ]);
    await service.connect("pi-chat");
    expect(mcpBind).not.toHaveBeenCalled();
    expect(capturedOptions?.mcpServers?.()).toEqual([]);
  });

  describe("the gate", () => {
    const tool = {
      name: "silo_echo",
      permissionTitle: () => 'Silo wants to echo "hi"',
    };

    async function gate(args: Record<string, unknown> = {}) {
      return registeredConnection!.requestGate({ tool, args });
    }

    it("asks through the permission surface the Chat panel already renders", async () => {
      const handle = await service.connect("claude-chat");
      const seen: { title: string; options: { optionId: string }[] }[] = [];
      handle.onPermission((r) =>
        seen.push({
          title: r.title,
          options: r.options as { optionId: string }[],
        }),
      );
      void gate();
      await Promise.resolve();
      expect(seen).toHaveLength(1);
      // Silo's prose, not the agent's — this request did not come from the
      // agent asking.
      expect(seen[0].title).toContain("Silo wants to echo");
      expect(seen[0].options.map((o) => o.optionId)).toEqual([
        "silo-allow-once",
        "silo-deny-once",
      ]);
    });

    it("resolves allowed when the user allows", async () => {
      const handle = await service.connect("claude-chat");
      handle.onPermission((r) => r.respond("silo-allow-once"));
      await expect(gate()).resolves.toBe("allowed");
    });

    it("resolves denied when the user denies", async () => {
      const handle = await service.connect("claude-chat");
      handle.onPermission((r) => r.respond("silo-deny-once"));
      await expect(gate()).resolves.toBe("denied");
    });

    it("treats an unrecognised answer as a denial", async () => {
      const handle = await service.connect("claude-chat");
      handle.onPermission((r) => r.respond("allow_always"));
      await expect(gate()).resolves.toBe("denied");
    });

    // Fails closed, and this is the common case rather than an edge one: a
    // panel that is closed, or a session nothing is listening to.
    it("resolves undefined when nothing is listening to ask", async () => {
      await service.connect("claude-chat");
      await expect(gate()).resolves.toBeUndefined();
    });

    it("ignores a listener that answers twice", async () => {
      const handle = await service.connect("claude-chat");
      handle.onPermission((r) => {
        r.respond("silo-allow-once");
        r.respond("silo-deny-once");
      });
      await expect(gate()).resolves.toBe("allowed");
    });

    it("still asks the other listeners when one throws", async () => {
      const handle = await service.connect("claude-chat");
      handle.onPermission(() => {
        throw new Error("panel exploded");
      });
      handle.onPermission((r) => r.respond("silo-allow-once"));
      await expect(gate()).resolves.toBe("allowed");
    });

    it("does not allow the call when the only listener throws", async () => {
      const handle = await service.connect("claude-chat");
      handle.onPermission(() => {
        throw new Error("panel exploded");
      });
      const pending = gate();
      // The throw neither rejects the gate nor stands in for an answer: with
      // nobody having answered, the ask simply stays open.
      await expect(
        Promise.race([pending, Promise.resolve("still-open")]),
      ).resolves.toBe("still-open");
      // …and is stranded as a denial once the session goes away.
      handle.dispose();
      await expect(pending).resolves.toBeUndefined();
    });

    // A question nobody can answer any more is stranded as a denial rather
    // than left to time out against the endpoint's own deadline — the same
    // contract `dispose()` already honours for an open elicitation.
    it("strands a pending ask as a denial when the session is disposed", async () => {
      const handle = await service.connect("claude-chat");
      handle.onPermission(() => {
        /* never answers */
      });
      const pending = gate();
      handle.dispose();
      await expect(pending).resolves.toBeUndefined();
    });

    it("revokes the token when the session is disposed", async () => {
      const handle = await service.connect("claude-chat");
      handle.dispose();
      expect(mcpRelease).toHaveBeenCalledTimes(1);
      // And stops offering servers, so a reconnect cannot resend a dead token.
      expect(capturedOptions?.mcpServers?.()).toEqual([]);
    });
  });
});
