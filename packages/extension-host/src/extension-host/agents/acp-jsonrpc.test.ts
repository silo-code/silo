import { describe, it, expect, vi } from "vitest";
import type { AcpMessage, AcpTransportLike } from "./acp-transport";
import {
  AIR_CLIENT_META,
  capabilityEnabled,
  createAcpClient,
  parseConfigOptions,
  parseSessionInfos,
  AcpRpcError,
  type AcpClientCallbacks,
  newSessionMeta,
} from "./acp-jsonrpc";

/** An in-memory {@link AcpTransportLike}: `emit` pushes a frame inbound, `sent`
 *  captures everything the client writes, `close` fires the close handlers. */
function fakeTransport() {
  const sent: AcpMessage[] = [];
  let ctrl!: ReadableStreamDefaultController<AcpMessage>;
  const closeHandlers = new Set<() => void>();
  const errorHandlers = new Set<(e: Error) => void>();
  const readable = new ReadableStream<AcpMessage>({
    start(c) {
      ctrl = c;
    },
  });
  const writable = new WritableStream<AcpMessage>({
    write(m) {
      sent.push(m);
    },
  });
  const transport: AcpTransportLike = {
    connect: () => Promise.resolve({ readable, writable }),
    disconnect: vi.fn(),
    onClose: (h) => {
      closeHandlers.add(h);
      return () => closeHandlers.delete(h);
    },
    onError: (h) => {
      errorHandlers.add(h);
      return () => errorHandlers.delete(h);
    },
  };
  return {
    transport,
    sent,
    emit: (m: AcpMessage) => ctrl.enqueue(m),
    close: () => closeHandlers.forEach((h) => h()),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function noopCallbacks(
  over: Partial<AcpClientCallbacks> = {},
): AcpClientCallbacks {
  return {
    onUpdate: vi.fn(),
    onPermission: vi.fn(),
    onClosed: vi.fn(),
    onLog: vi.fn(),
    ...over,
  };
}

describe("createAcpClient", () => {
  it("initialize correlates the response and normalizes the result", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());

    const p = client.initialize();
    await flush();
    expect(t.sent[0]).toMatchObject({ id: 1, method: "initialize" });
    // client declines fs / terminal capabilities in phase 1
    expect(t.sent[0].params).toMatchObject({
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
      },
    });

    t.emit({
      jsonrpc: "2.0",
      id: 1,
      result: {
        protocolVersion: 1,
        agentInfo: { title: "Claude Code" },
        agentCapabilities: { loadSession: true },
      },
    });
    const init = await p;
    expect(init.agentInfo).toEqual({ title: "Claude Code" });
    expect(init.agentCapabilities?.loadSession).toBe(true);
  });

  it("answers unknown vendor methods with -32601 (non-fatal)", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    void client.initialize();
    await flush();

    t.emit({
      jsonrpc: "2.0",
      id: 7,
      method: "_auth/status_update",
      params: {},
    });
    await flush();
    expect(t.sent).toContainEqual(
      expect.objectContaining({
        id: 7,
        error: expect.objectContaining({ code: -32601 }),
      }),
    );
  });

  it("declines fs/* client methods with -32601", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    void client.initialize();
    await flush();

    t.emit({
      jsonrpc: "2.0",
      id: 8,
      method: "fs/write_text_file",
      params: { path: "/x", content: "y" },
    });
    await flush();
    expect(t.sent).toContainEqual(
      expect.objectContaining({
        id: 8,
        error: expect.objectContaining({ code: -32601 }),
      }),
    );
  });

  it("surfaces session/request_permission and answers with the chosen option", async () => {
    const onPermission = vi.fn(
      (
        _req: unknown,
        respond: (o: { outcome: "selected"; optionId: string }) => void,
      ) => respond({ outcome: "selected", optionId: "allow" }),
    );
    const t = fakeTransport();
    const client = createAcpClient(
      t.transport,
      noopCallbacks({
        onPermission:
          onPermission as unknown as AcpClientCallbacks["onPermission"],
      }),
    );
    void client.initialize();
    await flush();

    t.emit({
      jsonrpc: "2.0",
      id: 3,
      method: "session/request_permission",
      params: {
        sessionId: "s1",
        toolCall: { toolCallId: "tc1", title: "Write hello.txt" },
        options: [
          { optionId: "allow", name: "Allow", kind: "allow_once" },
          { optionId: "reject", name: "Reject", kind: "reject_once" },
        ],
      },
    });
    await flush();
    expect(onPermission).toHaveBeenCalledWith(
      expect.objectContaining({ toolCallId: "tc1", title: "Write hello.txt" }),
      expect.any(Function),
    );
    expect(t.sent).toContainEqual(
      expect.objectContaining({
        id: 3,
        result: { outcome: { outcome: "selected", optionId: "allow" } },
      }),
    );
  });

  /** A two-question `elicitation/create`, shaped like Claude's bridge sends. */
  function elicitationFrame(id: number, over: Record<string, unknown> = {}) {
    return {
      jsonrpc: "2.0" as const,
      id,
      method: "elicitation/create",
      params: {
        mode: "form",
        sessionId: "s1",
        toolCallId: "tc9",
        message: "Please answer the following questions.",
        requestedSchema: {
          type: "object",
          properties: {
            question_0: {
              type: "string",
              title: "Database",
              description: "Which database?",
              oneOf: [
                { const: "PostgreSQL", title: "PostgreSQL" },
                { const: "SQLite", title: "SQLite" },
              ],
            },
            question_0_custom: {
              type: "string",
              title: "Other",
              _meta: {
                _askUserQuestionCustomAnswer: { questionId: "question_0" },
              },
            },
          },
        },
        ...over,
      },
    };
  }

  it("surfaces elicitation/create as parsed questions and answers unwrapped", async () => {
    const onElicitation = vi.fn(
      (_req: unknown, respond: (o: unknown) => void) =>
        respond({ action: "accept", content: { question_0: "SQLite" } }),
    );
    const t = fakeTransport();
    const client = createAcpClient(
      t.transport,
      noopCallbacks({
        onElicitation:
          onElicitation as unknown as AcpClientCallbacks["onElicitation"],
      }),
    );
    void client.initialize();
    await flush();

    t.emit(elicitationFrame(11));
    await flush();

    // Parsed, not raw JSON Schema: one question with its "Other" box folded in.
    expect(onElicitation).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Please answer the following questions.",
        toolCallId: "tc9",
        acknowledgeOnly: false,
        questions: [
          expect.objectContaining({
            id: "question_0",
            kind: "select",
            prompt: "Which database?",
            custom: expect.objectContaining({ field: "question_0_custom" }),
          }),
        ],
      }),
      expect.any(Function),
    );
    // The response *is* the result — `{ action, content }` at the top level,
    // not nested the way `session/request_permission` nests `outcome`. An
    // agent's validating guard reads the nested shape as a malformed accept
    // and yields empty content, losing every answer.
    expect(t.sent).toContainEqual(
      expect.objectContaining({
        id: 11,
        result: { action: "accept", content: { question_0: "SQLite" } },
      }),
    );
  });

  it("answers an elicitation only once, first call winning", async () => {
    const t = fakeTransport();
    const client = createAcpClient(
      t.transport,
      noopCallbacks({
        onElicitation: ((_req: unknown, respond: (o: unknown) => void) => {
          respond({ action: "decline" });
          respond({ action: "accept", content: { question_0: "late" } });
          respond({ action: "cancel" });
        }) as unknown as AcpClientCallbacks["onElicitation"],
      }),
    );
    void client.initialize();
    await flush();

    t.emit(elicitationFrame(12));
    await flush();
    const replies = t.sent.filter((m) => m.id === 12);
    expect(replies).toEqual([
      expect.objectContaining({ id: 12, result: { action: "decline" } }),
    ]);
  });

  it("cancels a url-mode elicitation — Silo advertises form mode only", async () => {
    const onElicitation = vi.fn();
    const onLog = vi.fn();
    const t = fakeTransport();
    const client = createAcpClient(
      t.transport,
      noopCallbacks({
        onLog,
        onElicitation:
          onElicitation as unknown as AcpClientCallbacks["onElicitation"],
      }),
    );
    void client.initialize();
    await flush();

    t.emit(
      elicitationFrame(13, {
        mode: "url",
        url: "https://example.test/oauth",
        elicitationId: "mcp-oauth-1",
      }),
    );
    await flush();
    expect(onElicitation).not.toHaveBeenCalled();
    expect(t.sent).toContainEqual(
      expect.objectContaining({ id: 13, result: { action: "cancel" } }),
    );
    expect(onLog).toHaveBeenCalledWith(expect.stringContaining("url-mode"));
  });

  it("cancels an elicitation when no callback is registered, rather than -32601", async () => {
    const t = fakeTransport();
    // `noopCallbacks` deliberately omits `onElicitation`: the method is still
    // handled, there is just no surface to show it on.
    const client = createAcpClient(t.transport, noopCallbacks());
    void client.initialize();
    await flush();

    t.emit(elicitationFrame(14));
    await flush();
    expect(t.sent).toContainEqual(
      expect.objectContaining({ id: 14, result: { action: "cancel" } }),
    );
    expect(t.sent.find((m) => m.id === 14)).not.toHaveProperty("error");
  });

  it("still asks about a schema it cannot read, as the acknowledge form", async () => {
    const onElicitation = vi.fn(
      (_req: unknown, respond: (o: unknown) => void) =>
        respond({ action: "accept", content: {} }),
    );
    const t = fakeTransport();
    const client = createAcpClient(
      t.transport,
      noopCallbacks({
        onElicitation:
          onElicitation as unknown as AcpClientCallbacks["onElicitation"],
      }),
    );
    void client.initialize();
    await flush();

    t.emit({
      jsonrpc: "2.0",
      id: 15,
      method: "elicitation/create",
      params: { mode: "form", message: "May I proceed?", requestedSchema: 7 },
    });
    await flush();
    expect(onElicitation).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "May I proceed?",
        questions: [],
        acknowledgeOnly: true,
      }),
      expect.any(Function),
    );
    expect(t.sent.find((m) => m.id === 15)).not.toHaveProperty("error");
  });

  it("fans session/update notifications out to onUpdate", async () => {
    const onUpdate = vi.fn();
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks({ onUpdate }));
    void client.initialize();
    await flush();

    t.emit({
      jsonrpc: "2.0",
      method: "session/update",
      params: {
        sessionId: "s1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { text: "hi" },
        },
      },
    });
    await flush();
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ sessionUpdate: "agent_message_chunk" }),
      "s1",
    );
  });

  // RFC 0057 R1. Until Silo advertised the subagent capability every
  // notification belonged to the one session that had been prompted, so this
  // layer dropped the id. A subagent's frames arrive on a child session id,
  // and routing them is the sessions service's job — but it can only do it if
  // the id survives the transport.
  describe("session id delivery", () => {
    const emitUpdate = async (params: Record<string, unknown>) => {
      const onUpdate = vi.fn();
      const t = fakeTransport();
      const client = createAcpClient(t.transport, noopCallbacks({ onUpdate }));
      void client.initialize();
      await flush();
      t.emit({ jsonrpc: "2.0", method: "session/update", params });
      await flush();
      return onUpdate;
    };

    const anUpdate = { sessionUpdate: "agent_message_chunk", content: {} };

    it("delivers a child session's id alongside the update", async () => {
      const onUpdate = await emitUpdate({
        sessionId: "a26fef4c40ae0ac1d",
        update: anUpdate,
      });
      expect(onUpdate.mock.calls[0]?.[1]).toBe("a26fef4c40ae0ac1d");
    });

    it("delivers no session id when the wire carried none", async () => {
      // Every agent before this change, and most still: its frames must keep
      // working, read as the connection's own.
      const onUpdate = await emitUpdate({ update: anUpdate });
      expect(onUpdate).toHaveBeenCalledTimes(1);
      expect(onUpdate.mock.calls[0]?.[1]).toBeUndefined();
    });

    it("reads a non-string session id as absent rather than throwing", async () => {
      for (const sessionId of [7, null, {}, ["s1"]]) {
        const onUpdate = await emitUpdate({ sessionId, update: anUpdate });
        expect(onUpdate).toHaveBeenCalledTimes(1);
        expect(onUpdate.mock.calls[0]?.[1]).toBeUndefined();
      }
    });

    it("still ignores a notification with no usable sessionUpdate", async () => {
      const onUpdate = await emitUpdate({ sessionId: "s1", update: {} });
      expect(onUpdate).not.toHaveBeenCalled();
    });
  });

  // RFC 0057 R7. The one place Silo asks an agent to *change what it sends*,
  // so the opt-in is asserted rather than trusted: a silently-failed opt-in is
  // indistinguishable from capability-off.
  //
  // The first version of this suite asserted the *shape* of the AIR block and
  // passed while the feature was completely dead, because the block was sent
  // beside `clientCapabilities` instead of inside it. So the gate below takes
  // what the adapter takes — the whole `clientCapabilities` object — and does
  // its own `._meta` lookup, exactly as `air-extension.js` does. A test that
  // cannot fail on placement is not testing the opt-in.
  describe("AIR capability opt-in", () => {
    /**
     * `clientSupportsAirCapability` from `claude-agent-acp`'s
     * `air-extension.js`, re-implemented against the pinned 0.75.1 dist.
     *
     * Takes the **`clientCapabilities` object**, not the `_meta` inside it:
     * that indirection is the whole point, since it is where the original bug
     * lived. Accepts only an integer `version >= 1` and an array
     * `capabilities` naming the extension.
     */
    const adapterAccepts = (
      clientCapabilities: unknown,
      name: string,
    ): boolean => {
      const asRecord = (v: unknown): Record<string, unknown> =>
        v && typeof v === "object" && !Array.isArray(v)
          ? (v as Record<string, unknown>)
          : {};
      const air = asRecord(
        asRecord(asRecord(clientCapabilities)._meta).jetbrains,
      ).air;
      if (typeof air !== "object" || air === null || Array.isArray(air))
        return false;
      const { version, capabilities } = air as {
        version?: unknown;
        capabilities?: unknown;
      };
      if (typeof version !== "number" || !Number.isFinite(version))
        return false;
      if (!Number.isInteger(version) || version < 1) return false;
      return Array.isArray(capabilities) && capabilities.includes(name);
    };

    /** The `clientCapabilities` Silo actually puts on the wire. */
    const sentCapabilities = async (): Promise<unknown> => {
      const t = fakeTransport();
      const client = createAcpClient(t.transport, noopCallbacks());
      void client.initialize();
      await flush();
      const init = t.sent.find((m) => m.method === "initialize");
      return (init?.params as { clientCapabilities?: unknown })
        ?.clientCapabilities;
    };

    it("sanity-checks the gate against a block in the wrong place", () => {
      // Guards the guard: if `adapterAccepts` ignored placement it would
      // accept this, and the suite would go back to proving nothing.
      expect(
        adapterAccepts({ _meta: AIR_CLIENT_META }, "nativeSubagentSessions"),
      ).toBe(true);
      expect(adapterAccepts(AIR_CLIENT_META, "nativeSubagentSessions")).toBe(
        false,
      );
    });

    it("advertises inside initialize's clientCapabilities", async () => {
      // Where the adapter reads it from, and the only place it reads it from.
      expect(
        adapterAccepts(await sentCapabilities(), "nativeSubagentSessions"),
      ).toBe(true);
    });

    it("survives the SDK's own clientCapabilities schema", async () => {
      // `zClientCapabilities` is a plain `z.object`, so it strips unknown keys
      // — which is why the canonical `subagents` opt-in never arrived. `_meta`
      // is a declared passthrough field, so the block rides in under it. This
      // models that stripping: everything the schema doesn't name is dropped.
      const declared = new Set([
        "fs",
        "terminal",
        "session",
        "plan",
        "auth",
        "elicitation",
        "nes",
        "positionEncodings",
        "_meta",
      ]);
      const sent = (await sentCapabilities()) as Record<string, unknown>;
      const stripped = Object.fromEntries(
        Object.entries(sent).filter(([k]) => declared.has(k)),
      );
      expect(adapterAccepts(stripped, "nativeSubagentSessions")).toBe(true);
    });

    it("advertises asyncTasks too, and in the same place", async () => {
      // RFC 0058. The second extension, and it has to clear the *same* two
      // hurdles as the first independently — `capabilities.includes(name)` is
      // per name, so a list that reads as advertised for one entry proves
      // nothing about the other.
      const sent = await sentCapabilities();
      expect(adapterAccepts(sent, "asyncTasks")).toBe(true);
      expect(adapterAccepts(sent, "nativeSubagentSessions")).toBe(true);
    });

    it("survives the SDK's schema with asyncTasks as well", async () => {
      // Same stripping model as above. Asserted for this capability too rather
      // than assumed from the other: both ride the one `_meta`, so if that
      // passthrough ever stopped working the symptom would be *both* going
      // quiet, and a suite that only checks one would misreport which.
      const declared = new Set(["fs", "terminal", "_meta"]);
      const sent = (await sentCapabilities()) as Record<string, unknown>;
      const stripped = Object.fromEntries(
        Object.entries(sent).filter(([k]) => declared.has(k)),
      );
      expect(adapterAccepts(stripped, "asyncTasks")).toBe(true);
    });

    /**
     * `ElicitationCapabilities`, modelled on the ACP SDK's `zod.gen.js`.
     *
     * `form` / `url` are marker **objects** — "supplying `{}` means the client
     * supports it" — each parsed with `defaultOnError(..., () => undefined)`.
     * That is the trap this models: a wrong-typed value is not rejected, it is
     * silently replaced with `undefined` in transit. Shipping `form: true`
     * looked correct at every layer we control and arrived as no support at
     * all, which made the agent drop `AskUserQuestion` from its tool list.
     */
    const afterSchema = (capabilities: unknown): unknown => {
      const elicitation = (capabilities as { elicitation?: unknown })
        ?.elicitation;
      if (typeof elicitation !== "object" || elicitation === null) return {};
      const marker = (v: unknown) =>
        typeof v === "object" && v !== null && !Array.isArray(v)
          ? v
          : undefined;
      const { form, url } = elicitation as { form?: unknown; url?: unknown };
      return { form: marker(form), url: marker(url) };
    };

    it("advertises elicitation.form as the marker object the schema keeps", async () => {
      // The regression test for the real bug: assert against what *survives*
      // the SDK's parse, not against the object we meant to send.
      const survived = afterSchema(await sentCapabilities()) as {
        form?: unknown;
        url?: unknown;
      };
      expect(survived.form).toEqual({});
      // Both adapters' gates, verbatim, run over the surviving value:
      // `clientCapabilities?.elicitation?.form` (claude-agent-acp
      // `acp-agent.js:5267`) and the `!= null` variant (codex-acp).
      expect(!!survived.form).toBe(true);
      expect(survived.form != null).toBe(true);
      // `url` stays off: it is the MCP OAuth handoff, and declaring it would
      // invite a request needing an external browser and `elicitation/complete`
      // — neither of which exists. `handleServerRequest` cancels one anyway,
      // but not advertising it is what stops it being sent.
      expect(survived.url).toBeUndefined();
    });

    it("sanity-checks the schema model against the value that actually broke", async () => {
      // Guards the guard: if `afterSchema` were permissive, the assertion
      // above would pass for `form: true` again and prove nothing.
      expect(afterSchema({ elicitation: { form: true } })).toEqual({
        form: undefined,
        url: undefined,
      });
      expect(afterSchema({ elicitation: { form: {} } })).toEqual({
        form: {},
        url: undefined,
      });
    });

    it("keeps elicitation where the SDK schema will not strip it", async () => {
      // Unlike the `_meta` extensions above, `elicitation` is a *canonical*
      // `zClientCapabilities` field, so it survives the plain `z.object` that
      // drops unknown keys. This pins that it is declared at the top level
      // rather than hidden under `_meta` like the vendor blocks.
      const sent = (await sentCapabilities()) as Record<string, unknown>;
      expect(Object.keys(sent)).toContain("elicitation");
    });

    it("advertises no capability the repo has no reader for", async () => {
      // The standing rule from ADR 0057, as a test rather than a comment:
      // advertising asks the agent to change what it sends, so an entry with
      // nothing consuming its frames is pure stream noise. Update this list
      // when a new reader lands — it is the gate that makes that deliberate.
      const sent = (await sentCapabilities()) as { _meta?: unknown };
      const air = (
        sent._meta as { jetbrains?: { air?: { capabilities?: unknown } } }
      )?.jetbrains?.air?.capabilities;
      expect(air).toEqual(["nativeSubagentSessions", "asyncTasks"]);
    });

    it("does not put the block on session/new, where nothing reads it", async () => {
      // The adapter gates subagents on `initialize`'s capabilities alone;
      // `session/new`'s `_meta` is only ever read for
      // `claudeCode.options.resume`. A block there was cargo-cult.
      const t = fakeTransport();
      const client = createAcpClient(t.transport, noopCallbacks());
      void client.initialize();
      await flush();
      t.emit({ jsonrpc: "2.0", id: 1, result: {} });
      void client.newSession("/tmp");
      await flush();
      const neu = t.sent.find((m) => m.method === "session/new");
      expect((neu?.params as { _meta?: unknown })?._meta).toBeUndefined();
    });
  });

  it("prompt resolves with the turn's stop reason", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    void client.initialize();
    await flush();
    t.emit({ jsonrpc: "2.0", id: 1, result: {} });

    const p = client.prompt("s1", [{ type: "text", text: "go" }]);
    await flush();
    const req = t.sent.find((m) => m.method === "session/prompt");
    expect(req).toMatchObject({
      params: { sessionId: "s1", prompt: [{ type: "text", text: "go" }] },
    });
    t.emit({
      jsonrpc: "2.0",
      id: req!.id as number,
      result: { stopReason: "end_turn" },
    });
    expect(await p).toEqual({ stopReason: "end_turn" });
  });

  it("a closed connection rejects in-flight requests and calls onClosed", async () => {
    const onClosed = vi.fn();
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks({ onClosed }));
    const p = client.initialize();
    await flush();
    t.close();
    await expect(p).rejects.toThrow();
    expect(onClosed).toHaveBeenCalled();
  });

  it("session/new parses configOptions off the result", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.newSession("/ws");
    await flush();
    const id = t.sent.find((m) => m.method === "session/new")!.id as number;
    t.emit({
      jsonrpc: "2.0",
      id,
      result: {
        sessionId: "s1",
        configOptions: [
          {
            id: "mode",
            name: "Mode",
            category: "mode",
            type: "select",
            currentValue: "agent",
            options: [{ value: "agent", name: "Agent" }],
          },
        ],
      },
    });
    const { sessionId, configOptions } = await p;
    expect(sessionId).toBe("s1");
    expect(configOptions).toEqual([
      {
        id: "mode",
        name: "Mode",
        category: "mode",
        type: "select",
        currentValue: "agent",
        options: [{ value: "agent", name: "Agent" }],
      },
    ]);
  });

  // Offering **1** is load-bearing, not a leftover. `claude-agent-acp` 0.120.1
  // accepts an offer of 2 and brings the session up on v2, where
  // `configOptions[].id` is renamed `configId` and the typed setters are
  // `-32601` — so `parseConfigOptions` drops every option, the user's stored
  // session config is pruned away, and a `bypassPermissions` profile silently
  // starts in `auto`. Raising this is a v2 port, not a one-line bump.
  it("initialize offers protocolVersion 1 and parses sessionCapabilities", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.initialize();
    await flush();
    expect(t.sent[0]).toMatchObject({
      method: "initialize",
      params: { protocolVersion: 1 },
    });
    t.emit({
      jsonrpc: "2.0",
      id: 1,
      result: {
        protocolVersion: 1,
        agentCapabilities: { loadSession: true },
        sessionCapabilities: { resume: true, close: true, list: true },
      },
    });
    const init = await p;
    expect(init.protocolVersion).toBe(1);
    expect(init.sessionCapabilities?.resume).toBe(true);
    expect(init.sessionCapabilities?.close).toBe(true);
  });

  it("initialize falls back to agentCapabilities.sessionCapabilities when nested there", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.initialize();
    await flush();
    t.emit({
      jsonrpc: "2.0",
      id: 1,
      result: {
        agentCapabilities: {
          loadSession: true,
          sessionCapabilities: { resume: true },
        },
      },
    });
    const init = await p;
    expect(init.sessionCapabilities?.resume).toBe(true);
  });

  it("loadSession sends sessionId/cwd/mcpServers and adopts a returned sessionId", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.loadSession("old-id", "/ws");
    await flush();
    const req = t.sent.find((m) => m.method === "session/load");
    expect(req).toMatchObject({
      params: { sessionId: "old-id", cwd: "/ws", mcpServers: [] },
    });
    t.emit({
      jsonrpc: "2.0",
      id: req!.id as number,
      result: { sessionId: "new-id", configOptions: [] },
    });
    const result = await p;
    expect(result.sessionId).toBe("new-id");
  });

  it("loadSession falls back to the requested sessionId when the agent returns none", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.loadSession("old-id", "/ws");
    await flush();
    const req = t.sent.find((m) => m.method === "session/load");
    t.emit({ jsonrpc: "2.0", id: req!.id as number, result: {} });
    const result = await p;
    expect(result.sessionId).toBe("old-id");
  });

  it("resumeSession sends sessionId/cwd/mcpServers and never returns a new id (no replay)", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.resumeSession("s1", "/ws");
    await flush();
    const req = t.sent.find((m) => m.method === "session/resume");
    expect(req).toMatchObject({
      params: { sessionId: "s1", cwd: "/ws", mcpServers: [] },
    });
    t.emit({ jsonrpc: "2.0", id: req!.id as number, result: {} });
    await expect(p).resolves.toEqual({ configOptions: [] });
  });

  it("closeSession sends sessionId and resolves on the agent's empty response", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.closeSession("s1");
    await flush();
    const req = t.sent.find((m) => m.method === "session/close");
    expect(req).toMatchObject({ params: { sessionId: "s1" } });
    t.emit({ jsonrpc: "2.0", id: req!.id as number, result: {} });
    await expect(p).resolves.toBeUndefined();
  });

  it("listSessions sends session/list and parses the agent's sessions array", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.listSessions();
    await flush();
    const req = t.sent.find((m) => m.method === "session/list");
    expect(req).toMatchObject({ params: {} });
    t.emit({
      jsonrpc: "2.0",
      id: req!.id as number,
      result: {
        sessions: [
          { sessionId: "s1", cwd: "/ws", title: "Fix the bug" },
          { sessionId: "s2" },
        ],
      },
    });
    expect(await p).toEqual({
      sessions: [
        { sessionId: "s1", cwd: "/ws", title: "Fix the bug" },
        { sessionId: "s2" },
      ],
    });
  });

  it("listSessions resolves an empty list when the agent sends nothing", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.listSessions();
    await flush();
    const req = t.sent.find((m) => m.method === "session/list");
    t.emit({ jsonrpc: "2.0", id: req!.id as number, result: {} });
    expect(await p).toEqual({ sessions: [] });
  });

  // The parameter is `configId`, not `optionId` — an earlier probe passed the
  // wrong name, read the resulting -32602 as "the method is broken", and sent
  // the design down the typed-write path. Pinned so it cannot drift back.
  it("setConfigOption sends configId and returns the agent's updated list", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.setConfigOption("s1", "effort", "high");
    await flush();
    const req = t.sent.find((m) => m.method === "session/set_config_option");
    expect(req).toMatchObject({
      params: { sessionId: "s1", configId: "effort", value: "high" },
    });
    t.emit({
      jsonrpc: "2.0",
      id: req!.id as number,
      result: {
        configOptions: [
          {
            id: "effort",
            name: "Effort",
            category: "thought_level",
            type: "select",
            currentValue: "high",
            options: [{ value: "high", name: "High" }],
          },
        ],
      },
    });
    expect(await p).toEqual([
      {
        id: "effort",
        name: "Effort",
        category: "thought_level",
        type: "select",
        currentValue: "high",
        options: [{ value: "high", name: "High" }],
      },
    ]);
  });

  it("setConfigOption resolves null when the agent echoes nothing back", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.setConfigOption("s1", "mode", "plan");
    await flush();
    const req = t.sent.find((m) => m.method === "session/set_config_option");
    t.emit({ jsonrpc: "2.0", id: req!.id as number, result: {} });
    expect(await p).toBeNull();
  });

  it("setMode / setModel send the typed set_* requests", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    void client.initialize();
    await flush();
    t.emit({ jsonrpc: "2.0", id: 1, result: {} });

    void client.setMode("s1", "plan");
    void client.setModel("s1", "opus");
    await flush();
    expect(t.sent).toContainEqual(
      expect.objectContaining({
        method: "session/set_mode",
        params: { sessionId: "s1", modeId: "plan" },
      }),
    );
    expect(t.sent).toContainEqual(
      expect.objectContaining({
        method: "session/set_model",
        params: { sessionId: "s1", modelId: "opus" },
      }),
    );
  });

  it("rejects an agent error response as an AcpRpcError carrying its message", async () => {
    const t = fakeTransport();
    const client = createAcpClient(t.transport, noopCallbacks());
    const p = client.newSession("/ws");
    await flush();
    const id = t.sent.find((m) => m.method === "session/new")!.id as number;
    t.emit({
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: "This client is no longer supported" },
    });
    await expect(p).rejects.toMatchObject({
      name: "AcpRpcError",
      code: -32000,
      message: "This client is no longer supported",
    });
    expect(new AcpRpcError({ message: "x" })).toBeInstanceOf(Error);
  });
});

