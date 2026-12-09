Work on RFC 0070 phase 1 in a fresh worktree off main.

Setup first:
git -C /Users/dweaver/Projects/ai/xerro-agent/projects/xerro-edit fetch origin main
git -C /Users/dweaver/Projects/ai/xerro-agent/projects/xerro-edit worktree add \
 .claude/worktrees/agent-mcp-endpoint -b feat/agent-mcp-endpoint origin/main
Then work in .claude/worktrees/agent-mcp-endpoint and run `pnpm install` there.

READ FIRST (both are on main, written 2026-12-07):

- docs/proposals/0070-silo-owned-agent-tools.md — the proposal. Read all of it,
  including §6, so you know what is deliberately deferred.
- docs/acp-mcp-recon.md — the live probe this rests on. §1 and §6b are the
  findings that will bite you. Do not re-probe; it is all recorded.
- docs/change-planning-convention.md — the process you must follow.

GOAL
Stand up the Silo-owned MCP endpoint so a Chat agent can be handed Silo's own
tools. The motivating consumer is `render_ui` (generative UI, RFC 0067, being
built separately) — so this slice is the PLATFORM ONLY, with no tool of
consequence on top.

SCOPE — in

1. An in-host streamable-HTTP MCP endpoint, following the existing pattern in
   apps/desktop/src-tauri/src/commands/automation.rs: a tiny_http listener that
   emits a request event into the webview and correlates replies through a
   `pending` map (see automation.rs:51 and 259-265). Rust listens; the handler
   logic lives in @silo-code/extension-host TypeScript.
2. A per-session auth token, passed in the `mcpServers[].headers` array, with
   everything else rejected. This is a requirement, not hardening: the endpoint
   is on 127.0.0.1 and reachable by any process on the machine.
3. Populate `mcpServers` on ALL THREE call sites in
   packages/extension-host/src/extension-host/agents/acp-jsonrpc.ts —
   `newSession`, `loadSession`, `resumeSession`. All three currently hardcode
   `[]`.
4. A host-side permission gate for tool calls.
5. A per-agent "verified mcpServers support" fact on `acpLaunch` in
   agent-catalog.ts, in the same probe-established style as the existing
   `systemPromptAppend` field. Tools are registered ONLY for agents where it is
   true. Seed it from the recon's §2 matrix: claude, codex, copilot, cursor,
   opencode = true; pi = unset (unresolved, see §6c).
6. One trivial echo tool, solely to prove the path end to end. Not a product
   feature.

SCOPE — explicitly out. Do not build these, do not refactor toward them:

- `handoff` and `spawn_thread`, the thread registry, the depth cap, and the
  results-prompt delivery queue. RFC 0070 phase 1 as written leads with
  `handoff`; this slice is narrower on purpose, because `render_ui` needs the
  endpoint but none of the session-registry machinery. Record that re-scope in
  the RFC's phasing section as part of your planning package — do not diverge
  from the written proposal silently.
- `render_ui` itself (RFC 0067's, in flight on another branch).
- Anything from §6 — workspace inspect/message/control, terminal scrollback
  read, the URL-opener contribution point.
- Any change to @silo-code/sdk. If you think this slice needs one, stop and ask;
  the RFC says this phase is host-internal.

NON-NEGOTIABLES — each was probed, and each fails SILENTLY if you get it wrong

- Every stdio `mcpServers` entry MUST carry `type: "stdio"`. Copilot drops an
  entry without it: `session/new` succeeds, no error anywhere, the agent simply
  reports no such tool.
- An HTTP MCP endpoint MUST handle BOTH `Accept` orderings. Claude and Cursor
  send `application/json, text/event-stream`; Codex and Copilot send the
  reverse. Serving only one silently breaks half the catalog.
- Do NOT gate anything on `agentCapabilities.mcpCapabilities`. It advertises
  only the extra transports, so stdio is unlisted everywhere, and pi advertises
  `{http:false,sse:false}` while also not spawning a stdio server. It is wrong
  in both directions. Use the catalog fact from item 5 instead.
- Re-supply `mcpServers` on load/resume. Claude's adapter DROPS them: a session
  that called the tool answers "no such tool" after a `session/load` with `[]`.
- Never hold an MCP `tools/call` open for long work. Cursor cancels at a hard
  60s that progress notifications do not reset.
- Never send a `session/prompt` into a session with a turn in flight. It cancels
  the parent's work on Cursor and Copilot, and on Codex the first prompt never
  gets a reply at all. (Not needed in this slice — know it before you are
  tempted.)

PROCESS
RFC 0070 is `status: draft`. Per the change-planning convention: flip it to
`accepted`, expand docs/proposals/0070-silo-owned-agent-tools.md into
docs/proposals/0070-silo-owned-agent-tools/ with proposal.md, requirements.md,
design.md and tasks.md from docs/proposals/planning-template/, and update the
row in docs/proposals/README.md. Implement against those and keep tasks.md
current. This is a multi-phase change, so on completion collapse back to a
single curated 0070-silo-owned-agent-tools.md that STAYS `status: accepted`
(not `implemented`) — phases 2 and 3 are still to come.

REPO RULES THAT APPLY

- Read AGENTS.md. Respect the package-graph boundary: extensions reach the app
  only through `ctx` and @silo-code/sdk.
- Ship unit tests in the same change; see .agents/skills/silo-testing/SKILL.md
  for the co-located Vitest, pure-logic style. Extract testable helpers rather
  than reaching for @testing-library/react.
- All host logging goes to the Output panel via `createHostChannel`, never
  `console.*`. Check whether `silo:extension-host` or `silo:agents` fits before
  adding a channel.
- Conventional Commits for every commit and the PR title; check `git log` for
  the scope vocabulary already in use.
- Gates before you call it done: `pnpm lint`, `pnpm --filter silo exec tsc
--noEmit`, `pnpm test`.

DO NOT

- Do not run `pnpm dev`, any Tauri build, or restart anything. Say a build is
  needed and stop; Dave runs those himself.
- Do not touch the `feat/openui-generative-ui` branch or anything under
  packages/extensions-silo/src/agents-chat-panel/openui/ — that is in-flight
  work elsewhere.
- Do not push to main or open a PR without asking.

START BY
Reading the three docs above, then tell me your plan and anything in it you
think is wrong, before writing code.
