# ctx.registerContextMenuItem

Add a command to the right-click context menu of a built-in surface — the file-explorer entry, an editor tab, a terminal tab, a link, or a workspace row. Unlike [`registerMenuItem`](/api/registration/register-menu-item) (the menubar), the invoked command receives a typed **target** — which file, which editor, which workspace — as its first argument, and the same target is threaded into the `when` (visibility) and `checked` (toggle checkmark) predicates.

::: info Surface status
`"workspace"`, `"link"`, `"editor/tab"`, `"terminal/tab"`, and
`"panel/tab"` dispatch today (`DockTab` builds a real menu — Rename… on
terminals and renamable dock panels, then contributions). `"panel/tab"` fires
for every Dock Panel Kind's tab, not just one — scope a contribution with
`when` the same way a `surface: "panel"` toolbar item does.
`"explorer/item"` remains typed but not yet dispatched (see the
[Roadmap](/roadmap#context-menus)).
:::

::: warning `"terminal/link"` is deprecated
Use `"link"`. It fires for links **everywhere** — terminals, the Chat
transcript, any built-in surface that renders links — and carries the same
`kind`/`text` plus a [`LinkSource`](/api/types/type-aliases/LinkSource) saying
where the link came from.

Contributions still registered against `"terminal/link"` keep working, but
only for links inside a terminal: the host adapts the `"link"` target back to
the old `{ terminalId, kind, text }` shape when the source is a terminal, so
nothing published breaks. The surface is otherwise frozen and will be removed
once no published extension registers against it.
:::

```ts
ctx.registerContextMenuItem<S extends MenuSurface>(
  item: ContextMenuContribution<S>,
): Disposable
```

## Example

```tsx
// Command.run is `(...args: unknown[])` — a context-menu dispatch hands the
// surface's target (here, the clicked Workspace) as args[0]; narrow it in
// the body rather than typing the parameter directly (the latter doesn't
// satisfy Command.run's signature).
ctx.registerCommand({
  id: "acme.toggleWatch",
  label: "Acme: Watch this workspace",
  run: (...args) => {
    const ws = args[0] as Workspace;
    acmeStore.setWatched(ws.id, !acmeStore.isWatched(ws.id));
  },
});

ctx.subscriptions.push(
  ctx.registerContextMenuItem({
    surface: "workspace",
    command: "acme.toggleWatch",
    group: "acme",
    when: (_, ws) => acmeStore.supports(ws),
    checked: (_, ws) => acmeStore.isWatched(ws.id), // renders a toggle row
  }),
);
```

`"link"` fires only when a right-click lands directly on a link span (ADR 0027); `target.kind` distinguishes a URL from a file-path link. Register once and the row appears on links in every surface:

```tsx
ctx.registerCommand({
  id: "acme.openInViewer",
  label: "Acme: Open in viewer",
  run: (...args) => {
    const { text } = args[0] as MenuContext["link"];
    ctx.layout.openPanel("acme.viewer", { url: text });
  },
});

ctx.subscriptions.push(
  ctx.registerContextMenuItem({
    surface: "link",
    command: "acme.openInViewer",
    icon: <Globe size={14} weight="regular" />, // rendered leading the row, same as MenuItem.icon
    when: (_, target) => target.kind === "url",
  }),
);
```

`target.source` says where the link was rendered, for the handlers that care —
a relative `"path"` link resolves against its host's working directory, and
only the host knows that. Narrow on the discriminant:

```ts
const { text, source } = args[0] as MenuContext["link"];
if (source.surface === "terminal") {
  // source.terminalId is available here
}
```

### Offering contributed rows from your own menu

A panel that renders its own context menu can have the host merge contributed
rows into it — that's how the Chat transcript offers the same link actions a
terminal does. Pass `contribute` to [`showMenu`](/api/ui/) and mark the spot
with a `{ type: "contributions" }` entry:

```ts
ctx.ui.showMenu({
  at: { x: e.clientX, y: e.clientY },
  items: [openLink, copyLink, { type: "contributions" }, separator, ...generic],
  contribute: { surface: "link", target: { kind, text, source } },
});
```

The host collects the registered contributions, evaluates each `when` against
your target, groups and orders them, and splices them in where you marked —
appending them if you mark no spot, and removing the marker when nothing is
registered. Reading the contribution registry directly is deliberately not
part of the public surface: the rows carry live handlers, and grouping stays
consistent only while one place applies it.

## Types

Pass [`ContextMenuContribution`](/api/types/interfaces/ContextMenuContribution). The target type per surface is declared by [`MenuContext`](/api/types/interfaces/MenuContext); surfaces are the [`MenuSurface`](/api/types/type-aliases/MenuSurface) union.

Related: [`ContextKeys`](/api/types/interfaces/ContextKeys) · [`Workspace`](/api/types/interfaces/Workspace) · [`Command`](/api/types/interfaces/Command).

## See also

- [`registerMenuItem`](/api/registration/register-menu-item) — the menubar equivalent (no target argument).
- Other [Registration](/api/#registration) members on `ctx`.
