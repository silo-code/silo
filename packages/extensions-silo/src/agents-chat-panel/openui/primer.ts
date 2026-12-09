/**
 * The instructions that teach an agent to write OpenUI Lang for Silo's
 * component library (RFC 0067). Generated from the library itself —
 * `library.prompt()` prints the syntax rules, the grouped palette, and one
 * signature line per component — so adding a component to `library.tsx`
 * teaches the agent about it with no second list to keep in sync.
 *
 * Loaded lazily by the panel (this module pulls the OpenUI runtime in), and
 * sent once per session — see `primePromptText`.
 */

import type { Library } from "@openuidev/lang-core";
import { openUiLibrary } from "./library";

const PREAMBLE = `# Rich visuals (optional)

The chat UI you are talking to (Silo) can render a small set of visual components inline. When a chart, a table, a set of headline numbers, or a pass/fail checklist would communicate better than prose, you MAY include a fenced \`\`\`openui-lang block in your normal markdown reply. Most replies need no block at all — keep doing your work exactly as before, and only reach for one when a visual genuinely helps.`;

/**
 * The rules worth spending tokens on, in rough order of how often a first
 * attempt gets them wrong. The first three are about *not* reaching for a
 * block; the rest are about the shape of one that earns its place.
 */
const RULES = [
  "A block is for visuals only: never put code you are proposing, diffs, logs, stack traces, or file contents in one — those go in a normal fenced code block.",
  "Never restate the block in prose underneath it. Say the one thing the picture cannot: what you would do about it.",
  "Build the block out of what you actually measured. If a number is an estimate or a placeholder, say so in the Metric's hint or a Callout rather than presenting it as fact.",
  "Shape the block to the question. A comparison is a Table; a ranking is a BarChart; a trend is a LineChart; an audit is a StatusList; a set of facts is a KeyValue. Reaching for the same metrics-row-plus-table every time is the most common way these go wrong.",
  "Lead with a Heading and, when there are headline numbers, a horizontal Stack of three or four Metrics. Close with at most one Callout carrying your conclusion.",
  'Values are pre-formatted strings: write "$4.20M", "1.74 s", "86%" — not raw floats. Numeric table columns are right-aligned for you, so do not pad cells with spaces.',
  "Keep a block under about forty statements. If it needs more, it is two blocks or it is prose.",
  "Text inside a block is plain text — no markdown, no HTML, no emoji.",
  "A Form is usually the whole block: give it a `title` and skip the Heading, or give the block a Heading and leave the Form's title out. Never print the same sentence twice.",
  'A container\'s children are a list: write `Section("Images", [grid])`. A lone child without brackets is accepted, but the brackets are the habit to keep.',
];

/**
 * The same palette, reached a different way. The fence route needs the agent
 * primed before it writes a reply; the tool route lets it *ask* — so the
 * wording has to send it to `render_ui` rather than to a fenced block, and
 * can drop "optional, most replies need none" because the agent only reads
 * this once it has already decided it wants a visual.
 */
const TOOL_PREAMBLE = `# Rich visuals — the component palette

You asked how to draw a visual block in Silo. You are running inside Silo — a
block you render will display to the user — so build one out of the components
below and pass it to the \`render_ui\` tool as its \`source\`. Do not paste it
into your reply as a fenced block, do not fall back to ASCII art, a markdown
table, an HTML or image file, or a diagramming tool — a block drawn here
appears in the conversation immediately, with nothing for the user to open —
and do not call \`render_ui\` with anything but the syntax described here. You only need to read this once per session — after this, call
\`render_ui\` directly.`;

/** How the agent will deliver the block it writes. */
export type OpenUiPrimerTransport = "fence" | "tool";

export function openUiPrimer(
  library: Library = openUiLibrary,
  transport: OpenUiPrimerTransport = "fence",
): string {
  return library.prompt({
    inlineMode: true,
    preamble: transport === "tool" ? TOOL_PREAMBLE : PREAMBLE,
    additionalRules: RULES,
  });
}
