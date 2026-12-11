# Tasks — 0070. Silo-owned agent tools (phase 2a, `handoff`)

Scoped to phase 2a. Working artifact — deleted at collapse.

## Caller facts (R7)

- [x] `mcp-endpoint.ts` — `connections` back to a `Map`, valued with
      `{ workspaceId, sessionId, label }`.
- [x] `mcp-protocol.ts` — pass the caller facts into `tool.run(args, caller)`;
      `AgentTool.run` grows the parameter.
- [x] `acp-sessions-service.ts` — supply `workspaceId` and the session id at
      the bind site.
- [x] `silo_echo` ignores the new parameter (no behaviour change).

## The tool

- [x] `agents/tools/handoff.ts` — `resolveHandoffTarget` (pure) and the tool.
- [x] The outcome strings, as named exports so they can be asserted.
- [x] Workspace check on both sides of the `startAgentProfile` await.
- [x] `openPanel(panelKindId, { ...params, draft: prompt })`.
- [x] `agent-tool-registry.ts` — serve `silo_handoff` in every build; keep
      `silo_echo` dev-only.
- [x] Output-panel lines for each outcome, on `silo:agents`.

## Tests

- [x] `handoff.test.ts` — target resolution: hint hit, miss (lists available),
      absent hint, no profiles.
- [x] `handoff.test.ts` — `run` against fakes: draft passed through, refusal
      before opening on a workspace mismatch, no prompt ever sent, every
      refusal path returns `isError` with a usable sentence.
- [x] `mcp-protocol.test.ts` — caller facts reach `run`; dead session refused.
- [x] `agent-tool-registry.test.ts` — `silo_handoff` in a release build.
- [x] `mcp-endpoint.test.ts` — the map carries caller facts and clears them.

## Docs in the same change

- [x] `docs/domain-language.md` — "Handoff" added, and **"Tool Gate" rewritten**:
      it described a consent step that no longer exists. Kept as a term rather
      than deleted, so it is not reinvented.
- [x] No `@silo-code/sdk` change, so no `silo-docs-sync` workflow and no
      roadmap flip. Confirm this still holds at the end.

## Corrections from the live run

- [x] Default to the **caller's** profile, not the user's default — a live
      handoff crossed from a personal Claude account to a work one.
- [x] Background create instead of refusing when the user has switched
      workspaces (recorded panel, floated in on next mount).
- [x] Drop `startAgentProfile` from the path: it can raise a folder-picker
      modal, which is wrong for a tab nobody asked for. The tool is now
      synchronous, which also removes the mid-await race.
- [x] `requirements.md` R3 and R4 corrected to match, with the reasons.

## Verification

- [ ] Every requirement in `requirements.md` met or explicitly noted as not.
- [x] `pnpm test`, `pnpm --filter silo exec tsc --noEmit`, `pnpm lint` pass.
- [ ] `cargo test` — unchanged by this phase, but run it since the registry
      shape moved.
- [ ] **Manual, needs a build:** ask a Claude chat tab to hand off; confirm a
      new tab appears in the same workspace with the text in its composer, that
      **nothing is sent**, and that the first tab's own turn ends normally.
- [ ] **Manual:** an unresolvable `agent` hint comes back listing the real ones.
- [ ] **Manual:** switch workspaces mid-turn, then let the handoff land —
      confirm nothing opens in the workspace you moved to, and the tab is
      waiting when you switch back.
- [ ] **Manual:** confirm a handoff with no `agent` lands on the _calling_
      tab's profile, not the global default.
- [ ] Collapse to a single curated `0070-silo-owned-agent-tools.md`,
      `status: accepted` (2b and 3 remain), phase table updated, index row
      repointed.
