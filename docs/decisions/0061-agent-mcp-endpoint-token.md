---
status: accepted
date: 2026-12-08
---

# 0061. An agent-facing MCP endpoint is a loopback port with a per-connection token

## Context

Silo can give its Chat agents tools of its own, and the only protocol-level way
to do it is the `mcpServers` parameter on ACP `session/new`. A probe across the
whole agent catalog on 2026-12-07 established that this works on five of six
agents, over either of two transports: a stdio child process, or streamable
HTTP on `127.0.0.1`. Those are the only two transports the agents in question
implement. **There is no unix-socket MCP transport** — not one the clients
support, so it is not a design option that was weighed and lost.

Every tool worth building reaches host state: create a session, open a tab,
read what is running. That state lives in the webview. A stdio MCP server is a
separate child process with access to none of it, so the real path would be
agent → stdio child → some new IPC → host: two hops and a second protocol whose
only job is undoing the first. HTTP collapses it to agent → HTTP → host.

The difficulty is that this repo has already decided against a listening port
in a shipped build, twice. ADR 0012 gated the dev automation RPC behind a Cargo
feature precisely because nobody had answered whether a control surface belongs
in a release build. ADR 0049 then answered it for the Control API by choosing an
OS-gated socket with no token, and its "Alternatives considered" **rejected**
promoting ADR 0012's loopback HTTP server into release builds with a `Host`
check and a capability token, on the grounds that "a listening port in a shipped
build is the exact thing that [ADR 0012's] gate exists to prevent", and that
"the token it needs is weaker than the file mode it would replace."

So this decision has to be made against that, not around it.

Two further facts from the probe shape it:

- **Three of the five working agents — codex, cursor and opencode — issue no
  permission request at all for an MCP tool call.** Codex auto-approves through
  its own in-process review. An agent's permission flow therefore cannot be
  relied on as the consent step for a Silo-owned tool.
- **The endpoint cannot be gated on an advertised capability.**
  `agentCapabilities.mcpCapabilities` describes only the extra transports, so
  stdio is unlisted everywhere, and one agent advertises both HTTP and SSE as
  unsupported while also not spawning a stdio server. It is wrong in both
  directions.

## Decision

Silo serves its agent tools from an **in-host streamable-HTTP MCP endpoint**:
`tiny_http` bound to `127.0.0.1` on an **ephemeral** port, in **every** build,
with the MCP protocol terminated in the extension host rather than in Rust.

**Admission is a per-connection bearer token**, minted by the host and handed to
the agent in the `mcpServers[].headers` array, alongside a loopback `Host` check
against DNS rebinding. A token is scoped to one Chat session handle over one
agent process, lives only in memory, and dies with the connection. Everything
else is refused before the webview is touched.

**A Silo-owned tool call is additionally gated by Silo's own permission ask**,
keyed on the tool, delivered through the permission surface the Chat panel
already renders — never delegated to the agent's own flow — and failing closed.
**Withdrawn the same day — see the amendment below.**

**This narrows ADR 0049 rather than reversing it.** 0049 decided the transport
for _the Control API_, whose client is Silo's own executable run by the same
user; there, the OS boundary and the token boundary are the same boundary, and
the token is ceremony. This endpoint's client is a third-party agent process
that speaks MCP over HTTP or stdio and nothing else, so no OS-gated path to it
exists, and the two boundaries do not coincide. 0049's rejection of a loopback
port stands for the question 0049 was asking.

## Consequences

**A listening TCP port now exists in a release build, and the token is the
whole of what defends it.** This is the cost, stated without softening. The port
is ephemeral and unadvertised, but that is obscurity and is not counted as
defense. What is counted: a request without the right live token is refused, and
the token is never written to disk, never passed on a command line (so it is not
visible in `ps`), and never reused across connections.

**The residual risk is the same-user one, and it is narrower here than for the
Control socket.** A local process running as the user could extract the token
from the agent process it was given to. That process could equally have driven
the editor through the Control socket, so no new authority is created — but
unlike the socket, a process that has _not_ done that work gets nothing, because
the port alone is not enough.

**Three loopback listeners now exist in the repo** — the dev automation RPC
(0012), the Control socket (0049), and this. Converging any of them is deferred,
on the same reasoning 0049 used to defer converging with 0012: they have
different consumers, different auth stories, and different build gates, and
merging them widens whichever surface is most exposed.

**`tiny_http` becomes a normal dependency** rather than one pulled in only by
the dev-only `automation` feature, so it is in the shipped binary.

**There is no consent step at all in phase 1** — see the amendment below. The
only tool is a dev-only echo, so there is nothing to consent to; a tool that
_does_ something cannot ship until consent is solved outside the call.

**Per-agent support is a catalog fact, not a negotiation.** Tools are offered
only where `mcpServers` support has been positively verified by a run, in the
same style as the rest of the agent catalog (ADR 0042). An agent that silently
drops the parameter gets no tool rather than a tool that does nothing, and an
unverified agent keeps exactly today's behaviour.

**Choosing HTTP is reversible; choosing to terminate the protocol in TypeScript
is less so.** The transport is built by one function behind a discriminated
union, so a stdio arm could be added without touching the handlers. The
host-side placement of the handlers is what the two-hop argument bought, and
undoing it would mean moving every tool.

## Alternatives considered

- **A stdio MCP server per session.** Proven on the same five agents, and it
  needs no port at all — the strongest argument against this decision. Rejected
  on the two-hop problem: the child process cannot reach host state, so a second
  IPC channel would exist purely to get back to where HTTP already is. Worth
  revisiting only if the endpoint ever needs to outlive the host process.
- **Reuse the Control socket by shipping the `silo` binary as a stdio MCP
  shim.** Genuinely attractive: it adds no listening port, reuses an OS-gated
  transport, and the binary already contains a Control client. Rejected on
  three counts — it is the two-hop design above with an extra process spawn per
  call; ADR 0049's allowlist admits **no operation that requires user
  confirmation**, and the gate above means every interesting Silo tool requires
  one, so admitting them would amend 0049 and ADR 0047 rather than avoid
  amending them; and the Control channel answers one request per connection with
  a 5s deadline, which is not an MCP session's shape.
- **A loopback port with no token**, leaning on the same-user reasoning 0049
  used to call a token ceremony. Rejected: a `0600` socket inside a `0700`
  directory is an OS gate, and a TCP port is not gated at all. Where 0049 had
  two boundaries that coincided, this has one boundary and no second one, so the
  token is the only boundary there is.
- **A fixed port**, as the dev automation RPC uses. Rejected: it collides when
  Silo Dev and a release build run together, and a guessable address is a worse
  starting position for a surface that ships.
- **Gate on `agentCapabilities.mcpCapabilities`.** Rejected as unreliable in
  both directions, per the probe.
- **Delegate consent to the agent's own `session/request_permission`.**
  Rejected as a _guarantee_: three of five agents never send one for an MCP tool
  call, so on those the tool would run with nobody asked. It is, however, what
  now happens by default on claude and copilot, which do ask per call and which
  the user's own auto-accept setting governs — see the amendment.
- **Expose tool registration to extensions through `ctx`.** The natural eventual
  shape, **deferred** rather than rejected: the tool contract and the trust model
  should be proven with first-party tools before any of it becomes public API.

## Amendment, 2026-12-08 — Silo does not gate its own tools

The gate above was built and then **disproved by the first run against a real
agent**, on the same day. It is removed from phase 1 rather than left in a shape
now known to be wrong.

**What happened.** Claude discovered and called `silo_echo` (via `ToolSearch`,
as `mcp__silo__silo_echo`), Silo raised its approval prompt in the tab — and the
endpoint's reply deadline fired while the prompt was still on screen. The agent
received a transport error and reported that "Silo's tool channel is not working
right now."

**Why no deadline fixes it.** An MCP `tools/call` is a synchronous request with
a hard ceiling: Cursor cancels at 60s and progress notifications do not reset it
(the recon measured this). A human approval is unbounded. So **a `tools/call`
cannot wait for a person on any agent**, and the original decision's "gated per
call" is not a tuning problem but an unbuildable shape. This is the same
constraint the recon raised about long-running _work_; it applies identically to
waiting for a _human_, which the original decision missed.

**What replaces it in phase 1: nothing.** The only tool is an echo registered in
development builds only. There is nothing worth asking about, and the simplest
implementation that meets the requirement is no consent step — which also
removes the broken path rather than leaving it wired.

**And then the concept was dropped, not relocated.** The obvious repair was to
move consent outside the call — per session, or at settings time like extension
permissions (ADR 0006 / ADR 0015). That is **not** what was decided. **A Silo
tool is an ordinary tool**: it appears in the agent's tool list and is governed
by the **agent's own** permission model, exactly like every other tool that
agent holds. Silo asks for no special privilege and raises no prompt of its own.

The reasoning is that a Silo-owned tool is not a privileged surface requesting
an exception, and the user already has a place to configure how their agent
treats tools. A second, Silo-shaped consent system beside the agent's own would
be a thing to build, document, and explain for no authority the agent does not
already have.

**The gap this accepts, recorded rather than mitigated.** The agent's permission
model is not uniform. **claude** and **copilot** ask per call for an MCP tool,
so the user's own auto-accept setting governs those. **codex, cursor and
opencode issue no `session/request_permission` at all** for an MCP tool call —
codex auto-approves through its own in-process "Guardian Review" — so on three
of five agents nothing prompts, and there is no setting to turn back on.

That is fine for the inert and read-only tools this endpoint exists to carry
first. **A tool that spends tokens or writes files is a decision to revisit on
the record** — amending this ADR — rather than something to add quietly under
the present position. The thing to notice at that point is that `handoff` and
`spawn_thread` (RFC 0070 phase 2) both spend tokens.

The rest of this ADR — the transport, the per-connection token, the loopback
check, and the narrowing of ADR 0049 — stands unchanged.

## References

- [ADR 0049](./0049-control-api-transport-and-authorization.md) — the Control
  API's OS-gated socket, which this narrows rather than reverses.
- [ADR 0012](./0012-dev-automation-rpc.md) — the dev-only loopback RPC whose
  transport shape this borrows and whose build gate it does not.
- [ADR 0042](./0042-agent-catalog-modularization.md) — why per-agent support is
  a catalog fact instead of a branch in the service.
- [ADR 0047](./0047-cli-command-grammar.md) — rule 7, an agent cannot answer a
  modal, and the reason the Control allowlist could not host these tools.
- [ADR 0004](./0004-sdk-types-first.md) /
  [ADR 0013](./0013-trust-tiers-two-barrel-sdk.md) — the public surface this
  deliberately does not widen.
- [RFC 0070](../proposals/0070-silo-owned-agent-tools/proposal.md) — the design this
  decision was taken inside, and its phasing. The live probe behind every
  finding cited above is recorded in the repo's ACP MCP recon notes
  (2026-12-07).
