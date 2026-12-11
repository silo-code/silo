/**
 * A design harness, not a test (RFC 0067): renders the component library to a
 * standalone HTML page in both themes so the block can be screenshotted and
 * *looked at*. Every visual bug fixed in the first design pass — a stacked bar
 * collapsed to 30px by the tooltip wrapper, a button row stacked and centered,
 * chart labels invisible against the dim end of a theme's text ramp — was
 * invisible in unit tests and obvious in a screenshot.
 *
 * Skipped unless `PREVIEW_OUT` names a directory:
 *
 * ```
 * PREVIEW_OUT=/tmp/openui pnpm --filter @silo-code/extensions-silo \
 *   exec vitest run src/agents-chat-panel/openui/preview-harness.test.tsx
 * ```
 *
 * Then open `dark.html` / `light.html`. The pages inline the host's own
 * `theme.css` plus one shipped preset's overrides, because the bare `:root`
 * values are a deliberately dim baseline that every preset replaces.
 */

import { it } from "vitest";
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { Renderer } from "@openuidev/react-lang";
import { openUiLibrary } from "./library";
import { paletteVars } from "./chart-palette";

import { DEMO_SOURCE } from "./demo-source";

const SRC = DEMO_SOURCE;

/** This file's own directory, so the harness runs in any checkout. */
const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * The host's `src/layout` directory. Reading from it is a **deliberate,
 * test-only read of host-owned CSS**: it is not an import and does not change
 * this package's dependency edges (`@silo-code/extensions-silo` still declares
 * only the SDK and the git API, and still physically cannot import the host).
 * It exists because the preview is only worth looking at when it renders
 * against the host's *real* theme tokens — inlining copies here would fork the
 * theming contract (ADR 0017) into a second, silently drifting source.
 */
const HOST_LAYOUT = join(HERE, "../../../../extension-host/src/layout");

const PRESET: Record<"dark" | "light", string> = {
  dark: `--silo-color-bg-hover:#2a3144;--silo-color-text-hi:#e4e6ec;--silo-color-text:#a0a0a0;--silo-color-text-lo:#6b6b6b;--silo-color-content-text:#f5f6fa;--silo-color-border:#2b3148;`,
  light: `--silo-color-text-hi:#1a1a1a;--silo-color-text:#3a3a3a;--silo-color-text-lo:#5a5a5a;--silo-color-content-text:#050505;`,
};

function page(scheme: "dark" | "light", themeCss: string, inner: string) {
  const vars =
    Object.entries(paletteVars(scheme))
      .map(([k, v]) => `${k}:${v}`)
      .join(";") + ";";
  const own = readFileSync(join(HERE, "openui.css"), "utf8");
  const host = readFileSync(join(HOST_LAYOUT, "components.css"), "utf8");
  return `<!doctype html><html data-theme="${scheme}"><head><meta charset="utf-8"><style>
${themeCss}
${host}
${own}
html, body { height: auto !important; overflow: visible !important; }
body { margin:0; padding:24px; background:var(--silo-color-content-bg); font-family:var(--silo-font-ui); ${PRESET[scheme]} }
.wrap { max-width: 960px; margin: 0 auto; }
</style></head><body><div class="wrap"><div class="acp-openui" style="${vars}"><div class="acp-openui__body">${inner}</div><div class="acp-openui__actions"></div></div></div></body></html>`;
}

const OUT = process.env["PREVIEW_OUT"];

it.skipIf(!OUT)("emits a preview page", () => {
  const theme = readFileSync(join(HOST_LAYOUT, "theme.css"), "utf8");
  const inner = renderToStaticMarkup(
    <Renderer response={SRC} library={openUiLibrary} />,
  );
  const out = OUT!;
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/dark.html`, page("dark", theme, inner));
  writeFileSync(`${out}/light.html`, page("light", theme, inner));
  writeFileSync(`${out}/block.html`, inner);
});
