import { describe, expect, it, vi } from "vitest";
import { loadImage, MAX_IMAGE_BYTES, resolveImagePath } from "./image-source";

const CWD = "/work/site";

describe("resolveImagePath", () => {
  it("resolves a workspace-relative path", () => {
    expect(resolveImagePath("public/og.png", CWD)).toEqual({
      absolutePath: "/work/site/public/og.png",
      mediaType: "image/png",
    });
    expect(resolveImagePath("./a/b.jpg", CWD)).toMatchObject({
      absolutePath: "/work/site/a/b.jpg",
      mediaType: "image/jpeg",
    });
  });

  it("refuses every URL scheme, so a block can never beacon", () => {
    for (const url of [
      "https://evil.test/p.png",
      "http://x/p.png",
      "//cdn.test/p.png",
      "data:image/png;base64,AAA",
      "file:///etc/passwd.png",
    ]) {
      expect(resolveImagePath(url, CWD)).toEqual({ refused: "remote" });
    }
  });

  it("refuses an escape out of the working directory", () => {
    expect(resolveImagePath("../../secrets/key.png", CWD)).toEqual({
      refused: "outside-workspace",
    });
    expect(resolveImagePath("/etc/shadow.png", CWD)).toEqual({
      refused: "outside-workspace",
    });
    // A sibling directory sharing a prefix is still outside.
    expect(resolveImagePath("/work/site-other/a.png", CWD)).toEqual({
      refused: "outside-workspace",
    });
  });

  it("refuses an unknown type and an empty path", () => {
    expect(resolveImagePath("notes.md", CWD)).toEqual({
      refused: "unsupported-type",
    });
    expect(resolveImagePath("  ", CWD)).toEqual({ refused: "missing" });
  });

  it("accepts an absolute path that is genuinely inside the workspace", () => {
    expect(resolveImagePath("/work/site/img/a.webp", CWD)).toMatchObject({
      absolutePath: "/work/site/img/a.webp",
    });
  });
});

describe("loadImage", () => {
  const bytes = (n: number) => new ArrayBuffer(n);

  it("returns a data URI for a readable workspace image", async () => {
    const reader = {
      stat: vi.fn().mockResolvedValue({ size: 3 }),
      readBytes: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]).buffer),
    };
    const uri = await loadImage("a.png", CWD, reader);
    expect(uri).toMatch(/^data:image\/png;base64,/);
    expect(reader.readBytes).toHaveBeenCalledWith("/work/site/a.png");
  });

  it("never reads a file it refused", async () => {
    const reader = {
      stat: vi.fn().mockResolvedValue({ size: 1 }),
      readBytes: vi.fn(),
    };
    expect(await loadImage("https://x/a.png", CWD, reader)).toBeNull();
    expect(await loadImage("../a.png", CWD, reader)).toBeNull();
    expect(reader.stat).not.toHaveBeenCalled();
    expect(reader.readBytes).not.toHaveBeenCalled();
  });

  it("gives up quietly on a missing, oversized, or unreadable file", async () => {
    const missing = { stat: async () => null, readBytes: async () => bytes(1) };
    expect(await loadImage("a.png", CWD, missing)).toBeNull();

    const huge = {
      stat: async () => ({ size: MAX_IMAGE_BYTES + 1 }),
      readBytes: async () => bytes(1),
    };
    expect(await loadImage("a.png", CWD, huge)).toBeNull();

    const broken = {
      stat: async () => ({ size: 10 }),
      readBytes: async () => {
        throw new Error("EACCES");
      },
    };
    expect(await loadImage("a.png", CWD, broken)).toBeNull();
  });

  it("still caps on real byte length when stat under-reports", async () => {
    const lying = {
      stat: async () => ({ size: 1 }),
      readBytes: async () => bytes(MAX_IMAGE_BYTES + 1),
    };
    expect(await loadImage("a.png", CWD, lying)).toBeNull();
  });
});
