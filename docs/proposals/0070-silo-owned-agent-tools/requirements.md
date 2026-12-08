# Requirements — 0070. Silo-owned agent tools

**Phase 1 only** — the endpoint, with nothing of consequence on top of it. See
`proposal.md` → "Planning scope" for why this phase is narrower than §7 as
originally written. Later phases' requirements are listed under "Out of scope".

Every requirement here traces to a measured finding in
[`acp-mcp-recon.md`](../../acp-mcp-recon.md) or to §2 / §5 of `proposal.md`.
The reason that matters: **each of these fails silently.** A wrong answer looks
identical to "the agent doesn't have that tool" — no error on the wire, nothing
in a log, the model simply reports no such tool. So the acceptance criteria are
written to be checkable without a running agent wherever that is possible at
all.

## R1 — An in-host MCP endpoint

Silo serves a streamable-HTTP MCP endpoint from its own process, reachable by a
locally spawned agent, with the protocol handled in TypeScript and the listener
in Rust.

### Acceptance criteria

- [ ] The listener binds `127.0.0.1` on an **ephemeral** port and reports the
      port it actually got, so two instances (Silo Dev and release) can run at
      once without colliding.
- [ ] `initialize`, `tools/list` and `tools/call` are answered per MCP.
- [ ] Any other JSON-RPC method is answered `-32601` rather than dropped —
      Copilot's MCP client probes a non-standard `server/discover` first and
      tolerates `-32601` (recon §2).
- [ ] A malformed body is answered with a JSON-RPC error, never a panic or a
      dropped connection.

## R2 — Both `Accept` orderings

The endpoint answers the same way regardless of the order in which a client
lists its accepted content types.

### Acceptance criteria

- [ ] `application/json, text/event-stream` (Claude, Cursor) is served.
- [ ] `text/event-stream, application/json` (Codex, Copilot) is served
      identically.
- [ ] Content-type selection does **not** read the first listed type —
      a unit test asserts both orderings produce the same chosen response type.
- [ ] `*/*` and a missing `Accept` are served rather than refused.

> Recon §3. Answering only one content type silently breaks half the catalog,
> and the natural implementation — "take the client's preferred type" — is
> exactly the wrong one.

## R3 — A per-connection auth token, and nothing else admitted

The endpoint is reachable by any process on the machine, so admission is by
token.

### Acceptance criteria

- [ ] A token is minted per **connection** (one Chat session handle over one
      agent process) and carried in the `mcpServers[].headers` array.
- [ ] A request with no token, an unknown token, or a token for a connection
      that has been released is refused, and the refusal does not reach the
      webview.
- [ ] A request whose `Host` header is not loopback is refused
      (DNS-rebinding defense, as `automation.rs` does).
- [ ] A token is invalidated when its connection is disposed.
- [ ] Token minting is **not** keyed on the ACP `sessionId`: the entry must
      exist in the request that mints that id, and `session/load` may return a
      different one.

## R4 — `mcpServers` supplied on all three call sites

### Acceptance criteria

- [ ] `session/new`, `session/load` and `session/resume` all carry the same
      populated `mcpServers` for a connection whose agent is verified.
- [ ] The three sites resolve the value at call time rather than capturing it
      once, so a token re-minted after a restart is the one that gets sent.
- [ ] A stdio entry cannot be constructed without `type: "stdio"` — the
      builder's type makes it unrepresentable, and a test asserts it. (Phase 1
      sends an `http` entry; the guard exists so the Copilot trap in recon
      finding 2 cannot be reintroduced later.)

> Recon §5: loading a Claude session with `[]` loses the tools silently — the
> same session that answered with the probe token before the load answered
> `NO_TOOL` after it.

## R5 — Tools are offered only to agents with verified support

### Acceptance criteria

- [ ] `acpLaunch` carries a per-agent "verified `mcpServers` support" fact,
      populated from a run and not from docs or capability advertisement.