describe("parseConfigOptions", () => {
  it("returns [] for a missing or non-array value", () => {
    expect(parseConfigOptions(undefined)).toEqual([]);
    expect(parseConfigOptions({})).toEqual([]);
  });

  it("drops an entry with no id or no options, and fills defaults", () => {
    const parsed = parseConfigOptions([
      { name: "no id", options: [{ value: "a", name: "A" }] },
      { id: "empty", options: [] },
      {
        id: "mode",
        options: [
          { value: "agent", name: "Agent", description: "default" },
          { value: "plan" },
        ],
      },
    ]);
    expect(parsed).toEqual([
      {
        id: "mode",
        name: "mode",
        category: "",
        type: "select",
        currentValue: "agent",
        options: [
          { value: "agent", name: "Agent", description: "default" },
          { value: "plan", name: "plan" },
        ],
      },
    ]);
  });
});

describe("parseSessionInfos", () => {
  it("returns [] for a missing or non-array value", () => {
    expect(parseSessionInfos(undefined)).toEqual([]);
    expect(parseSessionInfos({})).toEqual([]);
  });

  it("drops an entry with no sessionId and keeps one with only sessionId", () => {
    const parsed = parseSessionInfos([
      { cwd: "/ws", title: "no id" },
      { sessionId: "s1" },
    ]);
    expect(parsed).toEqual([{ sessionId: "s1" }]);
  });

  it("coerces non-string optional fields to absent rather than throwing", () => {
    const parsed = parseSessionInfos([
      { sessionId: "s1", cwd: 42, title: null, updatedAt: {} },
    ]);
    expect(parsed).toEqual([{ sessionId: "s1" }]);
  });

  it("preserves unknown vendor fields via the index signature", () => {
    const parsed = parseSessionInfos([{ sessionId: "s1", vendorFlag: true }]);
    expect(parsed).toEqual([{ sessionId: "s1", vendorFlag: true }]);
  });
});

