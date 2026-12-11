---
status: accepted
created: 2026-12-07
---

# 0070. Silo-owned agent tools — handoff now, spawned threads later

## Summary

Silo can give its Chat agents tools of its own, over MCP, by populating the
`mcpServers` parameter on `session/new`. This was probed live against the whole
catalog on 2026-12-07 and it works on five of the six agents
([`acp-mcp-recon.md`](../acp-mcp-recon.md)). This proposes the architecture for
two tools built on that: **`handoff`** — open a seeded new Chat tab and don't
wait — and **`spawn_thread`** — start a background thread and get told when it
finishes.

It also covers a third capability on the same endpoint: letting the agent
**enumerate, read and write the other tabs in the workspace** (§6) — which turns
out to be mostly a gated projection of `ctx` rather than a new app surface.

The original design made `handoff` and `spawn_thread` **one primitive** — a
child ACP session with a parent link in a host-owned registry, differing only in
whether the child is visible as a tab and whether its completion routes back to
the parent. **Phase-2 planning separated them, and §1 records why**: `handoff`
turned out not to need a session it owns at all. It seeds a Chat tab and lets
the user send it, which is what the `+` menu already does. So `handoff` is a
thin verb over existing machinery (phase 2a) and the registry belongs to
`spawn_thread` alone (phase 2b).

**Almost nothing moves on the host ↔ extension boundary.** The MCP endpoint, the
thread registry and the prompt loop are all host-side
(`@silo-code/extension-host`);
the tools are invoked by the _agent_, not by extension code. No new `ctx`
capability, no change to `@silo-code/sdk`. The one exception is in §6: reading a
terminal's output has no `ctx` method today and would widen the public SDK.
Letting a third-party extension
register its own agent tools is a plausible future `ctx` surface and is
explicitly **out of scope** here — see "Alternatives considered".

## Phase 2 was split, and the shape of `handoff` changed with it (2026-12-08)

The table in §7 originally read one phase covering both tools over a shared
child-session primitive. Two findings separated them:

1. **`handoff` needs no session Silo owns.** Seeding a Chat tab with a prompt
   and letting the user send it is what the `+` menu already does
   (`startAgentProfile` → `openPanel`), and the composer already folds in a
   pushed `draft`. So there is no child to register, no depth to cap, no
   `notify` field and no completion to route — none of §1 applies.
2. **It is also the shape that stays safe under §5.** Silo asks no permission
   for its own tools, so a tool that starts a paid model turn with nobody in the
   loop is a decision to take on the record. A seeded tab spends a **local
   process**, not a model turn: nothing reaches a model until a human presses
   send. That question moves to 2b, where a spawned thread genuinely does prompt
   a model unattended.

**`handoff` inherits the discovery problem, and must extend the pointer
(2026-12-09).** On claude an MCP tool sits behind `ToolSearch` and is not
found unless something tells the model to look — see "A tool nobody can find is
a tool nobody uses". `render_ui` is reachable today only because a one-line
system-prompt pointer names it. Shipping `handoff` without extending that
pointer ships a tool claude will not call, and the failure is silent: the tool
lists, describes and calls correctly, so nothing looks broken. The task is to
turn the pointer from a `render_ui` sentence into one standing line about
Silo's tool surface, and add `handoff` to it in the same change.

§1 and §6 carry the corrections in place.

## Status — phases 1 and 2a shipped

**Phase 1 (the endpoint) and phase 2a (`handoff`) are implemented.** Phases 2b
and 3 are still planned, so this proposal stays `accepted`. See §7 for the
table.

### The phase table was re-scoped, and this is the record of it

As originally written, §7's phase 1 led with `silo_handoff` — the endpoint, the
token, the thread registry, the permission gate, the depth cap and the tool.
Phase 1 as built is **narrower**: the transport, the token, the `mcpServers`
wiring, the permission gate, the per-agent catalog fact, and one throwaway echo
tool.

The reason is the motivating consumer. `render_ui` (RFC 0067) needs **the
endpoint** and none of the session-registry machinery — no thread registry, no
`notify` field, no depth cap, no parent chain. Building `handoff` first would
have landed the registry, the depth cap and §5's lifecycle rules before
anything needed them, which is the speculative-abstraction trap `AGENTS.md`'s
engineering principles name. So the registry and both tools moved together into
phase 2, and phase 1 proved the hard, silently-failing parts of §2 — both
`Accept` orderings, re-supply on load and resume, the catalog gate — against a
tool that cannot break anything.

Nothing in §1–§6 is withdrawn by this; the sequencing changed, not the design.

### What phase 1 built

- An in-host **streamable-HTTP MCP endpoint**: `tiny_http` on an ephemeral
  `127.0.0.1` port, in every build, admitting a request only on a
  per-connection bearer token plus a loopback `Host` check. The transport is
  Rust (`apps/desktop/src-tauri/src/commands/agent_mcp.rs`); the protocol and
  every tool are TypeScript (`@silo-code/extension-host`, `agents/mcp-*.ts`),
  which is the split §2 argued for.
- **`mcpServers` on all three call sites**, resolved from a provider per call
  rather than a captured array.
- A per-agent **`acpLaunch.mcpServers: "verified"`** catalog fact, seeded for
  claude, codex, copilot, cursor and opencode; unset for pi.
- One **`silo_echo`** tool, registered in development builds only.

The host ↔ extension boundary did not move: no `ctx` capability, no
`@silo-code/sdk` change, no extension package touched.

### Three corrections phase 1 forced on the design above

1. **"A per-session token" cannot mean per ACP `sessionId`** (§2). The entry has
   to be in the request that _mints_ that id, and `session/load` may hand back a
   different one. The token is per **connection** — one Chat session handle over
   one agent process — and is re-supplied unchanged on load and resume.
