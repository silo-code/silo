---
status: implemented
created: 2026-12-03
---

# 0067. Rich UI blocks in the Chat transcript (generative UI)

## Summary

Let an agent answer with a visual — a chart, a table, a row of metrics — that
the Chat panel renders inline from Silo's own components, with an option to
open it in its own center-dock tab. The agent writes **OpenUI Lang** and passes
it to the **`render_ui` Agent Tool**; the panel renders that source through
OpenUI's renderer against a small component library Silo defines, drawing from
the tool call's _input_ as it streams rather than waiting for a result.
`render_ui_help` returns the component palette to an agent that asks, so the
vocabulary is pulled once by an agent that has decided to draw rather than
pushed into every session. A fenced `openui-lang` block still renders, as a
fallback for an agent that writes one anyway.

**What moved on the boundary.** The rendering, the component library and the
language are entirely inside `silo.agents-chat-panel`, which reaches the app
only through `ctx.layout.openPanel` and the SDK kit. The _channel_ is not: the
two tools are registered in the Host and served over RFC 0070's agent MCP
endpoint, and the panel asks for a system-prompt pointer through the public
`AgentSessionConnectOptions.systemPromptAppend` (ADR 0060).

This RFC records the design, the proof of concept that preceded it, and the
findings from both.

## Motivation

A coding agent's answer is text. For "how is this repo doing", "compare these
three options", or "what did the benchmark show", prose and a GFM table are
the ceiling, and a transcript is the one place in Silo where the agent's
answer _is_ the product. A visual that the agent composes — not a screenshot,
not raw HTML — would let an agent explain with structure, and let a button in
that visual ask the agent the obvious follow-up.

The constraint that shapes everything: **Silo does not control the model**.
The agent is an external ACP process (`claude-agent-acp`, Codex, …). Silo has
no system prompt, no tool-call interception, and receives the reply as a
stream of markdown text chunks (`agent_message_chunk`). Any generative-UI
scheme has to work from that.

## Design (as built in the POC)

**Format: OpenUI Lang, not HTML.** OpenUI ([openui.com](https://www.openui.com),
MIT, `@openuidev/*`) is a compact, line-oriented language a model writes to
instantiate components from a developer-defined library:

```text
root = Stack([h, kpis])
h = Heading("Repo health")
kpis = Stack([a, b], "horizontal")
a = Metric("Stars", "1,204", "+38", "positive")
b = Metric("Open issues", "17")
```

The renderer can only instantiate components the library defines, so a block
is React we wrote, styled with `--silo-*` design tokens, and an agent cannot
inject markup, scripts, or styles. That is the same trust posture the
transcript already takes (no `rehype-raw`), and it is why this beats an
HTML-in-iframe approach (MCP Apps / `ui://`) for an _inline_ transcript
element. Parsing and rendering run fully client-side; OpenUI's hosted gateway
("Autofix") is optional and unused.

**Transport: a tagged fence.** The agent writes ` ```openui-lang ` in
its markdown. `TranscriptMarkdown`'s code-block renderer hands a fence with
that tag (or ` ```openui `) to `OpenUiBlock` instead of a `<pre>`. The
renderer re-parses on each streamed chunk and shows the structure it has so
far, so a block appears progressively like the rest of the reply. A fence that
never closes is still a code block in CommonMark, so streaming needs no
special casing.