// Probed against a live `claude-agent-acp` 0.75.1 outside the app (2026-09-10):
// it advertises `sessionCapabilities: { resume: {}, close: {}, list: {}, … }`
// nested under `agentCapabilities` — details objects, not booleans. Reading
// those with `=== true` meant Silo never once attempted `session/resume`
// against the catalog's most-used agent and always fell through to
// `session/load`, which that adapter implements as a fork.
describe("capabilityEnabled — both shapes an agent advertises", () => {
  it("accepts a details object, the shape claude actually sends", () => {
    expect(capabilityEnabled({})).toBe(true);
    expect(capabilityEnabled({ maxSessions: 4 })).toBe(true);
  });

  it("accepts a bare boolean true", () => {
    expect(capabilityEnabled(true)).toBe(true);
  });

  it("rejects absence and explicit false", () => {
    expect(capabilityEnabled(undefined)).toBe(false);
    expect(capabilityEnabled(null)).toBe(false);
    expect(capabilityEnabled(false)).toBe(false);
  });

  it("rejects shapes that are not a capability at all", () => {
    expect(capabilityEnabled([])).toBe(false);
    expect(capabilityEnabled("resume")).toBe(false);
    expect(capabilityEnabled(0)).toBe(false);
  });
});

describe("newSessionMeta (RFC 0067)", () => {
  it("builds the vendor `_meta` an adapter reads a system-prompt append from", () => {
    expect(newSessionMeta({ systemPromptAppend: "teach me" })).toEqual({
      _meta: { systemPrompt: { append: "teach me" } },
    });
  });

  it("sends no `_meta` at all when there is nothing to append", () => {
    // An empty `_meta` is not harmless: it is a key the adapter inspects, and
    // an empty append would replace nothing while still looking deliberate.
    expect(newSessionMeta(undefined)).toEqual({});
    expect(newSessionMeta({})).toEqual({});
    expect(newSessionMeta({ systemPromptAppend: "" })).toEqual({});
    expect(newSessionMeta({ systemPromptAppend: "   \n " })).toEqual({});
  });

  it("trims, so stray whitespace never decides whether the key is sent", () => {
    expect(newSessionMeta({ systemPromptAppend: "  hi  " })).toEqual({
      _meta: { systemPrompt: { append: "hi" } },
    });
  });
});