2. **The gate needed no new surface.** Silo synthesizes an
   `AgentPermissionRequest` onto the same per-session listeners an agent's own
   request fans out to, so the Chat panel renders it unchanged. Worth stating
   because the two are _not_ equivalent in authority: an agent's permission
   request is not a safety boundary (it routes through only if the agent chooses
   to), while this one is the only thing that can start the call.
3. **A listening TCP port in a release build contradicts ADR 0049 on its face.**
   That ADR chose an OS-gated socket for the Control API and explicitly rejected
   promoting a loopback HTTP server into release builds with a `Host` check and
   a token. **ADR 0061** resolves it by narrowing rather than reversing: 0049's
   client is Silo's own executable, so the OS boundary and the token boundary
   coincide and a token is ceremony; an agent speaks MCP over HTTP or stdio and
   nothing else, so no socket is reachable and the token is the whole boundary.

### Known limitations of phase 1

- **The runtime path is not covered by any test.** That a real agent connects,
  lists and calls the tool needs the app running and an agent installed. Every
  pure rule behind it is unit-tested — both `Accept` orderings, token
  admission, the gate's fail-closed rule, all three call sites, the catalog
  fact — but the end-to-end claim rests on the 2026-12-07 probe plus a manual
  check, not on CI.
- **Rust's own startup log line reaches stderr only.** The webview bridge
  attaches lazily on the first bind, so the endpoint's bind/failure line is not
  in the Output panel. The user-visible case is still covered: the TypeScript
  side logs the resolved URL, or the reason there is none, to the **Agents**
  channel at bind time.
- **`tiny_http` is now a normal dependency** rather than one the dev-only
  `automation` feature pulls in, so it is in the shipped binary.

### What phase 2a built

- **`silo_handoff`** (`agents/tools/handoff.ts`) — takes `{ prompt, agent? }`,
  opens a Chat tab with that text in its composer, and returns at once.
  Synchronous: no session is created, no model is reached, nothing is awaited.
  `resolveHandoffTarget` is pure and carries the addressing rules.
- **The caller's own context, inherited.** `AgentMcpCaller` grew `profileId`,
  `label` and `cwd`, so a handoff lands on the profile and in the folder the
  calling tab is using rather than on the user's global defaults.
- **A background route.** When the caller's workspace is not the active one the
  tab is _recorded_ there (RFC 0041) and floats in when the user returns,
  instead of being refused or opened in front of them somewhere irrelevant.
- **`/handoff`** — the composer entry point, and Silo's first **Prompt Macro**
  (`agents-chat-panel/handoff-macro.ts`). See the correction below for why it
  is a new category rather than a third Reserved Command.
- **The system-prompt pointer extended** from a `render_ui` sentence to one
  standing line about Silo's tool surface, naming `silo_handoff` — the thing
  the discovery section below says every new tool must do.

### Five corrections phase 2a forced

1. **An absent `agent` resolves to the caller's profile, not the user's
   default.** Found in a live run where a tab on a personal Claude profile
   handed off to the work one, because that was the global default. Crossing
   accounts is not something the user asked for, and "continue this in a
   separate conversation" wants the profile already in use.
2. **Suppressing the folder picker has to mean _inheriting_ the caller's
   answer, not ignoring the question.** The tool deliberately raises no modal —
   a picker for a tab nobody asked for, about a workspace the user may not be
   in, is the wrong call. But replacing it with "take the workspace's primary
   folder" is wrong in a **multi-root workspace**: a handoff from a second root
   or a worktree opened a tab pointed somewhere else, silently, because the
   picker that would have caught it was gone. The caller's `cwd` is taken
   instead. **Every later tool that opens or acts on a tab faces this same
   choice, and the caller's context is the right default each time.**
3. **The user needs to be able to start a handoff.** R1–R7 gave the agent a
   tool and left the decision to the model, which is the wrong way round: the
   user is the one who knows a conversation has run long enough to split. Hence
   `/handoff`.
4. **A Prompt Macro is not a Reserved Command.** `/clear` and `/resume` are
   answered by the panel and the agent never sees them — workable because Silo
   knows what they mean. Silo does **not** know what to hand off: the payload is
   a summary of the work in hand and only the model can write one. So `/handoff`
   expands into the user's turn and is _sent_. New category, new glossary term.
5. **A macro's expansion may never begin with `/`.** Measured, not reasoned:
   the first version led with the user's literal typed line and claude's adapter
   answered `/handoff say my name` with "Unknown command: /handoff", ending the
   turn in 0s — it dispatches on a prompt's first token and never passed the
   rest to the model. A total failure that _looked_ like a working feature,
   because the transcript bubble folded correctly. The line is now prefixed out
   of command position and the prefix stripped for display. The general form:
   **the composer's `/` namespace and the agent's are not the same namespace**,
   and anything Silo sends has to leave the agent's alone.

### Known limitations of phase 2a

- **Verified on four agents, blocked on two.** A live run drove `/handoff` end
  to end on claude, codex, cursor and copilot: each called the tool and seeded a
  tab on the caller's profile and folder, unsent. **opencode** and **pi** could
  not be reached — no provider credentials and no running backend respectively —
  so the macro was observed expanding and sending correctly on both, but neither
  agent's response to it is known. pi would have no tool to call regardless.
- **`/handoff` is not gated on whether the agent actually has the tool.**
  Unlike `/resume`, which only appears when the session advertises
  `session/list`. Gating it would need a new SDK field exposing per-session tool
  delivery; the degraded case is an agent replying that it has no such tool,
  which is confined to agents the catalog has not verified. Revisit if that
  field arrives for another reason.
- **No `tabId` is returned**, so the agent cannot address or follow up on the
  tab it opened. That needs phase 3's `silo_workspace_inspect`.
- **The macro's wording is the only per-agent variable** and is tuned against
  claude. The four verified agents all called the tool on the same text, but
  nothing measures how robust that is.

