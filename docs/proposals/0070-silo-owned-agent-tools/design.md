# Design — 0070. Silo-owned agent tools

**Phase 2a only: `handoff`.** Phase 1's endpoint is the baseline and is not
redesigned here. Phase 2b (`spawn_thread`) gets its own `design.md`; §1 and §3
of `proposal.md` are the design it will be planned from.

## Architecture

**No new architecture.** Phase 2a is one tool in the registry phase 1 built,
plus a thin host-side action that reuses two paths that already ship:

```text
agent ──tools/call silo_handoff──► agent_mcp.rs ──► mcp-protocol.ts
                                                         │
                                                  agent-tool-registry.ts
                                                         │
                                                   tools/handoff.ts   (new)
                                                         │
                          resolveHandoffTarget ──► agent-profile-model /
                          (pure, testable)          agent-catalog
                                                         │
                                       startAgentProfile ──► LayoutService
                                                             .openPanel(
                                                               kind, { …params,
                                                                       draft })
```

Everything is inside `@silo-code/extension-host`. The two existing paths:

- **`startAgentProfile(profile, workspaceId)`** already resolves a Chat
  profile to `{ outcome: "panel", panelKindId, params }` **without creating a
  session** — the panel creates it on mount. That is what makes R2 true: the
  handoff reaches no model.
- **The composer folds in a pushed `draft`** (shipped last week). The panel
  reads `params.draft` and appends it, so a seeded tab needs no new panel code
  at all.

## Components

### `agents/tools/handoff.ts` (new)

One `AgentTool`. Two halves, split so the decisions are testable without a
dock:

- **`resolveHandoffTarget({ hint, profiles, agents })` — pure.** Maps an
  optional catalog agent id to a Chat profile, or reports what is available.
  Returns `{ ok: true, profile }` or `{ ok: false, available: string[] }`.
- **`run`** — the imperative half: resolve the caller's session, check the
  workspace, call `startAgentProfile`, `openPanel` with the draft, return the
  sentence the model reads.

### `agents/tools/handoff-text.ts` or inline (new, pure)

The strings the model gets back, on each outcome. Separated because R6 is a
contract with a _model_: "opened a new Claude tab — the user will send it" has
to read as a success that is not yet running, and "no agent named 'gpt' — try
claude, codex" has to be actionable. These are the tool's real interface and
they belong in tests.

### Changes to phase-1 code

- **`mcp-endpoint.ts`** — `connections` becomes
  `Map<string, AgentMcpConnection>` again, where the value carries what a tool
  needs about its caller: `{ workspaceId, sessionId, label }`. Phase 1 reduced
  this to a `Set` when the gate went away (correctly — nothing needed more);
  R7 is what brings the value back, now holding facts rather than a callback.
- **`mcp-protocol.ts`** — `handleMcpFrame`'s deps gain the caller facts, passed
  to `tool.run(args, caller)`. `AgentTool.run` grows a second parameter.
  `silo_echo` ignores it.
- **`agent-tool-registry.ts`** — `agentToolsFor(isDev)` returns
  `[HANDOFF_TOOL]` always and adds `ECHO_TOOL` only under dev. So a release
  build stops serving an empty list, which is the point of the phase.
- **`acp-sessions-service.ts`** — passes `workspaceId` and the session id into
  `registerAgentMcpConnection`. Both are already in scope at the bind site.

## Data flow

1. Agent calls `silo_handoff` with `{ prompt, agent? }`.
2. Rust admits it on the token and resolves the connection id; the protocol
   handler looks up the caller's facts. **Session gone → tool error** (R7).
3. `resolveHandoffTarget` picks a profile from the hint, or the default.
   **Miss → tool error listing the available agent ids** (R4).
4. **Caller's workspace is not the active one → tool error** (R3). Checked
   before `startAgentProfile`, and again after it (it crosses an `await`), the
   way `profile-commands.ts` does.
5. `startAgentProfile` → `openPanel(panelKindId, { ...params, draft: prompt })`.
6. Return a sentence naming the profile and saying the user has to send it.