- [ ] Seeded `true` for `claude`, `codex`, `copilot`, `cursor`, `opencode`;
      left unset for `pi` (unresolved — recon §6c) and for every agent with no
      `acpLaunch` at all.
- [ ] An agent without the fact is sent `mcpServers: []` — byte-identical to
      today's behaviour.
- [ ] Nothing in the decision reads `agentCapabilities.mcpCapabilities`.

> Recon finding 3: `mcpCapabilities` advertises only the _extra_ transports, so
> stdio is unlisted everywhere, and pi advertises `{http:false,sse:false}`
> while also not spawning a stdio server. It is wrong in both directions.

## R6 — A host-side permission gate

A Silo-owned tool call is gated by Silo, not by the agent.

### Acceptance criteria

- [ ] Every tool declares whether it is gated; a gated call is not executed
      until the user has allowed it.
- [ ] The gate is Silo's own and does not depend on
      `session/request_permission` — codex, cursor and opencode issue none at
      all for an MCP tool call (recon §6).
- [ ] The gate **fails closed**: no answer, no listener to ask, or a disposed
      session all deny.
- [ ] A denied call returns an MCP tool error the model can read, not a
      transport failure.
- [ ] No change to `@silo-code/sdk` — the prompt rides the permission surface
      the Chat panel already renders.

## R7 — A broken endpoint must never break Chat

### Acceptance criteria

- [ ] If the endpoint is not bound, or binding a connection fails, the session
      is created with `mcpServers: []` and Chat behaves exactly as it does
      today.
- [ ] No endpoint failure can propagate out of `session/new` — a `session/new`
      rejection is how Silo currently reports "this agent needs you to sign
      in" (`acp-sessions-service.ts`), so a bound-port problem must not
      surface to the user as an auth problem.
- [ ] The failure is recorded in the Output panel.

## R8 — No tool call is held open

### Acceptance criteria

- [ ] The webview round-trip has a bounded deadline, comfortably under Cursor's
      hard 60s MCP ceiling, and a timeout answers the call rather than
      abandoning it.
- [ ] The echo tool returns without awaiting anything.

> Recon §4: Cursor cancels a `tools/call` at exactly 60s and progress
> notifications do not reset it. The agent then retries once or twice, so a
> slow tool is not merely slow — it is called repeatedly.

## R9 — One echo tool, dev builds only

### Acceptance criteria

- [ ] Exactly one tool exists, it echoes its argument, and it is registered
      only when the build is a development build.
- [ ] A release build registers no tools; the endpoint still binds, still
      authenticates, and still answers `tools/list` with an empty list.
- [ ] It is documented in the source as a proof-of-path, not a feature.

> It would otherwise cost every user something for nothing: Claude defers MCP
> tools behind `ToolSearch` (recon §2), so a junk tool competes for discovery
> with the user's own MCP servers.

## R10 — Diagnostics land in the Output panel

### Acceptance criteria

- [ ] Bind, refusal, tool call, gate outcome and timeout are logged through
      `createHostChannel`, on the existing `silo:agents` / "Agents" channel —
      no new channel, no `console.*`.
- [ ] Rust-side lifecycle lines reach the same place, as `control`'s do.

## Out of scope

Deliberately not in this phase, and not to be refactored toward:

- `handoff`, `spawn_thread`, the thread registry, the depth cap and parent
  chain, the parent-close lifecycle rule, the results-prompt delivery queue —
  **phase 2**.
- `silo_workspace_inspect` / `_message` / `_control`, the terminal scrollback
  read, the URL-opener contribution point — **phase 3** (§6).
- `render_ui` — RFC 0067, a consumer of this endpoint, built separately.
- Any change to `@silo-code/sdk`. This phase is host-internal; a need for one
  is a reason to stop and ask, not to proceed.
- A stdio transport. Both were proven (recon §3); §2 chose HTTP.
- Resolving pi's support. It needs a reachable model on the probe machine
  (recon §6c), which is not a code change.
