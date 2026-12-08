# Design — 0070. Silo-owned agent tools

**Phase 1 only** — the endpoint. Phases 2 and 3 get their own `design.md` when
their turn comes; §1–§6 of `proposal.md` is the design they will be planned
from.

## Architecture

Three pieces, in the split the repo already uses for an agent: **Rust listens,
TypeScript decides.**

```text
agent process (claude / codex / copilot / cursor / opencode)
      │  MCP over streamable HTTP, Authorization: Bearer <token>
      ▼
apps/desktop/src-tauri/src/commands/agent_mcp.rs
      │  admission: loopback Host, token → connection id
      │  agent-mcp://request  ──►
      │  ◄── agent-mcp://reply
      ▼
packages/extension-host/src/extension-host/agents/
      mcp-endpoint.ts        the bridge: listen, dispatch, reply
      mcp-protocol.ts        pure MCP frame → frame
      agent-tool-registry.ts the tools, and which are gated
      agent-tool-gate.ts     pure gate decision
      mcp-session-binding.ts pure `mcpServers` entry builder
      │
      ▼
      acp-sessions-service.ts  binds/releases a token, hosts the gate
      acp-jsonrpc.ts           sends the entry on all three call sites
```

Nothing lands in `packages/sdk`, and nothing lands in
`packages/extensions-silo` — the Chat panel renders the gate prompt through the
permission surface it already has.

**The listener is in Rust because it has to be.** The crate has no async
runtime (ADR 0049), the webview cannot bind a socket, and a blocking
`tiny_http` accept loop on a thread is the shape both `automation.rs` and
`control/listener.rs` already use.

**The protocol handling is in TypeScript because the tools are.** A Silo tool's
whole purpose is reaching host state — sessions, tabs, layout — which lives in
the webview. Terminating MCP in Rust would mean a second IPC hop to get back
there, which is the same two-hop argument §2 used to reject stdio.

## Components

### `agent_mcp.rs` (new, Rust)

Modelled on `automation.rs` for transport and on `control/host.rs` for
lifecycle. Responsibilities, and deliberately only these:

- Bind `127.0.0.1:0` on a detached thread at startup; remember the real port.
- A `Mutex<HashMap<String, ConnectionId>>` of live tokens.
- Per request: loopback `Host` → token → `Accept` → body, then round-trip the
  frame to the webview through a `pending: HashMap<u64, Sender<Reply>>`.
- Two Tauri commands: `agent_mcp_bind` (mint a token for a connection, return
  `{ url, token }`) and `agent_mcp_release` (drop it).
- Lifecycle lines to stderr **and** `agent-mcp://log`, the way
  `control/host.rs` does it, so a bind failure before the webview exists is not
  invisible.

It parses no MCP. It does not know what a tool is.

### `mcp-protocol.ts` (new, pure)

`handleMcpFrame(frame, deps) → frame` — `initialize`, `tools/list`,
`tools/call`, `-32601` for everything else. `deps` carries the tool registry
and the gate, so every branch is testable with no Tauri, no agent, and no
timers. This is where most of the unit coverage lives.

### `agent-tool-registry.ts` (new)

A tool is `{ name, title, description, inputSchema, gate, run }`. `gate` is
`"none" | "ask"`. One tool, `silo_echo`, registered **only** when
`import.meta.env.DEV` — the same mechanism `updater.ts` and `devtools.ts`
already use for dev-only behaviour. A release build has an empty registry and
`tools/list` returns `[]`.

### `agent-tool-gate.ts` (new, pure)

`decideToolGate({ tool, answer })` → allow / deny. The _decision_ is pure; the
_asking_ is the session's job (below). Fail-closed by construction: the type
has no "unanswered means allow" branch.

### `mcp-session-binding.ts` (new, pure)

`buildMcpServers(binding | null) → McpServerEntry[]`. Returns `[]` for `null` —
the single place R7's fail-safe is expressed. The entry type is a discriminated
union:

```ts
type McpServerEntry =
  | { type: "http"; name: string; url: string; headers: McpHeader[] }
  | {
      type: "stdio";
      name: string;
      command: string;
      args: string[];
      env: McpEnv[];
    };
```

