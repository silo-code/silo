# Type Alias: LinkSource

```ts
type LinkSource = 
  | {
  surface: "terminal";
  terminalId: string;
}
  | {
  surface: "chat";
  sessionId?: string;
};
```

Defined in: [packages/sdk/src/types.ts:476](https://github.com/silo-code/silo/blob/main/packages/sdk/src/types.ts#L476)

Where a link in the [\`"link"\`](../interfaces/MenuContext.md) surface was rendered.

A discriminated union rather than a flat `{ surface, id }` pair so a handler
that needs more than the link text can narrow and get the right fields: a
relative `"path"` link resolves against its host's working directory, and
only the host knows that. A handler that just wants the URL — the common
case — reads [\`text\`](../interfaces/MenuContext.md) and ignores this entirely.

## Union Members

### Type Literal

```ts
{
  surface: "terminal";
  terminalId: string;
}
```

***

### Type Literal

```ts
{
  surface: "chat";
  sessionId?: string;
}
```

#### surface

```ts
surface: "chat";
```

#### sessionId?

```ts
optional sessionId?: string;
```

The Agent Session the transcript is connected to, or `undefined`
before one exists. The session — not the panel — is what a chat link
resolves against: its `cwd` is what turns a relative `"path"` link
into a real file.
