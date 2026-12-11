# Silo

All your projects, alive at once — for developers juggling coding agents.
Workspaces keep terminals, agents, and layout intact; switch instantly.
100% open source. Extensible via a public SDK.

## Language

### Platform Architecture

The layer every other section sits on: who owns what, and what an extension is
allowed to reach. Prefer these terms over file paths when explaining a change —
"this widens the public surface" says more than the name of the file it landed
in.

**Host**:
Everything Silo owns and an extension cannot reach directly — application state,
services, layout, docks, panels, window chrome, the filesystem and process
access behind them. The counterparty in every "host ↔ extension" sentence.
_Avoid_: Core (that names the `ctx` **capability** rule of
[ADR 0007](decisions/0007-core-primitive-vs-extension-test.md), not the runtime);
"the app" (ambiguous between the Host and the shipped product)

**Extension Host**:
The Host's runtime package (`@silo-code/extension-host`) — the registry and
loader that construct `ctx` and call `activate(ctx)`, plus the state, services,
layout, and panels they hand out. In Silo this runs **in-process**: there is no
process or worker isolation
([ADR 0001](decisions/0001-in-process-extension-architecture.md) deferred
sandboxing), so the name does **not** carry VS Code's separate-process meaning.
_Avoid_: Sandbox / extension process (nothing is isolated today); "the workbench"
as a standalone noun

**Extension**:
The unit every Silo feature is built as — a module the Extension Host activates
with `activate(ctx)`. Load-bearing features are extensions on purpose (git is an
extension; the terminal is core), per
[ADR 0007](decisions/0007-core-primitive-vs-extension-test.md)'s test.
_Avoid_: Plugin, add-on

**Public surface**:
The contract a third-party extension compiles against: the `@silo-code/sdk`
barrel and nothing else. **Types-first**
([ADR 0004](decisions/0004-sdk-types-first.md)) — contribution-point types plus
small runtime helpers and the design-system kit, with the Host injecting the real
implementation at activation. Every symbol here carries breaking-change cost.
_Avoid_: "the API" unqualified (the Host has several); SDK when the **package**
isn't what's meant

**`ctx` (ExtensionContext)**:
The single object through which an extension reaches the Host — the seam where
capability is granted. An extension needing something the Host has asks for it
here; the answer to a missing capability is **to add it to `ctx`**, never to
reach past it.
_Avoid_: "the context" (collides with React context); handle, API object

**Privileged surface**:
`@silo-code/extension-host/internal` — live Host runtime, importable by `core.*`
only ([ADR 0013](decisions/0013-trust-tiers-two-barrel-sdk.md)). Deliberately a
subpath of the Host package, not of the SDK, so the published SDK stays a
dependency-free leaf. Its size is a health metric: capability belongs on the
public surface unless it is genuinely core-only and unsafe.
_Avoid_: Internal SDK / `@silo-code/sdk/internal` (the pre-2026-06-04 name);
"private API"

**Trust tier**:
Which surface an extension may import, by id prefix
([ADR 0013](decisions/0013-trust-tiers-two-barrel-sdk.md)): **`core.*`** —
bundled, identity-defining, may use the privileged surface; **`silo.*`** —
bundled optional features, public surface only; **third-party** — public surface
only. `silo.*` holding the same rule as third-party is what keeps
"first-party = third-party" mechanically true rather than aspirational.
_Avoid_: Permission level (that's `silo.permissions`, a runtime grant, not a
compile-time tier)

**Bundled extension**:
An extension shipped inside the app (`core.*` or `silo.*`) and wired in by the
composition root. Contrast **installed extension** — loaded at runtime from disk
([ADR 0019](decisions/0019-runtime-extension-loading.md)), which is how
third-party code arrives. Bundled is about _delivery_; trust tier is about
_capability_ — a `silo.*` extension is bundled yet no more privileged than a
third-party one.
_Avoid_: Built-in (fine in prose, but it blurs delivery with privilege);
"first-party" as a synonym for bundled

**Boundary**:
The rule that extensions touch the Host only through `ctx` and the public
surface — enforced first by the **package graph** (a package resolves only what
it depends on, so `silo.*` physically cannot import the privileged surface), then
by lint for what the graph can't express: the platform ban on raw
`@tauri-apps/*` / `node:*`, Host-internal layering, and the design-token-only CSS
rule.
_Avoid_: Sandbox (nothing is isolated at runtime — this is a build-time and
lint-time boundary); "the rules"

**Two-Tone Icon**:
Silo's house icon style: one glyph drawn in `currentColor` at two opacities, so
it themes from the text color it inherits and needs no per-theme asset. Two
recipes produce it — a Phosphor icon at `weight="duotone"` (what the Navigator
view list, the Workspaces surfaces, and Side Panel tab icons use), or a
hand-authored inline SVG layering a solid glyph over a low-opacity plate (what
the status bar uses where no Phosphor glyph fits). Always sized in `em` so it
tracks `uiFontSize`. Distinct from an **Activity** glyph, which is host-owned
busy/ready/warn/error chrome (ADR 0030) rather than identity artwork.
_Avoid_: Duotone (Phosphor's weight name — one of the two recipes, not the
style), icon pair, two-color icon (nothing carries a second hue)

### Workspaces

**Workspace**:
The unit Silo switches between. Each keeps its terminals, editors, side-panel
layout, and session state alive while another is active.
_Avoid_: Project (too vague), session (the PTY/process sense), window

**Workspaces view**:
The default Navigator view — the list of open workspaces (with groups, badges,
and status rows). Contributed by `core.workspaces` like any other view.
_Avoid_: Workspaces panel (the old name for the Navigator itself)

### Navigator

**Navigator**:
The side panel you navigate the app from. A container of Views, owned by
`core.navigator`.
_Avoid_: Workspaces panel, sidebar (OS/VS Code sense), activity bar

**View**:
One projection inside the Navigator — another way to answer "where can I go",
rendered as the whole panel body. Distinct from a Side Panel: a new way to
navigate is a new View, not a second competing panel.
_Avoid_: Side Panel (when the intent is navigation), tab, mode (prefer View),
editor view (the CenterDock `viewType` sense)

**Active View**:
The one View currently rendered in the Navigator's **one-at-a-time**
arrangement. A persisted, global user choice — unrelated to the
focus/activation sense "active" carries for workspaces, docks, and panels. The
Stacked arrangement has no Active View.
_Avoid_: Open view, current view, selected view, visible view

**View List**:
The rows at the top of the Navigator in the **one-at-a-time** arrangement, one
per enabled View — how you reach a View, and what tells you which Views exist.
Hidden when only one View is enabled, and absent entirely in the Stacked
arrangement.
_Avoid_: View selector, view menu, view switcher, view picker (none of these are
a dropdown any more), tab bar

**View Header**:
The bar between the View List and the panel body. Names the Active View and
hosts its toolbar actions. In the Stacked arrangement there is one per section,
each carrying its own view's title, disclosure toggle, and actions.
_Avoid_: Navigator header (ambiguous with the View List above it), panel header,
title bar

**View arrangement**:
How the Navigator lays out its enabled Views — a persisted, global user choice
(Settings → Layout → Navigator). Either **one at a time** (the View List plus a
single Active View — the default) or **Stacked**.
_Avoid_: View mode, layout mode, Navigator mode

**Stacked view**:
The Navigator arrangement with no View List — every enabled View is a
collapsible section, in the user's chosen order, each with its own View Header.
No Active View: every section's body is live whether expanded or collapsed.
_Avoid_: Split view, multi view, sections view; "stacked panel" (it's one
panel, not several)