Phase 1 only ever constructs the `http` arm. The `stdio` arm exists so that
recon finding 2 — Copilot silently drops an entry without `type` — is
**unrepresentable** rather than remembered.

### `mcp-endpoint.ts` (new)

The Tauri bridge: `listen("agent-mcp://request")`, call
`handleMcpFrame`, `emit("agent-mcp://reply")`, and forward
`agent-mcp://log` into the Output channel. Mirrors
`apps/desktop/src/control/index.ts`, but lives in `extension-host` because the
handlers need agent-session state rather than CLI state.

### Changes to existing files

- **`acp-jsonrpc.ts`** — `createAcpClient(transport, cb, opts?)` gains
  `opts.mcpServers?: () => McpServerEntry[]`. `newSession`, `loadSession` and
  `resumeSession` each call it. A **provider, not an array**: the token can be
  re-minted between the handshake and a later `session/load`, and a captured
  array would send a dead one. Absent provider → `[]`, so every existing test
  and caller is unchanged.
- **`acp-sessions-service.ts`** — bind a token before `initialize`, release it
  in `dispose()`, pass the provider into `createAcpClient`, and host
  `askToolPermission` (below) in the per-session closure next to
  `permissionListeners`.
- **`agent-catalog.ts`** — `AgentAcpLaunch` gains `mcpServers?: "verified"`.
- **`catalog/{claude,codex,copilot,cursor,opencode}.ts`** — set it, each with
  its own contract note naming the 2026-12-07 probe. `pi` untouched.

## Data flow

**Binding, once per connection:**

1. `acp-sessions-service` is about to spawn an agent. If
   `agentById(id)?.acpLaunch?.mcpServers === "verified"`, it invokes
   `agent_mcp_bind`.
2. Rust mints a random token, maps it to a connection id, returns
   `{ url, token }`.
3. The service keeps a `binding` and hands `createAcpClient` a provider that
   builds the entry from it.
4. `session/new` / `load` / `resume` each send the same entry.

**A tool call:**

1. Agent POSTs `tools/call` with the bearer token.
2. Rust admits it and emits `agent-mcp://request` with the connection id.
3. `mcp-protocol` looks the tool up. `gate: "ask"` → `askToolPermission`
   synthesizes an `AgentPermissionRequest` and pushes it through the session's
   existing `permissionListeners`; the Chat panel renders it with no change.
4. Allowed → `run()`. Denied → an MCP tool result with `isError: true` and a
   sentence the model can read, because a transport failure would just make the
   agent retry.
5. The frame goes back on `agent-mcp://reply`; Rust answers the HTTP request.

**The gate rides the ACP permission surface on purpose.** `AgentPermissionRequest`
already carries `title`, `options`, `raw` and `respond`, the Chat panel already
renders it, and `onPermission` already treats "no listener" as `cancelled`. A
second consent path would need its own UI, its own journal rendering, and its
own fail-closed rule — three copies of something that exists. The asymmetry
worth stating: these requests did not come from the agent asking, they come
from Silo deciding to ask, so the title is Silo's prose rather than the agent's.

## APIs / interfaces

**No change to `@silo-code/sdk`.** Nothing is added to `ctx`, nothing is
re-exported, and the `silo-docs-sync` workflow does not apply. If a later phase
needs an extension to register a tool, that is the deferred `ctx` surface in
"Alternatives considered", not this.

New **Tauri commands** (host-internal, not a public surface):
`agent_mcp_bind`, `agent_mcp_release`. New events: `agent-mcp://request`,
`agent-mcp://reply`, `agent-mcp://log`.

## Persistence

**None.** Tokens live in memory in Rust and die with the process; the port is
ephemeral and re-bound each launch. A Chat session restored after a restart
re-binds and re-supplies on `session/load` or `session/resume`, which R4
already requires for the Claude case. Nothing is written to ADR 0022's tiers,
so there is nothing to migrate and no credential on disk to leak.

## Error handling

