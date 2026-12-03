---
status: accepted
date: 2026-12-03
---

# 0059. File-watch events are coalesced at the host boundary

## Context

`ctx.files.watch` is served by one recursive OS watcher per watched path, and
the host used to forward each OS event straight to the webview as its own
`file:changed` message. One filesystem event, one IPC message, one listener
invocation per consumer.

That is fine for the case the API was designed around — a file saved, a
directory renamed — and catastrophic for the case a coding-agent workbench
actually hits constantly: a bulk filesystem operation inside a watched folder.
`git worktree add` on a large repo writes every tracked file; `git worktree
remove` deletes every one of them. In a repo with tens of thousands of files
that is tens of thousands of IPC messages, each doing main-thread work on
arrival (the file explorer drops and re-reads the affected directory, editors
reload their file). Measured on a synthetic 80 000-file repo with its parent
directory open as a workspace: a trivial round-trip to the webview, normally
0.05s, blocked for **8.1s** during `worktree add` and **5.1s** during `worktree
remove`, with several further multi-second stalls. The same operation outside
every watched folder cost nothing — the flood, not git, was the freeze.

Each consumer debouncing for itself was already shown to be insufficient:
`silo.git`'s repo tracker has had a 400ms debounce since ADR 0037 and froze
anyway, because the cost is upstream of it — in delivering the events at all.
ADR 0025's `pendingRemoval` guard covers only removals initiated through Silo's
own worktree UI, so a `git worktree remove` typed into a terminal (or run by an
agent) bypasses it entirely.

## Decision

The host coalesces watch events before they cross the IPC boundary: events are
accumulated per watcher for a short window (100ms), deduplicated by path and
grouped by change kind, and delivered as one `file:changed` per kind per window
— capped at 2 000 paths per message so a very fast burst produces more bounded
messages rather than one unbounded one. `FileChangeEvent` is unchanged; `paths`
was always plural and is now routinely so.

## Consequences

- A bulk operation costs a handful of events instead of one per file, for every
  `ctx.files.watch` consumer at once — first-party and third-party, present and
  future — with no per-consumer debouncing to get right.
- Listeners must treat `paths` as a set and stay cheap per path. This is now
  stated in the SDK's own documentation; a listener that was implicitly relying
  on "one event ≈ one path" still works, it just sees fewer, fatter events.
- Every change is delivered up to 100ms later than before. Imperceptible for a
  save-triggered refresh, and well inside the latency the git tracker's own
  400ms debounce already imposed.
- `kind` stays truthful: creates, modifies and removes in one window are
  delivered as separate events rather than collapsed under one label. A window
  can therefore yield up to four messages.
- Each watcher owns a thread parked on its channel; it exits when the watcher is
  dropped (`stop_watch`, or re-registering the same `watch_id`). Watcher count
  was already bounded and ref-counted by the host, so this doesn't change the
  shape of what's alive.
- This does **not** make an expensive listener cheap. A consumer that does
  heavy work per path still can; the coalescing bounds how often it's asked.

## Alternatives considered

- **Debounce in each consumer.** Already the status quo for the git tracker, and
  it demonstrably didn't help: the main-thread cost is in receiving the events,
  not in what any one listener does afterward. It also asks every third-party
  extension to rediscover the same fix.
- **Cap the batch and flag truncation.** Would have let one message stand in for
  an unbounded burst, at the cost of a new field on the public
  `FileChangeEvent` and a fallback path ("reload everything") in every consumer.
  Flushing early at the cap gets the same payload bound while leaving the public
  shape alone. Deferred, not rejected — if batch volume ever becomes the
  bottleneck, truncation is the next lever.
- **Filter bulk operations out at the source** (e.g. suppress events for a path
  Silo knows is mid-`worktree remove`). That's ADR 0025's `pendingRemoval`, and
  its limit is structural: Silo only knows about operations it initiated, and in
  this product most of them are an agent's.

## References

- ADR 0025 — pending remove for worktrees (the in-app half of this freeze).
- ADR 0037 — the live git watch session, whose 400ms debounce this sits upstream
  of.
- RFC 0032 — extension storage, the one caller that watches with the
  project-tree noise filter turned off.
