import type { AgentCommand } from "@silo-code/sdk";

/**
 * `/handoff` — the composer's first **prompt macro** (RFC 0070 phase 2a).
 *
 * ## Why this is not a reserved command
 *
 * `/clear` and `/resume` are *reserved commands* (`command-palette.ts`): the
 * composer answers them itself and the agent never sees them. That works
 * because Silo knows what they mean. It does **not** know what to hand off —
 * the payload of a handoff is a summary of the work in hand, and only the
 * model can write one. A Silo-executed `/handoff` could open a tab, but an
 * empty one, which is what the New Chat action already does.
 *
 * So this is a third category. The macro **expands into the user's turn**: the
 * typed line is replaced by an instruction to summarize the work and call the
 * `silo_handoff` tool, and that goes to the agent like any other prompt. The
 * tool then does what it always does — seeds a tab the user sends.
 *
 * ACP offers no way to *force* a tool call (`session/prompt` carries content
 * blocks and nothing else), so "forces the agent into a handoff" is as strong
 * as an instruction in the user's own turn. That is considerably stronger than
 * the standing system-prompt pointer, which is already enough to carry claude
 * past its tool-discovery problem — but it is a push, not a guarantee.
 *
 * ## Why the expansion keeps the typed line at the top
 *
 * The expanded text is what the transcript records, and the host journals it
 * at send time, so it survives a replay (`session/resume`, a `journal-only`
 * restore, a reconnect) with no help from the panel. Leading it with the line
 * the user actually typed therefore does three jobs at once:
 *
 * - the bubble can show `/handoff …` and fold the rest ({@link
 *   macroSummaryLine}) with no extra transcript field to carry — and still
 *   does so after a replay, when panel-only state would be long gone;
 * - a reader scrolling back sees what was typed, not a paragraph of
 *   instructions attributed to them (the mistake ADR 0060 exists to correct);
 * - the model gets the user's own words first, which is where it would look
 *   for them anyway.
 *
 * ## Why that line cannot *start* with the slash
 *
 * **A sent prompt whose first character is `/` is parsed by the agent as a
 * slash command.** Measured, not assumed: the first version of this macro led
 * with the bare typed line, and claude's adapter answered `/handoff say my
 * name` with "Unknown command: /handoff" and ended the turn in 0s. The
 * instruction underneath was never read — the adapter dispatches on the first
 * token and never passes the rest to the model.
 *
 * So the line is prefixed with {@link MACRO_SENT_PREFIX}, which is enough to
 * take it out of command position while keeping it first. The prefix is
 * stripped for display and for ↑ recall, so the fold still reads as what the
 * user typed; it is visible only in the expanded bubble, which is the one
 * place it belongs — that view exists to show what was actually sent.
 *
 * This constraint binds **every** prompt macro, not just this one: a macro's
 * expansion can never begin with `/`.
 */

/** The macro's command name, as typed and as listed in the `/` palette. */
export const HANDOFF_MACRO_NAME = "handoff";

/**
 * What a macro expansion's first line is prefixed with, so the line does not
 * sit in **command position** — see the "Why that line cannot start with the
 * slash" section above, and the measured failure that put it there.
 *
 * Stripped by {@link macroSummaryLine}, so it is never what the user reads in
 * a folded bubble or recalls with ↑. Worded as a sentence rather than a
 * sigil (`>`, `::`) because the one place it *is* read — the expanded bubble
 * — is a human asking "what did Silo actually send?", and a sigil answers
 * that worse than four plain words do.
 */
export const MACRO_SENT_PREFIX = "Silo prompt macro: ";

/**
 * The typed line, and the extra instructions trailing it — `undefined` when
 * the draft is not a `/handoff` at all.
 *
 * Unlike a reserved command, an argument is **expected** rather than passed
 * through: `/handoff focus on the failing tests` is the point of the feature,
 * so anything after the name is captured instead of making the draft fall
 * through to the agent verbatim.
 */
export function parseHandoffMacro(
  draft: string,
): { readonly typed: string; readonly extras: string } | undefined {
  const match = /^\/handoff(?:\s+([\s\S]*))?$/i.exec(draft.trim());
  if (!match) return undefined;
  const extras = (match[1] ?? "").trim();
  return { typed: extras ? `/handoff ${extras}` : "/handoff", extras };
}

