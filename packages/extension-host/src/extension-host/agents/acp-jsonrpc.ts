/**
 * A JSON-RPC 2.0 client for the Agent Client Protocol, layered on the
 * piped-stdio transport (`acp-transport.ts` → the `acp_*` Rust commands). The
 * transport delivers/accepts **parsed** messages and already groups streamed
 * text chunks (recon Finding 7); this module adds the parts a client owes an
 * ACP agent:
 *
 * - request/response correlation by `id`;
 * - `session/update` notifications fanned out to a listener;
 * - `session/request_permission` surfaced with a one-shot responder;
 * - `elicitation/create` surfaced the same way, parsed into questions
 *   (RFC 0062);
 * - **every other agent→client request answered `-32601`** — `fs/*`,
 *   `terminal/*` (declined in phase 1), and unknown vendor methods like
 *   `_auth/status_update`, which must be non-fatal (recon Finding 2);
 * - the **`mcpServers` Silo offers the agent**, on all three session methods
 *   (RFC 0070 — see {@link AcpClientOptions.mcpServers} for why all three).
 *
 * Transport-agnostic on purpose: {@link createAcpClient} takes an
 * {@link AcpTransportLike}, so a test passes an in-memory pair and the real
 * caller passes `createAcpTransport(...)`.
 */

import type { AcpMessage, AcpTransportLike } from "./acp-transport";
import { parseElicitation } from "./elicitation-schema";
import type { ElicitationQuestion } from "./elicitation-schema";
import type { McpServerEntry } from "./mcp-session-binding";

/**
 * The vendor `_meta` block that opts Silo into **AIR
 * `nativeSubagentSessions`** — the adapter extension that makes a subagent's
 * work visible, and its finish reportable (RFC 0057, ADR 0057).
 *
 * This is the one place Silo asks an agent to *change what it sends*, rather
 * than merely tolerating what it sends — so it is deliberately a named
 * constant rather than two inline literals, and it is asserted by a unit test
 * against the adapter's own gate (an integer `version >= 1` and an array
 * `capabilities` naming the extension). Without that test a refactor could
 * silently disable the opt-in and the result would be indistinguishable from
 * capability-off: the stream would simply stay quiet about subagents.
 *
 * **Where it goes is load-bearing: inside `initialize`'s
 * `clientCapabilities`, not beside it.** The adapter's gate reads
 * `clientCapabilities._meta.jetbrains.air` (`air-extension.js`
 * `clientSupportsAirCapability`, called with the whole `clientCapabilities`
 * object), and reads it **only from `initialize`** — `session/new`'s own
 * `_meta` is never consulted for AIR. A correctly-shaped block in the wrong
 * place is silently ignored, which is the capability-off path: no child
 * sessions, no lifecycle events, a dispatch row stuck on `handed off`
 * forever. That is exactly what shipped first and what the runtime test
 * caught; the unit test now asserts the location by running the adapter's own
 * gate over `clientCapabilities`, not over the block alone.
 *
 * It rides in `_meta` rather than the canonical `clientCapabilities.subagents`
 * because the ACP SDK's `zClientCapabilities` is a plain `z.object` — unknown
 * keys are stripped before the adapter ever sees them, while `_meta` is a
 * declared passthrough field and survives. Note too that
 * `sessionCapabilities.subagents` in the `initialize` *result* is the
 * adapter's own advertisement, never an acknowledgement of ours — reading it
 * as confirmation already cost this project one wrong conclusion.
 *
 * **`"asyncTasks"`** is the second extension, added for backgrounded shells
 * (RFC 0058). The condition the earlier version of this comment set — "don't
 * advertise a capability whose frames nothing consumes" — is met by
 * `chat-background-tasks.ts`, which is its reader.
 *
 * It is **one capability covering two surfaces**, and that is the adapter's
 * design rather than Silo's: advertising it is what makes the adapter stamp
 * `_meta.jetbrains.air.asyncTasks.backgrounded` on a detached `Bash` call *and*
 * publish the `async_task_*` lifecycle that resolves it. The adapter withholds
 * the marker from a client that did not advertise, on the grounds that a marker
 * without the lifecycle would promise a card state the client could never
 * resolve. So these are not separable; do not try to take the marker alone.
 */
export const AIR_CLIENT_META = {
  jetbrains: {
    air: {
      version: 1,
      capabilities: ["nativeSubagentSessions", "asyncTasks"],
    },
  },
} as const;

/** An Agent Client Protocol content block (prompt input or update payload). */
export interface AcpContentBlock {
  type: string;
  [k: string]: unknown;
}

