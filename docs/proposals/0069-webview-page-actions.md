---
status: draft
created: 2026-12-07
---

# 0069. A return channel from an embedded page, and a way to open a Chat on a prompt

## Summary

Two additions that together let a page embedded in a webview panel offer
real actions instead of being a picture: a **message channel** on `WebFrame`
so a page can talk back to the extension hosting it, and
`ctx.agents.profiles.openChat()` so an extension can open a Chat panel on a
chosen profile with the composer already seeded. Neither exists today, and
the workaround for both — a sentinel `silo:` URL caught on `onNewWindow`,
plus a hardcoded panel-kind id and a borrowed `draft` param — is running in
the Local Web Viewer now and works well enough to say what the real surface
should be.

## Motivation

### The prototype, and what it proved

A local dashboard (a Jira/standup board served from `localhost`) renders in
the Local Web Viewer. Each ticket row now carries a small **Chat** button:
clicking it opens an agent chat with a context block about that ticket
already in the composer, so the user types one line — "has the hotfix
shipped?" — and sends. The board writes the prompt, because the board is the
thing that knows what a ticket means; Silo routes it and picks the agent.

That shape is right and worth keeping. The mechanics underneath it are not.

### A page has no way to talk back

`ctx.webview` is a rich surface in one direction. `exec`, `pickElement`,
`capture`, `back`/`forward`/`reload` all reach _into_ the frame. Coming back
out there are exactly three messages, and all three are about the browser
rather than about the page's content: `nav` (a navigation happened),
`newwindow` (the page asked for a browsing context), and `resp` (your `exec`
finished). There is no path for "the user clicked the thing I drew."

So the prototype smuggles the action out through `onNewWindow`. The page
calls `window.open("silo://chat?label=…&prompt=…")`; the engine has no window
to hand out, so the bridge reports the URL; the panel sniffs the scheme and
treats it as an action instead of a link. It works, and the bridge even
resolves custom schemes correctly. But:

- **The payload is a URL.** Prompts are the content here, and they are long,
  multi-line, and full of `#` and `&`. Every one of them has to survive a
  round trip through `encodeURIComponent` that nothing type-checks.
- **It is one-way and fire-and-forget.** The page cannot be told the action
  was refused (no Chat profile configured), cancelled (the profile picker was
  dismissed), or done. A button that sometimes silently does nothing is a bad
  button.
- **It overloads a signal that means something else.** `onNewWindow` means
  "open this in the user's browser." Any extension that handles it the
  obvious way — the Local Web Viewer did, until this change — would hand a
  `silo:` URL straight to the OS. The only reason that is safe today is a
  scheme check that every webview-hosting extension would have to remember to
  write.
- **It cannot carry anything back to the page.** The interesting version of
  this feature is bidirectional: the board would like to know a chat is open
  about GS-5794 so it can mark the row, and would like to be handed the
  answer when the turn ends.

`exec` is not the missing piece. Polling `window.__siloActions` on a timer to
drain a queue is a channel built out of a debugger, and it inverts who
initiates.

### Opening a Chat is internal-only

The second half is unrelated to webviews and shows up the moment any
extension wants to start a conversation.

`ctx.agents.profiles` can `list()` profiles and `launch()` one — but `launch`
runs a PTY, and refuses a Chat-armed profile by design. The Chat path is
host-internal: `startAgentProfile` calls `resolveChatProfileHost()` to find
the panel kind that declared `chatProfileHost: true`, then opens it with
`chatProfileHostParams`. None of that is reachable from `ctx`.

An extension therefore has to do what the prototype does:

```ts
// Hardcoded. The host resolves this properly and won't tell us.
const CHAT_PANEL_KIND = "silo.agents-chat-panel";
ctx.layout.openPanel(CHAT_PANEL_KIND, { profileId, title, draft: prompt });
```

Both halves are wrong in the way the `chat-profile-host.ts` doc comment
already anticipates. Naming the kind defeats the indirection that file exists
to provide — the whole point of `chatProfileHost` is that no caller hardcodes
an extension's panel-kind id, and here a caller does, so a user who installs
a different Chat panel gets a silently dead button. And `draft` is the Chat
panel's **private** param for not losing unsent typing across a restart
(RFC 0042 restore state); reading it as an API couples an unrelated extension
to another's persistence shape, which can change in a patch release.

What the caller actually wants to say is one sentence — _open a chat on this
profile with this text ready to send_ — and it should not require knowing
either of those two things.

## Design

### Part 1 — `WebFrame` messaging

Two members on `WebFrame`, and one global in the frame.

```ts
/** A message from the embedded page, via `window.silo.postMessage`. */
export interface WebviewMessageEvent {
  /** The structured-clone-safe value the page sent. Untrusted — see below. */
  readonly data: unknown;
  /** The sending document's origin, e.g. `"http://localhost:9205"`. */
  readonly origin: string;
}

interface WebFrame {
  /** Messages posted by the page. */
  onMessage: Event<WebviewMessageEvent>;
  /** Send a message *to* the page, delivered as a `silomessage` event. */
  post(data: unknown): void;
}
```

Page side, injected by the existing bridge script alongside the machinery
already there:

```js
window.silo = {
  postMessage(data) {
    /* → the panel's onMessage */
  },
  // addEventListener("silomessage", (e) => e.detail) for the other direction
};
```