**Open Workspace menu**:
The shared "saved workspaces / New workspace…" menu offered from the "+" on the
Navigator's Workspaces row (its section header in the Stacked arrangement; ADR
0048), the workspace status-bar item, and the empty CenterDock.
_Avoid_: Add workspace menu, reopen picker (that's the closed-workspace path)

### Panels & Docking

**Shell**:
The top-level layout container orchestrating the overall grid — left column,
center, right column, status bar.
_Avoid_: App shell (ambiguous with Electron/PWA "shell"), root, chrome (too broad)

**Titlebar**:
The interactive region at the very top used for window dragging and window
controls.
_Avoid_: Header, top bar

**StatusBar**:
The horizontal bar at the very bottom for global status items and quick
toggles.
_Avoid_: Footer, bottom bar

**Busy status**:
Ephemeral, multi-source phrases in the StatusBar that describe **in-flight**
work (e.g. restoring terminals, removing a worktree). The host owns one
aggregated slot: a single summary line, and when more than one source is active
a trailing numbered badge with the count — click opens a host popover listing
every active entry. Errors and “needs attention” outcomes use notifications
(`ctx.ui.notify`), not sticky busy status. Brief non-busy phrases (e.g. “Silo
is ready”) use a host **status flash** on the same chrome, not busy status.
_Avoid_: Context (overloaded — ExtensionContext, context keys, focus context),
progress alone (see `ctx.ui.progress` / RFC 0001 — task-scoped, not this slot),
toast for in-flight work (toasts are for outcomes / errors, not ambient busy)

**Status flash**:
A host-only, single-shot StatusBar phrase that is **not** in-flight work — e.g.
“Silo is ready” after startup. Auto-clears after a short dwell; not multi-writer
and not exposed on `ctx.ui.busyStatus`.
_Avoid_: Busy status (in-flight only), toast (notify), splash screen

**Startup status**:
The host-owned StatusBar sequence while Silo boots — workspaces and extensions
loading, workspace layout and terminals restoring (busy status) — ending with a
brief status flash “Silo is ready”.
_Avoid_: Splash screen, loading screen, boot toast

**SideDock**:
One of the two collapsible vertical containers (left/right) on either side of
the center area. Hosts the Navigator and other Side Panels.
_Avoid_: Sidebar (OS/VS Code sense — see Navigator), side column

**Side Pane**:
A leaf of a SideDock's layout tree — one tab bar over an ordered set of Side
Panels. A SideDock holds one or more, arranged by nested row/column Splits, and
always has at least one.
_Avoid_: Slot (the retired positional term — a SideDock used to divide into a
fixed Top Slot and Bottom Slot), region, zone

**Wordmark**:
The "silo" lettering that heads the left SideDock's first Side Pane tab bar —
the app's brand in the window's top-left corner. One asset for every theme: it
is drawn in `currentColor`, so it takes the chrome text color (near-black on a
light theme, near-white on a dark one). Decorative only — not a tab, not a
click target.
_Avoid_: Logo (ambiguous with the app icon the OS shows), logomark, brand bar

**Pane Id**:
The opaque, stable identifier of a Side Pane, unique across both SideDocks. It
is what a Side Panel's placement is recorded against, and it carries no
positional meaning — never parse a dock out of it.
_Avoid_: Slot name, pane index

**CenterDock**:
The primary, high-focus area in the middle of the app. Workspace-aware —
usually hosts the active workspace's own Dock.
_Avoid_: Main area, editor area (VS Code sense — too narrow, it hosts terminals too)

**Dock**:
A container that manages flexible layout and tab grouping for one workspace
(`WorkspaceDock`, built on the `dockview` library).
_Avoid_: Panel group (see Group, a narrower thing inside a Dock)

**Group**:
A collection of Panels sharing a single tab bar within a Dock. Groups can be
split horizontally or vertically. A CenterDock concept — the SideDock
equivalent is a Side Pane.
_Avoid_: Tab group, pane (see Side Pane, which is the SideDock's own term)

**Panel**:
The fundamental unit of UI content — a Terminal, File Explorer, or Editor. A
Side Panel lives in a SideDock; a Content (or File) Panel lives in the
CenterDock.
_Avoid_: View (a Navigator-only concept — see Navigator's View), tab (the
handle that points to a Panel, not the Panel itself — see Tab)

**Tab**:
The UI handle used to switch between Panels within a Group.
_Avoid_: Panel (the content it points to, not the handle itself)

**Panel Chrome** (RFC 0039):
The **one** host-drawn strip above a Dock Panel's content — a path
**Breadcrumb** plus a contribution point for
`registerToolbarItem({ surface: "panel" })` items. A **Dock Panel Kind** opts in
with `toolbar: { breadcrumb: true }` and fills the crumbs via
`DockPanelApi.setBreadcrumb`; the Terminal is a kind that declares it, so a
terminal toolbar item is a `"panel"` item scoped by `kindId`. The Panel states
its path and the host draws it — the same "state a fact, host routes on it"
shape as **Agent Surface** — and a Panel never renders a toolbar of its own, so
a contribution can never land on a second row. (An Editor's strip is a separate,
Editor-owned composition — it carries the view switcher.)
_Avoid_: Panel toolbar (the contribution cluster is one part of the chrome, not
the whole), header (too generic — the Editor's is a different composition)

**Split Control**:
One toolbar contribution the host draws as two welded halves — the left runs
the item's `command`, the right opens its `dropdown` menu. A **command** item
becomes one by setting `ToolbarCommandItemContribution.dropdown`; it is still a
single contribution, so it appears, hides (`when`) and highlights (`checked`,
which tints the caret too) as one thing. The alternative — two adjacent items —
is two contributions the host may order other extensions' chrome between.
Hovering either half lights the whole control, so the seam between them is the
only thing announcing two click targets. It stays lighter than the chrome
**separator** that splits toolbar _groups_ — it divides less, so it should
weigh less — and earns its visibility from length rather than contrast.
_Avoid_: combo button, split button (the control is not a Button — it is toolbar
chrome the host draws from a contribution, not a kit component an extension
renders), dropdown button (names only half of it)

**Dock Panel Record** (RFC 0041):
The persisted identity and restore state of one Dock Panel — `DockPanelRecord`
(`id`, `panelId`, `kindId`, `workspaceId`, `state`, timestamps), listed on
`Workspace.panels`. It is what makes a Dock Panel first-class the way an Editor
or a Terminal is: enumerable, workspace-scoped, and **reopened from its record
on restart** rather than surviving only as opaque geometry in the saved dock
layout. A **Dock Panel Kind** opts in with `persistence: "recorded"`; a kind
that doesn't is **transient** — layout-only, not resurrected. The record list is
the source of truth for _which_ recorded panels exist; the dock layout keeps
only _where_ they sit, and the two are reconciled on restore exactly as Editors
and Terminals already are. An Editor and a Terminal are not `DockPanelRecord`s
today — `EditorRecord` / `TerminalRecord` keep their own shape; folding the
three lists into one is a later phase.
A record carries **two ids, and they are different things**: `id` is its
_record identity_ — stable across close-and-reopen and across a restart — while
`panelId` is the _live tab's_ id, the one every panel-targeting API speaks
(`ctx.panels` adornments, the `panelId` on a `"panel/tab"` menu hit or a
`"panel"` toolbar hit). `panelId` is the supported bridge from enumerating a
workspace's panels to acting on one: extensions **read** it and never compose
it, so its format stays host-owned (the host restamps it on every load).
_Avoid_: Panel state (that is the `state` field, one part of the record),
Content Panel Record (the record is not center-dock-only in principle), Dock
Panel Kind (the kind is the class, the record is one instance), using "panel id"
loosely for `DockPanelRecord.id` (that is the record id)

**Dock Panel Id** (RFC 0046):
The live identity of one open Dock Panel's Tab — the `panelId` every
panel-targeting API speaks: `ctx.panels` adornments, and the `panelId` a
`"panel/tab"` menu hit or a `"panel"` toolbar hit carries. It belongs to the
open Panel, not to a **Dock Panel Record**: a transient Panel has a Dock Panel
Id and no record at all. For how it differs from the record's own `id`, and why
extensions read it rather than compose it, see **Dock Panel Record**.
_Avoid_: "panel id" unqualified — it collides two ways: with a **Dock Panel
Record**'s own `id` (say Dock Panel Id, or record id for that one), and with a
**Side Panel**'s id, which the host also calls a panel id (the workspace record's
side-panel rename migration, `NavigatorViewProps.panelId`) and which names a
docked column, not a tab

**Renamable panel** (RFC 0046):
Whether a Dock Panel Kind's Tabs can be renamed from the tab's right-click
menu — `DockPanelKind.renamable`, defaulting to `persistence === "recorded"`
so an opted-in **Dock Panel Record** is renamable without declaring anything.
A chosen name is host-owned (`DockPanelRecord.customTitle`) and wins over
whatever the Panel itself reports via `DockPanelApi.setTitle`, both on the
live tab and on restore; renaming to empty restores the Panel's own title.
The Content-Panel counterpart of Terminal rename (`renameTerminal` /
`TerminalRecord.title`) — same UX, a different record, since a Panel's title
is the Panel's own to report rather than store state a rename can just
overwrite.
_Avoid_: "rename the panel" (the Panel itself never changes; only the Tab's
displayed label does)

**Panel tab menu** (RFC 0046):
The `"panel/tab"` `MenuSurface` — the right-click menu on **any** Dock Panel's
Tab, of any **Dock Panel Kind**. Every tab gets Rename… when its kind is a
renamable panel, then whatever extensions contributed on that surface, built
by `buildPanelTabMenuItems` — the Content-Panel twin of `terminal-tab-menu.ts`'s
builder for a Terminal Tab. Generic across every kind by design, the same
"one surface, scope yourself with `when`" shape **Panel Chrome**'s toolbar
point already uses for `surface: "panel"` items.
_Avoid_: conflating with **Panel Chrome** (that is the always-visible strip
above a Panel's content; this is the right-click menu on its Tab)

**Active Panel**:
The one Panel currently active within a Dock — a _different_ "active" than
Navigator's Active View: dock-scoped, dockview-driven, and (per ADR 0032)
owned by exactly one authority, the workspace's own Dock. Nothing outside it
may activate a panel directly on a workspace switch — see Activation Request.
_Avoid_: Active view (the Navigator sense), focused panel (see Focus vs
Activation — the two aren't the same thing)

**Live Dock**:
The Dock that has actually mounted and committed as a workspace's current
dockview instance — distinct from which workspace the app's store says is
active, since a caller can flip that store state synchronously before the
dock it names has actually committed (ADR 0034). A cross-workspace caller
must check which dock is live, not which workspace the store says is active.
_Avoid_: Active dock (ambiguous with Active Panel), current dock

**Activation Request**:
A recorded intent for which Panel should become active in a workspace,
read by that workspace's own Dock the moment it goes live. The sanctioned way
for a caller outside a Dock — a cross-workspace jump, e.g. — to ask for a
specific Panel (ADR 0032).
_Avoid_: Pending activation, activation intent

**Focus Request**:
A transient notification that the user asked for keyboard focus in a Panel —
fired on a click of its Tab even when that click leaves the Active Panel
unchanged. The inverse of an **Activation Request** in every respect: nothing
is recorded, no authority applies it, and it changes no state, least of all
which Panel is active (ADR 0034).
_Avoid_: Activation Request (a recorded intent an authority applies later —
this is the gesture itself, already over by the time it's delivered), focus
event, refocus

**Entry Focus**:
The keyboard focus a Panel lands in its own content when the user enters it —
an Activation or a **Focus Request**, treated identically. It is the Panel's
job, not the Dock's: only the Panel knows what to focus (a composer, an editor,
a terminal) and when its content is ready to accept focus. The one sanctioned
implementation is the SDK's `usePanelEntryFocus`, which owns both entry
signals, the `isActive` guard, and the frame retry that wins dockview's focus
shuffle (RFC 0049) — a Panel hand-rolling those is how the three variants that
hook replaced came to disagree.
_Avoid_: Auto-focus (says nothing about when), initial focus (it is not only
the first time), focus-on-mount (mount is not entry — ADR 0034)

**Focus vs Activation**:
Two distinct things dockview conflates: keyboard/DOM focus landing inside a
Panel automatically activates its Group. An unguarded focus grab is therefore
never "just" focus — it can silently change the visible Active Panel. Only
the Active Panel may take focus (ADR 0034).
_Avoid_: Treating "focused" and "active" as interchangeable

**On screen**:
Whether a Panel's pixels are actually in front of the user — its tab is the
selected one in its Group **and** its Workspace is the active one. A third
state, distinct from both _visible_ (the tab half alone: dockview knows nothing
about Workspaces, so a Panel in a backgrounded Workspace still reports
`isVisible: true`) and _active_ (focus — the single Panel in the whole dock that
has it). The host resolves it and hands it to dock panels as
`DockPanelProps.onScreen`; a Panel must not recombine the halves itself (one
authority per question — ADR 0032 / ADR 0034).

A Panel is **never unmounted** for going off screen: a deselected tab has its
element detached from the document and re-attached later, while its component
state survives. Detaching discards scroll offsets and anything else the browser
keeps on a layout box, so DOM measurement and restoration belong on an
_on-screen transition_, never on mount — mount happens once per tab.
_Avoid_: Visible (means the tab half only), active (means focus), mounted

**Split**:
Dividing a Side Pane or Group into two or more sections, in a row (side by
side) or a column (stacked).
_Avoid_: Divide, subdivide

**Collapsed / Expanded**:
The visibility state of a SideDock.
_Avoid_: Hidden/shown, open/closed (prefer collapsed/expanded to match the UI's own labels)

### Layout

**Laptop Mode**:
A second, independent layout mode used when the app window is narrow. Collapse
state and column widths for Laptop Mode are remembered separately from the
normal-width layout, per workspace.
_Avoid_: Small-screen mode (code name only), compact mode, responsive layout
(implies one layout that reflows)

**Shared Side Panel Widths**:
The setting governing whether SideDock widths are global or per-workspace. On
by default. Independent of Shared Side Panel Layout — a workspace that splits a
dock into columns needs it far wider than one showing a single column, so the
arrangement and the sizing are shared separately.
_Avoid_: Global panel widths (the layout setting is the "global" one), dock size

**Side Panel Tab Display**:
Whether one Side Panel's tab shows its icon, its title, or both. Chosen per tab
from the tab's context menu, and **global**: the choice holds in every
workspace. Title-only by default, and always title-only for a Side Panel that
contributed no icon. Unlike Shared Side Panel Layout and Shared Side Panel
Widths it has no per-workspace mode to opt out of — a tab's appearance is a
reading preference, not part of a workspace's arrangement (ADR 0058).
_Avoid_: Tab mode, icon mode, compact tabs, tab label style

**Peek**:
A transient overlay that reveals a collapsed side panel while the cursor sits
at that window edge. Available whenever a side is collapsed — not only in
Laptop Mode.
_Avoid_: Drawer, flyout, temporary expand

### Agent Skills

**Skill** (Agent Skill):
A reusable capability package for coding agents — typically a folder with a
`SKILL.md` (and optional supporting files) that agents load as procedural
knowledge. Distinct from a Silo extension (`core.*` / `silo.*`).
_Avoid_: Extension (Silo's plugin unit), prompt snippet, rule file (generic)

**Project skill**:
A Skill installed under the workspace folder (e.g. `.agents/skills`,
`.claude/skills`) — shared with the repo when committed.
_Avoid_: Local skill (ambiguous with "on this machine"), workspace skill
(Workspace already means the Silo workspace)

**User skill**:
A Skill installed under the user's home agent skill roots — available across
projects on this machine.
_Avoid_: Global skill (sounds like a registry-wide scope), personal skill

**skills.sh**:
The public Agent Skills directory / leaderboard used to discover and install
Skills (`npx skills add …`).
_Avoid_: Extension registry (that's extensions.getsilo.dev), skill store

**Naming collision (RFC 0040):** a Chat session's `AgentCommand` list
(`session.commands`) can include entries that _are_ Agent Skills the agent
loaded — `claude-agent-acp` marks them with a `(user)` / `(project)` suffix in
`description`, echoing this same **Project skill** / **User skill**
distinction, and `pi-acp` marks them with a `skill:` name prefix instead. Silo
deliberately does not split them into a second list (the Agent Client Protocol
has no separate skills concept, and the two agents disagree on how to mark
them) — they render in the same `/` palette as any other command. Don't call
an `AgentCommand` a "Skill" in code or docs; it is a protocol-level command
that _might be_ backed by one.

### Agents

**Agent Session** (`AgentInfo`, RFC 0038) — the entity `ctx.agents` is keyed
on: one running coding agent Silo is observing, live, with a stable `id`. Two
kinds sit beneath it:

- **Terminal session** — the agent runs in a PTY and draws its own TUI; Silo
  _infers_ activity from OSC/output signals and identity from detection (ADR
  0028). `AgentInfo.terminalId` is set; `AgentInfo.id` equals it.
- **Chat session** — the agent is an Agent Client Protocol child speaking
  JSON-RPC over piped stdio; it _reports_ activity and _declares_ its identity
  at `initialize`, and Silo renders the conversation. No `terminalId`.

`ctx.agents` reports **the same `AgentInfo` shape for both** — the promise is
observation parity, not capability parity (capabilities are advertised per
agent, the way LSP does it). `reveal(id)` brings a session into view (its
terminal tab or its transcript panel) without the caller knowing which kind it
is; `resume(id)` reloads a Chat session's transcript after its process died
(a no-op for a Terminal session — the user runs `resumeCommand`).

There is still no _persisted_ `Agent` record with identity across time; a Chat
session's `sessionId` (returned by `session/new`, reloadable via
`session/load`) and a Terminal session's hook-reported `sessionId` are the
closest thing.
_Avoid_: "ACP session" in the UI (Silo says _Chat_, not the transport — the
same way it says _terminal_, not _PTY_); "Agent object".

**Agent** (of a terminal): the Terminal-session case of the above — a
_classification of a terminal's activity_, still exposed as `AgentInfo`.
_Avoid_: treating it as a distinct type from Agent Session — it is one kind.

**Agent Surface** (RFC 0038 Session 3.2) — the dock tab an **Agent Session**
is showing on: a terminal tab for a Terminal session, or a `DockPanelKind`
panel that declared `DockPanelApi.setAgentSession(id)` for a Chat session. It
is what the host resolves so that one kind-agnostic thing can happen to either:
a tab badge routed to the right tab (`ctx.agents.bindActivity` / `bindIcon`
take an Agent Session id, never a tab id), "is the user looking at this
session" (`ctx.agents.getActive()`), and "end it" (`ctx.agents.close(id)`).

The direction matters. A terminal is a **subject** — it draws a terminal and
has no idea an agent badge exists; `silo.agents` observes `ctx.agents` and
paints onto it. A Chat panel is a subject on exactly the same terms: it
declares _what it is showing_ and nothing more. A panel that observed agent
state and painted its own chrome would be an **author**, and would sit outside
whatever settings and policy the observing extension owns — this is why agent
chrome routes through an Agent Session id (`ctx.agents.bindActivity` /
`bindIcon`), not a panel's own id, even though `ctx.panels` (RFC 0046) _can_
target a panel by its own id for chrome that isn't agent-specific (e.g. a
third-party extension flagging an arbitrary tab).
_Avoid_: "tab owner"; assuming every panel-tab badge needs `ctx.panels` — agent
activity specifically still routes through `ctx.agents`, for the kind-agnostic
routing above.

**Session Title** (`AgentInfo.title`, RFC 0038 Session 3.2) — one
host-computed display label per **Agent Session**, rendered verbatim by its
dock tab, its workspace status row, and the `silo.agents` Navigator row. Three
steps, and the two kinds are exact parallels: the agent's own words (a
Terminal session's OSC window title, a Chat session's `session_info_update`
title), then the user's name (`TerminalRecord.customName`; Chat has no rename
gesture yet), then a fallback (the terminal's derived name; the declared agent
name, else the profile label). Agent **status markers** are stripped from the
agent's words — the status is already structured state on the same record.

Volunteering a title is optional, and which agents do is a fact about the
agent _and its adapter version_ rather than anything to branch on — Cursor
sends `session_info_update`, and `claude-agent-acp` does too as of 0.75.1,
where the 2026-09-08 recon found it sending none. A session that gets no title
sits on the fallback. Silo does not invent a summary to hide that, any more
than it invents an OSC title for a CLI that writes none.
_Avoid_: deriving a label a second time in a consumer (that is how the tab and
the status row drifted); "tab title" (the tab is one renderer of it).

**Session Root** / **Working Checkout** (RFC 0052) — two different directories
an **Agent Session** has, easy to conflate. The **session root** is where the
session was started: for a Chat session the `cwd` handed to `session/new`, fixed
for its whole life and the thing permission scoping keys off. The **working
checkout** is where the agent is _actually working_ — typically a git worktree
it created for itself, which may sit inside the root or as a sibling outside it.

`AgentInfo.cwd` reports where a session is working, host-computed for both
kinds. A Terminal session reads it from its foreground process, live. A Chat
session reports its session root unless the agent **states** that it relocated
(Claude Code's `EnterWorktree` / `ExitWorktree` — the one vendor-coupled table
in the host), because the Agent Client Protocol has no working-directory-change
notification. Silo does not _infer_ a Chat session's location: measured over 327
sessions, inference from tool-call `locations` produced no true positives, and
half of real relocations emit no locations at all.

Distinct from a **per-command working directory** — the cwd one shell command
runs in, which ACP models separately and which does not move the session. An
agent that `cd`s inside a single tool call has not relocated.
_Avoid_: calling either one "the agent's cwd" (which one?); saying the session
root "changed" — it never does, the work moved.

**Witnessed** (RFC 0038 Session 3.2) — whether the user was looking at an
Agent Session's **Agent Surface** at the instant a **Prompt Turn** finished.
The input to the ordinary attention rule, `needsAttention = isAgent &&
!witnessed`, which lives in `agent-turn-model.ts` and is called by both
kinds. Watching a finish live _is_ seeing it, so no acknowledgment is owed.
Not the same as the session's _workspace_ being active — keying it there once
left a Chat turn finishing in a background tab of the foreground workspace
with no badge at all. A second, unconditional path also raises
`needsAttention`: a Chat session blocked on a **Permission Request** or a
**Question** sets it directly (`acp-sessions-service.ts`, alongside
`activity: "blocked"`) — watching a block live does not clear it the way
watching a turn finish does, so `witnessed` is not the only input to
`needsAttention` overall, only to the finish-a-turn case.
_Avoid_: "focused" (a surface can be visible without being active, and the
rule is about the active one); re-deriving it in a consumer.

**Turn Timestamps** (RFC 0056) — the three host-owned ISO stamps on
`AgentInfo` that between them date an Agent Session's whole turn lifecycle,
set in one place (`agent-turn-model.ts`) for both kinds:

- `workingSince` — a turn is running, and started then.
- `attentionSince` — an unread finish is pending, and was raised then.
  Cleared by `acknowledge`, because it is about _unread_, not about _when_.
- `idleSince` — the session last **stopped** then. Set at the working →
  stopped edge for every turn outcome (`finished`, `cancelled`, `failed`), at
  the three terminal-only stops (`dead`, `exited`, `process-gone`), and the
  first time a session is seen stopped without a stamp at all — one rule,
  `stoppedIdleSince`, which every stopping path calls. Survives being
  **Witnessed**: looking at a finish does not change when it happened. A
  **lower bound**, not a precise boundary: where the stop was never observed
  (a record predating the field, a session mid-turn when the app exited) it is
  the last moment the host saw the session alive, and `stale` does not mark
  that case.

The asymmetry is the point. A session that has finished and been seen has no
`workingSince` and no `attentionSince` left, so before `idleSince` existed
there was nothing to date a settled row from, and consumers guessed — the
Agents navigator stamped the first snapshot in which it saw a session
finished, which re-dated every Chat session's age on every restart.
_Avoid_: "last active" / `lastActiveAt` as a synonym (that is a terminal
record field updated by reconnects, not by the agent finishing); treating
`attentionSince` as a general "when did this stop" stamp.

**Agent Profile** (`AgentProfile`, RFC 0033; launch union RFC 0038) — a named,
user-authored recipe for **starting** a coding agent: an `id`, a `label`, an
optional `default` flag, an optional `assumedAgentId`, and a `launch`
discriminated union. Addressing (`id` / `label` / `default` / `assumedAgentId`)
is transport-agnostic — the durable idea in RFC 0033; only `launch` knows the
kind:

- **`launch.interface: "terminal"`** — `command` is a shell string (an alias /
  shell function / version-manager shim, not an argv array — Silo types it into
  an interactive login shell, never `exec`), plus an optional `configDir` for a
  second account.
- **`launch.interface: "chat"`** — `command` is an executable path, `args` an
  argv vector, `env` optional; Silo execs a pipe-connected child and speaks the
  Agent Client Protocol to it. Aliases do not resolve (no shell), which is why
  the shape is a path plus args. A second account rides `env` (keyed by the
  agent's `configDirEnvVar`) rather than `configDir`, since there is no shell
  line to prefix. Driven through **Chat Session Connection** (below) — gated
  on the `"agents"` permission, not a setting; RFC 0039 retired the earlier
  `chatAgents` flag.

**Composed Launch** (RFC 0038 Session 3.6) — a Chat `launch` that **Silo wrote,
not the user**: built from the catalog agent's `acpLaunch`, either the builtin's
own argv (`cursor-agent acp`) or a pinned adapter invocation
(`npx -y @agentclientprotocol/claude-agent-acp@0.75.1`). The profile editor's
Chat arm offers an **Agent picker** in place of a Command field, because the two
arms know different things: a Terminal command is a fact about the _user's_
shell, and a Chat command is a fact Silo established by recon. An agent with no
verified `acpLaunch` is absent from that picker rather than offered with a
warning. The counterpart is a **Custom launch** — the picker's `Custom…` entry,
which reveals the command/argv fields for an ACP server Silo does not ship (a
locally built binary, an adapter fork). Not a lesser path: it is the same
authoring a third party driving `ctx.agents.sessions` needs. A saved launch is
**classified, never rewritten** — one Silo recognises presents as its agent, and
anything else presents as Custom…, so re-opening a profile cannot re-author it.
_Avoid_: "suggested launch" / "prefill" (Session 3.4's superseded model, where
the user typed the line and the catalog only offered a correction).

**Profile Interface** is the user-facing name for which arm a profile uses —
**Interface: Terminal or Chat** in the profile editor, and
`AgentProfileSummary.interface` on the public surface. It decides the _verb_:
a Terminal profile is `launch()`ed,
a Chat profile is `connect()`ed, and offering one to the other's service fails.
_Avoid_: "transport" or "protocol" (the user never meets ACP); "mode".

Host-owned global state; appears in the `+` menu, a terminal's right-click
**Agents** submenu, and on Settings → Agents → **Profiles**. A profile written
before RFC 0038 (flat `command` / `configDir`) is migrated into the `terminal`
arm at load.

- `assumedAgentId` is a **user assertion** ("this launches Claude"), matched
  from the command text and overridable in the editor. It may pick the menu
  icon and the config-dir env var; it is **never** written into
  `AgentInfo.agentId` (a proven
  **observation**) and never seeds `AgentInfo.isAgent`. A profile-launched
  terminal becomes an agent the same way every other terminal does — by
  detection (ADR 0028).
- A terminal carries `TerminalRecord.profileId` **only if Silo opened the
  terminal for that launch** (the `+` menu). A hand-typed agent — or one started
  from the right-click **Agents** submenu, which just types the profile's
  command into the terminal you're in — gets full catalog identity and no
  profile; Silo never guesses one.
- The `id` is also a **command-id component** (`core.newAgent.<id>`, RFC 0033
  phase 2) and the value `silo agent run --profile <id>` takes — which is why it
  is user-authored and editable, not derived-and-frozen. Renaming it retires
  that command; a keybinding on the old id goes inert (kept, not pruned — ADR 0046) and the editor warns first.
- **Default profile** — the one profile flagged `AgentProfile.default` (at most
  one; set only by an explicit gesture on the Profiles tab, never inferred). The
  generic **New Agent** command (`core.newAgent`) and a bare `silo agent run`
  launch it — falling back to the first profile in list order when none is
  flagged.

_Avoid_: "agent config" / "agent preset" (it is a launch recipe, not the
agent's own configuration); conflating asserted `assumedAgentId` with observed
`agentId`.

**Opening Prompt** (RFC 0033 phase 3) — the text a profile launch hands the
agent **on its launch line**, so the agent starts already working on something.
An _opening_ prompt precisely because it rides the launch: there is no way to
send a second one to an agent that is already running, and building that would
be the agent-agnostic runner the proposal rejects outright. Reachable only
through `ctx.agents.profiles.launch({ prompt })`.

The governing rule is **refuse rather than approximate**: a prompt Silo cannot
quote exactly is never typed, no agent is started without it, and the caller is
told why as a typed `PromptRefusal` — the same discipline `configDirEnvVar`
settled in phase 1, since a mechanism that looks like it worked and silently
didn't is worse than one that isn't there. The payload rides a **quoted
heredoc** (POSIX) or an exact single-quoted literal (fish), so shell expansion
is dead by construction rather than by escaping; it is _sanitized_ first,
because the bytes are typed into a **line editor** where ESC fires keybindings,
a lone CR submits the line, and a tab completes.

- **Prompt Delivery** (`AgentDefinition.promptDelivery`) — the sealed-catalog
  fact saying how an agent takes one: `{ kind: "argv" }` (positional) or
  `{ kind: "flag", flag }`. Established by empirical recon, not from `--help`
  and never guessed from the command text. The distinguishing question is not
  "does it accept prompt text" but "does it accept prompt text **and stay
  interactive**" — a mode that prints and exits is a no. `undefined` is a
  deliberate no, and the profile is then refused a prompt.
- **Shell Dialect** (`"posix" | "fish" | "unsupported"`) — which exact quoting
  rule applies to the shell a terminal will actually run. Decided **once per
  launch**, at registration, and carried on the pending launch, so the precheck
  and the drain cannot reach different conclusions. `"unsupported"` is an
  answer, not a gap: it refuses.

_Avoid_: "initial message" / "seed prompt" (use Opening Prompt); calling a
refusal an error (it is a returned value, not a throw); "sending a prompt to an
agent" for anything but the launch line.

**Prompt Turn** — one full request/response exchange on a **Chat Session
Connection**: `AgentSessionHandle.prompt(blocks)` sends it and resolves with
an `AgentPromptResult` (a stop reason) once the agent finishes. Distinct from
an **Opening Prompt**, which rides the launch line and has no reply to wait
for — a Chat session can run many Prompt Turns, one at a time, over its life.
**Witnessed** and `needsAttention` are keyed on when a Prompt Turn finishes.
_Avoid_: "message" alone (ambiguous with a single `AgentSessionUpdate` chunk
inside the turn's stream); "request" (an ACP `session/prompt` call is the
wire mechanics; a Prompt Turn is the whole exchange it starts).

**Agent-Initiated Turn** — a turn on a **Chat Session Connection** that the
host never asked for: the agent starts working with no **Prompt Turn** in
flight, and the inbound `session/update` stream is the only evidence it is
happening. Routine rather than exotic — Claude Code's harness re-invokes the
agent in-process whenever a background task notifies (a monitor firing, an
async subagent finishing), and the adapter streams that whole turn at the
client. The protocol gives it no boundaries of its own: ACP reports a stop
reason only as the answer to `session/prompt`, so the host infers the start
(a work-bearing update arriving with no prompt in flight) and takes the end
from a **Turn End Marker** where the agent sends one, or from quiescence where
it does not. `chat-turn-signals.ts` owns that reading; the shared turn core
(`agent-turn-model.ts`) sees an ordinary turn either way. _Avoid_: "background
turn" (the turn is in the foreground of its session; what is in the background
is the task that triggered it); "subagent turn" (a subagent is one thing that
can trigger one, not the category).

**Turn End Marker** — the frame by which an agent declares one of its turns
over, outside the ACP stop-reason path. `claude-agent-acp` stamps exactly one
`usage_update` per turn with a `cost`; **the cost is the marker**. It may also
carry a `_meta["_claude/origin"]` naming the provenance (`"human"` for a
**Prompt Turn**, `"task-notification"` for an **Agent-Initiated Turn**), but
that is diagnostic colour the adapter omits on some Agent-Initiated Turns —
reading the marker as "the origin field" left a production tab wedged in
_Working_ with no turn end it could ever see. Vendor-namespaced, so it is
quarantined in `chat-turn-signals.ts` and never named by the turn core; an
agent that sends none simply has none, and the host falls back to quiescence.
Whether a given session's agent marks its turns is **learned**, not configured
— the first marker arrives at the end of the user's first Prompt Turn, before
any Agent-Initiated Turn can occur — and learning it **widens** the quiescence
window rather than retiring it, so a missing marker costs a late turn end
rather than no turn end. _Avoid_: "stop reason" (that is the ACP response to
`session/prompt` and exists only for a Prompt Turn).

**Chat Session Connection** (`ctx.agents.sessions`, `AgentSessionHandle`,
RFC 0038 phase 2) — the live handle an extension holds on a **Chat session**.
`connect(profileId)` spawns the agent for a user-authored `chat` **Agent
Profile** (never a command an extension supplies), runs the Agent Client
Protocol `initialize` + `session/new` handshake, and returns a handle to
`prompt` / `cancel` / `dispose` and to watch via `onUpdate` / `onPermission`.
Unlike an **Opening Prompt**, a **Prompt Turn** here is a full request/response
exchange and there can be many in one session. The whole surface is gated on
the `"agents"` permission (RFC 0039 retired the earlier `chatAgents` setting;
a trusted built-in is exempt from declaring it); `connect()` rejects without
it. The same session is registered into `ctx.agents` as an `AgentInfo`
(`kind: "chat"`), its `activity` / `needsAttention` derived from the turn
lifecycle — a `session/request_permission` or an `elicitation/create` sets
`activity: "blocked"` and `needsAttention` directly, unconditionally (see
**Witnessed** above).
_Avoid_: "ACP client" / "ACP session" in user-facing text (Silo says _Chat_);
calling `connect()` a "launch" (a launch is the Terminal-profile verb).

**Question** (`AgentElicitationRequest`, RFC 0062) — the agent asking the user
something **structured**, rather than asking permission: one or more prompts,
each a single-select, multi-select, free-text, boolean or number, and each with
its own optional free-text "Other" box whose answer overrides the selection. On
the wire it is the Agent Client Protocol's `elicitation/create` (form mode), and
Claude's `AskUserQuestion` tool becomes one; in user-facing text Silo says
_question_, never "elicitation" (the same rule RFC 0038 set when it rejected
naming anything "ACP"). A Question sets `activity: "blocked"` exactly as a
**Permission Request** does — the value is deliberately shared, since nothing a
consumer renders differs between them. Distinct from a **Permission Request**,
which is one flat choice about running a tool: a Question cannot be flattened to
buttons without producing a wrong answer for anything but the single-select
case. Auto Accept (RFC 0047) deliberately never answers one — there is no safe
answer to invent. A Question is also a **row of the Transcript**, not only a
live request: it is journaled when asked and again when it settles, so a
restored conversation can still show what was asked and how it ended.
_Avoid_: "elicitation" in the UI; "prompt" (that is the user's message to the
agent); treating the free-text fallback as a degraded answer (it is
first-class — the agent prefers it over a selection)

**Interrupted Question** (`AgentElicitationResolution` `"interrupted"`, RFC
0062 follow-up) — a **Question** that was still open when its **Chat session**
went away: a webview reload, an app restart, a closed panel. Silo records the
resolution itself, because no answer ever reached the agent and none can now —
the reply path died with the session that carried it. It is the one resolution
the user did not choose, and the only one the Transcript explains rather than
just labels ("This was never answered — the agent never got a reply. Send a
message to carry on"); the wording names no cause, since a reload is only the
most common one. A session restored with one comes back `activity: "blocked"`
and `stale`, since the conversation genuinely is still waiting on the user even
though no process is.
_Avoid_: "lost"/"expired" (the question is not gone — it is on the record,
unanswered); "cancelled" (that is the user deliberately aborting the tool
call); offering answer controls on one (there is no request left to answer)

**Transcript** (RFC 0038 phase 3) — the rendered conversation of a **Chat
session**: the agent's streamed text, its thinking, its tool-call rows, its
plan, and any inline permission request, projected from the `onUpdate` stream.
A **Terminal session** has no transcript — it has _scrollback_, which the agent
itself drew and Silo cannot decompose.
_Avoid_: "chat log" / "history" (history is the agent's own stored
conversations, which Silo reaches via `session/load`, not what is on screen);
"output" (that is the Output panel).

**Prompt Rail** (`prompt-rail.ts`, `PromptRail.tsx`) — the column of thin
dashes down a **Transcript**'s right edge, one per user prompt in order, for
getting back to an earlier question in a long conversation. Faint at rest; the
dash under the cursor lengthens and darkens with its neighbours tapering off,
a preview of that prompt follows the cursor, and clicking scrolls the
Transcript to that **Prompt Turn**. Appears once a conversation has three or
more prompts. A pointer affordance only — it duplicates content already in the
Transcript, which stays the accessible path.
_Avoid_: "minimap" (it is positional in the prompt sequence, not a scaled
picture of the content); "scrollbar" (the scroller has its own, and the rail
does not track the viewport); "timeline".

**Prompt Bubble** (`PromptBubble.tsx`, `prompt-collapse.ts`) — how a user
prompt is drawn in a **Transcript**: the text and its attachment chips on
their own background, with the hover-only time-and-copy row outside it. A
prompt longer than `PROMPT_COLLAPSE_MAX_LINES` is **collapsed** — clipped to
that many lines, its cut edge faded, with a **Show more** / **Show less**
toggle under it — so a pasted log or spec doesn't bury the reply it asked
for. Collapsed is the resting state and is per bubble: expanding one says
nothing about the next, and nothing is persisted.
_Avoid_: "truncated" (nothing is dropped — the full prompt is one click
away); "folded" (that is what a **Tool call group** does to sibling rows).

**Tool call group** — a run of `TOOL_GROUP_THRESHOLD` (6) or more consecutive
tool-call rows in a **Transcript** with no diff-producing call among them,
folded under one collapsible header (`ToolGroupEntry`, produced by
`foldToolRuns` in `transcript-model.ts`) instead of one row per call, so a long
burst of grep/Read-shaped calls doesn't dominate the panel. A diff-producing
call (an Edit/Write) always breaks the run and renders in full on its own;
folding resumes only after another qualifying run follows it. A call that
ended `"failed"` forces its group open — never foldable behind "N more,
expand to see them all" — so a failure is never hidden. A **Dispatch** and a
**Delegated call** (RFC 0055), and a **Backgrounded call** (RFC 0058), break
the run on the same principle: a running shell folded into a settled-looking
`"14 Shell"` header is exactly what the reader was looking for. Purely a
render-time projection, recomputed by `foldToolRuns` on every render rather
than stored: `Transcript.entries` never contains one.
_Avoid_: "tool call" for the group itself (a group holds several); letting an
errored call stay inside the fold.

**Delegated work** (RFC 0055, extended by RFC 0057) — work a **Chat
session**'s agent handed to another agent instead of doing itself, and the
umbrella term for everything a **Transcript** can say about it. Each noun below
is a modelled field, never a wire spelling:

- **Dispatch** (`subagent`) — the tool call the agent used to _start_ a
  subagent. Rendered `Agent(<its own description>)`.
- **Subagent** / **delegated worker** (`AgentToolCall.subagentId`,
  `AgentSessionUpdate.subagentId`, `AgentDelegation.subagentId`) — the agent a
  **Dispatch** handed work to. The two words are interchangeable: "subagent" is
  the protocol's and the vendor's term and is what the code uses; "delegated
  worker" is the clearer phrase for prose about _which_ agent did something. One
  id names it everywhere, and the same noun has deliberately different
  **subjects** depending on where it sits: on a dispatch it is the worker that
  call _delegated to_; on an update it is the worker that _authored_ the frame.
  That pair is the **join** the whole feature turns on.
- **Handed off** (`handedOff`) — the property of a call whose reported status
  describes the **hand-off**, not the work: the vendor settles a dispatch to
  `"completed"` seconds after handing off, while the delegated work runs on.
  A handed-off row is a **third row state** alongside running and settled, and
  never renders as finished.
- **Delegated call** (`parentToolCallId`) — a tool call a subagent made on a
  dispatch's behalf, resolved to its dispatch by id.
- **Delegated-work block** — a **Dispatch** drawn as a collapsible header with
  its **Delegated calls** gathered beneath it, so several concurrent subagents
  read as one block each instead of interleaving chronologically. A render-time
  projection scoped to **one turn** (`groupDelegatedCalls`), exactly as a **Tool
  call group** is: nothing moves in the transcript, and a call is never hoisted
  across a turn boundary, because a turn is a contiguous slice. A delegated call
  whose dispatch is in an earlier turn therefore renders in place, indented and
  carrying its dispatch's name as a label.

A dispatch is drawn with Silo's **agent glyph** and no kind label: the agents
probed all report a dispatch as kind `"think"`, which is both wrong (dispatching
work is not the agent thinking out loud) and redundant beside a title that
already reads `Agent(…)`.

Each of the above is a **durable fact about one frame, never revised**; they
arrive on _different_ frames of one call and the panel's reducer accumulates
them. **Liveness is still not one of them** — a row is history. What changed in
RFC 0057 is that liveness is now _derivable_ from a separate signal:

- **Delegation** (`AgentSessionUpdate.delegation`) — a **Subagent**'s lifecycle
  as its own agent reports it: `started`, then one of `completed` / `failed` /
  `cancelled` / `disconnected`. Arrives on the **parent's** session, not the
  worker's — it is the parent telling you about its delegate. Not keyed to a
  `kind`: consumers read this field, so the vendor spelling stays out of their
  control flow.
- **Parent / child session** (RFC 0057) — a **Subagent** runs as an ACP session
  of its own, and its frames arrive on a **child session id**. The host maps
  child to parent and routes them into the parent's **Transcript** and
  **Journal**; a frame on an id it cannot place is **dropped**, never
  attributed to the live session. One journal file per **parent**: a subagent's
  transcript has no meaning apart from the turn that spawned it.
- **Dispatch notice** — the one-line count of **outstanding** delegated work in
  the current exchange (dispatched minus finished), gone at zero. It counted
  dispatches and never came down before RFC 0057, because nothing said which
  agent had finished. Against an agent that reports no **Delegation** it falls
  back to exactly that older behaviour — absence of a finish is never read as a
  finish.

So a **Dispatch** row may now say _which_ worker finished and how, permanently;
the **notice** stays an aggregate and still never names an agent.

_Avoid_: "background task" / "async task" for delegated _agent_ work (a **Task**
in this glossary is Silo's own, and a **Background command** below is the shell
case); "running" for a handed-off dispatch (the dispatch is precisely what is
not running); naming a specific delegated agent in the **dispatch notice**;
calling a **child session** a session the user can open — it has no **Chat
session handle**, no tab, and no journal of its own.

**Backgrounded shell** (RFC 0058) — the shell half of the same problem
**Delegated work** solves for agents: the agent detached a command and kept
going, so its tool call reports `completed` while the command runs on.

- **Backgrounded call** (`AgentToolCall.backgrounded`) — the tool call whose
  command detached. Its `status` describes the _detaching_, not the work. The
  sibling of **Hand-off**, and **not a synonym for it**: a hand-off promises
  that nothing will ever report how the work ended, while a backgrounded call
  promises that something will. That is why a backgrounded row may ripple as
  running and then settle, and a **Dispatch** may do neither.
- **Background command** (`AgentBackgroundTask`, keyed by `asyncTaskId`) — the
  detached command's own lifecycle: `running` / `paused`, then one of
  `completed` / `failed` / `stopped`. Arrives on the session that started it
  even when the command was backgrounded inside a **Subagent**. `asyncTaskId`
  is the identity; the **tool call it belongs to is learned later**, on a frame
  after the announcement.
- **Shell notice** — the one-line count of **running** background commands in
  the current exchange, gone at zero. Distinct from the **Dispatch notice** and
  deliberately not merged with it: this count is known to be accurate, where
  that one counts what was dispatched.

A **Background command** routinely **outlives its turn** — 24 seconds, in the
capture the feature was built from — so nothing about it is gated on whether
the agent is working.

_Avoid_: "handed off" for a backgrounded call (it resolves; a hand-off does
not); treating a terminal state as final on first sight (an agent may correct
`stopped` with `completed`); keying a background command by its tool call (the
announcement carries none).

**Update stream** (`AgentSessionUpdate`, RFC 0038 Session 3.8) — the normalized
sequence of `session/update` notifications a **Chat Session Connection**
delivers through `onUpdate`, and the SDK's projection of the Agent Client
Protocol — **not** the wire format itself. Everything a **Transcript** must draw
is a modelled field (`text` / `content` for the message kinds, `toolCall` for
`tool_call` and `tool_call_update`, `plan` for `plan`); `raw` is the **escape
hatch**, carrying the untouched protocol object for the kinds deliberately left
unmodelled (`usage_update`, a vendor's `_meta`). `available_commands_update` is
no longer one of them (RFC 0040) — it lands on `AgentSessionHandle.commands`.
The distinction is the contract: **`raw` tracks the protocol, not Silo's
semver**, so a field inside it can change under a consumer with no SDK major,
while a modelled field cannot. Needing `raw` for something every Chat UI must
render is a reportable gap in the surface, not a workaround to write.
_Avoid_: "the wire format" for the update stream (they are deliberately
different things); "raw fields" for anything modelled.

**Chat session resurrection** (RFC 0042) — bringing a **Chat** Agent Session
back after its process died with the app: the panel persists
`{ sessionId, profileId, cwd }` in its **Dock Panel Record**, and on restore
reconnects the agent's own context over **resume** (no replay) or **load**
(replay), falling back to the **transcript journal**. The precise claim: the
_session_ — the transcript plus the ability to keep talking — resurrects; the
_process_ and any in-flight **Prompt Turn** do not. Inside a running app a
background Chat agent stays alive; after RFC 0042 Phase 2 it also survives a
webview reload; it never survives a quit.
_Avoid_: "session restore" (too close to workspace/layout restore), "keeping the
agent alive" (the agent process is exactly what does not survive).

**Transcript journal** (RFC 0042) — the app's own append-only record of a Chat
session, one **Update stream** entry (`SessionUpdate`) per line at
`<workspace-state-dir>/chat-sessions/<sessionId>.jsonl`. It is durable, typed
(not raw wire), and independent of the agent — so a panel paints instantly on
reopen and an agent that replays nothing still shows its history. Distinct from
the **frame log**.
_Avoid_: "history" (that is the agent's own store), "cache" (it is a
system-of-record, not a derived copy).

**Session reset** (RFC 0048) — ending a **Chat session** and starting a new one
in its place, discarding the old session's **transcript journal**: the agent
forgets the conversation and so does Silo. **Clear Session** is its user-facing
label, and ⌘⇧K, the transcript's Clear Session menu item, and a typed `/clear`
are all the same operation — each confirms first, unless the user has turned
that off. The inverse of the recovery path in **Chat session resurrection**,
which uses the same `session/new` mechanism to _carry_ a journal forward under
a working id.
_Avoid_: "clear the transcript" (blanking the view while the agent and the
journal remember everything is the behavior this replaced); "new session" (that
is the gesture, not the discard).

**Reserved slash command** (RFC 0048, ADR 0054) — a slash command Silo's
**Chat** panel answers itself rather than forwarding to the agent,
substituted into its `/` palette in place of the agent's own entry of that
name. `clear` is the only one, justified because Silo's **session reset** is a
strict superset of an agent's `/clear`: the same fresh context, plus the
journal. A convention of the Chat panel, not a platform mechanism — `ctx.agents`
hands every consumer the agent's command list unchanged, so a third-party Chat
UI forwards `clear` unless it opts in. See **Naming collision (RFC 0040)** for
the general rule that commands come from the agent.
_Avoid_: "host-reserved command" (neither the host nor the SDK knows the name
is reserved); "built-in command" (Silo's **Command** registry is a different
surface — these are composer slash commands); "override" (the agent's command
is replaced by a superset, not altered).

**Dormant Chat session** (`chatResumeState: "dormant"`, RFC 0042) — a **Chat**
Agent Session Silo knows about but has not connected to this run: its **Dock
Panel Record** exists and its last-known status was persisted, but no agent
process is alive and no `connect()` has run. This is what every Chat session in
a workspace the user has not visited since launch looks like, and listing it is
the point — the Agents navigator shows it with the title it last had, and
revealing it activates the workspace and the tab, which is what starts the
reconnect. Always `activity: "idle"`: there is no live turn to be working on.
The Chat counterpart of a Terminal session tracked from its terminal record
before anything attaches.
_Avoid_: "stale" (that is the soft, self-clearing doubt about a restored
_duration_ — a dormant session has no duration to doubt); "dead" (a dormant
session is expected to reconnect on open; `activity: "dead"` is structural and
does not); "cached session".

**Frame log** (RFC 0042 Phase 2) — a bounded in-memory buffer of the raw
JSON-RPC frames on one ACP connection, held in `acp.rs` with a pinned head (the
`initialize` / `session/new` responses) and a visible truncation marker. It
backs **reattach** across a webview reload: `acp_attach` replays it, then
streams live, bracketed the way RFC 0036 brackets PTY replay. Distinct from the
**transcript journal**, which is typed, durable, and the conversation-of-record;
the frame log is untyped, ephemeral, and exists only to re-sync a live
connection.
_Avoid_: conflating it with the journal; "transport buffer" (it is protocol
frames, keyed for id/answered tracking, not opaque bytes).

**Resume vs. load** — two distinct ACP agent capabilities, not one.
`session/resume` (gated on `sessionCapabilities.resume`) reconnects to a session
**without** replaying its history — fast, and the only resume path in ACP v2.
`session/load` (gated on `agentCapabilities.loadSession`) reconnects **and**
replays every prior turn as `session/update` notifications. Silo prefers
`resume` when both are advertised and renders the transcript from the
**transcript journal** in that case. `loadSession` and `session/list` are
universal across Silo's catalog, and `claude-agent-acp` 0.75.1 advertises
`resume` too (probed directly 2026-09-10 — the earlier "not on claude" reading
was Silo mis-parsing the capability, not the agent lacking it). See **Session
Discovery** below for what `session/list` itself is used for.
**How a capability arrives is not fixed**: `true` and a details object
(`resume: {}`) both mean supported, and the block may sit at the top level or
nested under `agentCapabilities`. Read presence, never `=== true`.
_Avoid_: "reload the session" for `resume` (it explicitly does not); treating
`canResume` on `AgentInfo` as either specific method — it means "one of them
works"; concluding an agent lacks a capability from one build's wire shape.

**Session Discovery** (RFC 0051) — asking a connected agent what other
sessions it knows about, via ACP's `session/list` (v1 stable, gated on
`sessionCapabilities.list`, exposed as `AgentSessionHandle.canList` /
`listSessions()`). Metadata only — `AgentSessionSummary`, `{ sessionId, cwd?,
title?, updatedAt? }` — never a live handle; picking one runs the ordinary
**Chat session resurrection** restore flow against its `sessionId`, exactly
as if the user had typed that id in themselves. The Chat panel's `/resume`
reserved command surfaces it, scoped to sessions matching the panel's own
`cwd`. Distinct from a **Dormant Chat session** (a session _Silo_ already has
a **Dock Panel Record** for) and from **Chat session resurrection** itself
(bringing back a session id Silo already knew) — Session Discovery is how a
session id Silo has never seen enters that vocabulary.
_Avoid_: "session history" (this is a live catalog query, not the
**transcript journal**); "reconnect" for the picker action itself (the picker
only _chooses_ an id — **resume** is what happens next).

**Reattach** (extended by RFC 0042) — re-establishing a client's connection to
a still-running session it lost hold of. Already the **Terminal session** word
for reconnecting to a daemon-held PTY after a restart; RFC 0042 Phase 2 gives a
**Chat session** the same word for reconnecting to a `acp.rs`-held ACP
connection after a webview reload, via the **frame log**. Reattach is a
same-process reconnect; **Chat session resurrection** is the cross-quit rebuild.
_Avoid_: using "reattach" for the cross-quit case (that is resurrection —
the process is gone).

**Chat panel** (`silo.agents-chat-panel`, `packages/extensions-silo/src/agents-chat-panel/`,
RFC 0038 phase 3) — the bundled center-dock surface that holds one
**Transcript** and its composer. One panel binds to one **Chat** Agent
Profile; switching the profile is a teardown, not a re-render. It is an
ordinary bundled extension built on `ctx.agents.sessions` and
`@silo-code/sdk` alone — deliberately claiming no privilege a third-party
Chat UI lacks — registers unconditionally (there is no `chatAgents` gate;
RFC 0039 retired it), and is disabled and replaced the same way as any other
`silo.*` extension. Was `core.acp-chat` until RFC 0039 moved it to
`examples/extensions/acp-chat` (`silo.acp-chat`) for release-free iteration;
Session 8 of the Agent Sessions sprint moved it back in-tree under its
current id for the same property with Vite HMR.
_Avoid_: "ACP panel" (Silo says _Chat_); "agent panel" (that is the
`silo.agents` Navigator view, which lists every Agent Session); calling it the
Chat session — the panel is the UI, the session is the running agent.

**Control density** (`ControlDensity`, `control-density.ts`) — how much of the
Chat composer's **control row** (the profile pill, Attach, one pill per
advertised session control, Auto Accept, Context, Send) is drawn at the width
the dock actually gives it. Three steps, roomiest first: `full` (everything,
Context reading `222.5k/1000k (22%)`), `condensed` (the same controls, Context
down to `22%`), `compact` (the pills collapse into the **status line**). The
density is **measured, not a breakpoint** — the row's floor depends on how many
controls the agent advertised, which is a runtime fact, so hidden width probes
report what each density needs and the roomiest fitting one wins, with
hysteresis so a drag across a threshold doesn't oscillate.
_Avoid_: "responsive mode" / "breakpoint" (the point is that it isn't one);
"collapsed" for `compact` (a collapsed Panel is a layout state — see Panels &
Docking).

**Status line** — the Chat composer's control row at `compact` density: one
line of text (agent name · the current values as a summary · context
percentage) that opens the same choices in a menu. Nothing is lost at this
density, everything is one click further away.
_Avoid_: "status bar" (that is the host chrome along the window's bottom edge);
"breadcrumb" (the dock frame's cwd strip above the panel).

**Agent Profile is the launch vocabulary; Catalog Agent is the identity
vocabulary; Terminal Kind is neither.**

- **Catalog Agent** (`AgentDefinition.id` in `AGENT_CATALOG`: `"claude" |
"codex" | "cursor" | "copilot" | "grok" | "omp" | "pi" | "opencode"`): a
  classification against the sealed catalog. `"omp"` and `"pi"` are
  **separate** catalog agents, not one "pi family" — OMP is a fork with its
  own binary, config home, and resume syntax (RFC 0037), and collapsing them
  would put Silo's hook in the wrong directory and offer the wrong resume
  command.
- **Terminal Kind** (`TerminalKind`: `"shell" | "claude" | "pi"`): the
  `"claude"` / `"pi"` values are **deprecated** (RFC 0033). Nothing creates
  them, a persisted record carrying one is normalized to `"shell"` at load, and
  `ctx.terminals.create({ kind: "claude" | "pi" })` now creates a `"shell"`
  terminal (launching a matching profile if one exists). `AgentInfo.kind` no
  longer carries Terminal Kind at all — as of RFC 0038 it is the Agent
  Session discriminator (`"terminal" | "chat"`).
  _Avoid_: "agent type" or "agent kind" alone (ambiguous); treating Terminal
  Kind as either the launch or the identity vocabulary — it is a vestige.

**Identity provenance** — how Silo comes to believe an Agent Session is a
particular Catalog Agent. Three sources, in decreasing certainty:

- **Observed** (`AgentInfo.agentId`) — a Terminal session's identity, proven
  live from OSC/output signals against the sealed catalog. A terminal is
  upgraded to `isAgent: true` and given an `agentId` only once detection says
  so.
- **Declared** (RFC 0038) — a Chat session's identity, stated by the agent
  itself at `initialize`. Accepted, and _not_ a reopening of sealed detection
  (ADR 0028): a Chat session has no classifier to diverge, so there is no
  ambiguous signal for several consumers to disagree about.
- **Asserted** (`AgentProfile.assumedAgentId`) — a user's claim on a profile
  ("this launches Claude"). Picks the menu icon and the config-dir env var;
  **never** written into `AgentInfo.agentId` or used to seed `isAgent`.

> Earlier gaps this note recorded — `"pi"` terminals marked `isAgent: true` by
> Terminal Kind with no catalog entry — closed when pi joined `AGENT_CATALOG`
> (ADR 0041); the Kind values themselves retired as launch vocabulary in favour
> of Agent Profiles (RFC 0033).

**Sealed** (detection):
There is no public `registerAgent` / detector-registration API — `AGENT_CATALOG`
is host-internal, and every agent Silo recognizes is one entry in it (ADR 0028).
_Avoid_: Pluggable, extensible detection (explicitly rejected)

**Agent module** (`agents/<id>.ts`):
A host-internal file for a Catalog Agent with non-trivial runtime quirks
(node-wrapped argv0, fake shell OSC, settings-gated activity, in-process
hooks). Holds the catalog entry, agent-specific detectors, and declarative
`runtime` policy. Simple agents stay thin entries in the catalog index — no
forced one-file-per-agent symmetry (ADR 0042).
_Avoid_: Per-agent module for every agent (Claude/Codex-style entries are
mostly data)

**Runtime policy** (`AgentDefinition.runtime`):
Declarative host behavior for quirky agents: e.g. suppress shell-integration OSC
once identified, stamp identity from a detector, declare `processArgsMarkers`
for node-wrapped argv0. Distinct from **Install Strategy** (resume hook shape)
and from **extra settings toggles** (opt-in agent config prerequisites for
activity detection). Applied generically by the host — no agent-id string
branches in `agents-service.ts` (ADR 0042).
_Avoid_: Pi-specific branches in shared host files; conflating runtime policy
with resume or install metadata

**Activity** (`AgentActivity`):
What an agent is currently doing, classified from OSC/output signals (Terminal)
or the ACP turn lifecycle (Chat): `"none"` (no agent activity observed) |
`"working"` | `"idle"` (finished its last turn, waiting for input) | `"error"`
| `"blocked"` (Chat only — stalled awaiting a user answer: a
**Permission Request** or a **Question**; unlike
`"dead"` this is never ambiguous chrome, so it is never suppressed) | `"dead"`
(backend confirmed gone after an unclean shutdown; nothing self-resolves
this). Purely a fact about the agent — independent of whether anyone is
looking. Distinct from `AgentInfo.stale`, a separate, soft, self-clearing
signal that a normally-chatty agent has gone quiet for a while — `"dead"` is
a hard, confirmed fact and does not self-clear.
_Avoid_: Status (too vague), waiting/done (an earlier design conflated viewer
state into this field itself; see Needs Attention)

**Needs Attention**:
The separate, viewer-dependent "finished, go look" flag: set only if the
terminal wasn't the active one the instant the agent went idle, cleared only
by acknowledging. Watching a terminal live when its agent goes idle never sets
it — already seen needs no acknowledgment.
_Avoid_: Unread, pending (prefer "needs attention" to match the field name)

**Stale**:
A soft, self-clearing signal: a restored `working`/`needsAttention` duration
followed a gap long enough it can't be fully trusted. The next live signal
clears it automatically. Distinct from `activity === "dead"`, which is hard
and terminal (nothing clears it but a fresh session on the same terminal id).
_Avoid_: Dead, expired, disconnected (all imply the hard, non-self-clearing case)

**Resume** (exact resume):
Reproducing the precise command to reattach to a specific agent session
(`resumeCommand`), as opposed to a generic "an agent was running here" note.
Requires a resolved Session Id. Each Catalog Agent declares one `AgentResume`
strategy: `hook` (an installable SessionStart-style hook Silo can wire up),
`session-file` (reads the agent's own live session registry — currently only
Grok), or `none` (no exact-resume path; the terminal only ever gets the
honest, id-less generic hint).

**Install Strategy** (`HookInstallStrategy`):
For a `hook` agent, the on-disk shape Settings → Agents writes: the merge
algorithm and the file it applies to. `claude-settings` (Claude, Codex),
`cursor-hooks-json`, `copilot-hooks-dir`, and `pi-extension` — the last being
the one whose "config" is a Silo-owned TypeScript file rather than data,
because pi has no shell-command hooks at all (ADR 0041).
_Avoid_: Installer, adapter (prefer the field name); calling `pi-extension`
a plugin (it is Silo's hook, wearing pi's only available shape)
_Avoid_: Reconnect, restore (prefer "resume" to match the CLI verb every
catalog agent itself uses)

**Session Id**:
The exact identifier for the agent running in a terminal. Present only once an
opt-in hook (or, for Grok, its native session file) reports it — Silo never
infers one by directory/recency, since that can silently resolve to the wrong
session.
_Avoid_: Terminal id (a different, always-present identifier), Agent id
(prefer Catalog Agent id, e.g. `"claude"`, for the stable catalog key)

**Agent Tool** (RFC 0070, ADR 0061):
A tool **Silo** offers an agent, as opposed to one the agent brought with it —
served over MCP from the **Agent MCP Endpoint** below. The distinction that
matters: the agent's own tools act on the world (files, commands), while an
Agent Tool acts on **Silo** — opening a tab, seeding a session, rendering a
**Rich Block**. Note the direction of the arrow: the agent is the _caller_
here, which is the opposite of every other `ctx`-shaped capability in this
glossary. Each tool is named for what it does (`render_ui`, `render_ui_help`,
`silo_echo`), since the agent namespaces the server for the user anyway
(`mcp__silo__render_ui`) and a `silo_` on every name repeats it.
_Avoid_: MCP tool (ambiguous — the user's own MCP servers also serve those);
"Silo's tools" for the design-system kit (that is the **Kit**, under Platform
Architecture); **Silo tool** (the informal alias used in code comments and in
ADR 0061 — same concept, but prefer the glossary's term in docs and in new
prose, since "Silo tool" reads as "a tool for working on Silo")

**Agent MCP Endpoint**:
The loopback HTTP server Silo runs so a Chat session's agent can call an Agent
Tool. One per app, ephemeral port, with a **per-connection token** handed to
exactly one agent process in its `mcpServers` entry. The protocol is terminated
in the Host, not in Rust, because an Agent Tool's whole purpose is reaching
host state.
_Avoid_: MCP server (reserve for a server the _user_ configured, which Silo
consumes rather than serves); tool server

**Tool Gate** — _withdrawn, kept so the name is not reused_:
A Silo-owned consent step before an **Agent Tool** runs. Built and then
**dropped the same day** (ADR 0061's amendment, 2026-12-08): an MCP
`tools/call` is synchronous with a hard vendor ceiling, so it cannot wait for a
person, which makes the shape unbuildable rather than mistunable. An Agent Tool
is now an ordinary tool, governed by the **agent's own** permission model, and
Silo raises no prompt of its own. The accepted gap: claude and copilot ask per
call, while codex, cursor and opencode ask nothing at all.
_Avoid_: using this term for anything current; "Silo asks first" (it does not);
Permission request (that is the agent asking Silo — the other direction)

**Handoff** (`silo_handoff`, RFC 0070 phase 2a):
An **Agent Tool** that opens a new Chat tab with text already in its composer,
and returns. The user presses send, so **nothing reaches a model until a human
acts** — which is what lets it ship under the no-consent position above. Silo
owns no session for it: the tab is an ordinary Chat panel with an ordinary
lifecycle.
A handoff is **not** a Spawned Thread: the distinction is whether Silo owns a
child session, and a handoff does not, which is why it needs no registry, depth
cap or completion route.
_Avoid_: Delegation, subagent, spawn (those are the Spawned Thread, which
prompts a model unattended); "transfer" (that is RFC 0060's session transfer, a
different thing)

**Prompt Macro** (RFC 0070 phase 2a):
A composer `/`-command that **expands into the user's turn and is sent**, rather
than being answered by the panel. `/handoff` is the first and so far only one:
it expands into an instruction to summarize the work in hand and call the
`silo_handoff` **Agent Tool**, with anything the user typed after the name
riding along as their own instructions.
The contrast is with a **Reserved Command** — `/clear`, `/resume` — which the
panel answers itself and the agent never sees. A macro exists where Silo knows
_that_ something should happen but cannot write the payload: only the model can
summarize the conversation it is in. Its expansion **leads with the line the
user typed**, which is what lets a transcript bubble fold it back to that line
even after a journal replay, with nothing extra persisted.
Because a macro is _sent_, it lives under the agent's `/` namespace as well as
the composer's, and **its expansion may never begin with `/`** — an adapter
dispatches on a prompt's first token and answers "Unknown command" without ever
reaching the model. So the leading line is prefixed out of command position and
the prefix stripped for display.
_Avoid_: Reserved command (the agent does see a macro); "alias", "shortcut",
"snippet" (those suggest pure text substitution with no instruction of Silo's
own); Slash command (the umbrella term for everything in the palette, including
the agent's own)

**Rich Block** (RFC 0067):
A visual the agent composed — chart, table, metric row, status list, form —
rendered inline in a Chat transcript from Silo's own components, and openable
in its own center-dock tab. Written by the agent in **OpenUI Lang** and passed
to the `render_ui` **Agent Tool**; the panel draws it from the call's streaming
_input_, so a block appears as the agent asks for it rather than after a round
trip. One name for the artifact, whichever route produced it (a tagged
`openui-lang` fence still renders as a fallback).
_Avoid_: **visual block** (what the agent-facing palette calls it, on purpose —
"visual" is the word that makes a model reach for it; Silo's own code and docs
say Rich Block); bare "block" (collides with a prompt's **content block**);
"generative UI" (the technique, not the thing on screen); widget, card

### File Links

**Link Span**:
A run of characters in Chat transcript text or terminal output that Silo marks
as openable — underlined, activated with ⌘/Ctrl-click. A span has the text it
_covers_ and the `href` it _opens_, which differ whenever the written form is
not the path itself (`Blog\ Posts/a.md`, a percent-encoded `file://` URL).
_Avoid_: Match (that's the regex's half of it), hyperlink (a URL is only one
kind of span)

**Known Path**:
A path Silo did not have to read out of text — the agent said it outright, in
an ACP tool call's `locations`, its diff, or its tool input. Exact by
definition, so it outranks any heuristic reading of the same characters
(RFC 0066).
_Avoid_: Resolved path (that's the absolute path an open resolves to), detected
path (a Known Path is the opposite of detected)

**Candidate Ladder**:
The readings an ambiguous Link Span could have, longest first — the span, then
the span plus each following word. Exists because text alone cannot say where a
path with spaces ends; the filesystem picks the rung (RFC 0066).
_Avoid_: Guesses, variants (the ladder is ordered, and the order is the rule)

**Verification**:
Asking the filesystem which rung of a Candidate Ladder is real, on **hover and
activation only** — never while rendering, which is the rule that keeps a large
transcript's rebuild (RFC 0050) free of I/O. Verification may only _extend_ a
span, never shrink one, which is why the matcher stays conservative.
_Avoid_: Validation (nothing is rejected — an unverified span still links)

### Terminal Environment

**Terminal Identity**:
The facts a Silo-spawned session is told about itself, stamped into its
environment as `SILO`, `SILO_TERMINAL_ID`, `SILO_WORKSPACE_ID`,
`SILO_WORKSPACE_PATH`, and `SILO_BIN` (RFC 0028). `SILO_TERMINAL_ID` is the
**tab** (`TerminalRecord.id`), not the Session Id — a tab keeps its id when its
shell is killed and recreated, which is what makes it correlatable.
**Set once, at session creation, and never revisited** — a session outlives app
restarts and reattaching does not re-create it. Only facts that are true for the
terminal's whole life may go here; anything describing what is _running right
now_ would start lying the moment the user quits it, and belongs on the launch
line instead.
_Avoid_: Terminal env (too broad — that's the whole environment, most of it
inherited), session identity (the Session Id is a different thing)

**Reserved Namespace** (`SILO*`):
Host-owned environment keys. Caller-supplied variables under this prefix are
dropped by the host on both `spawn` and `exec`, and the drop is logged. The
point is not tidiness: agent hooks gate on `SILO_TERMINAL_ID`, so a value any
extension could set would defeat the guard that scopes Silo's instrumentation to
Silo's own terminals.
_Avoid_: Protected/private variables (they are readable by anyone inside the
terminal — the reservation is on _writing_ them)

**Session Environment**:
The env map assembled for one session: the caller's variables, minus reserved
keys, plus the stamped Terminal Identity. Built by `buildSessionEnv`, carried to
the daemon as one JSON variable, and applied in the session's own child process
so a per-session fact never lands on the daemon that owns it.
_Avoid_: Spawn env (the map is also the reattach-surviving state, not just a
spawn argument)

**Replay** (of a session):
The scrollback a session host sends a client on attach, out of the bounded ring
it keeps for exactly this purpose. It is the session's recent past, not its
present — and on the wire it now says so, bracketed by `T_REPLAY_BEGIN` /
`T_REPLAY_END` so no consumer has to guess (RFC 0036). Everything above the
seam carries the distinction as an `OutputOrigin`, and `ctx` withholds replay
unless a subscriber opts in with `includeReplay`.
_Avoid_: Scrollback (that's the content; Replay is the act of re-sending it, and
Silo has a second, unrelated scrollback source in the persisted xterm buffer),
history (too vague), buffer (the ring, the persisted buffer, and xterm's own
buffer are three different things)

**Live Output**:
Bytes the session is producing now, as opposed to Replay. The distinction is
the difference between evidence and news: replayed bytes are legitimate
_evidence_ of what a terminal is running — often the only evidence, on a
terminal Silo has only just attached to — but only live output is _activity_,
and only activity may raise attention or ring a bell.
_Avoid_: Real-time output (nothing here is real-time in the scheduling sense),
new output (a replayed chunk is also new to the client that just received it)

### Worktrees

**Worktree**:
A git working tree of a repository — the main checkout or a linked one on
another branch — that Silo can open as a workspace folder.
_Avoid_: Clone (a separate repo copy), branch (the ref, not the directory)

**Main worktree**:
The primary working tree of the repository (git's main checkout). It cannot be
removed from Silo.
_Avoid_: Root worktree, primary worktree (prefer "main" to match git)

**Linked worktree**:
A non-main worktree of the same repository, typically on another branch.
_Avoid_: Secondary worktree, extra worktree

**Open alongside**:
Add a worktree's path as another folder in the current workspace so Files, Git,
and terminals see it next to existing folders — without switching workspaces.
_Avoid_: Open, attach, mount

**Close worktree view**:
Remove a worktree's folder from the workspace only. The worktree and its branch
stay on disk. "View" here means the open-alongside folder — not a Navigator
View. Distinct from Remove worktree (which deletes the directory).
_Avoid_: Close view, Close worktree (ambiguous with Remove), detach, unload

**Remove worktree**:
Delete a linked worktree's directory and git bookkeeping; the branch itself is
kept. Irreversible for uncommitted work when force-confirmed. The first confirm
states everything known up front — the lock (cleared as part of removing) and
whether there are uncommitted changes — but only **discarding** that work earns
a second confirm, because it's the one step nothing can undo.
_Avoid_: Delete worktree, destroy worktree

**Locked worktree**:
A worktree git has been told not to remove or prune (`git worktree lock`),
usually with a reason — the convention for a checkout on removable media or one
another tool depends on. Shown as a "locked" badge, with the reason as its
tooltip. Silo never locks a worktree on its own initiative — it reports locks,
and clears (then restores) one only in service of a Remove worktree the user
asked for.
_Avoid_: Pinned, protected, frozen

**Unlock worktree**:
Clear a worktree's lock so it can be removed or pruned again. Not a standalone
action: it's folded into Remove worktree, which states the lock in its single
confirm and names the button "Unlock and Remove". Unlocking is a step on the
way to removing, not a state users manage on its own — and not a second
decision to prompt for. If the removal it cleared the way for doesn't happen
(declined force confirm, failure), the lock and its reason are **restored** —
Silo never leaves a worktree it didn't remove unlocked.
_Avoid_: Release, force unlock

**Prune stale**:
Clear git bookkeeping for worktrees whose directories are already gone.
_Avoid_: Clean, garbage-collect worktrees

**Pending remove**:
A Remove worktree that has passed every confirm and is still deleting on disk.
The workspace folder is already closed; the operation is not cancelable.
_Avoid_: Background delete, queued delete

### Keybindings

**Keybinding**:
A single chord bound to a command. Each command has at most one effective
keybinding.
_Avoid_: Hotkey, accelerator (native-menu term only), shortcut (prefer for the
settings page name, not the binding itself)

**Keyboard Shortcuts**:
The Settings page where users browse and change keybindings.
_Avoid_: Keybindings page, keymap editor, hotkeys settings

**Chord**:
One simultaneous key combination (modifiers + key), e.g. Cmd+Shift+S. Not a
multi-press sequence.
_Avoid_: Sequence, key chord chain, chord progression

**Default keybinding**:
The chord an extension or menu declares for a command before any user change.
_Avoid_: Built-in shortcut, factory binding

**Override**:
A user-chosen chord for a command that replaces its default.
_Avoid_: Custom keybinding, remapping, user binding (prefer "override" when
contrasting with default)

**Unbound**:
A command the user has explicitly left with no chord, including clearing a
default.
_Avoid_: Disabled, removed command, cleared (prefer "unbound" / "remove
keybinding")

**Effective key**:
The chord that actually applies to a command right now — override if present,
otherwise default, unless unbound.
_Avoid_: Resolved key, active shortcut, current binding (ambiguous with
"selected row")

**Capture**:
The inline mode on a Keyboard Shortcuts row where the next chord pressed
becomes that command's override.
_Avoid_: Record, listen, key recording, rebind mode

**Reassign**:
Taking a chord from another command: the previous owner becomes unbound (or
loses that override) so only one command keeps the chord.
_Avoid_: Steal, conflict resolve, overwrite

**Reset keybinding**:
Drop the override so the command returns to its default (or to unbound if it
had no default).
_Avoid_: Restore, revert shortcut, clear override (prefer "reset" in the UI)

**Remove keybinding**:
Make a command unbound — no chord fires it, even if a default existed.
_Avoid_: Delete keybinding, clear shortcut, unbind (ok in prose; UI says Remove)

### Extension Storage

**Extension storage**:
The umbrella for everything Silo persists on an extension's behalf, in two
shapes: the key/value **bags** (`ctx.storage.global` / `.workspace`) and the
**storage directories** below. Always namespaced by extension id.
_Avoid_: Extension state (the host's own term for app state), extension data
(ok in UI copy for the files specifically — "Also delete its data")

**Extension storage directory**:
A directory the host owns on an extension's behalf, at
`<userConfigRoot>/extension-storage/<extensionId>/`, for real data files rather
than settings-sized values. Reachable through `ctx.files` with no `fs:*`
permission. Two scopes: **global** (`global/`, shared across workspaces) and
**workspace** (`workspaces/<workspaceId>/`, keyed to workspace identity).
_Avoid_: Extension folder / extension dir (those are the installed **code** at
`extensions/<id>`), data directory, storage root (that's the shared
`extension-storage/` parent, not one extension's)

**Own directory**:
The short form used in host code (`PathScope.ownDirs`) for the storage
directories the calling extension may touch unconditionally — global always,
plus the active workspace's when one is open.
_Avoid_: Sandbox dir (it isn't a sandbox — see ADR 0015), private dir

### Tasks

Vocabulary for the `silo.tasks` extension ([RFC 0031](proposals/0031-tasks-extension/proposal.md)),
which ships in the external `silo-extensions` repo.

**Task**:
A unit of work someone intends to do — "what to do next / what's blocked". Bound
to the _intent_, never to an agent run: a Task exists before any agent is
started and after any branch is merged. (Six of the twelve tools RFC 0031
surveyed use "task" the other way, as a synonym for an agent session — Silo does
not.)
_Avoid_: Using "task" for an agent session, a worktree, or a CI job

**Task vs Follow-up**:
Adjacent enough that users will conflate them — the glossary draws the line. A
**Follow-up** (`silo.follow-ups`, [RFC 0021](proposals/0021-follow-ups-extension-sdk.md))
is a _bookmark on a tab_ — "this editor / terminal is worth coming back to",
scoped to a workspace's open tabs and gone when the tab closes. A **Task** is a
_unit of work_ with its own record, lane, and priority, that outlives any tab
and any workspace. Marking a tab ≠ tracking work.

**Task Source**:
One resolved store of tasks, identified by its **locator** (a dedupe key — two
workspaces resolving to the same locator are one source). The provider (Silo,
and later Beads / dex) is an implementation detail _of_ a source. Since phase 2
the resolved set is one always-present, deliberately **unnamed** global source
plus one per **open** workspace — not just the active one. Tried naming it
("Personal", then "My Tasks") twice; both read as one odd option in a list of
workspace names, so it stays without a proper noun — a picker that needs
_some_ text for it (the composer's list dropdown) uses the placeholder word
"No list" (`lib/menus.ts`'s `NO_LIST_LABEL`) rather than naming the source
itself; everywhere that would otherwise display its name (`TaskDetail`'s
identity footer, a group header) shows nothing instead.
_UI word_: "List" — `TaskDetail`'s identity footer and the sheet's table
column both say "List", not "Source"; a table forces every header to be read
literally, which is what surfaced the Arrange menu still saying "Source" for
the same concept (fixed in the same change). The formal term stays **Task
Source**; "List" is the copy word for it, the way "Task" is the term and a row
just shows a title.
_Avoid_: "Beads workspace" reaching any UI — Beads' own term for its unit
collides with Silo's **Workspace**; the provider seam keeps it internal

**Tasks app**:
The **aggregated** task surface — every open workspace's list plus the personal
one, in a single list grouped by source. Two presentations of the same view
model — each keeping its **own** saved arrange/filter/sort settings, since the
narrow Navigator rail and the full-width sheet are arranged differently — with a
division of labour: the **Tasks** view
in the Navigator is the _list_ (pick a task), and the dock-anchored sheet
(`silo.tasks.open`) is where you _read and edit_ one — and, since the sheet's
list page grew a composer, where you can also **create** a task into any
resolved list, not only the active workspace's. Picking a task in the view
opens it in the sheet — a Navigator view never pages itself into a detail view.
Contrast the **Tasks panel**, which is _scoped_: the personal list plus the
**active** workspace's, drills in place, and creates only into that active
workspace (no list picker) — the sheet is no longer the only surface that
creates tasks, but it is the only one that lets you pick which list.
_Avoid_: "Tasks dashboard" / "global tasks" (the personal list is already the
"global" source — this is the cross-workspace one); calling the Navigator view
and the sheet two features (they are one surface, list and detail)

**Lane**:
The closed set `todo | in_progress | blocked | done` that every provider maps
its own statuses into. Distinct from `statusLabel`, which carries the provider's
_own_ word for display; Silo groups and sorts by lane, shows the label in
detail.
_Avoid_: "Status" for the closed set (that's the display label); "column" (no
board in phase 1)

**Ready**:
A task in the `todo` lane — nothing is blocking it and no one has started it.
The hollow-ring status glyph. The state an agent (or a person) picks work up
from.
_Avoid_: "Open" (ambiguous with not-done), "backlog" (implies a separate tier)

### Command Line

Vocabulary for the `silo` command's namespace ([ADR 0047](decisions/0047-cli-command-grammar.md)).

**CLI (the `silo` command)**:
The user/runtime binary that drives a running Silo instance from a terminal —
open a path, install an extension, run an agent profile. Its **primary consumer
is coding agents**, humans second, and that premise is what the grammar is
designed around. Distinct from the authoring scaffolder
(`create-silo-extension`).
_Avoid_: `silo-ext` (withdrawn, [RFC 0007](proposals/0007-extension-authoring-toolchain.md));
"the CLI" as if it were a standalone tool that answers on stdout — most of it
does not yet

**Canonical form**:
The one spelling of a capability: `silo <noun> <verb> [args]`. Host verbs match
`[a-z][a-z0-9-]*` and never contain a dot. Every capability has exactly one.
_Avoid_: Subcommand (too generic — verbs under a noun are subcommands too)

**Shorthand**:
A frozen top-level synonym for a canonical form, kept for human ergonomics —
`silo <path>` for `silo ws open <path>`, `silo install` for `silo ext install`.
A closed set that never grows.
_Avoid_: Bare verb / bare alias (describes the shape, not that it is sugar over
a canonical form); "the default command"

**Reserved noun**:
A first positional that is never a path — `ext`, `ws`, `agent`, `term`, `help`.
Closed set, grown only by amending ADR 0047. `./<noun>` and `silo -- <noun>`
always still address a folder of that name.
_Avoid_: Top-level command (collides with the shorthand path form)

**Execution mode**:
Who answers a command: **Local** (the binary itself), **Disk-read** (the binary,
reading ADR 0022's config tier — no GUI needed), **Forward** (the running app,
fire-and-forget, exit 0), **Control** (the running app, round-trip, real stdout
and exit code — the [Control API](proposals/0034-control-api.md)). The
dividing line: config lives on disk, live state needs Control. A command may be
**both**: `silo ws list` is Disk-read with a Control **overlay**, and the answer
records whether the overlay was applied so "not open" and "unknown because
nothing was running" stay distinguishable.
_Avoid_: IPC / RPC as a synonym for Forward (the dev automation channel,
[ADR 0012](decisions/0012-dev-automation-rpc.md), is a different surface);
"async" for Forward (the problem is that there is no answer, not that it is late)

**Control API**:
The request/response channel a `silo` command uses to ask a running instance
something and print the answer — an OS-gated Unix socket (Windows: named pipe)
in ADR 0022's runtime tier, one newline-delimited request and one response per
connection. Not reachable by a browser, a page, or the network; not reachable by
extensions, which have `ctx`. Distinct from the **dev automation RPC**
([ADR 0012](decisions/0012-dev-automation-rpc.md)), which is a loopback HTTP
server compiled out of release builds.
_Avoid_: "the CLI server" / "the daemon" (nothing long-running is added — the
app itself listens); "the IPC channel" (Silo has several)

**Envelope**:
The one JSON shape every Control response takes, on the wire and on `--json`
stdout: `v`, `ok`, then `data` **or** `error`, plus `silo` (version, identity).
`v` versions the envelope as a whole and changes only on a breaking change to
that shape; a command's own `data` is documented per verb and grows by adding
fields.
_Avoid_: Payload / result (those are `data`, the part _inside_ the envelope);
"the response format" when the per-command `data` shape is what is meant

**Op**:
One named entry in the Control API's **allowlist** — `status`, `ws.live`,
`agent.run`. A closed set: a name not in it is refused with `denied`, so the
channel never becomes a passthrough to whatever the host can do. Each op is
labelled **read** or **mutate**; the label is documentation and audit surface,
not a second runtime gate (there is only one principal behind a `0600` socket).
No op may require user confirmation — one that would is not admitted.
_Avoid_: Command (a `silo` command may send an op, send none, or send one only
as an overlay); endpoint / route (there is no URL space)

**Readiness**:
Whether a running instance's webview has registered its Control dispatcher and
can serve ops. Reported by `silo status` as `webview: "ready" | "starting"`, and
what `--launch` waits on. Deliberately **not** the same as the socket existing:
the socket is bound at process start, so its presence means only "the process is
alive" — which is what lets a wedged app be told apart from no app at all.
_Avoid_: "running" / "up" for readiness (an instance can be running and unable
to answer); "loaded"

**CLI workspace identity**:
How a workspace is addressed on the command line: the folder path of its primary
`folder` or an `extraFolders` entry — matched exactly, or by **containment** for
any path underneath it. `ws_<uuid>` is accepted wherever a workspace is named,
for machine callers that need a handle surviving a rename; `--json` returns it.
Never the display name, which collides.
_Avoid_: Targeting by name; treating cwd as the workspace (cwd resolves relative
paths, and is separately one fallback rung of workspace inference)
