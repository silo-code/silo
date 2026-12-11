/**
 * Recognising a `render_ui` tool call in the transcript (RFC 0067 / RFC 0070).
 *
 * The agent draws a block by calling Silo's `render_ui` MCP tool. The panel
 * renders it from the call's **input**, not its result, and that choice is the
 * whole design:
 *
 * - The source arrives on the opening `tool_call` frame, so the block appears
 *   the moment the agent asks for it — the same feel as a streamed fence —
 *   rather than waiting on a round trip.
 * - It does not depend on the result coming back at all. Observed live
 *   (2026-12-09): a correct `render_ui` call sat at `status: "pending"` with
 *   `content: null` in the journal while the agent went on to say "the visual
 *   summary is above". Rendering from the result produced nothing; rendering
 *   from the input would have worked.
 * - The tool's result can then be a short acknowledgement, so the model does
 *   not read its own source back and pay for it twice.
 *
 * Pure, so the name-matching and extraction are unit-tested away from React.
 */

/**
 * Silo's MCP server name — the extension's own copy of a name agreed with the
 * host, which registers the server under the same literal
 * (`SILO_MCP_SERVER_NAME`, pinned there by its own test).
 *
 * It is a copy on purpose: `@silo-code/extensions-silo` depends on
 * `@silo-code/sdk` alone, so the host's constant is unreachable from here by
 * design, and reaching for it would be a boundary violation. Both sides pin
 * the literal instead.
 */
const SERVER = "silo";
const TOOL = "render_ui";

/**
 * Whether a tool call's title is Silo's `render_ui`.
 *
 * **Every vendor namespaces a tool differently**, and the separator is the
 * part that varies — observed live across the catalog: `mcp__silo__render_ui`
 * (claude), `mcp.silo.render_ui` (codex), `silo-render_ui` (copilot),
 * `silo_render_ui` (opencode), `silo: render_ui` (cursor). So this matches the
 * tool name at the end of the title, after any separator run, rather than
 * hunting for one spelling. (An earlier note claimed cursor titles every MCP
 * call `"MCP: tool"`; that was from a probe harness that read a different
 * field, and it is wrong.)
 *
 * **The namespace has to be Silo's.** A match is drawn into the transcript as
 * a Silo block and its tool row is suppressed, so accepting any namespace lets
 * a foreign MCP server that happens to expose a `render_ui` tool draw into
 * Chat — something Silo did not author, with the row that would explain it
 * hidden. So `silo` must appear as a **segment** of the prefix, not merely as
 * whatever happens to sit in front of a separator run.
 *
 * The two failure directions are not symmetric, and that is what sets the
 * bar: a *missing* match degrades safely — the block falls back to an ordinary,
 * legible tool row — while a *foreign* match does not. This is tuned to reject
 * foreign namespaces, not to match every conceivable vendor spelling.
 *
 * A bare, unnamespaced `render_ui` still matches: some vendors send the
 * unqualified name, and an unnamespaced title cannot be attributed to another
 * server anyway.
 *
 * **`render_ui_help` must not match**, which is why the name has to end the
 * title: a substring test would catch the help tool too and render its palette
 * as a block.
 */
export function isRenderUiCall(title: string | undefined): boolean {
  if (!title) return false;
  const t = title.trim();
  if (!t.endsWith(TOOL)) return false;
  const prefix = t.slice(0, -TOOL.length);
  // Bare name: nothing to attribute to another server.
  if (prefix === "") return true;
  // Otherwise the tool name must be separated from the namespace, and that
  // namespace must include Silo's server name as a whole segment.
  if (!/[^A-Za-z0-9]+$/.test(prefix)) return false;
  return prefix
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .includes(SERVER);
}

/** Whether the title names Silo's palette tool rather than the renderer. */
export function isRenderUiHelpCall(title: string | undefined): boolean {
  if (!title) return false;
  const t = title.trim();
  // The suffix has to be *there*, not merely stripped: trimming a suffix that
  // was never present leaves the renderer's own name and matches it.
  if (!t.endsWith("_help")) return false;
  return isRenderUiCall(t.slice(0, -"_help".length));
}