/** The `update` object inside a `session/update` notification. */
export interface AcpSessionUpdate {
  sessionUpdate: string;
  [k: string]: unknown;
}

export interface AcpPermissionOption {
  optionId: string;
  name: string;
  kind: string;
}

/**
 * Per-session options that ride in `session/new`'s `_meta` rather than its
 * declared fields. `_meta` is the protocol's passthrough: unknown top-level
 * keys are stripped by the SDK's zod schemas before an adapter sees them,
 * while `_meta` survives — the same reason the AIR capability travels there
 * (see the note above `CLIENT_META`).
 */
export interface AcpNewSessionOptions {
  /**
   * Text appended to the agent's own system prompt for this session.
   *
   * **Vendor extension, and deliberately so.** `claude-agent-acp` reads
   * `params._meta.systemPrompt` on `session/new` and, for an object, forwards
   * its preset options — `append` among them — while locking
   * `type: "preset", preset: "claude_code"` (`acp-agent.js`). Probed live
   * against the pinned 0.75.1 on 2026-12-04: a `session/new` carrying an
   * `append` instruction produced the instructed answer on the next
   * `session/prompt`.
   *
   * Why it matters enough to reach for a vendor field: the alternative is
   * prepending the text to the user's first prompt, which makes it *the
   * user's words* in every downstream record — the agent's own session file
   * included (RFC 0067). A system prompt is not conversation content.
   *
   * An agent that does not understand `_meta.systemPrompt` ignores it
   * silently, which is why {@link AgentDefinition} gates it rather than
   * every caller sending it hopefully.
   */
  systemPromptAppend?: string;
}

/** `session/new`'s `_meta`, or nothing when no option needs one. */
export function newSessionMeta(
  opts: AcpNewSessionOptions | undefined,
): { _meta: Record<string, unknown> } | Record<string, never> {
  const append = opts?.systemPromptAppend?.trim();
  if (!append) return {};
  return { _meta: { systemPrompt: { append } } };
}

/** One choice inside an {@link AcpConfigOption}. */
export interface AcpConfigChoice {
  value: string;
  name: string;
  description?: string;
}

/**
 * One entry of `session/new`'s `configOptions` list (recon 2026-09-08). The
 * protocol makes it self-describing and it subsumes the older `modes` /
 * `models` fields. Only `type: "select"` is understood; the write path is
 * typed per `category` (`"mode"` → `session/set_mode`, `"model"` →
 * `session/set_model`) because `session/set_config_option` does not work
 * (-32603 on Cursor for every shape probed).
 */
export interface AcpConfigOption {
  id: string;
  name: string;
  description?: string;
  category: string;
  type: string;
  currentValue: string;
  options: AcpConfigChoice[];
}

/** One entry of `session/list`'s `sessions` array — metadata only, not a
 *  live handle (gated on `sessionCapabilities.list`; ACP v1 stable). */
export interface AcpSessionInfo {
  sessionId: string;
  cwd?: string;
  title?: string;
  updatedAt?: string;
  [k: string]: unknown;
}

export interface AcpPermissionRequest {
  toolCallId: string;
  title: string;
  options: AcpPermissionOption[];
  raw: Record<string, unknown>;
}

/**
 * An inbound `elicitation/create` — the agent asking the user a **structured
 * question** rather than for permission (RFC 0062). The `requestedSchema` is
 * already run through {@link parseElicitation}, so consumers get questions
 * rather than JSON Schema; `raw` carries everything the model does not name.
 *
 * Form mode only. A `url`-mode request is answered `cancel` before it ever
 * reaches here — Silo advertises `elicitation.form` alone.
 */
export interface AcpElicitationRequest {
  /** The human-readable ask. For a single-question form this *is* the question. */
  message: string;
  /** One question per schema property, in schema order. */
  questions: ElicitationQuestion[];
  /** True when the schema named no fields: show the message with
   *  accept/decline/cancel and no input. */
  acknowledgeOnly: boolean;
  /** The tool call this question belongs to, when the agent sent one. */
  toolCallId?: string;
  raw: Record<string, unknown>;
}

/**
 * The three answers `elicitation/create` takes. The distinction between the
 * last two is load-bearing and both adapters act on it: **`decline`** is the
 * user's deliberate *skip* — `claude-agent-acp` hands the model empty answers
 * and the turn continues — while **`cancel`** aborts the tool call outright.
 */
export type AcpElicitationOutcome =
  | { action: "accept"; content: Record<string, unknown> }
  | { action: "decline" }
  | { action: "cancel" };