**Who gets it.** Only the panel's own direct iframe — the frame that
completed the nonce handshake. Nested third-party iframes run the same script
and never handshake, so `window.silo` is absent in them. That is the same
rule `notifyNewWindow` already applies, for the same reason.

**Permission.** Covered by the existing `"webview"` grant. A page that can
already be `exec`'d into and screenshotted is not meaningfully more exposed
by being able to send a string back, and a second permission for one half of
a channel would be noise.

**Trust.** `data` is whatever the page said, from whatever origin the panel
navigated to — which, for a web viewer, is anywhere the user typed. The TSDoc
must say so plainly and `origin` must be on the event, because the honest
pattern is "validate the shape, and check the origin before acting on
anything privileged." Silo does not validate the payload; it cannot know the
schema.

**What this replaces.** With `onMessage`, the prototype's page becomes:

```js
window.silo?.postMessage({ type: "chat", label: "Deployed?", prompt });
```

No encoding, no scheme squatting, no `onNewWindow` overload — and `post()`
gives the page its answer back.

### Part 2 — `ctx.agents.profiles.openChat()`

```ts
interface OpenChatOptions {
  /** Which Chat profile. Omitted uses the user's default Chat profile. */
  profileId?: string;
  /** Seed tab label, shown until the agent declares its own name. */
  title?: string;
  /** Working directory. Omitted falls back to the workspace's primary folder. */
  cwd?: string;
  /**
   * Text placed in the composer, ready to edit. **Never auto-sent** — a
   * caller that could send on the user's behalf is a caller that can spend
   * their tokens from a web page's click.
   */
  prompt?: string;
}

type OpenChatResult =
  | { readonly ok: true; readonly panelId: string }
  | {
      readonly ok: false;
      readonly refusal: "no-profile" | "no-chat-panel" | "no-workspace";
    };

interface AgentProfilesService {
  // …
  openChat(options?: OpenChatOptions): OpenChatResult;
}
```

It resolves the host kind through `resolveChatProfileHost()` — the same
function the `+` menu and the profile editor already resolve through, so
nothing can disagree about which panel opens a Chat — and hands it
`chatProfileHostParams` plus the prompt. No caller learns a panel-kind id.

**`prompt`, not `draft`.** The param is named for what the caller means, and
the Chat panel remains free to implement it however it likes. Today that is
the existing `draft` param, which is a one-line mapping; tomorrow it could be
a real "pending turn" without an SDK change.

**Refusals are values.** `"no-chat-panel"` is reachable — the user can
disable the Chat panel — and matches what `startAgentProfile` already reports
internally rather than inventing a second vocabulary.

**Permission.** `ctx.agents.profiles` is ungated today and `openChat` stays
that way. It starts a profile the user already authored, through a panel the
user can see, with text the user must press Enter on. That is a weaker
capability than `ctx.agents.sessions.connect()`, which spawns a process and
speaks to it directly, and `launch()` — which starts a _terminal_ agent on an
opening prompt with no confirmation step at all — is already ungated.

### Scope

Not in scope: link _detection_ (RFC 0068 covers the link menu surface), any
Silo-wide `silo://` deep-link scheme, and letting a page start an agent turn
without the user pressing Enter.

## Alternatives considered

**Keep the sentinel URL and just document it.** Zero SDK change, and it is
already running. Rejected as the end state: it is one-way, it has no error
path, and it quietly requires every webview-hosting extension to scheme-check
`onNewWindow` or risk handing an action URL to the OS. Worth keeping as the
prototype it is until this ships.

**A `silo://` scheme handled by the host, not the panel.** Promotes the
sentinel to a real contract and would work for links in the terminal and the
Chat transcript too. Rejected for now: it makes a global namespace out of
something only one panel needs, and the host would have to arbitrate between
extensions claiming routes. Revisit if a second consumer appears.

**`exec`-based polling.** The page enqueues onto a global; the panel drains
it on a timer. No SDK change at all. Rejected: latency, a wasted timer per
panel, and it inverts initiative — the page is the one who knows something
happened.

**Let the page drive a session directly (`ctx.agents.sessions` over the
bridge).** Maximum power. Rejected flatly: it would let any navigated-to page
spawn processes. The panel staying between the page and the agent is the
security story, not an inconvenience.

**Make `draft` public on the Chat panel instead of adding `openChat`.**
Smaller. Rejected: it blesses the hardcoded kind id rather than removing it,
and it freezes a persistence field as API.

## Decision

Not yet decided. Open questions for review:

1. **Does `post()` (host → page) earn its place in phase 1?** The prototype
   needs only `onMessage`. Including it now settles the channel's shape
   before consumers calcify around a one-way read; omitting it keeps the
   surface honest about what has actually been exercised.
2. **Should `onMessage` carry an origin _filter_ rather than just an
   `origin` field?** An `attach(iframe, { origins: [...] })` option would
   make the safe thing the default. Against: a web viewer's whole job is
   navigating anywhere, so it would pass `["*"]` and learn nothing.
3. **Does `openChat` belong on `profiles`, or on `ctx.agents` directly?** It
   is about a profile, but it opens a panel — which is not what the rest of
   `AgentProfilesService` does.
4. **Should `OpenChatResult` carry the `panelId`?** It is cheap and lets a
   caller focus or adorn the tab later, but it commits to panels being the
   Chat delivery mechanism forever.