## A tool nobody can find is a tool nobody uses (2026-12-09)

Phase 1 proved an agent _can_ call a Silo tool. It did not prove an agent
_will_, and on claude it does not. This section is the record of why, because
every tool this proposal goes on to add — `handoff`, `spawn_thread`, `open` —
inherits the problem the moment it ships.

**The finding.** On claude, MCP tools arrive behind **`ToolSearch`**: they are
not in the default tool list, so the model must go looking. With nothing
prompting it to look, it never finds the tool. Measured as a controlled
comparison with `render_ui` ([RFC 0067](./0067-generative-ui-chat-blocks.md)) —
the same model (Opus), the same prompt and the same tool description given to
cursor, codex and claude. The first two rendered a block; claude drew ASCII art
instead. Asked afterwards what Silo tools it had, claude listed all three
correctly and said _"this is the one I should have used."_ It could see the
tool, understood the description, agreed with the choice, and still did not
make it.

**What did not fix it.** Rewriting the description twice: once longer and more
emphatic (991 characters, naming every rival route and asserting the host), and
once shorter and trigger-shaped (416 characters, enumerating the phrasings a
user actually types). Neither moved claude. Wording is not the lever — the two
agents that already worked were working on the old copy the whole time.

**What did fix it.** A one-line pointer in the **system prompt**, delivered
through `_meta.systemPrompt.append`
([ADR 0060](../decisions/0060-teaching-an-agent-through-its-system-prompt.md)).
About 30 tokens naming the tools and the phrasings that should trigger them.
A hand-installed Claude Code _skill_ fixed it too, which is what first located
the mechanism — but the skill means writing files into the user's agent config
and a per-agent install strategy, where the system prompt is a channel Silo
already has.

**The design consequence, which is the point of writing this down.** The
pointer must **not** stay `render_ui`-specific. As tools are added it becomes
one short standing line about Silo's tool surface, extended per tool — cheap to
shape that way now, and genuinely annoying once four tools and three call sites
each mention themselves. A future phase that adds `handoff` and cannot work out
why nobody calls it is this section, unread.

**Scope, and the honest limits.** The pointer reaches exactly the agents whose
catalog entry records `acpLaunch.systemPromptAppend` — **claude alone**,
probe-established. cursor, codex and opencode already call Silo tools from the
tool description and need nothing. copilot and pi are untested. So this is not
a general "advertise the tools" mechanism; it is a per-agent correction for one
agent's tool-discovery model, and it should stay that shape until another agent
is measured to need one.

## Motivation

Three prospective Chat features all rest on the same unbuilt foundation:
`render_ui` (RFC 0067, generative UI chat blocks — drafted but not yet
landed), `spawn_thread`
(generalising the Claude-only delegation in
[RFC 0055](./0055-chat-async-tasks.md) / [RFC 0057](./0057-subagent-sessions.md)
across every agent), and `handoff` (adjacent to
[RFC 0060](./0060-session-transfer.md) /
[RFC 0061](./0061-session-summary.md)). Before phase 1, Silo hardcoded
`mcpServers: []` in three places in `acp-jsonrpc.ts` — `newSession`,
`loadSession`, `resumeSession` — and read no MCP capability at all;
[`acp-coverage.md`](../acp-coverage.md) listed the capability as unused on
purpose. The recon changed that from "unused" to "unbuilt"; phase 1 built it.

Why design it now rather than when `spawn_thread` is wanted: the two decisions
that are expensive to reverse — **which transport** and **how a result gets
back** — have to be made for `handoff` anyway, and getting either wrong makes
`spawn_thread` a rewrite instead of an addition. `handoff` is also the smallest
useful slice: it needs no completion route at all.

## Design

### 1. The primitive: a spawned thread

**Scoped to `spawn_thread` by phase-2 planning (2026-12-08).** As written this
section claimed `handoff` and `spawn_thread` were the same primitive with
different flags. They are not, and the difference is that `handoff` **owns no
session**: seeding a Chat tab with a draft and letting the user send it is
exactly what the `+` menu does, so there is no child to register, no `notify`
field, no depth to cap and no completion to route. Collapsing the two cost more
than it saved — it would have dragged session bookkeeping into a verb that
should be inert. See §6's "Opening a tab", whose argument this reverses, and the
phase table in §7.

What follows therefore describes `spawn_thread` only.

A **spawned thread** is a child ACP session plus a parent link. One registry
entry per thread, host-side:

```ts
interface SpawnedThread {
  threadId: string; // Silo's id, the handle the agent holds
  childSessionId: string; // the ACP session actually running the work
  parentSessionId: string; // who spawned it
  visibility: "tab" | "nested";
  notify: "none" | "prompt"; // how completion gets back to the parent
  depth: number; // parent.depth + 1
  state: "running" | "done" | "failed" | "cancelled";
}
```

`silo_spawn_thread` returns `{ threadId, status: "started" }` at once and never
holds the MCP call open — see §3. The `visibility` field survives for a nested
thread that a user later asks to see; `notify` survives because a thread with no
completion route is conceivable (fire-and-forget) even though 2b ships only
`"prompt"`.

### 2. Transport: one in-host HTTP MCP endpoint

**Decision: streamable HTTP, one endpoint owned by the host. Not stdio.**

Both transports were proven on all five working agents, so this is a choice on
other grounds, and the grounds are decisive. Both tools must reach host state —
create a session, open a tab, read the registry. A stdio MCP server is a
separate child process with access to none of it, so the real path would be
agent → stdio child → some new IPC → host: two hops and a second protocol that
exists only to undo the first. HTTP collapses it to agent → HTTP → host.

The pattern already exists in this repo and works: `automation.rs` runs a
`tiny_http` listener, emits `automation://request` into the webview, and
correlates replies through a `pending: HashMap<u64, Sender<Reply>>`
(`automation.rs:51`, `259–265`). An MCP endpoint is a second instance of that
shape, not new architecture. It also fits the existing split — Rust's ACP layer
is already a dumb pipe (`acp_spawn` / `acp_send` / `emit`) with all
orchestration in TypeScript.