export type AcpPermissionOutcome =
  | { outcome: "selected"; optionId: string }
  | { outcome: "cancelled" };

export type AcpStopReason =
  | "end_turn"
  | "max_tokens"
  | "max_turn_requests"
  | "refusal"
  | "cancelled";

export interface AcpAgentInfo {
  name?: string;
  title?: string;
  version?: string;
}

/**
 * `sessionCapabilities` — a sibling of `agentCapabilities` on `initialize`'s
 * result (recon 2026-09-08/09), gating `session/resume`, `session/close` and
 * `session/list`. Read defensively: the schema page for the same protocol
 * version nests it under `agentCapabilities.sessionCapabilities` instead, and
 * a value may arrive as a bare boolean or a details object (`resume: {}`) —
 * either reads as "supported" here.
 */
export interface AcpSessionCapabilities {
  resume?: AcpCapabilityFlag;
  close?: AcpCapabilityFlag;
  list?: AcpCapabilityFlag;
  [k: string]: unknown;
}

/** How a capability arrives on the wire: a bare boolean, or the details object
 *  the current schema uses (`resume: {}`, `close: {}`, …). */
export type AcpCapabilityFlag = boolean | Record<string, unknown> | undefined;

/**
 * Whether a capability is advertised — the single reader for every one of them.
 *
 * `true` and a details object both mean **supported**; a details object is what
 * `claude-agent-acp` 0.75.1 actually sends (`sessionCapabilities: { resume: {},
 * close: {}, list: {}, … }`, nested under `agentCapabilities`). Testing
 * `=== true` reads that as *unsupported*, which is exactly what happened: Silo
 * never once attempted `session/resume` against claude and always fell through
 * to `session/load` (a fork on that adapter). Verified against a live adapter
 * outside the app, 2026-09-10.
 */
export function capabilityEnabled(flag: unknown): boolean {
  if (flag === true) return true;
  return typeof flag === "object" && flag !== null && !Array.isArray(flag);
}

/**
 * `initialize`'s `promptCapabilities` (recon 2026-09-09) — plain booleans on
 * the wire, unlike {@link AcpSessionCapabilities}'s bool-or-details-object
 * shapes. `audio` is absent rather than `false` from two of the three agents
 * probed, so read every field through {@link promptCapabilityEnabled} rather
 * than trusting its presence.
 */
export interface AcpPromptCapabilities {
  image?: unknown;
  audio?: unknown;
  embeddedContext?: unknown;
  [k: string]: unknown;
}

/** A `promptCapabilities` field reads `true` for accepted, everything else
 *  (`false`, absent, wrongly typed) for not — see {@link AcpPromptCapabilities}. */
export function promptCapabilityEnabled(flag: unknown): boolean {
  return flag === true;
}

export interface AcpInitializeResult {
  protocolVersion?: number;
  agentInfo?: AcpAgentInfo | null;
  agentCapabilities?: { loadSession?: AcpCapabilityFlag; [k: string]: unknown };
  sessionCapabilities?: AcpSessionCapabilities;
  promptCapabilities?: AcpPromptCapabilities;
  authMethods?: unknown[];
  raw: Record<string, unknown>;
}

/** A JSON-RPC error returned by the agent — carries the agent's own message,
 *  which is the only place a non-auth `session/new` failure (a vendor
 *  deprecation, say — recon Finding 5) explains itself. */
export class AcpRpcError extends Error {
  readonly code: number;
  readonly data: unknown;
  constructor(err: { code?: number; message?: string; data?: unknown }) {
    super(err.message || `ACP error ${err.code ?? "?"}`);
    this.name = "AcpRpcError";
    this.code = err.code ?? 0;
    this.data = err.data;
  }
}