// RFC 0070 phase 1. Silo hands an agent its own tools through `mcpServers`,
// and all three session methods hardcoded `[]` before this. Each assertion
// below covers a failure that is **silent** in the app: the agent reports no
// such tool, nothing errors, and nothing is logged.
describe("mcpServers (RFC 0070 R4)", () => {
  const entry = {
    type: "http" as const,
    name: "silo",
    url: "http://127.0.0.1:1/mcp",
    headers: [{ name: "Authorization", value: "Bearer t" }],
  };

  /** Drive one session method and return the params it put on the wire. */
  async function paramsOf(
    method: "session/new" | "session/load" | "session/resume",
    mcpServers?: () => (typeof entry)[],
  ): Promise<Record<string, unknown>> {
    const t = fakeTransport();
    const client = createAcpClient(
      t.transport,
      noopCallbacks(),
      mcpServers ? { mcpServers } : undefined,
    );
    if (method === "session/new") void client.newSession("/ws");
    if (method === "session/load") void client.loadSession("s1", "/ws");
    if (method === "session/resume") void client.resumeSession("s1", "/ws");
    await flush();
    const req = t.sent.find((m) => m.method === method);
    return (req!.params ?? {}) as Record<string, unknown>;
  }

  // The headline finding: Claude's adapter DROPS the servers on
  // `session/load`, so a reloaded Chat tab loses its tools even when
  // `session/new` is right. Codex happens to retain them. Fixing one site is
  // not fixing it.
  it.each(["session/new", "session/load", "session/resume"] as const)(
    "%s carries the provider's servers",
    async (method) => {
      const params = await paramsOf(method, () => [entry]);
      expect(params.mcpServers).toEqual([entry]);
    },
  );

  it.each(["session/new", "session/load", "session/resume"] as const)(
    "%s sends an empty list when no provider was given",
    async (method) => {
      // Every pre-RFC-0070 caller, and every unverified agent.
      expect((await paramsOf(method)).mcpServers).toEqual([]);
    },
  );

  // The token is minted per connection and re-minted after a restart, so a
  // `session/load` an hour in must send the token live *then*. A captured
  // array would send a revoked one — which fails exactly like no tool at all.
  it("resolves the provider per call, not once at construction", async () => {
    const t = fakeTransport();
    const mcpServers = vi.fn(() => [entry]);
    const client = createAcpClient(t.transport, noopCallbacks(), {
      mcpServers,
    });
    expect(mcpServers).not.toHaveBeenCalled();

    void client.newSession("/ws");
    await flush();
    void client.loadSession("s1", "/ws");
    await flush();
    void client.resumeSession("s1", "/ws");
    await flush();
    expect(mcpServers).toHaveBeenCalledTimes(3);
  });

  it("sends whatever the provider returns at that moment", async () => {
    const t = fakeTransport();
    let live: (typeof entry)[] = [entry];
    const client = createAcpClient(t.transport, noopCallbacks(), {
      mcpServers: () => live,
    });
    void client.newSession("/ws");
    await flush();
    // The endpoint went away mid-session: the next call must reflect that
    // rather than re-sending a dead token.
    live = [];
    void client.loadSession("s1", "/ws");
    await flush();

    expect(
      t.sent.find((m) => m.method === "session/new")!.params,
    ).toMatchObject({ mcpServers: [entry] });
    expect(
      t.sent.find((m) => m.method === "session/load")!.params,
    ).toMatchObject({ mcpServers: [] });
  });

  it("always sends the key, since omitting it is not the same as sending []", async () => {
    for (const method of [
      "session/new",
      "session/load",
      "session/resume",
    ] as const) {
      expect(Object.keys(await paramsOf(method))).toContain("mcpServers");
    }
  });
});
