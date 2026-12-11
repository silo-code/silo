import { describe, expect, it } from "vitest";
import { columnAlignments } from "./table-align";

describe("columnAlignments", () => {
  it("right-aligns money, percentages, and plain counts", () => {
    const cols = ["Department", "Budget", "Actual", "Variance", "% Used"];
    const rows = [
      ["Engineering", "$1.90M", "$1.64M", "-$260K", "86%"],
      ["G&A", "$0.65M", "$0.31M", "-$340K", "48%"],
    ];
    expect(columnAlignments(cols, rows)).toEqual([
      "left",
      "right",
      "right",
      "right",
      "right",
    ]);
  });

  it("leaves prose and ranges on the left", () => {
    const rows = [
      ["astro", "1 major", "2-3 h"],
      ["tailwindcss", "patch", "0 h"],
    ];
    expect(columnAlignments(["Package", "Gap", "Work"], rows)).toEqual([
      "left",
      "left",
      "left",
    ]);
  });

  it("skips blank placeholders rather than counting them against a column", () => {
    const rows = [
      ["a", "$10"],
      ["b", "—"],
      ["c", "$4.50"],
    ];
    expect(columnAlignments(["Name", "Price"], rows)[1]).toBe("right");
  });

  it("leaves a column with nothing but blanks on the left", () => {
    expect(columnAlignments(["x"], [["—"], [""]])).toEqual(["left"]);
  });

  it("handles ragged rows and units", () => {
    const rows = [["flex", "246"], ["gap-2"], ["border", "105"]];
    expect(columnAlignments(["Class", "Count"], rows)).toEqual([
      "left",
      "right",
    ]);
    expect(columnAlignments(["t"], [["1.74 s"], ["240ms"]])).toEqual(["right"]);
  });
});