export interface AcpClientCallbacks {
  /**
   * One `session/update` notification: the inner `update` object, plus the
   * `sessionId` the wire carried it on.
   *
   * **Why the id is a parameter and not a field.** Until Silo advertised the
   * subagent capability (RFC 0057) every notification belonged to the one
   * session that had been prompted, so the id was redundant and this layer
   * dropped it. A subagent's own tool calls and prose arrive on a **child**
   * session id, and deciding what a child means is the sessions service's job
   * — this layer only has to stop discarding the fact. The id is second
   * because every existing caller reads the update and only the routing one
   * cares which session sent it.
   *
   * `undefined` when the notification carried no usable `sessionId`. An agent
   * that omits it (or sends a non-string) keeps working: its frames read as
   * the connection's own, which is exactly the pre-RFC-0057 behaviour.
   */
  onUpdate(update: AcpSessionUpdate, sessionId: string | undefined): void;
  /**
   * The agent wants permission. Call `respond` exactly once. If this callback
   * does not respond, the caller is responsible for eventually doing so —
   * `acp-sessions-service.ts` answers `cancelled` when the extension has no
   * listener.
   */
  onPermission(
    request: AcpPermissionRequest,
    respond: (outcome: AcpPermissionOutcome) => void,
  ): void;
  /**
   * The agent is asking the user a question (RFC 0062). Same contract as
   * {@link AcpClientCallbacks.onPermission} — call `respond` exactly once.
   *
   * Optional so this layer owns the "nobody is listening" rule in one place:
   * with no callback registered the request is answered `cancel` rather than
   * `-32601`, because the method *is* handled — there is just no surface to
   * show it on.
   */
  onElicitation?(
    request: AcpElicitationRequest,
    respond: (outcome: AcpElicitationOutcome) => void,
  ): void;
  /** The connection closed — cleanly (stdin dropped) or because the agent
   *  died. `err` is set only for an abnormal exit. */
  onClosed(err?: Error): void;
  /** stderr / protocol-violation diagnostics. */
  onLog?(line: string): void;
}

export interface AcpClient {
  /** ACP `initialize`. Declines `fs/*` and `terminal/*` client capabilities
   *  (phase 1 — recon Finding 1: the client is not a safety boundary). */
  initialize(): Promise<AcpInitializeResult>;
  /** ACP `session/new`. Rejects with an {@link AcpRpcError} when the agent
   *  needs auth or reports a business failure. `configOptions` is the parsed
   *  (possibly empty) session-control list. */
  newSession(
    cwd: string,
    opts?: AcpNewSessionOptions,
  ): Promise<{
    sessionId: string;
    configOptions: AcpConfigOption[];
    raw: Record<string, unknown>;
  }>;
  /**
   * ACP `session/load` — replay a prior conversation into a fresh process.
   * **May adopt a new `sessionId`** (observed on `claude-agent-acp`, recon
   * §5.3 — `session/load` behaves like a fork there); the returned id falls
   * back to the one passed in when the agent's response carries none.
   */
  loadSession(
    sessionId: string,
    cwd: string,
  ): Promise<{ sessionId: string; configOptions: AcpConfigOption[] }>;
  /**
   * ACP `session/resume` — reconnect to a session **without** replaying its
   * history (gated on `sessionCapabilities.resume`; RFD stabilized
   * 2026-04-22). Faster than {@link loadSession} and the only resume path ACP
   * v2 keeps; Silo renders the reconnected transcript from its own journal
   * rather than a replay.
   */
  resumeSession(
    sessionId: string,
    cwd: string,
  ): Promise<{ configOptions: AcpConfigOption[] }>;
  /**
   * ACP `session/close` — free the agent's own resources for a session Silo is
   * about to stop using (gated on `sessionCapabilities.close`). Best-effort:
   * call before killing the process on a clean teardown, never required for
   * one.
   */
  closeSession(sessionId: string): Promise<void>;
  /**
   * ACP `session/list` — the agent's own catalog of sessions it knows about
   * (gated on `sessionCapabilities.list`; ACP v1 stable). Metadata only, not
   * a live handle — resume one via {@link resumeSession}/{@link loadSession}
   * the same as any other id.
   */
  listSessions(): Promise<{ sessions: AcpSessionInfo[] }>;
  /** ACP `session/prompt`. Resolves with the turn's stop reason. */
  prompt(
    sessionId: string,
    blocks: AcpContentBlock[],
  ): Promise<{ stopReason: AcpStopReason }>;
  /** ACP `session/cancel` (a notification — returns immediately). */
  cancel(sessionId: string): void;
  /**
   * ACP `session/set_config_option` — the **generic** setter that pairs with
   * `session/new`'s `configOptions`, and the one to reach for first. Verified
   * on both probed agents (2026-09-08) for every advertised category,
   * including ones with no typed method of their own (`thought_level`).
   *
   * The parameter is **`configId`**, not `optionId` — an earlier probe missed
   * this and concluded the method was broken. Resolves with the agent's
   * updated `configOptions` when it returned them (both agents do), so the
   * caller can replace its snapshot rather than patch it.
   *
   * Rejects `-32601` on an agent that does not implement it; the caller falls
   * back to {@link setMode} / {@link setModel}.
   */
  setConfigOption(
    sessionId: string,
    configId: string,
    value: string,
  ): Promise<AcpConfigOption[] | null>;
  /** ACP `session/set_mode` — fallback for an agent with no generic setter. */
  setMode(sessionId: string, modeId: string): Promise<void>;
  /** ACP `session/set_model` — fallback only. `-32601` on Claude, which
   *  reaches the generic setter instead. */
  setModel(sessionId: string, modelId: string): Promise<void>;
  /** Kill the transport and fail every in-flight request. */
  dispose(): void;
}

