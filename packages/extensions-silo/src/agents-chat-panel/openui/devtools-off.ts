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
 * It lives in this package because this package declares the dependency: the
 * eight modules under `agents-chat-panel/openui/` are the only importers of
 * `@openuidev/react-lang` in the repo, so the workaround sits next to the
 * contract it depends on rather than in the app's composition root.
 *
 * The ordering is **structural**, not a convention anyone has to remember.
 * Every path from the extension's entry point (`../index.tsx`) to a module that
 * imports `@openuidev/react-lang` runs through a dynamic `import()` — the lazy
 * `OpenUiBlock` / `OpenUiPanel` chunks — and a dynamic import can only resolve
 * after the importing module's body, and its whole static graph, has already
 * evaluated. So the flag is set before the package is ever loaded. Importing
 * this module **first** in `../index.tsx` keeps that true even if someone later
 * makes one of those chunks a static import: a module's imports are evaluated
 * in source order, so an earlier import still wins.
 */
(globalThis as Record<symbol, unknown>)[
  Symbol.for("openui.devtools.autoMount")
] = true;

export {};