Required details, each measured:

- **Both `Accept` orderings.** Claude and Cursor send
  `application/json, text/event-stream`; Codex and Copilot send the reverse.
  Answering only one content type silently fails for half the catalog.
- **A per-session token in `headers`.** The endpoint listens on `127.0.0.1`, so
  any process on the machine can reach it. Mint a token per session, pass it in
  the `mcpServers[].headers` array (confirmed honoured), reject everything
  else. This is a **requirement, not a hardening pass** — the endpoint can
  create agent sessions.

  **Correction from phase-1 planning: "per session" cannot mean per ACP
  `sessionId`.** The token has to be in the `mcpServers` entry of the very
  request that _mints_ the id, so at `session/new` time there is no id to key
  on — and `session/load` may hand back a **different** one (observed on
  `claude-agent-acp`; see `AcpClient.loadSession`). The token is therefore
  minted per **connection**, meaning one Chat session handle over one agent
  process, and re-supplied unchanged on load and resume. Rebinding on every
  call site would rotate the agent's credential underneath a live MCP
  connection for no gain.

- **Re-supply `mcpServers` on all three call sites.** Claude's adapter _drops_
  the servers on `session/load`: the same session that called the tool before a
  load answered `NO_TOOL` after one. Codex happens to retain them. Fixing only
  `newSession` leaves a reloaded Chat tab broken.
- **Do not read `agentCapabilities.mcpCapabilities` as a gate.** It advertises
  only the extra transports, and pi advertises `{http:false, sse:false}` while
  ignoring stdio servers too. It is unreliable in both directions.

### 3. Delivery: a _queued_ results-prompt

MCP is pull-only — no server→client notification injects conversational content,
so the completion cannot come back through the MCP server at all. The channel is
a fresh **`session/prompt`** from Silo into the parent session. Probed on all
five agents: every one accepted a prompt the user never typed, used the result,
and tied it to the thread it had started a turn earlier (§6b of the recon).

Two consequences for the design:

**The reply address is thread-scoped: `{ parentSessionId, threadId }` — never
the originating tool-call id.** The parent's turn will have ended long before
the thread finishes, and a tool-call id is dead once its turn closes. This is
also exactly what makes `handoff` the same primitive with `notify: "none"`.

**The route must queue, and deliver only into an idle session.** This is the
sharpest finding in the recon and it contradicts Silo's current rule. Firing a
prompt into an open turn:

| Agent            | In-flight turn                                                                       |
| ---------------- | ------------------------------------------------------------------------------------ |
| cursor, copilot  | **cancelled** — the parent's tool call is killed mid-flight                          |
| claude, opencode | turns merge; the first prompt's result accounting is wrong (zero / duplicated usage) |
| codex            | the first `session/prompt` **never gets a reply at all**                             |

`acp-sessions-service.ts:1795` currently says the opposite — "The host's own turn
supersedes any agent-initiated one in progress: one session has one turn, and
`prompt()` is the authority on this one's end" — and sets `agentTurnOpen = false`
before prompting. On cursor and copilot that would destroy the user's in-progress
work; on codex it would hang the host awaiting a reply. **So phase 2 adds a
per-session delivery queue that waits for idle.** Queueing is the correctness
requirement, not a refinement. `handoff` never reaches this code, which is part
of why it is the right first slice.

**Each delivery costs a full model turn, so the queue must batch.** A
results-prompt is an ordinary `session/prompt`: it re-reads the whole
conversation and bills a turn. The probe measured ~176k cached read tokens for a
single injected prompt on Claude. Three threads finishing while the parent is
busy must therefore wake it **once** with three results, not three times — so
the queue drains as a batch, not as a loop of individual sends. This falls out
of having a queue at all, which is another reason the queue is the right shape
rather than an opportunistic send. Two consequences worth stating: a batched
delivery needs a stable way to name each thread in one prompt (the `threadId`
the agent already holds), and a thread that finishes _while a batch is being
delivered_ joins the next batch rather than interrupting.

A delivered prompt must also be **rendered as a thread event, not as the user
talking** — it appears in the transcript, and the journal already distinguishes
host-authored prompts (`journalUserPromptUpdate`).

### 4. It rides RFC 0057, rather than inventing a thread concept

[RFC 0057](./0057-subagent-sessions.md) made `sessionId` first-class in update
routing, chunk grouping, journaling and the public update shape. A spawned
thread **is** a session, so the child transcript, its attribution, and
per-thread completion rendering are already solved. This is the main reason the
architecture is cheap, and the main thing not to design around.

### 5. Trust and safety

- **Silo does not gate its own tools. Decided 2026-12-08.** A Silo tool is an
  ordinary tool: it appears in the agent's tool list and is governed by the
  **agent's own** permission model, the same as every other tool that agent
  holds. Silo adds no prompt of its own.

  Two things led here, one measured and one chosen.

  **The per-call gate was built and is unbuildable.** An MCP `tools/call` is a
  synchronous request with a hard ceiling — Cursor cancels at 60s and progress
  notifications do not reset it — while a human approval is unbounded. The first
  run against a real agent answered with a transport error while the prompt was
  still on screen, and the agent reported Silo's whole tool channel as broken.
  So consent, if Silo owned it, would have to be granted **outside** the call.

  **It was then decided Silo should not own it at all**, rather than move it
  outside the call. A Silo tool is not a privileged surface asking for an
  exception; it is a tool, and the user already has a place to configure how
  their agent treats tools.

  **The consequence, recorded rather than mitigated.** The agent's permission
  model is not uniform: **claude** and **copilot** ask per call for an MCP tool,
  so a user's own auto-accept setting governs them — but **codex, cursor and
  opencode issue no `session/request_permission` at all** for an MCP tool call
  (codex auto-approves through its own in-process "Guardian Review"). On those
  three nothing prompts, and there is no setting to turn back on. That is
  acceptable for tools that are inert or read-only. **A tool that spends tokens
  or writes files is a decision to revisit on the record** — amending this
  bullet and [ADR 0061](../decisions/0061-agent-mcp-endpoint-token.md) — not a
  thing to add quietly under the existing position.

