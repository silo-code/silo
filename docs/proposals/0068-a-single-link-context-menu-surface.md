---
status: draft
created: 2026-12-04
---

# 0068. One `link` context-menu surface, not one per host

## Summary

Replace the terminal-specific `"terminal/link"` context-menu surface with a
single `"link"` surface that every link-rendering surface in Silo dispatches
to. An extension registers "Open in Local Web Viewer" once and it appears on
links in the terminal, in the Chat transcript, and in whatever renders links
next — instead of registering once per host and silently missing the ones that
didn't exist yet.

## Motivation

Right-clicking a URL in a terminal offers "Open in Local Web Viewer". Right-
clicking the same URL in the Chat transcript does not. Both render the same
link, detected by the same kinds (`"url"` / `"path"`), under the same
activation contract — [ADR 0027](../decisions/0027-terminal-link-policy.md) —
and the user reasonably expects the same menu.

Two independent things block it, and only one of them is an SDK concern.

**The surface is named for its host.** `MenuSurface` is a closed union of six
string literals, and `"terminal/link"`'s target type is
`{ terminalId: string; kind: "url" | "path"; text: string }`. A chat link has
no `terminalId`. The Chat panel cannot route to that surface without inventing
one and lying to every handler already registered against it.

**The Chat panel collects no contributions at all.** The terminal calls
`contextMenuEntriesFor("terminal/link", …)` (`TerminalPanel.tsx:1307`) and
merges the result. `buildChatSelectionMenu`
(`packages/extensions-silo/src/agents-chat-panel/selection-menu.ts`) is a pure
builder returning a fixed array — Open Link, Copy Link, Copy, Select All,
Clear Session — with no contribution step. That half is a host fix needing no
SDK change at all.

The naming is already costing us. `link-policy.ts` in the Chat panel opens
with a comment saying it is copied verbatim from the terminal's
`terminal-link-policy.ts` "because silo.\* cannot import that package" — and
it exports an identical `ChatLinkKind = "url" | "path"`. The shared link
contract ADR 0027 describes is real; the surface name is the only thing
pretending it is a terminal feature.

Adding `"chat/link"` alongside `"terminal/link"` would fix today's complaint
and guarantee tomorrow's: every new link-rendering surface would mean another
`MenuContext` key, another SDK release, and another round of extensions
re-registering to catch up. [RFC 0013](./0013-context-menu-contributions.md)
already carries a "implemented, one surface short" banner for exactly this
kind of drift.

## Design

### The surface

One key replaces `"terminal/link"` in `MenuContext`:

```ts
"link": {
  /** What the link points at — the kind every link provider already reports. */
  kind: "url" | "path";
  /** The literal URL or path text. */
  text: string;
  /** Where the link was rendered, for handlers that need to scope or resolve. */
  source: LinkSource;
};
```

`LinkSource` is a discriminated union, open to extension by adding a member:

```ts
type LinkSource =
  | { surface: "terminal"; terminalId: string }
  | { surface: "chat"; panelId: string; sessionId?: string }
  | { surface: "panel"; panelId: string; kindId: string };
```

The discriminant carries what the old `terminalId` carried, without making it
a required field of every link everywhere. A handler that only wants the URL —
the Local Web Viewer case — reads `text` and ignores `source` entirely. A
handler that genuinely needs the terminal narrows on
`source.surface === "terminal"`.

This matters for `path` links in particular: resolving a relative path needs a
cwd, and the cwd comes from the source. Keeping that in the union rather than
flattening it keeps the resolution honest per surface.

### Dispatch sites

- **Terminal** — `TerminalPanel.tsx` changes its `contextMenuEntriesFor` call
  from `"terminal/link"` to `"link"` and wraps its id as
  `{ surface: "terminal", terminalId }`.
- **Chat** — `buildChatSelectionMenu` gains a `contributed?: MenuEntry[]`
  input, and `AcpChatPanel.tsx` supplies
  `contextMenuEntriesFor("link", { kind, text, source: { surface: "chat", … } })`.
  The builder stays pure: it receives the already-built rows rather than
  reaching into the host registry, preserving its unit-testability.

Placement follows the terminal's existing convention — contributed rows in
their own group, separated, below the built-in Open/Copy pair and above the
generic Copy / Select All block.

### Deprecation

`"terminal/link"` is published and third-party extensions use it (the Local
Web Viewer being the one we know of). It stays working:

1. `"terminal/link"` remains in `MenuSurface`, marked `@deprecated` in TSDoc
   pointing at `"link"`.
2. `contextMenuEntriesFor("link", target)` also collects contributions
   registered against `"terminal/link"`, but only for a target whose source is
   a terminal, adapting it back to the old `{ terminalId, kind, text }` shape.
   Old registrations keep seeing the shape they were typed against; they simply
   never fire for non-terminal links, which is exactly today's behavior.
3. Removal is a separate, later change once the registry shows no published
   extension still registering the old surface.

No extension breaks, and no extension is _required_ to update — updating is
what buys them the new surfaces.

### Scope note

This RFC does not add link _detection_ anywhere. It only unifies the
contribution point for links already detected and already rendered with a
context menu.

## Alternatives considered

**Add `"chat/link"` and leave `"terminal/link"` alone.** Smallest diff, ships
fastest, breaks nothing. Rejected as the primary design because it is the
pattern that produced the problem: N surfaces means an extension must know and
enumerate every host, and each new one is an SDK release plus an ecosystem-wide
re-registration. It also leaves the ADR 0027 shared-contract story only
half-expressed in the API. Worth reconsidering only if the deprecation path
below proves more expensive than expected.

**Let the Chat panel dispatch to `"terminal/link"` with a synthetic
`terminalId`.** No SDK change, which is genuinely tempting. Rejected: it makes
a documented field a lie, and any handler that uses `terminalId` to resolve a
cwd or focus a terminal would misbehave in a way that is very hard to trace
back. It also permanently cements a misnomer.

**A wildcard or hierarchical surface match (`"*/link"`).** Lets an extension
subscribe to a family without the host enumerating members. Rejected as
over-general for six surfaces: it weakens the per-surface target typing that
is the main thing RFC 0013 got right, and the typed `LinkSource` union gets
the same reach with ordinary narrowing.

**Make the Chat panel collect contributions but add no surface.** Half the
work, and useless on its own — there would be nothing registered for it to
collect.

## Decision

Not yet decided. Open questions for review:

1. **Is `LinkSource` worth the union, or should `source` just be
   `{ surface: string; id: string }`?** The union is more precise and narrows
   well, but it means every new link host edits a published type — a smaller
   version of the problem this RFC is solving.
2. **Should `"panel"` be in `LinkSource` from day one?** Nothing dispatches it
   yet. Including it signals intent; omitting it keeps the union honest about
   what actually exists.
3. **How long does the `"terminal/link"` shim live?** Proposed: until the
   registry shows zero published consumers, re-checked at each SDK minor.
