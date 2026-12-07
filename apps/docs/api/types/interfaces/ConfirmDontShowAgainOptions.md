# Interface: ConfirmDontShowAgainOptions

Defined in: [packages/sdk/src/ui-service.ts:232](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L232)

Options for [UiService.confirmWithDontShowAgain](UiService.md#confirmwithdontshowagain).

## Properties

### storageKey

```ts
storageKey: string;
```

Defined in: [packages/sdk/src/ui-service.ts:239](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L239)

Key in the **calling extension's** global storage
([ExtensionContext.storage](ExtensionContext.md#storage)`.global`) that remembers the user opted
out. The host binds storage to the caller — you don't pass an
`ExtensionStorage` handle yourself.

***

### title

```ts
title: string;
```

Defined in: [packages/sdk/src/ui-service.ts:241](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L241)

The dialog's heading.

***

### body

```ts
body: string;
```

Defined in: [packages/sdk/src/ui-service.ts:243](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L243)

Explanatory body text.

***

### confirmLabel

```ts
confirmLabel: string;
```

Defined in: [packages/sdk/src/ui-service.ts:245](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L245)

Label for the confirm/acknowledge button.

***

### mode

```ts
mode: ConfirmDontShowAgainMode;
```

Defined in: [packages/sdk/src/ui-service.ts:247](https://github.com/silo-code/silo/blob/main/packages/sdk/src/ui-service.ts#L247)

Which two-button shape to render — see [ConfirmDontShowAgainMode](../type-aliases/ConfirmDontShowAgainMode.md).