**Teaching the agent: a once-per-session primer.** The component library
generates its own instructions (`library.prompt({ inlineMode: true })` — the
syntax rules, the grouped palette, and one signature line per component, ~3,700 tokens). When the
Chat setting **Rich UI blocks** is on, the first prompt of a session carries
that primer as a preamble to the user's text, on the wire only; the transcript
shows what the user typed. A reconnect or `/clear` is a new session handle and
primes again. The primer's preamble replaces OpenUI's default ("your ENTIRE
response must be openui-lang") with "optional; most replies need no block".

**Component library — the whole of the visual design.** OpenUI contributes a
parser and a prompt generator and no visual design at all; every pixel a block
draws comes from `library.tsx`. The first cut was eight plain components, and
every block it produced looked the same. The library is therefore where the
investment goes, grouped so the generated prompt reads as a palette with
guidance rather than a flat list:

| Group               | Components                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Structure           | `Stack`, `Section`, `Heading`, `Text`, `Divider`                                                                               |
| Numbers             | `Metric` (with sparkline), `KeyValue`, `Progress`                                                                              |
| Data                | `Table`, `StatusList`, `Timeline`, `Comparison`                                                                                |
| Cards               | `Card`, `CardGrid`                                                                                                             |
| Charts              | `BarChart`, `StackedBar`, `LineChart`                                                                                          |
| Emphasis and action | `Callout`, `Pill`, `Code`, `Button`                                                                                            |
| Asking the user     | `Form`, `TextField`, `ChoiceField`, `MultiChoiceField`, `SelectField`, `ToggleField`, `NumberField`, `DateField`, `RangeField` |

**Images, and the line drawn around them.** A `Card` may show a picture, which
is most of what makes OpenUI's own demos read as rich. `image-source.ts` is the
only place a block reaches outside its own markup for content, and the rules
are narrow: the path resolves against the session's working directory and must
stay inside it (a `../` escape is refused, not clamped); the type must be a
known image; the file is capped at 2 MB and inlined as a `data:` URI. **Any URL
is refused outright, scheme and all.** Rendering a remote image would make
every block a beacon — the agent picks the host, and merely displaying the
image tells that host who is reading, when, and from where. A screenshot or an
OG image already in the repository is useful; an arbitrary outbound request is
a capability nobody asked for. A refused or missing image renders as a card
with no picture rather than an error.

**Asking the user: the input half.** Everything above only shows things. A
`Form` plus eight field components (`TextField`, `ChoiceField`,
`MultiChoiceField`, `SelectField`, `ToggleField`, `NumberField`, `DateField`,
`RangeField`) let a block collect an answer, which is what makes it an
interactive panel rather than a report. `MultiChoiceField` is the one that
earns its keep: "which of these twelve files should I change" is far better
answered by ticking boxes than by retyping names.

The text and select fields wrap the SDK kit (`Input`, `Select`, `Textarea`)
and the toggle wraps its `Switch`. The rest are hand-rolled, and the first
cut shows why: it used the kit's `CheckboxRow` and `RadioCard`, which are
settings-page controls — one full-width row per option — and a form built
from them spread six short choices across the panel with dead space between.
A form wants controls that hug their own content. Expect the same tension
with any kit control that was designed for a settings page.

**Form design: one height, two columns, real inputs.** The form's visual
system is four rules, written at the top of the form section of
`openui.css`. Every boxed control — text input, select, date trigger,
stepper, toggle row — is one field height (`--acp-field-h`), and the chips
and choice cards share it, so a row of mixed fields sits on one baseline;
mixed heights were most of what made the first cut look plain. The label is a
notch smaller and a weight heavier than the control it names, with a fixed
gap, and the hint is smaller again and dimmer — the same three ranks the
metric cards use. Compact fields lay out two across (the card grid's
`max()` trick caps it at two) and a wide one — chips, cards, the slider, a
multi-line text — takes its own row. Gaps are `em`-relative so the whole
form breathes with `uiFontSize`. The stepper is a real number input with
the native spinner hidden and − / + drawn at a size a pointer can hit; the
toggle is a boxed row with the state spelled out ("Yes" / "No") beside the
switch, because a bare switch next to a label reads as a settings row and in
a two-column form a settings row is the one thing that does not look like a
field. Every control is a real one, visually restyled rather than replaced:
the chip and the card hide a real checkbox or radio, so roles, labels, the
shared focus ring and keyboard behaviour survive. The one place the ring is
re-homed rather than inherited is onto the chip, the card, and the slider
thumb — the inputs underneath are a pixel or an invisible strip, and the
kit's own `Switch` sets the precedent.

The whole block also sits one point above the theme's base size. The
transcript's prose is two above it, and a block at the bare base read as a
notch smaller than the paragraph around it; two made tables and KPI rows
look oversized.

**`DateField` is a calendar, not a text input.** It round-trips a plain
`YYYY-MM-DD` through form state like every other field. The calendar is a
native `popover`: it renders in the top layer, so the transcript's scroll box
cannot clip it and no z-index has to win against the next message, and light
dismiss is the browser's. The trigger is the popover's _invoker_
(`popoverTarget`) — the first version toggled `open` in an `onClick`, and
clicking the trigger while open light-dismissed and then re-opened it in the
same tick. Position is computed from the trigger's rectangle
(`popover-position.ts`: below, flipped above when the bottom would leave the
viewport, nudged left at the right edge) because the top layer has no
notion of "under that button". Every day is a `<button role="gridcell">`
with roving `tabIndex`; arrows, Home/End and PageUp/Down move the focused
day and Enter picks it. The arithmetic is in `date-field.ts` and runs in
UTC on `Date.UTC(...)`, so a day never shifts across a time-zone boundary.
The webview's own `<input type="date">` was rejected because it draws the
platform's control, which neither themes nor sizes like the rest of the form.

**`RangeField` is a band, with two handles.** A single handle answers "at
most" when the question is usually "between" — a budget, a size window, a
latency the user will accept. It is two real `<input type="range">` stacked
over one drawn track; the native inputs keep the slider role, arrow-key
stepping and the value text a screen reader announces. Both ignore the
pointer except at their thumb, so the upper one does not swallow drags meant
for the lower, and when the handles meet in the upper half the low one is
raised, since it is the one that can still move. The track is inset by half
a thumb on each side so its percentages line up with where a native thumb
actually centres. Form state holds `[low, high]` as numbers; the answer the
agent reads is "$1,000 – $2,500" through a per-field formatter
(`FormField.format`), the one addition to `form-answers.ts`, because the
generic formatter would have written "1000, 2500". The arithmetic — bounds
repair, step snapping without float noise, no-crossing handle moves — is in
`range-field.ts`.

Values live in OpenUI's own form store, keyed by the enclosing form's name —
the same store `triggerAction` reads when it hands `formState` to `onAction`.
Labels, which that store does not carry, live in the form's own registry, so
the message reads back under the questions the user actually saw.

**A submit sends immediately rather than staging text in the composer.** The
user has already pressed a button that said what it would do, and routing
eight answers through a composer they must re-read turns a decision into a
chore. The precedent is Silo's own agent questions (RFC 0062), which answer
back directly. The transcript still shows the exact text that was sent —
`formName` on the action is the discriminator, so a plain `Button` keeps the
old staging behaviour and only a form bypasses it. Both paths run through one
`deliverPrompt`, extracted from the composer's `send` so priming and
turn-settling have a single implementation.

**Seeing the library without spending a turn.** The command **Rich UI Blocks:
Open Demo** opens a tab rendering `demo-source.ts`, a sample block that uses
every component. It is OpenUI Lang, not React, so it exercises the same parser
and renderer an agent's reply does. It separates the two questions that kept
getting conflated while this was being built: whether the components look
right, and whether the model chose well among them.

`Button` takes an OpenUI action; `@ToAssistant("…")` puts the message in the
composer (not sent — the user sees and edits what a button is about to say).
Two pure helpers carry the typographic work the agent should not have to think
about: `table-align.ts` right-aligns numeric table columns read off the cells,
and `chart-geometry.ts` is the `LineChart`'s SVG arithmetic (hand-rolled rather
than a `d3-scale`/`d3-shape` dependency for one chart).

