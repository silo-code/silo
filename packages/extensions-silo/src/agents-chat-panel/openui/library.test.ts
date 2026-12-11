import { describe, expect, it } from "vitest";
import { createStreamingParser } from "@openuidev/lang-core";
import { openUiLibrary, OPENUI_COMPONENTS, OPENUI_GROUPS } from "./library";

describe("openUiLibrary", () => {
  it("roots at Stack and registers every component by name", () => {
    expect(openUiLibrary.root).toBe("Stack");
    expect(Object.keys(openUiLibrary.components).sort()).toEqual(
      OPENUI_COMPONENTS.map((c) => c.name).sort(),
    );
  });

  it("groups every component exactly once, naming only real components", () => {
    const grouped = OPENUI_GROUPS.flatMap((g) => g.components);
    expect([...grouped].sort()).toEqual(
      OPENUI_COMPONENTS.map((c) => c.name).sort(),
    );
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it("parses a representative block, streamed in pieces, with no errors", () => {
    const src = [
      "root = Stack([h, kpis, chart, audit, note])",
      'h = Heading("Repo health", "main at 5efe0ae")',
      'kpis = Stack([a, b], "horizontal")',
      'a = Metric("Stars", "1,204", "+38", "positive")',
      'b = Metric("Open issues", "17")',
      'chart = BarChart([{label: "W1", value: 120}, {label: "W2", value: 340}], "Downloads")',
      'audit = StatusList([{label: "Sitemap", status: "ok"}, {label: "OG image", status: "warn", note: "shared"}])',
      'note = Callout("Ship it.", "positive")',
      "",
    ].join("\n");
    const parser = createStreamingParser(openUiLibrary.toJSONSchema(), "root");
    parser.set(src.slice(0, 60), false);
    expect(parser.getResult().root?.typeName).toBe("Stack");
    parser.set(src, true);
    const result = parser.getResult();
    expect(result.meta.errors).toEqual([]);
    expect(result.meta.orphaned).toEqual([]);
    expect(result.root?.typeName).toBe("Stack");
  });

  it("parses the richer components added for visual variety", () => {
    const src = [
      "root = Stack([sec])",
      'sec = Section("Detail", [kv, prog, line, code, pill])',
      'kv = KeyValue([{label: "Astro", value: "6.3.3", tone: "warning"}])',
      'prog = Progress("Budget used", 86, "negative", "$1.64M of $1.90M")',
      'line = LineChart([{label: "May", value: 12}, {label: "Jul", value: 8}], "Commits")',
      'code = Code("compressHTML: true", "astro.config.mjs")',
      'pill = Pill("low risk", "positive")',
      "",
    ].join("\n");
    const parser = createStreamingParser(openUiLibrary.toJSONSchema(), "root");
    parser.set(src, true);
    expect(parser.getResult().meta.errors).toEqual([]);
  });

  it("parses a form built from every input field", () => {
    const src = [
      "root = Stack([form])",
      'form = Form("plan", fields, "Plan the work", null, "Go")',
      "fields = [a, b, c, d, e, f, g, h]",
      'a = TextField("note", "Notes", "Anything else", true)',
      'b = ChoiceField("depth", "Depth", [{value: "surgical", label: "Surgical"}], "surgical")',
      'c = MultiChoiceField("files", "Files", ["a.ts", "b.ts"], ["a.ts"])',
      'd = SelectField("branch", "Branch", ["main", "dev"])',
      'e = ToggleField("tests", "Run tests", true)',
      'f = NumberField("rounds", "Rounds", 2, 0, 5, 1)',
      'g = DateField("start", "Start on", "2026-12-08", "2026-12-04")',
      'h = RangeField("budget", "Budget", 0, 5000, [1000, 2500], 50, "$")',
      "",
    ].join("\n");
    const parser = createStreamingParser(openUiLibrary.toJSONSchema(), "root");
    parser.set(src, true);
    const result = parser.getResult();
    expect(result.meta.errors).toEqual([]);
    expect(result.meta.orphaned).toEqual([]);
  });

  it("accepts a lone child without brackets, the commonest agent slip", () => {
    const parser = createStreamingParser(openUiLibrary.toJSONSchema(), "root");
    parser.set(
      [
        "root = Stack([sec])",
        'sec = Section("Images", grid)',
        "grid = CardGrid([c1])",
        'c1 = Card("og-image.png", "1200x676")',
        "",
      ].join("\n"),
      true,
    );
    expect(parser.getResult().meta.errors).toEqual([]);
  });

  it("reports an unknown component as a structured error instead of throwing", () => {
    const parser = createStreamingParser(openUiLibrary.toJSONSchema(), "root");
    parser.set('root = Stack([x])\nx = Iframe("https://evil")\n', true);
    const { meta } = parser.getResult();
    expect(meta.errors.map((e) => e.code)).toContain("unknown-component");
  });
});
