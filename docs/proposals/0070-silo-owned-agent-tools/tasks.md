# Tasks — 0070. Silo-owned agent tools (phase 1)

Scoped to phase 1, the endpoint. Working artifact — deleted at collapse.

## Decision record

- [x] ADR 0061 — an agent-facing loopback MCP endpoint carries a token, and
      why that does not reverse ADR 0049. (0060 is taken by an ADR in flight on
      another branch.)
- [x] Update `docs/decisions/README.md` index row.

## Rust — the listener

- [x] `tiny_http` becomes a normal dependency in
      `apps/desktop/src-tauri/Cargo.toml`; correct the "optional, dev-only"
      comment.
- [x] `commands/agent_mcp.rs`: bind `127.0.0.1:0` on a detached thread, keep
      the real port.
- [x] Admission: loopback `Host`, `Authorization: Bearer <token>` against the
      live-token map, `Accept` negotiation that ignores ordering.
- [x] Webview round-trip: `agent-mcp://request` / `agent-mcp://reply` through a
      pending map keyed by a host-side monotonic id.
- [x] `agent_mcp_bind` / `agent_mcp_release` commands; register both.
- [x] Lifecycle logging to stderr and `agent-mcp://log`.
- [x] Wire into `commands/mod.rs` and `lib.rs` setup.

## TypeScript — the endpoint

- [x] `mcp-session-binding.ts` — the entry union and `buildMcpServers`.
- [x] `agent-tool-registry.ts` — the tool type and the DEV-only `silo_echo`.
- [x] `agent-tool-gate.ts` — the pure gate decision.
- [x] `mcp-protocol.ts` — `initialize` / `tools/list` / `tools/call` / `-32601`.
- [x] `mcp-endpoint.ts` — the Tauri bridge and Output forwarding.

## TypeScript — wiring

- [x] `acp-jsonrpc.ts` — `opts.mcpServers` provider, used by all three call
      sites.
- [x] `acp-sessions-service.ts` — bind before `initialize`, release on dispose,
      pass the provider, host `askToolPermission`.
- [x] `agent-catalog.ts` — `AgentAcpLaunch.mcpServers?: "verified"` with the
      run-it-recon TSDoc bar.
- [x] Seed `claude`, `codex`, `copilot`, `cursor`, `opencode`, each recording
      the 2026-12-07 probe in its own `contract`. **`lastVerified` deliberately
      not bumped**: it means "this entry was last confirmed accurate", and the
      probe established one fact, not the resume strategy, detectors or install
      path. Bumping it would over-claim and weaken the audit checkpoint.

## Tests

- [x] `mcp-protocol.test.ts`
- [x] `mcp-session-binding.test.ts`
- [x] `agent-tool-gate.test.ts`
- [x] `agent-tool-registry.test.ts`
- [x] `agent-catalog.test.ts` — the five verified entries, `pi` unset
- [x] `acp-jsonrpc.test.ts` — three call sites, provider called per request,
      absent provider still sends `[]`
- [x] Rust `#[cfg(test)]` — `Accept` orderings, token miss, non-loopback `Host`
- [x] `cargo test` green

## Docs kept in sync (same change, per AGENTS.md)

- [x] `docs/adding-a-coding-agent.md` — the `acpLaunch.mcpServers` recon and
      its checklist line.
- [x] `docs/acp-coverage.md` — `mcpServers` is no longer "hardcoded `[]`";
      `mcpCapabilities` stays unread, now for a measured reason.
- [x] `docs/domain-language.md` — Agent Tool, Agent MCP Endpoint, Tool Gate.
- [x] `docs/architecture.md` — the three listeners in the main app, and which
      ship in a release build.
- [x] No `@silo-code/sdk` change, so the `silo-docs-sync` workflow does not
      apply and the roadmap is untouched.

## Verification

- [ ] Every requirement in `requirements.md` is met or explicitly noted as not.
- [ ] `pnpm test`, `pnpm --filter silo exec tsc --noEmit`, and `pnpm lint` pass.
- [ ] **Manual, needs a build:** run the dev app, open a Chat tab on Claude,
      confirm `silo_echo` is listed and callable, confirm the gate prompt
      appears, then reload the tab and confirm the tool still works
      (the `session/load` case recon §5 measured). Not claimable from tests.
- [ ] **Manual, needs a build:** confirm a Chat tab on `pi` still starts and is
      sent `[]`.
- [ ] Durable decisions recorded as ADRs (ADR 0061 above).
- [ ] Collapse to a single curated `0070-silo-owned-agent-tools.md`,
      `status: accepted` (phases 2 and 3 remain), phase table updated, index
      row repointed.