The visual system is three rules, in `openui.css`: layering rather than slabs
(the block frames, the cards inside it fill), one `em`-relative type scale with
small wide-tracked labels against large tight values, and tabular figures
everywhere a digit appears.

**Series color does not come from the theme, and that is a measured decision.**
Silo's theming contract has no data-visualization ramp, and its chrome tokens
are quantifiably wrong for charts. Run against the `dataviz` skill's validator,
Core Dark's own semantic tokens fail three of the five checks as a categorical
palette:

| Check               | Result for `accent, accent-2, ok, warn, err, info`        |
| ------------------- | --------------------------------------------------------- |
| Chroma floor        | FAIL — `--silo-color-accent` is `#a0a0a0`, OKLCH chroma 0 |
| CVD separation      | FAIL — `ok` vs `warn` ΔE 0.8 under deuteranopia           |
| Normal-vision floor | FAIL — that same pair is ΔE 11.7 unsimulated              |

So every bar in the first cut was literally gray, and any two-series chart
would have been unreadable. `chart-palette.ts` ships a documented eight-slot
palette instead — the skill's default, re-validated against Silo's own
surfaces (`#ffffff` and `#0f1115`), passing in both modes — exposed as
`--acp-series-*` custom properties and picked per mode from
`ctx.theme.resolve()`. Chart **chrome** stays on `--silo-*` tokens, so a block
still sits in the user's theme. This is the same split VS Code makes with its
`charts.*` theme colors.