/**
 * The OpenUI Lang source the agent passed, or `undefined` when the call has
 * none yet.
 *
 * `rawInput` is `unknown` by the SDK's own typing — the protocol places no
 * schema on it — so this narrows defensively. An empty or whitespace-only
 * source is `undefined`: there is nothing to draw, and a blank block in the
 * transcript reads as a rendering bug rather than as a model mistake.
 */
export function renderUiSource(rawInput: unknown): string | undefined {
  if (typeof rawInput !== "object" || rawInput === null) return undefined;
  const outer = rawInput as { source?: unknown; args?: unknown };
  // **Vendors disagree about where the arguments go.** Most put them at the
  // top level; cursor wraps them — `{providerIdentifier, toolName, args}` —
  // so the source is a level down. Both were seen on the wire (2026-12-09).
  const nested =
    typeof outer.args === "object" && outer.args !== null
      ? (outer.args as { source?: unknown }).source
      : undefined;
  const source = typeof outer.source === "string" ? outer.source : nested;
  if (typeof source !== "string") return undefined;
  // Insurance against a fence habit carried in from another client — Silo's
  // own palette mentions a fence only to forbid one ("do not paste it into
  // your reply as a fenced block"), and claude sent bare, unfenced `source`
  // on both an initial draw and a follow-up change (2026-12-10). But a model
  // that wraps code by reflex would feed the renderer a code block instead of
  // a visual — silent and puzzling — so take the fence off here, where the
  // renderer's input is decided.
  const unfenced = source
    .trim()
    .replace(/^```[^\n]*\n?/, "")
    .replace(/\n?```$/, "");
  const trimmed = unfenced.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * The server name a `render_ui` title must be namespaced under — exported so a
 * test pins this extension's copy of the name the host registers.
 */
export const RENDER_UI_SERVER_NAME = SERVER;

/**
 * The one-line nudge that makes `render_ui` reachable on claude (RFC 0067).
 *
 * **Why this exists, measured 2026-12-09.** On claude, MCP tools arrive behind
 * `ToolSearch` — they are not in the default tool list, so the model must go
 * looking. With nothing prompting it to look, it never finds `render_ui`: a
 * controlled run gave the same model (Opus), the same prompt and the same tool
 * description to cursor, codex and claude; the first two rendered a block, and
 * claude drew ASCII art. Wording was not the lever, and a longer or sharper
 * description did not change it. Position did.
 *
 * It rides `_meta.systemPrompt.append` (ADR 0060), so it lands in the agent's
 * **system prompt** — not the user's turn. That matters beyond tidiness: the
 * old fence primer was prepended to the user's first message, where it was
 * recorded everywhere as something the user said, polluting anything that
 * ingests those transcripts. This is ~30 tokens in a channel built for
 * instructions.
 *
 * **It is a pointer, not a primer.** The ~4,000-token component palette stays
 * where it belongs — pulled on demand by `render_ui_help`, by an agent that
 * has already decided it wants a visual. All this has to do is make the agent
 * aware there is something to look for.
 *
 * The host sends this only to agents whose catalog entry sets
 * `acpLaunch.systemPromptAppend` — claude alone, probe-established — so it
 * reaches exactly the agent that needs it and no other. cursor, codex and
 * opencode already render from the tool description alone.
 */
export const RENDER_UI_SYSTEM_PROMPT_POINTER =
  "Silo can render charts, metrics, tables, status lists and forms inline in " +
  "this conversation. When the user asks for a visual, a summary, a chart or " +
  "a breakdown — or whenever a picture would communicate better than prose — " +
  "call the `render_ui_help` tool for the component palette, then `render_ui`. " +
  "Prefer it over ASCII art, a markdown table, or writing an HTML or image file.";