- **Depth cap and parent chain.** A spawned thread can call `spawn_thread`. The
  `depth` field and a cap belong in the registry from the first commit; both are
  cheap now and ugly to retrofit.
- **Lifecycle.** Closing a parent session must resolve its live children
  (cancel, or detach and keep running) — an explicit decision, not an emergent
  one.

### 6. The workspace as an addressable surface

The third capability on this endpoint: let the agent **enumerate the other tabs
in the workspace, read them, and act on them**. Motivating asks, in the user's
words:

1. "I handed off to another agent — what's its progress?"
2. "Reorder the buttons in this viewer tab."
3. "Kill the build server running in this tab" / "start the dev server in a new
   tab."
4. "Summarize the agents running in this workspace."

**This is a projection of `ctx`, not a new app surface.** Each maps onto a
capability the public extension surface already has — `ctx.agents.getState()`
(with `allWorkspaces`), `ctx.terminals.create/close/focus/sendText`,
`ctx.editors`, `ctx.panels`, `ctx.webview`. Treating the agent surface as a
**gated subset of `ctx`** is the load-bearing decision: the alternative — agent
tools reaching into host services directly — grows a second, parallel,
undocumented app API with its own rules, which is exactly what the "Architecture
boundaries" section of `AGENTS.md` exists to prevent. It also yields one trust
story instead of two.

But the agent is **not** an extension, and this is the asymmetry to record: a
bundled extension is first-party code the user installed; an agent is a model
acting on prose, and on three of five catalog agents it invokes a tool with no
`session/request_permission` at all (§5). So the projection is a **gated
subset**, never parity. That introduces a consumer of the app surface the
glossary does not name — `docs/domain-language.md` needs a term for it beside
Host / public surface / privileged surface / trust tier, and "gated subset,
never parity" is **ADR-worthy** independently of this RFC.

#### The organizing distinction: source-backed tabs vs. live-state tabs

Ask 2 looked at first like "let the agent mutate a tab." It is not, and the
correction is the most useful structural idea in this section:

- A **source-backed tab is a projection of something the agent can already
  edit.** `local-web-viewer` (in `silo-code/silo-extensions`) renders a **URL** —
  `file://…` or `localhost:…`; `markdown-preview` and `image-viewer` render a
  **file path**; a generative-UI block renders **its own definition**
  (RFC 0067, not yet landed). In every case the source is
  the truth and the tab is the view. So "reorder the buttons in that viewer"
  is **not a write tool at all** — the agent edits the backing source with the
  file tools it already has, and the tab re-renders.
- A **live-state tab has no source behind it.** A chat tab's content _is_ its
  session; a terminal's content _is_ its scrollback. These are the only tabs that
  need genuine read and write verbs.

The consequence is a much smaller API than "read and inject content everywhere":

|               | What the agent needs                                                               | What it does **not** need  |
| ------------- | ---------------------------------------------------------------------------------- | -------------------------- |
| source-backed | `inspect` → the **source reference** (URL / path / block id), plus a `reload` verb | any content-injection tool |
| live-state    | real read and write verbs                                                          | —                          |

So the new capability for ask 2 is only that **`inspect` reports provenance**:
what the tab is, and what source backs it. The agent then does what it is already
good at. This also answers "assuming it has the context of what that tab is" —
it should not have to assume; `inspect` tells it.

#### Tool shape: three tools, split by risk rather than by kind

| Tool                     | Covers                                                                     | Gate             |
| ------------------------ | -------------------------------------------------------------------------- | ---------------- |
| `silo_workspace_inspect` | no `tabId` → the inventory; with one → detail, including source provenance | none (read-only) |
| `silo_workspace_message` | write into a live-state tab: prompt a chat tab                             | the agent's own  |
| `silo_workspace_control` | lifecycle: create, close, terminate, focus, reload, rename                 | the agent's own  |

Split by risk tier because **a tool's name and arguments must be legible to a
human reading the transcript** — and to whatever prompt the _agent_ raises for
it: "Silo wants to control the Build tab" carries meaning, "Silo wants
`workspace op=close`" does not. (The `Gate` column read "gated" / "gated, always
confirmed" before 2026-12-08; §5 now decides Silo raises no prompt of its own,
so what these tools inherit is the agent's own permission model. The risk split
survives, because it is what makes the call legible at all.) Per-service tools mirroring `ctx` one-for-one
(`silo_terminal_close`, `silo_agents_list`, …) is the obvious alternative and
loses on tool count: Claude defers MCP tools behind `ToolSearch` (recon §2), so
every added tool costs discovery and crowds the user's own MCP servers. Three is
affordable; ten is not.

#### The test every verb must pass: can the agent not already do this?

The terminal asks are where this bites, and the honest answer is that some of
them are not worth building. The discriminator: **does the verb reach state the
agent cannot reproduce by running a command itself?**

**Passes — build these:**

- **Run a long-lived process in a tab** (`create` + an initial command). The
  agent's own sandboxed execution dies with its turn; a Silo terminal **persists
  and stays visible**. "Start the dev server in a new tab" is not a convenience,
  it is the only way an agent can leave something running — and it is Silo's
  whole premise. Probably the strongest terminal verb of all.
- **Read the scrollback of a process the agent does not own.** A dev server that
  errored twenty minutes ago, an interactive REPL or debugger mid-session,
  **another agent's terminal**. None of it is reproducible by a fresh shell; it
  exists only in that tab.