Charts follow the skill's mark specs: a ranking bar is one hue (length already
encodes the value, so color is not spent re-encoding it) growing from the
surface with no meter track, 4px rounded at the data end and square at the
baseline; a stacked bar separates segments with a 2px surface gap rather than a
stroke; every series carries a legend, and every value is directly labeled,
which is the relief the light palette's sub-3:1 slots require.

**Verification is visual, because the bugs were.** For interactive
components, static rendering is not enough: the form's fields all _looked_
pre-filled while storing nothing, so a user who accepted every default and
pressed submit sent an empty answer for each one. That only showed up by
bundling the real `OpenUiBlock` with esbuild, driving it in a browser, and
reading back what the submit produced. `useSetDefaultValue` is the fix — it
writes a declared default into the store once streaming settles, and never
over an answer already given. The same rule now covers every field: a
select with no pre-selection stores its first option, a toggle stores `false`,
a stepper stores its minimum, a slider stores the whole span — whatever the
screen shows is what the store holds. The harness's first check is still
"load, press submit, read the message", and it must list every field.

**The interactive harness, as a recipe.** It lives outside the repo (the
scratchpad is fine) and takes a few minutes to rebuild:

1. An entry that renders `OpenUiBlock` with `DEMO_SOURCE` inside
   `OpenUiHostContext`, with `submitForm` pushing to `window.__submitted`.
2. Bundled with the root `esbuild` through its JS API, using `stdin` with
   `resolveDir` set to the `openui/` directory — imports resolve as if the
   entry lived there, and nothing is written into the repo. Options:
   `define: { "process.env.NODE_ENV": '"production"' }`,
   `loader: { ".css": "empty" }`, `jsx: "automatic"`, `format: "iife"`.
3. One HTML page inlining the host's `theme.css`, `components.css` and
   `openui.css`, with the preview presets' text-color overrides on `body`
   (the bare `:root` values are a dim baseline), and `data-theme` plus a
   wrapper width taken from the query string.
4. Served with `python3 -m http.server`; driven by the `playwright` already
   in the pnpm store, launched with `executablePath` pointing at the
   installed headless shell when the store's version and the cached browser
   disagree. The Playwright MCP server's browser may be held by another
   session, so a script is the reliable path.

What the second pass learned, each of which would cost the next person an
hour:

- A visually hidden input cannot be `.check()`ed — the label intercepts the
  pointer, exactly as designed. Click the label, as a pointer would.
- A full-page screenshot resizes the viewport, which fires `resize`, which
  closes the calendar (it closes itself when the page scrolls or resizes so a
  top-layer popover never floats away from its trigger). Screenshot the
  viewport for anything in a popover.
- Every `DateField` keeps its calendar in the DOM, hidden by the UA until
  shown. Scope locators to `.acp-openui__cal:popover-open`.
- The host's global `button {}` rule paints every button — fill, padding,
  border, hover. A button inside a field (a stepper arrow, a calendar day)
  has to undo all of it or it renders as a pill inside a box.
- `useSetDefaultValue` keys its effect on the default's identity. An array or
  object default must be memoized on its contents, or the parser's fresh
  array each render re-runs the effect (harmless once stored, but noisy).

**Static rendering catches the layout bugs.** `preview-harness.test.tsx`
renders the library to a standalone page in both themes. Three defects that
every unit test passed through — a stacked bar collapsed to 30px by the SDK
`Tooltip`'s inline host span, a button row stacked and centered because only
`display` was overridden on a column flex container, and chart labels set in a
token a theme is free to take down to `#3c3c3c` — were each obvious in the
first screenshot.

**Open in tab:** the block's gutter has "Open in tab", which calls
`ctx.layout.openPanel("agents-chat-panel.openui", { source })` — a new dock
panel kind registered by the same extension, rendering the same library.
`source` rides in the dock params, so the tab survives workspace close/reopen.

**Bundle:** the OpenUI runtime (~800 KB unpacked, plus `zod`) is behind a lazy
import; it loads the first time a block renders or the primer is sent.
`createLibrary` is imported from `@openuidev/lang-core`, not `react-lang`,
because the latter's wrapper reads `process.env["NODE_ENV"]` in bracket form,
which the bundler cannot replace and the webview cannot evaluate. OpenUI's
install-time telemetry is a blocked build script; its runtime telemetry is
opt-in and off.

