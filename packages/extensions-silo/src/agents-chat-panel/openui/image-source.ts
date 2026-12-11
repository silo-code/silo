/**
 * Turning an image path an agent names into something a `Card` can show
 * (RFC 0067).
 *
 * This is the one place a rich block reaches outside its own markup for
 * content, so the rules are narrow and live here rather than in the
 * component:
 *
 * - **Workspace files only.** The path resolves against the session's working
 *   directory and must stay inside it. A block cannot read `~/.ssh/` or
 *   `/etc/` by naming it, and `../` escapes are rejected rather than clamped.
 * - **No network.** A remote URL is refused outright. Rendering one would
 *   make every block a beacon: the agent chooses the host, and merely
 *   displaying the image tells that host who is reading, when, and from
 *   where. A local screenshot is useful; an arbitrary outbound request is a
 *   capability nobody asked for.
 * - **Known image types, bounded size.** Anything else is a broken card, not
 *   a surprise download.
 *
 * Pure except for `loadImage`, which takes its reader as an argument so the
 * rules above are unit-tested without a filesystem.
 */

import { path } from "@silo-code/sdk";

/** Extensions a card will render, and the media type each is sent as. */
const IMAGE_TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
};

/**
 * Biggest file a card will inline. A data URI is held in memory and embedded
 * in the DOM, so this is a ceiling on what one careless block can cost, not a
 * statement about what a reasonable image weighs.
 */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export type ImageRefusal =
  | "remote"
  | "outside-workspace"
  | "unsupported-type"
  | "too-large"
  | "missing";

export interface ResolvedImage {
  readonly absolutePath: string;
  readonly mediaType: string;
}

/**
 * Where an image path points, or why it is refused. `cwd` is the session's
 * working directory and is the only root a block may read from.
 */
export function resolveImagePath(
  raw: string,
  cwd: string,
): ResolvedImage | { readonly refused: ImageRefusal } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { refused: "missing" };
  // Any scheme at all, `data:` included — a block supplies a path, never a URL.
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return { refused: "remote" };
  if (trimmed.startsWith("//")) return { refused: "remote" };

  const ext = trimmed.split(".").pop()?.toLowerCase() ?? "";
  const mediaType = IMAGE_TYPES[ext];
  if (!mediaType) return { refused: "unsupported-type" };

  const root = cwd.replace(/\/+$/, "");
  if (root.length === 0) return { refused: "outside-workspace" };
  const absolutePath = path.isAbsolute(trimmed)
    ? trimmed
    : path.join(root, trimmed.replace(/^\.\//, ""));

  // `path.join` normalizes `..`, so this catches an escape after resolution
  // rather than trying to spot one in the raw text.
  if (absolutePath !== root && !absolutePath.startsWith(`${root}/`)) {
    return { refused: "outside-workspace" };
  }
  return { absolutePath, mediaType };
}

/** What a component needs to read an image, so tests pass a fake. */
export interface ImageReader {
  stat(p: string): Promise<{ size?: number } | null>;
  readBytes(p: string): Promise<ArrayBuffer>;
}

/** Base64 without Node's `Buffer` — extensions run in the webview. */
function toBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i += 1) {
    binary += String.fromCharCode(view[i]!);
  }
  return btoa(binary);
}

/**
 * A `data:` URI for an image inside the workspace, or `null` for every
 * refusal. Deliberately quiet: a card whose image cannot be shown renders
 * without one, because a block is a summary and a missing thumbnail is not
 * worth an error banner.
 */
export async function loadImage(
  raw: string,
  cwd: string,
  reader: ImageReader,
): Promise<string | null> {
  const resolved = resolveImagePath(raw, cwd);
  if ("refused" in resolved) return null;
  try {
    const meta = await reader.stat(resolved.absolutePath);
    if (!meta) return null;
    if ((meta.size ?? 0) > MAX_IMAGE_BYTES) return null;
    const bytes = await reader.readBytes(resolved.absolutePath);
    if (bytes.byteLength > MAX_IMAGE_BYTES) return null;
    return `data:${resolved.mediaType};base64,${toBase64(bytes)}`;
  } catch {
    return null;
  }
}
