# Interface: MenuContext

Defined in: [packages/sdk/src/types.ts:504](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L504)

The typed **context object** each [MenuSurface](../type-aliases/MenuSurface.md) passes to an invoked
command (as its first argument) and to the contribution's
[when](ContextMenuContribution.md#when) /
[checked](ContextMenuContribution.md#checked) predicates. The contract
is per-surface and closed: a flat, serializable object — never a DOM event
or host component internals.

The `"workspace"` surface is unique in passing the full [Workspace](Workspace.md)
rather than a lightweight derived object — workspace actions typically need
the workspace's metadata (id, folder, name) wholesale.

## Properties

### explorer/item

```ts
explorer/item: object;
```

Defined in: [packages/sdk/src/types.ts:505](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L505)

#### path

```ts
path: string;
```

#### isDir

```ts
isDir: boolean;
```

#### workspaceId

```ts
workspaceId: string;
```

***

### editor/tab

```ts
editor/tab: object;
```

Defined in: [packages/sdk/src/types.ts:506](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L506)

#### editorId

```ts
editorId: string;
```

#### filePath

```ts
filePath: string | null;
```

#### viewId

```ts
viewId: string;
```

***

### terminal/tab

```ts
terminal/tab: object;
```

Defined in: [packages/sdk/src/types.ts:507](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L507)

#### terminalId

```ts
terminalId: string;
```

#### workspaceId

```ts
workspaceId: string;
```

***

### link

```ts
link: object;
```

Defined in: [packages/sdk/src/types.ts:519](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L519)

A right-clicked link, wherever it was rendered — a terminal, the Chat
transcript, or any built-in surface that shows links. `kind` is `"url"`
for a web link or `"path"` for a file path; `text` is the literal string;
[\`source\`](../type-aliases/LinkSource.md) says where it came from. See
[ADR 0027](https://github.com/silo-code/silo/blob/main/docs/decisions/0027-terminal-link-policy.md)
for the shared link contract this surface hooks into.

Register here, not on the deprecated `"terminal/link"`, to have an item
appear on links everywhere rather than in terminals alone.

#### kind

```ts
kind: "url" | "path";
```

#### text

```ts
text: string;
```

#### source

```ts
source: LinkSource;
```

***

### ~~terminal/link~~

```ts
terminal/link: object;
```

Defined in: [packages/sdk/src/types.ts:529](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L529)

#### ~~terminalId~~

```ts
terminalId: string;
```

#### ~~kind~~

```ts
kind: "url" | "path";
```

#### ~~text~~

```ts
text: string;
```

#### Deprecated

Use \`"link"\`, which fires for links in
every surface and carries the same `kind`/`text` plus a
[LinkSource](../type-aliases/LinkSource.md). Contributions registered here still run, but only for
links inside a terminal — the host adapts the `"link"` target back to this
shape when the source is a terminal, so nothing registered against it
breaks. It is otherwise frozen and will be removed once no published
extension registers against it.

***

### panel/tab

```ts
panel/tab: object;
```

Defined in: [packages/sdk/src/types.ts:543](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L543)

A dock panel's tab, of **any** [DockPanelKind](DockPanelKind.md) — the bundled Chat
transcript, a web viewer, your own panel. Field-for-field the same shape as
a panel toolbar item's target (`ToolbarItemContext["panel"]`), because both
describe the same thing.

There is no per-kind surface: an item registered here appears on *every*
panel tab unless it scopes itself, exactly as a `surface: "panel"` toolbar
item does — `when: (_keys, t) => t.kindId === "silo.agents-chat-panel"`.
Instance state arrives as [the panel's params](DockPanelRecord.md#state).

`params` is a copy taken when the menu opened; mutating it changes nothing.

#### panelId

```ts
panelId: string;
```

#### kindId

```ts
kindId: string;
```

#### workspaceId

```ts
workspaceId: string;
```

#### params

```ts
params: Readonly<Record<string, unknown>>;
```

#### recordId?

```ts
optional recordId?: string;
```

This tab's [DockPanelRecord.id](DockPanelRecord.md#id) — the same id [Workspace.panels](Workspace.md#panels) enumerates, so a handler that persists something
per-panel can key off it directly instead of rebuilding a
`panelId → DockPanelRecord.id` index from `Workspace.panels` itself.
`undefined` for a panel kind that isn't `persistence: "recorded"` (no
record exists to name).

***

### workspace

```ts
workspace: Workspace;
```

Defined in: [packages/sdk/src/types.ts:558](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L558)
