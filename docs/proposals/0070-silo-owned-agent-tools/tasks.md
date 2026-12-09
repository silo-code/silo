# Tasks — 0070. Silo-owned agent tools (phase 2a, `handoff`)

Scoped to phase 2a. Working artifact — deleted at collapse.

## Caller facts (R7)

- [ ] `mcp-endpoint.ts` — `connections` back to a `Map`, valued with
      `{ workspaceId, sessionId, label }`.
- [ ] `mcp-protocol.ts` — pass the caller facts into `tool.run(args, caller)`;
      `AgentTool.run` grows the parameter.
- [ ] `acp-sessions-service.ts` — supply `workspaceId` and the session id at
      the bind site.
- [ ] `silo_echo` ignores the new parameter (no behaviour change).

## The tool

- [ ] `agents/tools/handoff.ts` — `resolveHandoffTarget` (pure) and the tool.
- [ ] The outcome strings, as named exports so they can be asserted.
- [ ] Workspace check on both sides of the `startAgentProfile` await.
- [ ] `openPanel(panelKindId, { ...params, draft: prompt })`.
- [ ] `agent-tool-registry.ts` — serve `silo_handoff` in every build; keep
      `silo_echo` dev-only.
- [ ] Output-panel lines for each outcome, on `silo:agents`.

## Tests

- [ ] `handoff.test.ts` — target resolution: hint hit, miss (lists available),
      absent hint, no profiles.
- [ ] `handoff.test.ts` — `run` against fakes: draft passed through, refusal
      before opening on a workspace mismatch, no prompt ever sent, every
      refusal path returns `isError` with a usable sentence.
- [ ] `mcp-protocol.test.ts` — caller facts reach `run`; dead session refused.
- [ ] `agent-tool-registry.test.ts` — `silo_handoff` in a release build.
- [ ] `mcp-endpoint.test.ts` — the map carries caller facts and clears them.

## Docs in the same change

- [ ] `docs/domain-language.md` — "Handoff" as a term, if §5/§6's existing
      nouns do not already cover it. Check before adding.
- [ ] No `@silo-code/sdk` change, so no `silo-docs-sync` workflow and no
      roadmap flip. Confirm this still holds at the end.

## Verification

- [ ] Every requirement in `requirements.md` met or explicitly noted as not.
- [ ] `pnpm test`, `pnpm --filter silo exec tsc --noEmit`, `pnpm lint` pass.
- [ ] `cargo test` — unchanged by this phase, but run it since the registry
      shape moved.
- [ ] **Manual, needs a build:** ask a Claude chat tab to hand off; confirm a
      new tab appears in the same workspace with the text in its composer, that
      **nothing is sent**, and that the first tab's own turn ends normally.
- [ ] **Manual:** an unresolvable `agent` hint comes back listing the real ones.
- [ ] **Manual:** switch workspaces mid-turn, then let the handoff land —
      confirm it refuses rather than opening in the wrong workspace (R3's whole
      reason).
- [ ] Collapse to a single curated `0070-silo-owned-agent-tools.md`,
      `status: accepted` (2b and 3 remain), phase table updated, index row
      repointed.