| Failure                               | Handling                                                             |
| ------------------------------------- | -------------------------------------------------------------------- |
| Port cannot be bound                  | Logged; `agent_mcp_bind` fails; sessions get `[]` (R7)               |
| `agent_mcp_bind` throws               | Caught at the call site; `[]`; **never** propagates to `session/new` |
| Non-loopback `Host`, bad/absent token | 403 before the webview is touched                                    |
| `Accept` excludes `application/json`  | 406, with the reason                                                 |
| Unparseable body                      | JSON-RPC parse error                                                 |
| Webview not ready / no reply in time  | JSON-RPC error on the open call, never a hang (R8)                   |
| Unknown tool                          | MCP tool error, `isError: true`                                      |
| Gate denied / nobody to ask           | MCP tool error, `isError: true` — deny (R6)                          |
| Tool `run()` throws                   | MCP tool error carrying the message                                  |

The round-trip deadline is a named constant well under Cursor's hard 60s
ceiling. `automation.rs` and `control/host.rs` both use 5s, chosen for a `ping`;
this one is sized for a tool and still cannot reach the point where Cursor
cancels and the agent starts retrying.

## Testing strategy

Co-located Vitest, pure-logic style per `.agents/skills/silo-testing/SKILL.md` —
no `@testing-library/react`. The components above are factored so the
silent-failure surface is reachable without an agent:

- `mcp-protocol.test.ts` — each method; `-32601` for `server/discover`; unknown
  tool; gated tool allowed and denied; a throwing `run()`.
- `mcp-session-binding.test.ts` — the `http` entry's shape; `null` → `[]`; a
  stdio entry cannot omit `type` (type-level, asserted via the constructed
  value).
- `agent-tool-gate.test.ts` — allow, deny, and no-answer-is-deny.
- `agent-tool-registry.test.ts` — `silo_echo` present under DEV, registry empty
  otherwise; schema shape.
- `agent-catalog.test.ts` — the five verified entries; `pi` unset; nothing
  reads `mcpCapabilities`.
- `acp-jsonrpc.test.ts` — all three call sites send the provider's value, the
  provider is called per request rather than once, and an absent provider still
  sends `[]`.

**Rust** `#[cfg(test)]` in `agent_mcp.rs`: both `Accept` orderings choose the
same type, `*/*` and absent are accepted, a token miss is refused, a
non-loopback `Host` is refused. Run with `cargo test`.

**Not covered by any test, and this is the honest gap:** that a real agent
connects, lists and calls the tool. That needs the app running and an agent
installed. It is recorded in `tasks.md` as a manual verification step rather
than claimed as done.

## Constraints and existing decisions

- **ADR 0049 — the Control API is an OS-gated socket with no token.** Its
  "Alternatives considered" **rejected** promoting ADR 0012's loopback HTTP
  server into release builds with a `Host` check and a capability token, on the
  grounds that "a listening port in a shipped build is the exact thing that
  [ADR 0012's] gate exists to prevent." This phase builds a listening port in a
  shipped build. That is a durable architectural decision that contradicts an
  accepted ADR on its face, so it is recorded as **ADR 0061** in this same
  change, which also narrows 0049's claim to the surface 0049 was deciding
  about. The short version: 0049's consumer is Silo's own CLI — same user, same
  executable, and a unix socket available — so the OS boundary and the token
  boundary coincide and the token is ceremony. This endpoint's consumer is a
  third-party agent process that speaks MCP over HTTP or stdio and nothing
  else, so no socket is reachable, and the boundaries do not coincide.
- **ADR 0012 — dev-only automation RPC.** The transport shape is borrowed; the
  gate is not. `tiny_http` is currently optional, pulled in only by the
  `automation` feature, and becomes a normal dependency here.
- **ADR 0042 — agent-catalog modularization.** Support is a catalog fact, not a
  branch on agent id in the service. Nothing added here branches on an id.
- **ADR 0004 / 0013 — types-first SDK, trust tiers.** Untouched; this phase is
  entirely behind the boundary.
- **ADR 0057 — advertising a vendor protocol extension.** The nearest existing
  precedent for "ask the agent to change what it sends", and the reason the
  `mcpServers` entry is built by one named function with a test rather than
  inlined three times.
- **ADR 0022 — storage layout.** Nothing persisted, deliberately.
- **Recon constraints** (`docs/acp-mcp-recon.md`): both `Accept` orderings;
  `type: "stdio"` on any stdio entry; re-supply on load/resume; never gate on
  `mcpCapabilities`; never hold a call past ~60s; never prompt a session with a
  turn in flight (not reached in this phase).