const DECLINED_METHOD_PREFIXES = ["fs/", "terminal/"];

function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

/**
 * Parse `session/new`'s `configOptions` defensively — every field may be
 * missing or the wrong type. An entry with no `id` or no `options` is dropped;
 * a missing `type` defaults to `"select"` (the only shape the protocol
 * defines today) and a missing `currentValue` falls back to the first option.
 */
export function parseConfigOptions(raw: unknown): AcpConfigOption[] {
  if (!Array.isArray(raw)) return [];
  const out: AcpConfigOption[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const e = entry as Record<string, unknown>;
    const id = asString(e.id);
    if (!id) continue;
    const rawOptions = Array.isArray(e.options) ? e.options : [];
    const options: AcpConfigChoice[] = [];
    for (const o of rawOptions) {
      if (typeof o !== "object" || o === null) continue;
      const oo = o as Record<string, unknown>;
      const value = asString(oo.value);
      if (value === undefined) continue;
      options.push({
        value,
        name: asString(oo.name) ?? value,
        ...(asString(oo.description)
          ? { description: asString(oo.description) }
          : {}),
      });
    }
    if (options.length === 0) continue;
    out.push({
      id,
      name: asString(e.name) ?? id,
      ...(asString(e.description)
        ? { description: asString(e.description) }
        : {}),
      category: asString(e.category) ?? "",
      type: asString(e.type) ?? "select",
      currentValue: asString(e.currentValue) ?? options[0].value,
      options,
    });
  }
  return out;
}

/**
 * Parse `session/list`'s `sessions` array defensively, same convention as
 * {@link parseConfigOptions}: an entry with no `sessionId` is dropped, every
 * other field is optional, and unknown vendor fields ride along via the
 * index signature.
 */
export function parseSessionInfos(raw: unknown): AcpSessionInfo[] {
  if (!Array.isArray(raw)) return [];
  const out: AcpSessionInfo[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const e = entry as Record<string, unknown>;
    const sessionId = asString(e.sessionId);
    if (!sessionId) continue;
    const { sessionId: _s, cwd, title, updatedAt, ...rest } = e;
    const cwdStr = asString(cwd);
    const titleStr = asString(title);
    const updatedAtStr = asString(updatedAt);
    out.push({
      ...rest,
      sessionId,
      ...(cwdStr !== undefined ? { cwd: cwdStr } : {}),
      ...(titleStr !== undefined ? { title: titleStr } : {}),
      ...(updatedAtStr !== undefined ? { updatedAt: updatedAtStr } : {}),
    });
  }
  return out;
}

/** Per-connection wiring that is not a transport and not a callback. */
export interface AcpClientOptions {
  /**
   * The MCP servers to offer this agent, resolved **per call** (RFC 0070
   * phase 1).
   *
   * A provider rather than an array, for two measured reasons:
   *
   * - **All three session methods must send it, every time.** Claude's adapter
   *   *drops* the servers on `session/load`: a session that had called a Silo
   *   tool answered "no such tool" after one load with `[]`. Codex happens to
   *   retain them. So "populate `session/new`" is not the fix — populating all
   *   three is.
   * - **The value can change between them.** The endpoint's token is minted per
   *   connection and re-minted after a restart, so a `session/load` an hour
   *   into a session must send the token that is live *then*. A captured array
   *   would send a revoked one, and a revoked token fails exactly like no tool
   *   at all.
   *
   * Absent → `[]`, which is what every caller sent before this existed.
   */
  mcpServers?: () => McpServerEntry[];
}

