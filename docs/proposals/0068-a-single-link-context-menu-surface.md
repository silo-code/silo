---
status: implemented
created: 2026-12-04
---

# 0068. One `link` context-menu surface, not one per host

## Summary

Replace the terminal-specific `"terminal/link"` context-menu surface with a
single `"link"` surface that every built-in link-rendering surface dispatches
to, and give non-privileged panels a declarative way to merge contributed rows
into their own menus. An extension registers "Open in Local Web Viewer" once
and it appears on links in the terminal and in the Chat transcript.

This unifies the **host's** link surfaces. It does not make menu surfaces
extension-definable — see "What this deliberately does not do".

## Motivation

Right-clicking a URL in a terminal offers "Open in Local Web Viewer".
Right-clicking the same URL in the Chat transcript offers nothing. Both render
the same link, detected with the same kinds (`"url"` / `"path"`), under the
same activation contract — [ADR 0027](../decisions/0027-terminal-link-policy.md).

Two independent things blocked it.

**The surface was named for its host.** `"terminal/link"`'s target was
`{ terminalId: string; kind: "url" | "path"; text: string }`. A chat link has
no `terminalId`, so the Chat panel could not dispatch to that surface without
inventing one and lying to every handler already registered.

**The read side was privileged.** `contextMenuEntriesFor` is exported on
`@silo-code/extension-host/internal` — `core.*` only — on the reasoning that
"building the merged menu rows for a surface is a core-extension concern (the
built-in surface owns its menu and appends these)". That assumed every
built-in surface lives in `core.*`. The Chat transcript is a built-in surface
in `extensions-silo`, which depends on `@silo-code/sdk` alone, so it could not
read contributions at all. The terminal only manages it because
`extensions-core` is inside the privileged graph.

The duplication was already visible: `agents-chat-panel/link-policy.ts` is a
verbatim copy of the terminal's `terminal-link-policy.ts`, carrying a comment
that says it is copied "because silo.\* cannot import that package", and it
exports an identical `ChatLinkKind = "url" | "path"`. The shared link contract
ADR 0027 describes is real; only the surface name treated links as a terminal
feature.

## Design

### The `link` surface

```ts
"link": { kind: "url" | "path"; text: string; source: LinkSource };

export type LinkSource =
  | { surface: "terminal"; terminalId: string }
  | { surface: "chat"; sessionId?: string };
```

Host identity moves into a discriminated union rather than a bare
`terminalId`. A handler that only wants the URL reads `text` and ignores
`source` — the Local Web Viewer case, and why it now works in both surfaces
from one registration. A handler resolving a relative `"path"` narrows on the
discriminant to find the working directory it resolves against, which only the
host knows.

`LinkSource` carries no `panelId` for chat. `DockPanelApi` does not expose a
panel's own id, and the session — not the panel — is what a chat link resolves
against. A `"panel"` member was considered and left out: nothing dispatches
one, and a union member no surface produces is a `when` clause that can never
fire.

### Merging contributions from a non-privileged panel

`ShowMenuOptions` gains `contribute`, and `MenuEntry` gains a
`{ type: "contributions" }` placeholder:

```ts
ctx.ui.showMenu({
  items: [openLink, copyLink, { type: "contributions" }, sep, ...generic],
  contribute: { surface: "link", target: { kind, text, source } },
});
```

The caller says _where_ the rows go; the host decides _what_ they are and how
they are grouped. The read side stays private, which keeps the two reasons it
was private intact: menu rows carry live `run` closures (handing an extension
an array of them is what RFC 0013's "serializable-boundary" rejection exists to
prevent), and grouping is only consistent while one place applies it.

This follows the precedent set for toolbars under RFC 0039: when a dock panel
outside the privileged graph needed contributed toolbar items, `Breadcrumb`
and `ContributedToolbar` moved _into the host_ so the chrome is drawn **for**
the panel, and the read side stayed private. Context menus are an easier case
— `ctx.ui.showMenu` is already a host call, so the merge happens where the
rendering already happens and no new boundary crossing is introduced.

