# Requirements — 0070. Silo-owned agent tools

**Phase 2a only: `handoff`.** See `proposal.md` → "Planning scope — phase 2a"
for why this phase is smaller than §7 originally had it, and why the
child-session design in §1 does not apply. Phase 1 (the endpoint) is the
baseline. Phase 2b's requirements are listed under "Out of scope".

## R1 — The agent can hand work to a new Chat tab

A Chat agent can call one tool to put a new Chat tab in front of the user with
a prompt already written in its composer.

### Acceptance criteria

- [ ] A `silo_handoff` tool is served to any agent the catalog records as
      `mcpServers: "verified"`, in release builds as well as dev — unlike
      `silo_echo`, this is a feature.
- [ ] Calling it opens a Chat tab whose composer contains the supplied text.
- [ ] The call returns promptly and reports what it opened; it never waits for
      the tab, the agent, or the user.
- [ ] A call with no usable prompt text is refused with a readable tool error,
      not an opened empty tab.

## R2 — Nothing is sent to a model until a human sends it

The tool seeds a tab. It does not start a turn.

### Acceptance criteria

- [ ] No `session/prompt` is issued by the handoff path.
- [ ] The seeded text sits in the composer until the user presses send.
- [ ] The tool's own description says so, so the model does not report the work
      as handed off and running.

> This is what keeps the tool safe under §5's "Silo asks no permission". Silo
> raises no prompt of its own, and on codex, cursor and opencode the agent
> raises none either — so a tool that _started_ a paid turn would spend the
> user's money with nobody in the loop. Opening a tab spends a local CLI
> process; the model is reached only by a human action.

## R3 — The tab lands in the right workspace, or not at all

### Acceptance criteria

- [ ] The tab opens in the workspace that owns the **calling** Chat session, not
      whichever workspace happens to be focused.
- [ ] If that workspace is no longer the active one when the call lands, the
      handoff is refused with a readable reason rather than opening elsewhere.
- [ ] `workspaceId` appears in **no** tool schema — the agent is never given
      the concept.

> `LayoutService.openPanel` opens into the **active** dock, and an agent's turn
> can outlive the user's attention. `profile-commands.ts` already guards the
> same race ("Bail if the workspace we resolved against is no longer in
> front"), after it opened a panel in the wrong workspace once in practice.
> §6's rule is that scope is fixed at session start and does not follow focus.

## R4 — The agent names an agent, never a panel

### Acceptance criteria

- [ ] The tool takes an optional agent hint (a catalog agent id such as
      `"codex"`), and Silo resolves it to one of the user's Chat profiles.
- [ ] An absent hint resolves to the user's default Chat profile.
- [ ] An unresolvable hint is refused with a tool error **listing the agent ids
      that are available**, so the next call can succeed.
- [ ] Nothing in the schema names a panel, a dock-panel kind, or an extension.

> §6's rule: "the agent names a target, never a viewer." An agent that has to
> know `agents-chat-panel` exists is coupled to the user's installed extension
> set. Listing what _is_ available on a miss is §6's list-first addressing
> applied to this tool.

## R5 — A handoff survives what any other Chat tab survives

### Acceptance criteria

- [ ] The opened tab is an ordinary Chat panel: same record, same restart
      behaviour, same profile switcher, same close path.
- [ ] Nothing new is persisted for it.

> The point of this shape is that there is no second lifecycle. If a handoff
> needs its own bookkeeping, the design is wrong.

## R6 — A failed handoff is reported to the model, not to nobody

### Acceptance criteria

- [ ] Refusals (no prompt text, unresolvable agent, wrong workspace, no Chat
      panel installed) come back as MCP tool results with `isError: true` and a
      sentence a model can act on.
- [ ] Nothing in the path can reject the frame as a transport error, which the
      agent would retry.
- [ ] Each outcome is logged to the Output panel's **Agents** channel.

## R7 — The endpoint learns which session is calling

### Acceptance criteria

- [ ] A tool can tell which Chat session invoked it, and in which workspace.
- [ ] A frame whose session has gone away is refused, not served against stale
      state.

> Phase 1 only needed to know _whether_ a connection was live, so its registry
> is a set of ids. A tool that acts on the caller's workspace needs more, and
> this is the one piece of phase-1 structure 2a changes.

## Out of scope

- **`spawn_thread`, and everything §1 and §3 describe for it** — the thread
  registry, `visibility`/`notify`, the depth cap and parent chain, the
  closing-a-parent lifecycle rule, the results-prompt delivery queue with
  batching and idle detection, and reversing the `prompt()`-supersedes rule at
  `acp-sessions-service.ts:1833`. **Phase 2b.**
- **Returning an addressable `tabId`.** §1's sketched `{ threadId, tabId }`
  return assumed a registry. There is no `threadId` without one, and a `tabId`
  is only useful once the agent can address tabs — which is phase 3's
  `silo_workspace_inspect`. `LayoutService.openPanel` returns nothing today and
  stays that way.
- **Prompting an _existing_ chat tab.** §6's `silo_workspace_message`, and it
  needs 2b's idle-gated queue: the recon measured that prompting a session
  mid-turn cancels the user's work on cursor and copilot.
- **Any change to `@silo-code/sdk`.** Still host-internal. The composer's
  pushed-`draft` path already exists and is reached through host services.
- **Consent.** §5 decided Silo asks none. This phase is designed so that
  decision costs nothing; 2b is where it has to be revisited.