## Alternatives considered

- **MCP Apps (SEP-1865, `ui://` resources in a sandboxed iframe).** The
  emerging cross-host standard for _tool-owned_ UI, supported by Claude
  Desktop, VS Code Copilot, Goose. Wrong shape here: it requires Silo to be the
  MCP host for the agent's tools, and the agent's MCP client (Claude Code)
  does not render apps. Also arbitrary HTML, which the transcript deliberately
  refuses. Worth revisiting for a _tool result_ surface, not for the agent's
  prose.
- **A Silo-provided MCP tool (`render_ui`) passed via ACP `mcpServers`.** The
  structurally cleanest "agent emits UI" path: the tool description teaches
  the agent, no prompt injection, the block arrives as a `tool_call` with
  `rawInput`. Deferred: it needs a process Silo owns (stdio or HTTP MCP
  server) — real plumbing for a POC. If the fence approach proves the value,
  this is the production transport to design.
- **A2UI (Google, 1.0 Nov 2026).** JSON UI description rendered from trusted
  components — same trust posture as OpenUI, more verbose for the model, and
  `@openuidev/a2ui` exists for interop. OpenUI's inline mode (text + fenced
  code) matches a chat transcript better. Revisit if A2UI becomes what agents
  emit natively.
- **Mermaid / SVG fences.** Already-understood by every agent, no primer
  needed — but diagrams only, and no actions. Could ship alongside; not a
  substitute for metrics/tables/buttons.
- **Raw HTML in a sandboxed iframe.** Maximum flexibility, zero trust, breaks
  theming, and the transcript's no-raw-HTML stance exists for a reason.
- **OpenUI's own `@openuidev/react-ui` library** (what their marketing demos
  render). Rejected on two counts: it carries its own design system, so a block
  would ignore the user's Silo theme entirely and look foreign next to the
  transcript; and it pulls roughly thirty dependencies (Radix primitives, d3,
  TanStack Table, lucide, date-fns, KaTeX, a syntax highlighter) into the Chat
  panel's bundle. Their Material UI and shadcn/ui variants have the same
  problem. Silo's own kit plus purpose-built components is the right trade.

## The primer is in the wrong channel

The primer is prepended to the user's own first message. That is the only
channel an ACP client has today, and it has a consequence that was not
obvious until a real transcript was read back: **it is recorded everywhere as
something the user said.** Claude Code writes its own session file under its
config directory, and one measured session held a 12,763-character user
message of which 12,560 was the primer and 203 was the question. Anything
ingesting those files — a memory pipeline, a summarizer, an audit — reads five
pages of component documentation as the user's words.

Two things follow.

**Fixed now: it was being sent repeatedly.** The guard keyed on the session
handle, and a reconnect (app restart, profile switch, reopened panel) builds a
new handle while resuming the _same_ agent context. That context already
carried the primer, so every reconnect added another copy — four in the
measured session. The flag is now persisted with the session as
`AcpChatPanelParams.openUiPrimed`, cleared only by `/clear`, which genuinely
does start a fresh agent context.

**Fixed: it no longer goes in the user turn on Claude.** `claude-agent-acp`
reads `params._meta.systemPrompt` on `session/new` and forwards an object's
preset options — `append` among them — while locking the preset to
`claude_code`. Sending the primer there would put it in the system prompt,
which is not conversation content and does not land in the session file as a
user message. That is the right channel.

Probed live against the pinned 0.75.1 on 2026-12-04: a `session/new`
carrying `_meta.systemPrompt.append` with an instruction produced the
instructed answer on the next `session/prompt`. Shipped as
[ADR 0060](../decisions/0060-teaching-an-agent-through-its-system-prompt.md),
which generalizes the rule — durable instructions go to the system prompt,
never to a turn — beyond this feature.

The surface, end to end:

- `AgentSessionConnectOptions.systemPromptAppend` asks for it.
- `AgentAcpLaunch.systemPromptAppend` in the catalog gates it, set only by a
  probe. An agent that does not understand `_meta.systemPrompt` ignores it
  silently, so an ungated send cannot be told from a working one.
- `AgentSessionHandle.systemPromptApplied` reports whether it landed, and the
  panel skips the inline primer when it did.