export function createAcpClient(
  transport: AcpTransportLike,
  cb: AcpClientCallbacks,
  options?: AcpClientOptions,
): AcpClient {
  /** The `mcpServers` value for one outgoing request. See
   *  {@link AcpClientOptions.mcpServers} for why this is read per call. */
  const currentMcpServers = (): McpServerEntry[] =>
    options?.mcpServers?.() ?? [];
  let writer: WritableStreamDefaultWriter<AcpMessage> | null = null;
  let connected: Promise<void> | null = null;
  let closed: Error | "clean" | null = null;
  // The transport's last diagnostic — an exit code plus the agent's own stderr
  // tail. It arrives *before* the close event (see `acp-transport.ts`'s
  // `acp_closed` listener), which is what makes it usable as the reason a
  // pending request failed. Without this, an agent that dies during the
  // handshake reports a bare "ACP connection closed" to the user while the
  // sentence explaining why goes only to a debug log — the exact opposite of
  // what stderr capture exists for.
  let lastTransportError: Error | null = null;
  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: unknown) => void }
  >();

  function failAllPending(reason: Error): void {
    for (const { reject } of pending.values()) reject(reason);
    pending.clear();
  }

  function isResponse(msg: AcpMessage): boolean {
    return (
      msg.id !== undefined &&
      msg.method === undefined &&
      ("result" in msg || "error" in msg)
    );
  }

  function handleMessage(msg: AcpMessage): void {
    if (isResponse(msg)) {
      const p = pending.get(msg.id as number);
      if (!p) return;
      pending.delete(msg.id as number);
      if ("error" in msg && msg.error) {
        p.reject(
          new AcpRpcError(
            msg.error as { code?: number; message?: string; data?: unknown },
          ),
        );
      } else {
        p.resolve((msg as { result?: unknown }).result);
      }
      return;
    }

    // A request from the agent (has both `method` and `id`) must be answered.
    if (msg.method !== undefined && msg.id !== undefined) {
      handleServerRequest(msg.method as string, msg.id, msg.params);
      return;
    }

    // A notification (`method`, no `id`).
    if (msg.method === "session/update") {
      const params = msg.params as
        | { update?: AcpSessionUpdate; sessionId?: unknown }
        | undefined;
      const update = params?.update;
      // A non-string `sessionId` is read as absent rather than thrown on or
      // stringified: "the wire didn't say" and "the wire said something we
      // can't use" lead to the same safe place — the frame is treated as the
      // connection's own (RFC 0057 R1).
      if (update?.sessionUpdate)
        cb.onUpdate(
          update,
          typeof params?.sessionId === "string" ? params.sessionId : undefined,
        );
    }
    // Every other notification is ignored — safe by spec.
  }

  function respondResult(id: unknown, result: unknown): void {
    void write({ jsonrpc: "2.0", id: id as number, result });
  }

  function respondError(id: unknown, code: number, message: string): void {
    void write({ jsonrpc: "2.0", id: id as number, error: { code, message } });
  }

  function handleServerRequest(
    method: string,
    id: unknown,
    params: unknown,
  ): void {
    if (method === "session/request_permission") {
      const p = (params ?? {}) as Record<string, unknown>;
      const toolCall = (p.toolCall ?? {}) as Record<string, unknown>;
      const rawOptions = Array.isArray(p.options) ? p.options : [];
      const req: AcpPermissionRequest = {
        toolCallId:
          (toolCall.toolCallId as string) ?? (p.toolCallId as string) ?? "",
        title:
          (toolCall.title as string) ??
          (p.title as string) ??
          "The agent is requesting permission.",
        options: rawOptions.map((o) => {
          const opt = (o ?? {}) as Record<string, unknown>;
          return {
            optionId: String(opt.optionId ?? ""),
            name: String(opt.name ?? opt.optionId ?? "Option"),
            kind: String(opt.kind ?? ""),
          };
        }),
        raw: p,
      };
      let answered = false;
      const respond = (outcome: AcpPermissionOutcome) => {
        if (answered) return;
        answered = true;
        respondResult(id, { outcome });
      };
      cb.onPermission(req, respond);
      return;
    }

    if (method === "elicitation/create") {
      const p = (params ?? {}) as Record<string, unknown>;
      // Unlike permission's `{ outcome: { ... } }`, the elicitation response
      // *is* the result — `{ action, content? }` at the top level (verified
      // against the ACP SDK's `zCreateElicitationResponse`). Nesting it the way
      // the permission path does would read to the agent's validating guard as
      // a malformed accept, i.e. empty content: every answer silently lost.
      let answered = false;
      const respond = (outcome: AcpElicitationOutcome) => {
        if (answered) return;
        answered = true;
        respondResult(id, outcome);
      };

      // `url` mode is the MCP OAuth handoff, not a question, and needs an
      // external-browser flow plus `elicitation/complete`. Silo advertises
      // `elicitation.form` only, so an agent sending one has exceeded what we
      // declared: cancel honestly rather than render something misleading.
      if (asString(p.mode) === "url") {
        cb.onLog?.("cancelled a url-mode elicitation/create (form mode only)");
        respond({ action: "cancel" });
        return;
      }
      if (!cb.onElicitation) {
        respond({ action: "cancel" });
        return;
      }

      const parsed = parseElicitation(p);
      const toolCallId = asString(p.toolCallId);
      cb.onElicitation(
        {
          message: parsed.message,
          questions: parsed.questions,
          acknowledgeOnly: parsed.acknowledgeOnly,
          ...(toolCallId !== undefined ? { toolCallId } : {}),
          raw: p,
        },
        respond,
      );
      return;
    }

    // `fs/*` and `terminal/*` are declined in phase 1; anything else is a
    // vendor extension method. Both answer -32601 and the agent carries on
    // (recon Finding 2) — treating either as fatal would break a compliant
    // agent.
    const declined = DECLINED_METHOD_PREFIXES.some((pre) =>
      method.startsWith(pre),
    );
    cb.onLog?.(
      `answered ${method} with -32601 (${declined ? "capability declined in phase 1" : "unknown method"})`,
    );
    respondError(id, -32601, `method not supported: ${method}`);
  }

  async function ensureConnected(): Promise<void> {
    if (closed) {
      throw closed === "clean" ? new Error("ACP connection is closed") : closed;
    }
    if (connected) return connected;
    connected = (async () => {
      transport.onClose?.(() => {
        const reason = lastTransportError ?? new Error("ACP connection closed");
        if (!closed) closed = lastTransportError ?? "clean";
        failAllPending(reason);
        cb.onClosed(lastTransportError ?? undefined);
      });
      transport.onError?.((err) => {
        lastTransportError =
          err instanceof Error ? err : new Error(String(err));
        cb.onLog?.(String(err));
      });
      const stream = await transport.connect();
      writer = stream.writable.getWriter();
      void readLoop(stream.readable);
    })();
    return connected;
  }

  async function readLoop(readable: ReadableStream<AcpMessage>): Promise<void> {
    const reader = readable.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        try {
          handleMessage(value);
        } catch (err) {
          cb.onLog?.(`error handling message: ${String(err)}`);
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  async function write(msg: AcpMessage): Promise<void> {
    await ensureConnected();
    if (!writer) throw new Error("ACP connection is not writable");
    await writer.write(msg);
  }

  async function request(method: string, params: unknown): Promise<unknown> {
    await ensureConnected();
    const id = nextId++;
    const result = new Promise<unknown>((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
    try {
      await write({ jsonrpc: "2.0", id, method, params });
    } catch (err) {
      pending.delete(id);
      throw err;
    }
    return result;
  }

  return {
    async initialize() {
      const result = (await request("initialize", {
        // Offer **1**, deliberately, even though v2 now exists.
        //
        // This used to offer 2 on the reasoning that every catalog agent
        // negotiates down — true while no agent actually spoke v2. It stopped
        // being true: probing `claude-agent-acp` 0.120.1 (2026-12-29), an
        // offer of 2 is *accepted* and the session comes up on v2, where the
        // wire shape Silo parses has moved underneath it —
        // `configOptions[].id` is renamed `configId`, and
        // `session/set_mode` / `session/set_model` are both `-32601`. The
        // failure is silent and bad: `parseConfigOptions` drops every option
        // for want of an `id`, `pruneSessionConfig` then discards the user's
        // stored session config wholesale, and a profile saved as
        // `bypassPermissions` quietly starts sessions in `auto`.
        //
        // Offering 1 pins the same adapter to the shape this client speaks
        // (verified on 0.120.1: options carry `id`,
        // `session/set_config_option` accepted for mode and model). Raising
        // this again is a v2 *port* — reading `configId`, moving the typed
        // setters onto the generic one — not a one-line bump. Tracked
        // separately; do not raise it to clear a lint or a type error.
        protocolVersion: 1,
        clientCapabilities: {
          fs: { readTextFile: false, writeTextFile: false },
          terminal: false,
          // RFC 0062 — the switch. Declaring `form` **moves** Claude's
          // `AskUserQuestion` off the permission path and onto
          // `elicitation/create`, so this must never be sent without a
          // renderer behind it: the working permission-button flow would
          // become a `-32601` and the question would be abandoned.
          //
          // **`{}`, not `true`.** `ElicitationFormCapabilities` is a marker
          // *object* — "supplying `{}` means the client supports it" — and the
          // SDK parses it with `defaultOnError(..., () => undefined)`. A
          // boolean therefore does not fail loudly: it is silently discarded
          // in transit, the agent sees no form support, and it puts
          // `AskUserQuestion` in `disallowedTools` (`acp-agent.js`), so the
          // tool vanishes from Claude's tool list entirely. That is exactly
          // what shipped first here, and only a real agent caught it — the
          // unit test ran the adapter's gate over the object we *meant* to
          // send, never over what the schema leaves of it.
          //
          // `url` is deliberately absent. It is the MCP OAuth handoff, not a
          // question — it needs an external-browser launch, a stable
          // `elicitationId` and the inbound `elicitation/complete`
          // notification, none of which exist here. A url-mode request is
          // answered `cancel` (see `handleServerRequest`).
          elicitation: { form: {} },
          _meta: AIR_CLIENT_META,
        },
        clientInfo: { name: "silo", version: "0.0.0" },
      })) as Record<string, unknown>;
      const agentCapabilities = result?.agentCapabilities as
        | (AcpInitializeResult["agentCapabilities"] & {
            sessionCapabilities?: AcpSessionCapabilities;
          })
        | undefined;
      return {
        protocolVersion: result?.protocolVersion as number | undefined,
        agentInfo: (result?.agentInfo ?? null) as AcpAgentInfo | null,
        agentCapabilities,
        // Read both locations defensively (module doc comment on
        // `AcpSessionCapabilities`) — Silo's 2026-09-09 recon found every
        // catalog agent advertising this at the top level; the schema page
        // for the same protocol version nests it under `agentCapabilities`.
        sessionCapabilities:
          (result?.sessionCapabilities as AcpSessionCapabilities | undefined) ??
          agentCapabilities?.sessionCapabilities,
        promptCapabilities: result?.promptCapabilities as
          | AcpPromptCapabilities
          | undefined,
        authMethods: Array.isArray(result?.authMethods)
          ? (result.authMethods as unknown[])
          : [],
        raw: result ?? {},
      };
    },

    async newSession(cwd, opts) {
      const result = (await request("session/new", {
        cwd,
        mcpServers: currentMcpServers(),
        ...newSessionMeta(opts),
      })) as Record<string, unknown>;
      const sessionId = result?.sessionId as string | undefined;
      if (!sessionId) {
        throw new Error("session/new returned no sessionId");
      }
      return {
        sessionId,
        configOptions: parseConfigOptions(result?.configOptions),
        raw: result,
      };
    },

    async loadSession(sessionId, cwd) {
      const result = (await request("session/load", {
        sessionId,
        cwd,
        mcpServers: currentMcpServers(),
      })) as Record<string, unknown> | undefined;
      return {
        sessionId: (result?.sessionId as string | undefined) ?? sessionId,
        configOptions: parseConfigOptions(result?.configOptions),
      };
    },

    async resumeSession(sessionId, cwd) {
      const result = (await request("session/resume", {
        sessionId,
        cwd,
        mcpServers: currentMcpServers(),
      })) as Record<string, unknown> | undefined;
      return { configOptions: parseConfigOptions(result?.configOptions) };
    },

    async closeSession(sessionId) {
      await request("session/close", { sessionId });
    },

    async listSessions() {
      const result = (await request("session/list", {})) as
        | Record<string, unknown>
        | undefined;
      return { sessions: parseSessionInfos(result?.sessions) };
    },

    async prompt(sessionId, blocks) {
      const result = (await request("session/prompt", {
        sessionId,
        prompt: blocks,
      })) as { stopReason?: AcpStopReason };
      return { stopReason: result?.stopReason ?? "end_turn" };
    },

    cancel(sessionId) {
      void write({
        jsonrpc: "2.0",
        method: "session/cancel",
        params: { sessionId },
      }).catch((err) => cb.onLog?.(`cancel failed: ${String(err)}`));
    },

    async setConfigOption(sessionId, configId, value) {
      const result = (await request("session/set_config_option", {
        sessionId,
        configId,
        value,
      })) as Record<string, unknown> | undefined;
      const updated = parseConfigOptions(result?.configOptions);
      return updated.length > 0 ? updated : null;
    },

    async setMode(sessionId, modeId) {
      await request("session/set_mode", { sessionId, modeId });
    },

    async setModel(sessionId, modelId) {
      await request("session/set_model", { sessionId, modelId });
    },

    dispose() {
      if (!closed) closed = "clean";
      failAllPending(new Error("ACP client disposed"));
      try {
        // Fire-and-forget by necessity: `dispose()` is called from React
        // effect cleanups, which cannot await. The transport closes the
        // close→respawn race on the `connect()` side instead — see
        // `pendingCloses` in `acp-transport.ts`.
        void Promise.resolve(transport.disconnect()).catch(() => {});
      } catch {
        /* already gone */
      }
      void writer?.close().catch(() => {});
      writer = null;
    },
  };
}
