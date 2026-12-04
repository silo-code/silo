# Interface: WebviewRect

Defined in: [packages/sdk/src/webview-service.ts:76](https://github.com/silo-code/silo/blob/main/packages/sdk/src/webview-service.ts#L76)

A rectangle in frame-relative CSS pixels — the coordinate space
`getBoundingClientRect()` returns inside the frame's own document. Used by
[WebFrame.captureRect](WebFrame.md#capturerect) (e.g. for a picked element or a marquee
selection) and returned as part of [PickedElement](PickedElement.md).

## Properties

### x

```ts
x: number;
```

Defined in: [packages/sdk/src/webview-service.ts:77](https://github.com/silo-code/silo/blob/main/packages/sdk/src/webview-service.ts#L77)

***

### y

```ts
y: number;
```

Defined in: [packages/sdk/src/webview-service.ts:78](https://github.com/silo-code/silo/blob/main/packages/sdk/src/webview-service.ts#L78)

***

### width

```ts
width: number;
```

Defined in: [packages/sdk/src/webview-service.ts:79](https://github.com/silo-code/silo/blob/main/packages/sdk/src/webview-service.ts#L79)

***

### height

```ts
height: number;
```

Defined in: [packages/sdk/src/webview-service.ts:80](https://github.com/silo-code/silo/blob/main/packages/sdk/src/webview-service.ts#L80)