- Fresh sessions only; a resumed context already has it.

What it does not fix:

- **It is Claude-only.** Every other agent keeps the conversational primer
  and its transcript cost. The asymmetry lives in the catalog rather than in
  a branch, and the portable answer is still the MCP tool below.

The portable long-term answer remains the MCP tool described under
Alternatives: a tool definition is not conversation content either, and it
works for any agent that speaks MCP.

## Resolved: the tool channel, verified end to end (2026-12-09)

The channel problem above is solved, and not by fixing the primer — by
**deleting the need for one**. The palette now arrives as a _tool result_:
`render_ui_help` returns it, `render_ui` draws the block. Nothing is prepended
to the user's message, so nothing is recorded as something the user said, and
the **vocabulary** no longer depends on `_meta.systemPrompt` — which matters
because that is verified on **claude alone**, while a tool reaches every agent
honouring `mcpServers` (five of six in the catalog). This rides RFC 0070's
endpoint.

`_meta.systemPrompt` did not become unnecessary, though — it became **small**.
Measured 2026-12-09: on claude, MCP tools arrive behind `ToolSearch`, so a
model with nothing prompting it to look never finds `render_ui` at all; the
same model and prompt rendered a block on cursor and codex and drew ASCII art
on claude. So a ~30-token _pointer_ ("call `render_ui_help`, then `render_ui`")
rides the system prompt via ADR 0060, gated on the catalog fact, and reaches
claude alone. The ~4,000-token palette stays in the tool. That is the division
that matters: the channel that is verified on one agent carries only a nudge,
and the channel that reaches five carries the teaching.

**Verified live, with the primer setting off** (so a fence was impossible):
an agent called `render_ui_help`, then `render_ui`, and the block rendered
inline in the transcript in ~20s. An unprimed model wrote correct OpenUI Lang
from the help tool alone — the vocabulary does not need to be pushed.

Four findings worth keeping, each of which cost a debugging round:

- **Render from the call's input, never its result.** A correct `render_ui`
  call was observed at `status: "pending"` with `content: null` while the agent
  said "the visual summary is above". `rawInput.source` arrives on the opening
  frame, so the block draws as the agent asks for it and depends on no round
  trip. The tool's result is then just an acknowledgement, which also stops the
  model reading its own source back.
- **Vendors disagree about where arguments live.** Most put them at the top of
  `rawInput`; cursor wraps them (`{providerIdentifier, toolName, args}`). And
  an update carrying an empty `rawInput` must mean "unchanged" — opencode opens
  a call with `{}` and fills it in later, which was silently blanking the
  source.
- **A generated prompt can contradict itself, and the generator is where to
  fix it.** `openUiPrimer` passed OpenUI's `inlineMode: true`, which appends an
  "## Inline Mode" section teaching the fence form — "wrap openui-lang code in
  triple-backtick fences", "output ONLY the changed/new statements in a fenced
  block" — directly under a preamble that says to pass the source to
  `render_ui` and _not_ to paste it as a fence. The symptom (a whole fenced
  block arriving as `source`) was diagnosed and defended against in
  `renderUiSource`, one step short of its cause. The flag is off as of
  2026-12-10. The stripper stays as insurance against a model carrying the
  habit from another client, but a defensive strip only catches the
  whole-block case, not "output only the changed statements".
- **Selection is the open problem, not plumbing.** Agents reach for whatever
  looks purpose-built. With a diagramming MCP installed, one decided before
  considering anything else — "let me render them as a diagram with Chalk" —
  then spent 2m59s fighting a layout and left an image in the repo root.
  Another drew ASCII art; another wrote an HTML file. A third nearly declined
  a tool it could see, unsure whether it was drawing into Silo's UI or
  Cursor's. The descriptions now lead with the one fact a model can act on —
  this draws _in the conversation_, with nothing to open — and assert the host
  outright. How far that goes is unmeasured.

**The primer path and the `richUiBlocks` setting are gone (2026-12-09).**
Nothing is added to the user's turn any more: what goes on the wire is what the
user typed, so a transcript ingested elsewhere is no longer five pages of
component documentation attributed to them. That was this document's original
complaint and it is now structurally impossible rather than merely switched
off.

What remains of the old route, and why:

- **A fence still renders.** An agent that writes one anyway — having read the
  palette and ignored its instruction, or carrying the habit from another
  client — gets a block rather than a wall of syntax. It is a fallback, not a
  route: as of 2026-12-10 nothing teaches the fence form any more. (This
  sentence was written before that was true — `inlineMode` was still appending
  fence instructions to the palette. The palette now mentions a fence only to
  forbid one, and `primer.test.ts` holds that.)
- **`primer.ts` stays as the palette generator.** It has no runtime caller; it
  generates the text into
  `extension-host/agents/render-ui-palette.generated.ts`, because the host
  cannot import the OpenUI runtime. It is the reason a component added to
  `library.tsx` still only has to be described once.
- **`openUiPrimed` is deleted.** It existed to avoid sending the preamble
  twice, and there is no preamble.

## Open questions

- Should `@ToAssistant` send immediately rather than prefill the composer?
- Does an agent re-read `render_ui_help` after context compaction, or does it
  carry a half-remembered palette into a malformed call? Unmeasured. The
  primer-era version of this question — whether a user-turn preamble survives
  compaction — is moot; there is no preamble.
- Which components still earn a place: a heatmap? A file picker that reads
  the repository? Each is a few lines of React plus a Zod schema, and each adds
  to the palette an agent pulls from `render_ui_help` (15,122 characters, about
  3,780 tokens, with 30 components; `primer.test.ts` bounds it). The cost is
  now once per session and only for a session that draws, which is what makes
  "one more component" an easier call than it was.
- **Should `--silo-chart-*` tokens join the theming contract?** Still open as a
  _public surface_ question. What is no longer open is the fallback:
  [ADR 0062](../decisions/0062-chart-series-colors-are-the-extensions.md)
  records that a block's series colors are the extension's, not the theme's,
  with the measurements that rule the design tokens out — and defers the SDK
  promotion rather than rejecting it. The extension-private `--acp-*` names are
  the indirection that lets the values move later.
- **The honest ceiling.** OpenUI's own marketing demos are consumer app UIs —
  hotel cards with photography, travel itineraries, an F1 dashboard. A good
  part of what reads as "rich" there is imagery and brand color, and a coding
  agent analysing a repository has neither. The comparison worth holding this
  against is a well-made analytics dashboard, not a product page.
- **Updating a block in place.** Today every reply produces a new block, and
  "change the chart" re-emits a whole new one. OpenUI Lang has an edit mode
  that merges a patch by statement name (`mergeStatements`), which would need a
  block id on the fence and per-block state in the panel. It also trades the
  transcript's faithfulness as a record for a live surface — worth deciding
  deliberately rather than drifting into.
- ~~Domain language: "rich block" vs "visual block".~~ Settled: **Rich Block**,
  now in `docs/domain-language.md` under Agents. "Visual block" stays in the
  agent-facing palette — "visual" is the word that makes a model reach for the
  tool — and is listed there as a term to avoid in Silo's own prose. The code
  renames are a follow-up.

## Decision

**Accepted and shipped (2026-12-09).** Rich UI blocks are on for every Chat
session — there is no setting, because there is nothing left to opt into: the
agent is handed two MCP tools and uses them or does not, and a session that
never draws a block pays nothing for the ability.

What changed between the POC and this, and why each mattered:

- **The transport is a tool, not a fence.** `render_ui` takes the source;
  `render_ui_help` returns the palette. The fence still renders as a fallback,
  but nothing teaches it any more.
- **The palette is pulled, not pushed.** ~4,000 tokens fetched once by an agent
  that has already decided to draw, instead of pushed into every session that
  might. This is what let the setting go away.
- **Nothing is added to the user's turn.** The complaint in "The primer is in
  the wrong channel" is resolved by removing the need for a primer rather than
  by moving it. A ~30-token pointer rides the _system_ prompt via ADR 0060,
  and only to the one agent that needs it.
- **The block renders from the call's input.** Not from the tool's result,
  which was observed never arriving.

**What is not settled, and is deliberately not claimed here:** whether an agent
reaches for `render_ui` unprompted is uneven and depends on the agent's own
tool-discovery model, not on anything Silo controls — see "A tool nobody can
find is a tool nobody uses" in
[RFC 0070](./0070-silo-owned-agent-tools/proposal.md). It works reliably when
asked. That is why `apps/docs` carries no user-facing promise about it yet.
