/**
 * One standing line naming **Silo's own tool surface**, delivered in the
 * agent's system prompt.
 *
 * ## Why this exists at all
 *
 * Phase 1 of RFC 0070 proved an agent *can* call a Silo tool. It did not prove
 * an agent *will*, and on **claude** it does not: MCP tools arrive behind
 * `ToolSearch`, so they are not in the default tool list and the model has to
 * go looking. With nothing prompting it to look, it never finds them.
 *
 * Measured as a controlled comparison — same model, same prompt, same tool
 * description across cursor, codex and claude. The first two called the tool;
 * claude drew ASCII art instead, then, asked afterwards, listed Silo's tools
 * correctly and said it was the one it should have used. It could see the tool,
 * understood the description, agreed with the choice, and still did not make
 * it. **Rewriting the description did not fix it** (tried twice, longer and
 * shorter). Position did.
 *
 * ## Why it is one line about the surface, not one line per tool
 *
 * Every tool RFC 0070 adds inherits the discovery problem the moment it ships,
 * and the failure is **silent**: the tool lists, describes and calls correctly,
 * so nothing looks broken — it is simply never called. If each tool brought its
 * own sentence, this becomes four paragraphs and three call sites that each
 * mention themselves. So it is one short standing line, extended per tool, and
 * adding a tool means adding a clause here in the same change.
 *
 * ## What it is not
 *
 * **A pointer, not a primer.** The ~4,000-token component palette stays pulled
 * on demand by `render_ui_help`, by an agent that has already decided it wants
 * a visual. All this has to do is make the agent aware there is something to
 * look for, in ~40 tokens.
 *
 * It rides `_meta.systemPrompt.append` (ADR 0060), so it lands in the
 * **system prompt** rather than the user's turn — an earlier version was
 * prepended to the user's first message, where every transcript recorded it as
 * something the user said.
 *
 * ## Scope, and the honest limit
 *
 * The host delivers this only to agents whose catalog entry records
 * `acpLaunch.systemPromptAppend` — **claude alone**, probe-established. cursor,
 * codex and opencode already call Silo tools from the tool description and need
 * nothing; copilot and pi are untested. So this is not a general "advertise the
 * tools" mechanism, it is a per-agent correction for one agent's tool-discovery
 * model, and it should stay that shape until another agent is measured to need
 * one.
 */
export const SILO_TOOLS_SYSTEM_PROMPT_POINTER =
  "You are running inside Silo, which gives you tools of its own. " +
  "Silo can render charts, metrics, tables, status lists and forms inline in " +
  "this conversation: when the user asks for a visual, a summary, a chart or " +
  "a breakdown — or whenever a picture would communicate better than prose — " +
  "call the `render_ui_help` tool for the component palette, then `render_ui`. " +
  "Prefer it over ASCII art, a markdown table, or writing an HTML or image " +
  "file. " +
  "Silo can also hand work to a fresh chat tab: when the user asks to hand " +
  "off, delegate, pass this to another agent, or start a separate " +
  "conversation, call `silo_handoff` with the prompt for it. It opens a tab " +
  "with that text ready to send and the user sends it, so do not wait for a " +
  "result.";
