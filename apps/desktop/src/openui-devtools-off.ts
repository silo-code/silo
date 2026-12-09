/**
 * Suppress OpenUI's auto-mounted devtools widget (RFC 0067).
 *
 * `@openuidev/react-lang`'s web entry carries a module-level side effect that,
 * in a development build, appends a `<div data-openui-devtools-auto-mount>` to
 * `document.body` and renders `@openuidev/devtools` into it — a floating button
 * over the bottom-right of the app that opens an "OpenUI Inspect" panel. Nobody
 * asked for it, it sits on top of Silo's own chrome, and it is styled by its
 * own CSS rather than Silo's `--silo-*` tokens.
 *
 * It only mounts when `NODE_ENV === "development"`, so it never reaches a
 * release build — this is a dev-experience fix, not a shipping bug.
 *
 * The opt-out is the package's own: it checks this symbol on `globalThis` and
 * skips the mount when it is already truthy. That is a private contract
 * (`Symbol.for`, no public API), so if the widget ever reappears after a
 * dependency bump, re-read the auto-mount block in
 * `@openuidev/react-lang/dist/index.mjs` rather than assuming this still works.
 *
 * **Import this first, before anything that reaches `@openuidev/react-lang`.**
 * A module's imports are evaluated in source order, so the flag must be set by
 * an earlier import than the one that pulls the package in — eight modules
 * under `agents-chat-panel/openui/` do, and any of them could be the first.
 */
(globalThis as Record<symbol, unknown>)[
  Symbol.for("openui.devtools.autoMount")
] = true;

export {};