/**
 * The sentences the **model** reads. Exported because, exactly as with
 * `handoffText` on the host side, they are the macro's real interface: this
 * text is the only thing standing between a typed `/handoff` and an agent that
 * answers it with prose instead of a tool call.
 *
 * Written for an agent with no memory of the conversation on the other end,
 * because that is what a fresh tab is — "as discussed above" is the single
 * most common way a handoff prompt arrives useless.
 */
export const handoffMacroText = {
  instruction:
    "Hand this work off to a new Silo chat tab. Write a prompt that lets a " +
    "fresh agent pick up exactly where we are: what we are doing and why, " +
    "what is already done, what is left, and the files, commands and " +
    "decisions that matter. Write it for an agent with no memory of this " +
    "conversation — self-contained and specific, with no reference back to " +
    'anything "above" or "earlier". Then call the `silo_handoff` tool with ' +
    "that text as `prompt`. If I named a particular agent, pass it as " +
    "`agent`. Do not start the work yourself, and do not wait for a result: " +
    "the tool opens a tab with the text ready to send, and I send it.",
  /** Points the model at the user's own words rather than repeating them as
   *  if Silo had authored them. */
  extras: (extras: string): string =>
    `Follow my own instructions on the first line of this message — ` +
    `"${extras}" — in deciding what to carry over and who to hand it to.`,
} as const;

/**
 * The turn to send for a `/handoff` draft: the typed line, then the
 * instruction, then a pointer at the typed line when it carried extras.
 *
 * `undefined` for a draft that is not a `/handoff`, so the composer can treat
 * "this is a macro" and "this is what it expands to" as one question.
 */
export function expandHandoffMacro(draft: string): string | undefined {
  const parsed = parseHandoffMacro(draft);
  if (!parsed) return undefined;
  const parts = [
    `${MACRO_SENT_PREFIX}${parsed.typed}`,
    handoffMacroText.instruction,
  ];
  if (parsed.extras) parts.push(handoffMacroText.extras(parsed.extras));
  return parts.join("\n\n");
}

/**
 * The line a transcript bubble shows in place of a macro expansion, with the
 * rest folded behind **Show more** — or `undefined` for an ordinary prompt,
 * which collapses by height as it always has (`prompt-collapse.ts`).
 *
 * Derived from the text itself rather than from a flag on the entry, which is
 * what lets it survive a journal replay. Deliberately narrow: the first line
 * has to be a macro *and* there has to be more after it, so a user who simply
 * typed `/handoff` to an agent that owns the name sees their one line
 * un-folded.
 */
export function macroSummaryLine(text: string): string | undefined {
  const newline = text.indexOf("\n");
  if (newline < 0) return undefined;
  const first = text.slice(0, newline).trim();
  if (!first.startsWith(MACRO_SENT_PREFIX)) return undefined;
  const typed = first.slice(MACRO_SENT_PREFIX.length).trim();
  if (!parseHandoffMacro(typed)) return undefined;
  return text.slice(newline).trim() ? typed : undefined;
}

/**
 * The macro's `/` palette entry.
 *
 * `input.hint` is what drives the composer's placeholder once the row is
 * picked, which is the only hint a user gets that the argument is free-form
 * prose rather than an agent name. It is prose on purpose: the model maps
 * "to codex" onto `silo_handoff`'s `agent` parameter itself, so there is no
 * reason to make the user learn a second syntax for it.
 */
export const HANDOFF_MACRO_COMMAND: AgentCommand = {
  name: HANDOFF_MACRO_NAME,
  description: "Summarize this work and hand it to a new chat tab",
  input: { hint: "optional: what to focus on, or which agent" },
};

/**
 * The agent's commands with the `/handoff` macro in place of the agent's own,
 * or appended when it advertises none.
 *
 * **This shadows the name, on a narrower justification than `/clear`'s.** The
 * `clear` reservation is a superset replacing a subset — Silo's reset does
 * everything an agent's own does and more. This one is not: it is the claim
 * that inside a Silo composer, `/handoff` means *Silo's* handoff, because
 * `silo_handoff` — the tool that can actually seed a tab — is Silo's and no
 * agent has an equivalent. No agent in the catalog is known to advertise the
 * name; if one appears doing something materially different under it, the
 * right answer is to rename this, not to stack both.
 */
export function withHandoffMacro(
  commands: readonly AgentCommand[],
): readonly AgentCommand[] {
  let saw = false;
  const out = commands.map((c) => {
    if (c.name.toLowerCase() !== HANDOFF_MACRO_NAME) return c;
    saw = true;
    return HANDOFF_MACRO_COMMAND;
  });
  return saw ? out : [...out, HANDOFF_MACRO_COMMAND];
}