- **Terminate a process it did not start.** It cannot kill what it never
  spawned.

**Fails — do not build these:**

- `ls`, `git status`, `pwd` in a tab "and give me the output." The agent has its
  own execution and should just use it. Routing these through a tab adds a
  permission prompt and a round trip for nothing. (The user flagged this doubt
  himself, and it is correct.)
- Running arbitrary commands in an **existing** terminal. The one legitimate
  reason is inheriting that tab's accumulated shell state — an activated
  virtualenv, an `nvm` version, an open `ssh` session, a `cd` deep in a tree —
  which the agent's fresh shell does not have. Real but narrow, and it is a
  remote shell by another name. **Deferred**, and if it ever lands it is the most
  heavily gated verb in the set.

This test is worth keeping as a standing rule for the section, so that future
tool requests have to justify themselves against it rather than accrete.

#### Also worth having

- **Focus or open a tab** to show the user what the agent is talking about —
  "the failure is here." `EditorService.focus` / `PanelService.focus` already
  exist ([RFC 0063](./0063-panel-and-editor-focus.md)); this is nearly free and
  disproportionately useful for grounding an explanation.
- **List open editors with dirty state** — "what am I in the middle of?" Note
  the convergence: this is adjacent to the `fs/read_text_file` gap in
  [`acp-coverage.md`](../acp-coverage.md), where the point is that the agent
  should see **unsaved buffers** rather than only what is on disk. Same
  underlying want, reached from two directions.
- **Prompt an existing chat tab** — the generalisation of `handoff` from "seed a
  new tab" to "message a tab that already exists," and the most valuable write
  here. It is also exactly the hazard §3 measured: if that tab's agent is
  mid-turn, the prompt **cancels its in-flight work** on cursor and copilot. It
  must ride the same per-session delivery queue with the same idle gate. That
  shared mechanism is why this capability belongs in this RFC and not a
  neighbouring one.

#### Opening a tab: one `open` verb, and the agent never names an extension

Distinct from reading and controlling existing tabs: the agent wants to **put a
new tab up**. Motivating asks:

1. hand off to another agent — that opens a tab;
2. "I started the dev server; if a web viewer is installed, open the running
   front end in a tab";
3. show the generative-UI block it just rendered in its own tab;
4. draft a document into an editor tab.

**Ask 1 was argued here as a specialisation, and phase-2 planning reversed
it.** The original reasoning: `handoff` and `spawn_thread` **create state** — a
child agent session needing a registry entry, a depth cap and a `notify` field
(§1) — while `open` creates a **view of something that already exists**, so
folding them together would drag session semantics into a verb that should be
inert. That holds for `spawn_thread` and is **false for `handoff`**: a handoff
seeds a Chat tab and lets the user send it, so it creates no session Silo owns
and has no lifecycle beyond the tab. By this section's own test it belongs with
`open`, not with the registry. `spawn_thread` keeps the specialisation.

**Ask 4 already exists.** `ctx.editors` carries `open`, `openUntitled`,
`openDiff`, `editorsFor`, `setViewType`, `getText`, `isDirty` and `save`, and
`registerEditor` takes `capabilities.handlesUntitled` — Silo already models a
draft buffer with no file behind it. Projecting `openUntitled` is close to free.

**The rule for `open`: the agent names a target, never a viewer.** Silo resolves
which editor renders it, exactly as double-clicking in the Navigator does —
`registerEditor({ match, priority })` plus `editorsFor(path)` is already that
resolution. An agent that has to know `image-viewer` exists is an agent coupled
to the user's installed extension set, and it would guess wrong the moment the
set changes.

**Ask 2 does not work today, and this is the gap.** Resolution is
**path-shaped**: `registerEditor.match` is a predicate over a file path, and
`local-web-viewer` (in `silo-code/silo-extensions`) is not an editor at all — it
registers a **dock panel kind** (`registerDockPanelKind`) and is reached through
its own **commands** (`silo.local-web-viewer.open` / `.openLink`). Nothing in
the app answers "which extension can render `http://localhost:5173`?" So "open
the dev server in a viewer" has no resolution path, only a command whose id the
agent would have to know.

Closing it needs a **URL-capable opener contribution point** — extensions
declaring that they render `http(s)` targets the way `registerEditor.match`
declares file types, with the same `priority` tie-break. That is new **public
API**, so it sits on the same seam as the terminal scrollback read: deferrable,
and carrying the `silo-docs-sync` workflow when it lands. Until it does, `open`
covers file paths and untitled buffers only, and the honest behaviour for a URL
target is to **report that nothing is registered to render it** rather than
guess.

**Ask 3 waits on RFC 0067.** The editor half is there (`registerEditor` +
`setViewType`); what is missing is that a generative-UI block is not a file, so
it has no target an editor can `match` on. Whether a block gets a stable
addressable identity is 0067's call, not this RFC's.

**Explicitly out: a general command-invocation tool.** Enumerating `ctx`'s
command registry and letting the agent invoke by id is the tempting shortcut for
ask 2, and it is the worst option here. One tool that can run any registered
command does _everything_, which makes its gate prompt meaningless — "Silo wants
to run a command" tells the user nothing about what is about to happen. It is the
same error as projecting `sendText` into an existing terminal, and it is refused
on the same grounds.

#### List-first addressing is the safety property

Every mutating tool accepts a **stable id only, and rejects a human title** by
returning the inventory instead. `inspect` is the sole source of ids, so an agent
must enumerate before it can act. Without this rule, "kill the build server in
the Build tab" is a model guessing between two tabs named `Build` — unprompted,
on three of five agents. The forced round trip is cheap; a wrongly killed dev
server is not.

#### Reads must be summary-first