An empty expansion leaves the menu exactly as it looked before contributions
existed: the placeholder is removed, a separator the caller wrote is kept
(it divides _their_ groups), and only separators left doubled or stranded at
an edge are tidied away.

`ShowMenuOptions<S extends MenuSurface = MenuSurface>` is generic so that
loosening `surface` later — when surfaces stop being a closed host-owned union
— is additive rather than breaking.

### Deprecation

`"terminal/link"` keeps working, unchanged, for everything registered against
it:

1. It stays in `MenuSurface`, `@deprecated` in TSDoc, pointing at `"link"`.
2. `contextMenuEntriesFor("link", target)` also collects contributions
   registered against `"terminal/link"`, but only when
   `target.source.surface === "terminal"`, adapting the target back to the old
   `{ terminalId, kind, text }` shape — so a legacy `when` and a legacy command
   both see the shape they were typed against, and neither fires for a
   non-terminal link. Net effect for an un-migrated extension: exactly today's
   behavior.
3. Legacy rows are appended below migrated ones with a separator between, since
   the two sets are grouped independently and a deprecated row sorting above a
   migrated one would be surprising.
4. Removal is a later change, once the registry shows no published extension
   registering the old surface.

### What this deliberately does not do

Menu surfaces remain a **closed, host-owned** union. A third-party panel that
renders links still cannot have a contributable link menu of its own — it can
_consume_ contributions for a host surface via `contribute`, but it cannot
_declare_ a surface others contribute to.

That is the larger version of this problem and wants its own RFC: namespaced,
extension-declared surfaces (`<extensionId>/<name>`), whose hard part is what
`MenuContext`'s typed target map means for a surface the host does not know.
The `contribute` design above is forward-compatible with it — the host is
already the party doing the merge.

## Alternatives considered

**Add `"chat/link"` and leave `"terminal/link"` alone.** Smallest diff, breaks
nothing. Rejected: it is the pattern that produced the problem. N surfaces
means an extension must enumerate every host, and each new one is an SDK
release plus an ecosystem-wide re-registration.
[RFC 0013](./0013-context-menu-contributions.md) already carries an
"implemented, one surface short" banner from the same drift.

**Dispatch `"terminal/link"` from Chat with a synthetic `terminalId`.** No SDK
change. Rejected: it makes a documented field a lie, and a handler using
`terminalId` to resolve a cwd or focus a terminal would misbehave in a way that
is hard to trace back.

**Make the read side (`contextMenuEntriesFor`) public.** Simplest possible fix
for the Chat half, and it mirrors what the terminal already does. Rejected for
the two reasons the read side was private in the first place — live closures
crossing the boundary, and grouping consistency — and because the toolbar
precedent had already answered the same question the other way.

**Wildcard surface matching (`"*/link"`).** Lets an extension subscribe to a
family without the host enumerating members. Rejected as over-general for six
surfaces: it weakens the per-surface target typing RFC 0013 got right, and the
typed `LinkSource` union reaches the same place with ordinary narrowing.

## Decision

Accepted and implemented.

- `"link"` + `LinkSource` added to `MenuSurface` / `MenuContext`;
  `"terminal/link"` deprecated with the compatibility shim above.
- `ShowMenuOptions.contribute` + the `MenuContributions` placeholder added, so
  a panel outside the privileged graph can offer contributed rows.
- The terminal dispatches `"link"`; the Chat transcript merges contributions
  into its selection menu.
- Local Web Viewer's "Open in Local Web Viewer" reaches chat links once it
  re-registers on `"link"` — a change in `silo-code/silo-extensions`, not here.
  Until it does, its existing `"terminal/link"` registration keeps working in
  terminals via the shim.

Open for a successor RFC: extension-declared menu surfaces.
