# Interface: MenuContributions

Defined in: [packages/sdk/src/ui-service.ts:286](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L286)

A placeholder marking where [contributed](ShowMenuOptions.md#contribute)
rows belong. The host replaces it with the registered contributions for that
surface — grouped, ordered, and separated the same way in every menu — and
drops it when there are none, tidying away any separator that would be left
doubled or stranded at an edge.

You say *where*; the host decides *what* and *how it is grouped*. Without
this entry contributed rows are appended after the last row. Ignored when
`contribute` is absent.

## Properties

### type

```ts
type: "contributions";
```

Defined in: [packages/sdk/src/ui-service.ts:287](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L287)
