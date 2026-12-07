# Interface: ShowMenuOptions\<S\>

Defined in: [packages/sdk/src/ui-service.ts:311](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L311)

Options for [UiService.showMenu](UiService.md#showmenu). Position resolves in the order
`anchor` → `at` → the current cursor (so `showMenu({ items })` with no
position opens at the mouse, which is what a right-click handler wants).

## Type Parameters

### S

`S` *extends* [`MenuSurface`](../type-aliases/MenuSurface.md) = [`MenuSurface`](../type-aliases/MenuSurface.md)

## Properties

### items

```ts
items: MenuEntry[];
```

Defined in: [packages/sdk/src/ui-service.ts:313](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L313)

The rows to show, top to bottom.

***

### contribute?

```ts
optional contribute?: object;
```

Defined in: [packages/sdk/src/ui-service.ts:335](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L335)

Merge the registered [context-menu](ContextMenuContribution.md) for a built-in surface into this menu. The host collects
them, evaluates each `when` against `target`, groups and orders them, and
splices them in at your [MenuContributions](MenuContributions.md) placeholder (or appends
them when there is none).

This is how a surface that *isn't* part of the privileged host graph
offers contributed rows: declare what the menu is about and let the host
merge, rather than reading the contribution registry yourself. Reading it
is deliberately not public — the rows carry live handlers, and grouping
stays consistent only while one place applies it.

```ts
ctx.ui.showMenu({
  at: { x: e.clientX, y: e.clientY },
  items: [openLink, copyLink, { type: "contributions" }, ...generic],
  contribute: { surface: "link", target: { kind, text, source } },
});
```

#### surface

```ts
surface: S;
```

#### target

```ts
target: MenuContext[S];
```

***

### at?

```ts
optional at?: object;
```

Defined in: [packages/sdk/src/ui-service.ts:337](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L337)

Explicit viewport point — e.g. a right-click's `clientX`/`clientY`.

#### x

```ts
x: number;
```

#### y

```ts
y: number;
```

***

### anchor?

```ts
optional anchor?: HTMLElement | null;
```

Defined in: [packages/sdk/src/ui-service.ts:339](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L339)

Anchor element to hang the menu off (for a button dropdown).

***

### align?

```ts
optional align?: "start" | "end";
```

Defined in: [packages/sdk/src/ui-service.ts:341](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L341)

Align the menu to the anchor's left (`"start"`, default) or right (`"end"`).

***

### toggle?

```ts
optional toggle?: boolean;
```

Defined in: [packages/sdk/src/ui-service.ts:349](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L349)

Toggle an anchored dropdown. When `true` (the default), calling `showMenu`
again with the **same `anchor`** while that menu is still open closes it
instead of reopening — so a second click on the button dismisses its
dropdown. Set `false` to keep the legacy always-(re)open behaviour. Has no
effect without an `anchor` (cursor / `at` menus always open).
