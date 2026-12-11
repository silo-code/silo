---
status: accepted
date: 2026-12-04
---

# 0060. Durable instructions go to the agent's system prompt, never to the user's turn

## Context

Silo sometimes needs to teach an agent something that holds for a whole
session rather than for one question. Rich UI blocks (RFC 0067) are the first
case: a component library the agent can only use if it has been shown the
vocabulary.

The Agent Client Protocol gives a client one obvious place to put text — the
`prompt` array of `session/prompt`. That is what shipped first: the
instructions were prepended to the user's first message, separated by a rule.
Silo's own transcript hid them, showing only what the user typed.

Hiding them in Silo's UI did not make them stop being the user's words
anywhere else. The agent writes its own session file: Claude Code stores one
per session under its config directory, and that file is what external
tooling reads. A real session was measured carrying a 12,763-character user
message, of which 12,560 was the instructions and 203 was the question. A
memory pipeline ingesting it attributes five pages of component documentation
to the user. Worse, the guard against re-sending keyed on the live session
handle, and a reconnect builds a new handle over the same agent context, so
one session accumulated four copies.

The failure is not the size. It is the **channel**: a durable instruction was
put in a turn-shaped slot, and turns are the permanent, attributed, replayed
record of what a person said.

## Decision

**Durable, session-scoped instructions from Silo go to the agent's system
prompt. They are never written into a prompt turn as if the user said them.**

The mechanism is `AgentSessionConnectOptions.systemPromptAppend`, delivered on
`session/new` as `_meta.systemPrompt.append`, with three constraints:

1. **Gated by the catalog, never sent hopefully.** `AgentAcpLaunch.systemPromptAppend`
   marks an agent as honouring the channel, and only a live probe sets it. An
   agent that does not understand the key ignores it in silence, so an
   ungated send is indistinguishable from a working one.
2. **Reported back, so a caller can decide.** `AgentSessionHandle.systemPromptApplied`
   says whether the text was actually delivered. A consumer must read it and
   decide what a `false` means for the thing it was trying to teach — the
   channel is silent on failure, so an unread flag is an assumption.
3. **Fresh sessions only.** A resumed context already carries whatever its
   first connection established. Re-applying is the duplication bug again.

This is a **vendor extension**, and it inherits ADR 0057's discipline
unchanged: `_meta` is the protocol's declared passthrough, the shape is
established by probing the pinned adapter version rather than by reading
docs, and the pin owns the flag — a version bump re-probes rather than
carrying the capability forward.

## Consequences

- An instruction Silo gives an agent no longer pollutes the user's transcript,
  on any surface that reads the agent's own session store.
- Capability now varies by agent. Claude Code gets the clean channel; every
  other agent gets nothing through it. That asymmetry is visible in the
  catalog rather than hidden in a branch, and what it costs depends entirely
  on whether the consumer has another way to reach the agent.
- The portable answer is still an MCP tool, whose definition is also not
  conversation content and works for any agent that speaks MCP. This decision
  does not close that door; it removes the worst of the cost now.
- A new consumer wanting this channel must answer the same two questions:
  which agents honour it, and what happens on the ones that do not.

## Amendment — 2026-12-10: there is no conversational fallback

The channel decision above stands unchanged. Its consequences were overtaken
within the same branch.

Decision item 2 originally justified `systemPromptApplied` as the hook for a
**conversational fallback**: an agent that cannot be told through its system
prompt would be told through the transcript instead, paying the pollution cost
this ADR set out to avoid. That path is gone — the primer and its setting were
deleted once the rich-block palette moved onto a **tool** (`render_ui_help`,
RFC 0067 / RFC 0070). An agent that cannot be told through its system prompt
now reaches the same tools through the tool description alone.

So Silo's own answer to a `false` is: **nothing**. The system-prompt pointer is
an **optimization, not a requirement** — it nudges the one agent that honours
the channel, and every other agent pays nothing rather than paying a transcript
cost. That is a better outcome than the fallback this ADR anticipated, not a
regression from it.

`systemPromptApplied` stays on the public surface. A `_meta` write that is
silently ignored with no readback is a worse contract than one that reports
what happened, and a consumer whose instruction has no tool-shaped equivalent
still needs the flag to know it was not taught. What changed is only the advice
attached to it: **check the flag and decide**, not "keep a fallback".
