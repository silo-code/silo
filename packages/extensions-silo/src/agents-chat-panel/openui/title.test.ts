import { describe, expect, it } from "vitest";
import { DEFAULT_OPENUI_TITLE, titleFromSource } from "./title";

describe("titleFromSource", () => {
  it("uses the first Heading, wherever it sits in the block", () => {
    const src = [
      "root = Stack([title, body])",
      'body = Text("x")',
      'title = Heading("chalk-website — repo health")',
      'other = Heading("Second")',
    ].join("\n");
    expect(titleFromSource(src)).toBe("chalk-website — repo health");
  });

  it("unescapes quotes and trims", () => {
    expect(titleFromSource('h = Heading("  Say \\"hi\\"  ")')).toBe('Say "hi"');
  });

  it("falls back when there is no Heading or it is blank", () => {
    expect(titleFromSource('root = Stack([m])\nm = Metric("a", "1")')).toBe(
      DEFAULT_OPENUI_TITLE,
    );
    expect(titleFromSource('h = Heading("")')).toBe(DEFAULT_OPENUI_TITLE);
  });

  it("elides a very long heading", () => {
    const long = "x".repeat(100);
    const out = titleFromSource(`h = Heading("${long}")`);
    expect(out.length).toBe(60);
    expect(out.endsWith("…")).toBe(true);
  });
});
