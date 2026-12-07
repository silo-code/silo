# Interface: ConfirmOptions

Defined in: [packages/sdk/src/ui-service.ts:98](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L98)

Options for [UiService.confirm](UiService.md#confirm) — a host-rendered yes/no dialog. Always
dismissible (`Escape` and backdrop-click both resolve to `false`, the safe
choice). Set [danger](#danger) for destructive actions.

## Properties

### title

```ts
title: string;
```

Defined in: [packages/sdk/src/ui-service.ts:100](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L100)

The dialog's heading.

***

### body?

```ts
optional body?: string;
```

Defined in: [packages/sdk/src/ui-service.ts:102](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L102)

Optional explanatory line beneath the title.

***

### confirmLabel?

```ts
optional confirmLabel?: string;
```

Defined in: [packages/sdk/src/ui-service.ts:104](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L104)

Label for the confirm button. Default `"OK"`.

***

### cancelLabel?

```ts
optional cancelLabel?: string;
```

Defined in: [packages/sdk/src/ui-service.ts:106](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L106)

Label for the cancel button. Default `"Cancel"`.

***

### danger?

```ts
optional danger?: boolean;
```

Defined in: [packages/sdk/src/ui-service.ts:108](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L108)

Style the confirm button as destructive (`.silo-button-danger`).