## APIs / interfaces

**No change to `@silo-code/sdk`.** `AgentTool.run` gains a parameter, but
`AgentTool` is host-internal. `LayoutService.openPanel` is unchanged — it
returns nothing, and this phase does not need an id back (see
`requirements.md` → Out of scope).

The tool's schema, which **is** a public contract in the sense that a model
reads it:

```jsonc
{
  "name": "silo_handoff",
  "inputSchema": {
    "type": "object",
    "properties": {
      "prompt": { "type": "string" },
      "agent": { "type": "string" }, // optional catalog id: "claude", "codex", …
    },
    "required": ["prompt"],
  },
}
```

No `workspaceId`, no panel kind, no profile id — R3 and R4.

## Persistence

**None of its own.** The opened tab is an ordinary Chat panel and gets the
`DockPanelRecord` every Chat panel gets (RFC 0041), so it reopens on restart
like any other. That is R5, and it is the whole argument for this shape: if
2a needed a persisted record of its own, it would be 2b.

## Error handling

| Failure                                 | Result                                       |
| --------------------------------------- | -------------------------------------------- |
| No/blank `prompt`                       | tool error, says what to pass                |
| `agent` hint resolves to nothing        | tool error **listing available agent ids**   |
| Caller's session gone                   | tool error                                   |
| Caller's workspace no longer active     | tool error naming the workspace              |
| No Chat panel registered                | tool error — `startAgentProfile`'s `refused` |
| `startAgentProfile` returns `cancelled` | tool error                                   |
| Anything throws                         | tool error carrying the message              |

Every one is a `tools/call` **result** with `isError: true`, never a JSON-RPC
error: phase 1 measured that an agent retries a transport fault and reports a
protocol error as "Silo's tool channel is broken."

## Testing strategy

Co-located Vitest, pure-logic style — the split above exists so the parts worth
testing need no dock, no agent and no timers.

- `handoff.test.ts` — `resolveHandoffTarget`: hint hit, hint miss (and that the
  miss lists what is available), absent hint → default profile, no profiles at
  all.
- The outcome strings: each refusal is non-empty and names the thing to fix;
  the success text says the user must send it (R2 is partly a _wording_
  requirement, so it is asserted).
- `run` against injected fakes for `startAgentProfile` / `openPanel`: asserts
  the draft is passed through, the workspace check refuses before opening, and
  no prompt is ever sent.
- `mcp-protocol.test.ts` — the caller facts reach `run`; a frame from a dead
  session is refused.
- `agent-tool-registry.test.ts` — `silo_handoff` present in a release build,
  `silo_echo` only in dev.
- `mcp-endpoint.test.ts` — the connection map carries the caller facts and
  forgets them on dispose.

**What tests will not cover, again:** that an agent calls it and a tab appears
with the text in it. That needs the app. Phase 1's run is the precedent for
doing it — it found two bugs in a minute — so `tasks.md` carries it as an
explicit manual step rather than a claim.

## Constraints and existing decisions

- **RFC 0070 §5 (as amended) — Silo asks no permission for its own tools.** The
  reason this phase is shaped the way it is. A handoff that started a turn would
  reopen that decision; one that seeds a tab does not.
- **ADR 0061 and its amendment** — the endpoint and the no-consent position.
  2a adds no privilege, so no amendment is due.
- **§6's addressing rules** — the agent names a target not a viewer (R4), is
  never given `workspaceId` (R3), and a miss returns the inventory (R4).
- **ADR 0041 / RFC 0041** — the dock-panel record that gives R5 for free.
- **ADR 0042** — profile and agent resolution stays in the catalog/profile
  model, not branched on an agent id inside the tool.
- **`profile-commands.ts`'s workspace race** — the precedent R3 copies, and the
  reason it is checked on both sides of the `await`.
- **The recon's `tools/call` ceiling** — `run` must return promptly. It does:
  `openPanel` is synchronous and no session is awaited.
