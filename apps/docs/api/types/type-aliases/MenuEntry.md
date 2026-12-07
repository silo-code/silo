# Type Alias: MenuEntry

```ts
type MenuEntry = 
  | MenuItem
  | MenuSeparator
  | MenuHeader
  | MenuContributions;
```

Defined in: [packages/sdk/src/ui-service.ts:297](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L297)

One entry in a menu — an actionable [MenuItem](../interfaces/MenuItem.md), a [MenuSeparator](../interfaces/MenuSeparator.md),
a [MenuHeader](../interfaces/MenuHeader.md), or the [MenuContributions](../interfaces/MenuContributions.md) placeholder.