Tab reads are where a context window dies: a terminal with thousands of lines of
build output, a chat tab with a 200-turn transcript. `inspect` returns a
**summary** by default — a chat tab reports its
[RFC 0061](./0061-session-summary.md) session summary and state, not its
transcript; a scrollback read is **tail-by-default** with an explicit line
budget. Full content is opt-in and bounded.

The scrollback read is the one genuine **new capability** here:
`TerminalService` today has `close`, `create`, `focus`, `rename`, `sendText` and
`subscribeOsc` but **no way to read a terminal's contents**. Per `AGENTS.md`
that is a signal to add it to `ctx` — which also makes it the one part of this
section that **does** widen the public surface, with the full `silo-docs-sync`
workflow attached.

#### Decided: one workspace only, and the agent never learns the concept

`ctx.agents.getState({ allWorkspaces: true })` already spans every loaded
workspace, so "summarize the agents in this workspace" could trivially become
"…in all of them." **It will not.** Every tool here is scoped to a single
workspace, and `workspaceId` appears in **no tool schema** — the agent is never
given the concept.

The reason is conceptual load before it is privacy: an agent that must
understand workspaces in order to address a tab is harder to prompt and likelier
to act on the wrong thing. Two reinforcements:

- **It strengthens list-first addressing.** Silo's premise is many projects
  alive at once, so a cross-workspace inventory would routinely contain
  colliding titles — a `Build` tab in three workspaces. Single-workspace scope
  removes the ambiguity the addressing rule exists to defend against, instead of
  relying on the rule to survive it.
- **It is the simplest thing that meets the requirement**, which is what
  `AGENTS.md` asks for. Cross-workspace reach stays available later as an
  explicit, separately gated argument; since adding it is purely additive,
  designing for it now would be the speculative abstraction the engineering
  principles warn against.

**"Current workspace" means the workspace owning the agent's own chat tab, bound
at `session/new` — not whichever workspace is focused.** This is the part worth
stating precisely: if scope followed focus, the agent's view of the world would
shift underneath it when the user switches workspaces mid-turn, and a `tabId`
captured at the start of a turn could resolve somewhere else by the end of it.
Scope is fixed for the life of the session.

#### What is out

**Mutating arbitrary web content.** Driving a third-party page's DOM from an
agent tool is browser automation, not a Silo capability. Note this is _not_ what
ask 2 wanted — see the source-backed framing above, which is strictly better:
edit the source, let the tab re-render.

**Writing into a terminal**, per the discriminator above.

**Scope note.** This section stays in this RFC rather than splitting out, as
one of three sequenced phases — the shape
[`change-planning-convention.md`](../change-planning-convention.md) prescribes
for a multi-phase change: collapse back to this proposal with
`status: accepted` after each phase, then re-expand for the next. The
tool-by-tool schema is deliberately not pinned down here; it gets fixed in phase
3's planning package, once phases 1–2 have exercised the endpoint, the gate and
the addressing rule against something smaller.

If any of this does need to move out, the **designated seam is the pair that
widens `@silo-code/sdk`** — the terminal scrollback read and the URL-opener
contribution point. Not on size but on kind: both add public API and so carry
the `silo-docs-sync` workflow, a roadmap badge and a public-API review bar,
while everything else here is host-internal. Phase 3 is ordered so `inspect`,
and `open` for paths and untitled buffers, ship without either.

### 7. Phasing

| Phase  | Scope                                                                                                                                                                                                           | Status      |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| **1**  | **The endpoint.** Streamable-HTTP transport, per-connection token, `mcpServers` on all three call sites, the per-agent catalog fact, one throwaway echo tool. No tool of consequence, and no consent step (§5). | implemented |
| **2a** | **`handoff`.** Seed a new Chat tab with a prompt and return at once. No session Silo owns, so no registry, no depth cap, no lifecycle of its own. Plus `/handoff`, the composer entry point.                    | implemented |
| **2b** | **`spawn_thread`.** The thread registry of §1, the depth cap and parent chain, the §5 lifecycle rules, and the `notify: "prompt"` delivery queue of §3.                                                         | planned     |
| **3**  | **Workspace tools (§6).** `silo_workspace_inspect`, then `_control` and `_message`.                                                                                                                             | planned     |

**Phase 1 — the endpoint. Shipped.** The streamable-HTTP listener and its
per-connection token, `mcpServers` populated on all three call sites, the
per-agent "verified `mcpServers` support" catalog fact, and one trivial echo
tool that exists only to prove the path end to end. No registry, no `handoff`, no completion route, and no user-visible
feature on purpose — see "Status" above for what it built, the three
corrections it forced, and what it does not cover.

**Phase 2a — `handoff`. Shipped.** Seed a new Chat tab with the agent's prompt
text and return immediately. The user sends it. There is no child session Silo
owns, so none of §1 applies: no registry, no depth cap, no parent chain, no
lifecycle rule. It is a thin verb over the panel `draft` the composer already
accepts, which is also what makes it safe under §5's "Silo asks nothing" — a
seeded tab spends a local process, not a model turn, and nothing is sent until
a human acts. `/handoff` gives the user the same verb from the composer. See
"Status" above for what it built and the five corrections it forced.

One design note that did **not** survive contact: the tool was planned to route
through `startAgentProfile`, which resolves the run folder — and raises a modal
when a workspace has more than one. That is wrong for a tab nobody asked for,
so the folder is taken from the caller instead, which also makes the whole tool
synchronous and removes a mid-`await` workspace race the first version needed
two checks to cover.

**Phase 2b — `spawn_thread`.** The thread registry of §1, the depth cap and
parent chain, the closing-a-parent lifecycle decision, and the
`notify: "prompt"` route: the per-session delivery queue with batching, idle
detection, and transcript rendering of a delivered result. This is where the
token-spend question §5 defers actually lands, because a spawned thread prompts
a model without a human in the loop. The idle gate the queue needs is **already
tracked** —
`promptsInFlight`, `agentTurnOpen`, `toolCallsInFlight` and the quiescence timer
all live in one per-session closure (`acp-sessions-service.ts:678–752`), so the
queue is new code beside existing state rather than new bookkeeping.

