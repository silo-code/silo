# Interface: WebviewNewWindowEvent

Defined in: [packages/sdk/src/webview-service.ts:62](https://github.com/silo-code/silo/blob/main/packages/sdk/src/webview-service.ts#L62)

One new-window request from [WebFrame.onNewWindow](WebFrame.md#onnewwindow) — the embedded
page asked for a browsing context the panel can't give it.

## Properties

### url

```ts
url: string;
```

Defined in: [packages/sdk/src/webview-service.ts:64](https://github.com/silo-code/silo/blob/main/packages/sdk/src/webview-service.ts#L64)

The requested URL, resolved absolute against the frame's current document.
