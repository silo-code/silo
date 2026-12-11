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

## R3 — The tab lands in the caller's workspace, whether or not the user is in it

**Revised during implementation.** This first read "…or not at all", and the
handoff was refused when the user had moved on. That was the conservative
reading of a constraint that turned out not to bind: a tab can be **recorded**
against a named workspace and floated in when that workspace's dock next mounts
(RFC 0041) — the route a background agent launch already uses for a terminal. So
the refusal became a background create, and a failure mode became a feature.

### Acceptance criteria

- [x] The tab lands in the workspace that owns the **calling** Chat session,
      never whichever workspace happens to be focused.
- [x] When that workspace **is** active, the tab opens in front of the user.
- [x] When it is **not**, the tab is recorded there and appears when the user
      next opens that workspace. Nothing opens in the workspace they moved to.
- [x] The result text says which of the two happened, and names the workspace
      when the user cannot see the tab — reporting "opened a tab" for a tab
      nobody can see is telling the model something false.
- [x] `workspaceId` appears in **no** tool schema — the agent is never given
      the concept.
- [x] No modal is ever raised. Resolving a run folder through
      `startAgentProfile` prompts the user when a workspace has more than one
      folder; for a tab nobody asked for, that picker would appear over
      whatever they are doing, possibly about a workspace they are not in. The
      workspace's primary folder is taken directly instead — which also makes
      the whole tool synchronous and removes the mid-`await` race the first
      version needed two workspace checks to cover.

## R4 — The agent names an agent, never a panel

### Acceptance criteria

- [x] The tool takes an optional agent hint (a catalog agent id such as
      `"codex"`), and Silo resolves it to one of the user's Chat profiles.
- [x] An absent hint resolves to **the caller's own profile**, falling back to
      the user's default only if the caller's is gone. **Revised during
      implementation:** this first read "the user's default Chat profile", and
      a live run exposed why that is wrong — a tab on a personal Claude profile
      handed off to the work one, because that was the global default. Crossing
      accounts is not something the user asked for, and "continue this in a
      separate conversation" wants the profile already in use.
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
