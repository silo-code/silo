# Type Alias: MenuSurface

```ts
type MenuSurface = 
  | "explorer/item"
  | "editor/tab"
  | "terminal/tab"
  | "link"
  | "terminal/link"
  | "panel/tab"
  | "workspace";
```

Defined in: [packages/sdk/src/types.ts:455](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L455)

The context menus of built-in surfaces that a
[ContextMenuContribution](../interfaces/ContextMenuContribution.md) can target — distinct from the menubar
[MenuId](MenuId.md), because context items receive a **target argument** (which
file, which editor, which workspace) that menubar items never have.

Each surface's target type is declared by [MenuContext](../interfaces/MenuContext.md).
