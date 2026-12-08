# Tasks — 0070. Silo-owned agent tools (phase 1)

Scoped to phase 1, the endpoint. Working artifact — deleted at collapse.

## Decision record

- [ ] ADR 0061 — an agent-facing loopback MCP endpoint carries a token, and
      why that does not reverse ADR 0049. (0060 is taken by an ADR in flight on
      another branch.)
- [ ] Update `docs/decisions/README.md` index row.

## Rust — the listener

- [ ] `tiny_http` becomes a normal dependency in
      `apps/desktop/src-tauri/Cargo.toml`; correct the "optional, dev-only"
      comment.
- [ ] `commands/agent_mcp.rs`: bind `127.0.0.1:0` on a detached thread, keep
      the real port.
- [ ] Admission: loopback `Host`, `Authorization: Bearer <token>` against the
      live-token map, `Accept` negotiation that ignores ordering.
- [ ] Webview round-trip: `agent-mcp://request` / `agent-mcp://reply` through a
      pending map keyed by a host-side monotonic id.
- [ ] `agent_mcp_bind` / `agent_mcp_release` commands; register both.
- [ ] Lifecycle logging to stderr and `agent-mcp://log`.
- [ ] Wire into `commands/mod.rs` and `lib.rs` setup.

## TypeScript — the endpoint

- [ ] `mcp-session-binding.ts` — the entry union and `buildMcpServers`.
- [ ] `agent-tool-registry.ts` — the tool type and the DEV-only `silo_echo`.
- [ ] `agent-tool-gate.ts` — the pure gate decision.
- [ ] `mcp-protocol.ts` — `initialize` / `tools/list` / `tools/call` / `-32601`.
- [ ] `mcp-endpoint.ts` — the Tauri bridge and Output forwarding.

## TypeScript — wiring

- [ ] `acp-jsonrpc.ts` — `opts.mcpServers` provider, used by all three call
      sites.
- [ ] `acp-sessions-service.ts` — bind before `initialize`, release on dispose,
      pass the provider, host `askToolPermission`.
- [ ] `agent-catalog.ts` — `AgentAcpLaunch.mcpServers?: "verified"` with the
      run-it-recon TSDoc bar.
- [ ] Seed `claude`, `codex`, `copilot`, `cursor`, `opencode`; update each
      entry's `contract` and `lastVerified`.

## Tests

- [ ] `mcp-protocol.test.ts`
- [ ] `mcp-session-binding.test.ts`
- [ ] `agent-tool-gate.test.ts`
- [ ] `agent-tool-registry.test.ts`
- [ ] `agent-catalog.test.ts` — the five verified entries, `pi` unset
- [ ] `acp-jsonrpc.test.ts` — three call sites, provider called per request,
      absent provider still sends `[]`
- [ ] Rust `#[cfg(test)]` — `Accept` orderings, token miss, non-loopback `Host`
- [ ] `cargo test` green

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