**Phase 3 — workspace tools (§6).** `silo_workspace_inspect` first: read-only,
no gate, and it exercises the addressing and summary rules against something
that cannot break anything — while already delivering asks 1, 2 and 4 on its
own, since source provenance is all ask 2 needs. Then `_control` — `open` for file paths and
untitled buffers (asks 3 and 4 of the open-a-tab set), plus the persistent
`create`, `terminate`, `focus`, `reload` — and `_message` (riding phase 2's
queue). Two pieces widen `@silo-code/sdk` and are
therefore their own work, deferrable without blocking the rest: the terminal
scrollback read, and the URL-opener contribution point that "open the dev server
in a viewer" needs.

`render_ui` (RFC 0067) is a further consumer of the same endpoint and is
independent of every phase — it returns promptly and needs no registry entry.

**pi's support is unknown, so the design must degrade cleanly rather than
assume either way.** `session/new` on `pi-acp` accepts a populated `mcpServers`
without error and no server is spawned — but a re-probe with both sides upgraded
(`pi-acp@0.0.35`, `pi` 1.8.0) could not establish whether that is pi ignoring
the parameter or merely connecting servers lazily, because pi has no reachable
model on the probe machine and its turns die in the model layer. The earlier
"silently ignored" verdict is **withdrawn** —
[`acp-mcp-recon.md` §6c](../acp-mcp-recon.md) carries the retraction and what
would settle it.

The design consequence is the same under either answer, which is why this does
not block the RFC: **`handoff` and `spawn_thread` are registered only for agents
whose `mcpServers` support has been positively verified** — an agent that
silently drops the parameter must get no tool at all rather than a tool that
does nothing. `mcpCapabilities` cannot be used to detect this (§2), so support
is a **per-agent catalog fact**, recorded in `acpLaunch` from a run, exactly as
`systemPromptAppend` was. pi's entry stays unset until a probe with a live model
says otherwise.

## Alternatives considered

- **stdio MCP server per session.** Loses on the two-hop argument in §2. Worth
  revisiting only if the endpoint ever needs to outlive the host process.
- **Hold the MCP `tools/call` open until the thread finishes.** The obvious
  design, and dead on arrival: Cursor cancels any tool call at a hard 60s that
  **progress notifications do not reset**. Copilot (180s) and OpenCode (60s) can
  be extended indefinitely with progress, Claude and Codex held 300s unassisted
  — but one agent with an unextendable ceiling makes a blocking design
  unportable.
- **MCP progress notifications as the result channel.** They keep a call alive
  but cannot carry a result into the model's context, and don't help Cursor
  anyway.
- **In-turn polling** (`check_thread` in a loop). Keeps everything in one turn
  but burns tokens and still hits Cursor's 60s if the tool sleeps.
- **Ride the vendor `_meta` subagent path** that RFC 0055 already reads.
  Claude-only, and 0055's own open items record that it gives **no finish
  signal** — the thing `spawn_thread` needs most.
- **Expose agent-tool registration to extensions via `ctx`.** The natural
  eventual shape, deferred on purpose: the tool contract and the trust model
  should be proven with two first-party tools before any of it becomes public
  API, per the roadmap's `planned` → `stable` flow.

## Decision

**Accepted 2026-12-08**, with the phase table re-scoped as recorded under
"Status". **Phase 1 implemented 2026-12-08**, **phase 2a 2026-12-11**; phases
2b and 3 remain planned, so this proposal stays `accepted` until the last of
them has shipped.

The durable architectural decision this produced is
[ADR 0061](../decisions/0061-agent-mcp-endpoint-token.md) — an agent-facing MCP
endpoint is a loopback port with a per-connection token, and why that narrows
rather than reverses [ADR 0049](../decisions/0049-control-api-transport-and-authorization.md).

## Implementation

Phase 2a, all in this repo:

- `packages/extension-host/src/extension-host/agents/tools/handoff.ts` — the
  tool and `resolveHandoffTarget`.
- `agent-tool-registry.ts` (`AgentMcpCaller`) and `acp-sessions-service.ts` —
  the caller facts a tool acts on: workspace, session, profile and `cwd`.
- `packages/extensions-silo/src/agents-chat-panel/handoff-macro.ts` — the
  `/handoff` Prompt Macro; `AcpChatPanel.tsx`, `PromptBubble.tsx` and
  `transcript-model.ts` for the palette entry, the fold and ↑ recall.
- `silo-tools-pointer.ts` — the standing system-prompt line, extended to name
  `silo_handoff`.

Phase 1, all in this repo:

- `apps/desktop/src-tauri/src/commands/agent_mcp.rs` — the listener, the token
  table, the webview round trip.
- `packages/extension-host/src/extension-host/agents/mcp-protocol.ts`,
  `mcp-endpoint.ts`, `mcp-session-binding.ts`, `agent-tool-registry.ts`,
  `agent-tool-gate.ts` — the protocol, the bridge, the entry builder, the tools
  and the gate decision.
- `acp-jsonrpc.ts` (`AcpClientOptions.mcpServers`) and
  `acp-sessions-service.ts` (bind, gate, release) — the wiring.
- `agent-catalog.ts` + `catalog/{claude,codex,copilot,cursor,opencode}.ts` —
  the per-agent fact, each entry's `contract` carrying its own probe evidence.

The evidence every decision rests on is the live probe in
[`acp-mcp-recon.md`](../acp-mcp-recon.md) (2026-12-07). The vocabulary — Agent
Tool, Agent MCP Endpoint, Tool Gate — is in
[`domain-language.md`](../domain-language.md); the recon a new agent owes this
field is in [`adding-a-coding-agent.md`](../adding-a-coding-agent.md).
