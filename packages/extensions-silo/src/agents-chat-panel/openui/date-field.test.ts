import { describe, expect, it } from "vitest";
import {
  clampIsoDate,
  formatDateLabel,
  inRange,
  monthGrid,
  monthLabel,
  moveCursor,
  parseIsoDate,
  shiftDays,
  shiftMonth,
  shiftMonths,
  toIsoDate,
  todayIso,
  weekStartFrom,
  weekdayLabels,
} from "./date-field";

describe("parseIsoDate / toIsoDate", () => {
  it("round-trips the plain YYYY-MM-DD the agent writes", () => {
    expect(parseIsoDate("2026-05-12")).toEqual({
      year: 2026,
      month: 5,
      day: 12,
    });
    expect(toIsoDate({ year: 2026, month: 5, day: 12 })).toBe("2026-05-12");
    expect(toIsoDate({ year: 2026, month: 1, day: 3 })).toBe("2026-01-03");
  });

  it("refuses anything that is not a real date", () => {
    expect(parseIsoDate("2026-02-30")).toBeNull();
    expect(parseIsoDate("2026-13-01")).toBeNull();
    expect(parseIsoDate("2026-5-1")).toBeNull();
    expect(parseIsoDate("May 12")).toBeNull();
    expect(parseIsoDate(undefined)).toBeNull();
    expect(parseIsoDate(20260512)).toBeNull();
  });

  it("knows a leap day", () => {
    expect(parseIsoDate("2024-02-29")).not.toBeNull();
    expect(parseIsoDate("2025-02-29")).toBeNull();
  });
});

describe("shifting", () => {
  it("moves by days across month and year ends", () => {
    expect(shiftDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(shiftDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftDays("2026-05-12", 7)).toBe("2026-05-19");
  });

  it("moves by months and clamps the day to the target month", () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftMonths("2024-01-31", 1)).toBe("2024-02-29");
  });

  it("leaves junk alone rather than throwing", () => {
    expect(shiftDays("nope", 1)).toBe("nope");
    expect(shiftMonths("nope", 1)).toBe("nope");
  });
});

describe("bounds", () => {
  it("treats min and max as inclusive and an absent bound as open", () => {
    expect(inRange("2026-05-12", "2026-05-12", "2026-05-12")).toBe(true);
    expect(inRange("2026-05-11", "2026-05-12")).toBe(false);
    expect(inRange("2026-05-13", undefined, "2026-05-12")).toBe(false);
    expect(inRange("1999-01-01")).toBe(true);
  });

  it("clamps into the bound that was crossed", () => {
    expect(clampIsoDate("2026-01-01", "2026-05-01", "2026-06-01")).toBe(
      "2026-05-01",
    );
    expect(clampIsoDate("2026-09-01", "2026-05-01", "2026-06-01")).toBe(
      "2026-06-01",
    );
    expect(clampIsoDate("2026-05-15", "2026-05-01", "2026-06-01")).toBe(
      "2026-05-15",
    );
  });
});

describe("monthGrid", () => {
  it("is always six weeks so the popover never changes height", () => {
    expect(monthGrid(2026, 2)).toHaveLength(42);
    expect(monthGrid(2026, 3)).toHaveLength(42);
  });

  it("pads the first week from the previous month, honouring the week start", () => {
    // May 1, 2026 is a Friday.
    const sunday = monthGrid(2026, 5, 0);
    expect(sunday.slice(0, 6).map((c) => c.inMonth)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
    expect(sunday[5].iso).toBe("2026-05-01");
    expect(sunday[0].iso).toBe("2026-04-26");

    const monday = monthGrid(2026, 5, 1);
    expect(monday[4].iso).toBe("2026-05-01");
    expect(monday[0].iso).toBe("2026-04-27");
  });

  it("marks the trailing padding as outside the month", () => {
    const cells = monthGrid(2026, 5, 0);
    const last = cells[41];
    expect(last.inMonth).toBe(false);
    expect(last.iso).toBe("2026-06-06");
  });
});

describe("moveCursor", () => {
  it("maps the arrow keys to days and weeks", () => {
    expect(moveCursor("2026-05-12", "ArrowLeft")).toBe("2026-05-11");
    expect(moveCursor("2026-05-12", "ArrowRight")).toBe("2026-05-13");
    expect(moveCursor("2026-05-12", "ArrowUp")).toBe("2026-05-05");
    expect(moveCursor("2026-05-12", "ArrowDown")).toBe("2026-05-19");
  });

  it("pages by month and jumps to the ends of the week", () => {
    expect(moveCursor("2026-05-12", "PageUp")).toBe("2026-04-12");
    expect(moveCursor("2026-05-12", "PageDown")).toBe("2026-06-12");
    // May 12, 2026 is a Tuesday.
    expect(moveCursor("2026-05-12", "Home", 0)).toBe("2026-05-10");
    expect(moveCursor("2026-05-12", "End", 0)).toBe("2026-05-16");
    expect(moveCursor("2026-05-12", "Home", 1)).toBe("2026-05-11");
    expect(moveCursor("2026-05-12", "End", 1)).toBe("2026-05-17");
  });

  it("declines keys it does not own so the caller lets them through", () => {
    expect(moveCursor("2026-05-12", "Tab")).toBeNull();
    expect(moveCursor("2026-05-12", "a")).toBeNull();
  });
});

describe("labels", () => {
  it("formats the trigger text without a time-zone shift", () => {
    expect(formatDateLabel("2026-05-12")).toBe("Tue, May 12, 2026");
    expect(formatDateLabel("2026-01-01")).toBe("Thu, Jan 1, 2026");
    expect(formatDateLabel("garbage")).toBeNull();
  });

  it("names the month and the weekday columns from the week start", () => {
    expect(monthLabel(2026, 5)).toBe("May 2026");
    expect(weekdayLabels(0)).toEqual([
      "Sun",
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
    ]);
    expect(weekdayLabels(1)).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
  });

  it("converts Intl's Monday-based first day to a Sunday-based index", () => {
    expect(weekStartFrom(1)).toBe(1);
    expect(weekStartFrom(7)).toBe(0);
    expect(weekStartFrom(undefined)).toBe(0);
    expect(weekStartFrom(9)).toBe(0);
  });

  it("reads today from the local calendar", () => {
    expect(todayIso(new Date(2026, 11, 4, 23, 30))).toBe("2026-12-04");
  });
});
