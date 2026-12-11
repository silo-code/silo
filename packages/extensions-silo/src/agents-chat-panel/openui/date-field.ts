/**
 * The calendar arithmetic behind `DateField` (RFC 0067), kept out of the
 * component so it can be tested as plain functions.
 *
 * Everything here speaks one representation: the plain `YYYY-MM-DD` string
 * that lives in form state and goes back to the agent. Arithmetic runs in UTC
 * on `Date.UTC(...)` so a day never shifts across a time-zone boundary — the
 * classic "picked the 12th, stored the 11th" bug — and the strings are
 * zero-padded, so ordering them is plain string comparison.
 */

export interface YMD {
  readonly year: number;
  /** 1–12. */
  readonly month: number;
  readonly day: number;
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Strict: the shape must be `YYYY-MM-DD` and the day must exist. */
export function parseIsoDate(value: unknown): YMD | null {
  if (typeof value !== "string") return null;
  const m = ISO.exec(value.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function toIsoDate({ year, month, day }: YMD): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function fromUtc(d: Date): string {
  return toIsoDate({
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  });
}

export function shiftDays(iso: string, delta: number): string {
  const p = parseIsoDate(iso);
  if (!p) return iso;
  return fromUtc(new Date(Date.UTC(p.year, p.month - 1, p.day + delta)));
}

export function shiftMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/**
 * The same date moved by whole months, with the day clamped to the target
 * month's length — Jan 31 + 1 month is Feb 28, not Mar 3.
 */
export function shiftMonths(iso: string, delta: number): string {
  const p = parseIsoDate(iso);
  if (!p) return iso;
  const { year, month } = shiftMonth(p.year, p.month, delta);
  return toIsoDate({
    year,
    month,
    day: Math.min(p.day, daysInMonth(year, month)),
  });
}

/** Inclusive on both ends; an absent bound is open. */
export function inRange(iso: string, min?: string, max?: string): boolean {
  if (min && iso < min) return false;
  if (max && iso > max) return false;
  return true;
}

export function clampIsoDate(iso: string, min?: string, max?: string): string {
  if (min && iso < min) return min;
  if (max && iso > max) return max;
  return iso;
}

export interface DayCell {
  readonly iso: string;
  readonly day: number;
  /** False for the leading and trailing days that pad the grid. */
  readonly inMonth: boolean;
}

/**
 * Always six rows of seven, so the popover does not change height as the
 * user pages between a four-row February and a six-row March.
 */
export function monthGrid(
  year: number,
  month: number,
  weekStart = 0,
): DayCell[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const lead = (first.getUTCDay() - weekStart + 7) % 7;
  const cells: DayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(Date.UTC(year, month - 1, 1 - lead + i));
    cells.push({
      iso: fromUtc(d),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === month - 1,
    });
  }
  return cells;
}

/**
 * Where the keyboard moves the focused day. `null` for a key the calendar
 * does not handle, so the caller lets it through.
 */
export function moveCursor(
  iso: string,
  key: string,
  weekStart = 0,
): string | null {
  switch (key) {
    case "ArrowLeft":
      return shiftDays(iso, -1);
    case "ArrowRight":
      return shiftDays(iso, 1);
    case "ArrowUp":
      return shiftDays(iso, -7);
    case "ArrowDown":
      return shiftDays(iso, 7);
    case "PageUp":
      return shiftMonths(iso, -1);
    case "PageDown":
      return shiftMonths(iso, 1);
    case "Home":
    case "End": {
      const p = parseIsoDate(iso);
      if (!p) return null;
      const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
      const offset = (dow - weekStart + 7) % 7;
      return shiftDays(iso, key === "Home" ? -offset : 6 - offset);
    }
    default:
      return null;
  }
}

/** Today in the user's own calendar, not UTC's. */
export function todayIso(now: Date = new Date()): string {
  return toIsoDate({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  });
}

/**
 * `Intl`'s week-info `firstDay` is 1 (Monday) to 7 (Sunday); the grid
 * counts Sunday as 0 like `Date#getDay`.
 */
export function weekStartFrom(firstDay: number | undefined): number {
  if (typeof firstDay !== "number" || firstDay < 1 || firstDay > 7) return 0;
  return firstDay % 7;
}

/** The locale's first day of the week, or Sunday where the runtime cannot say. */
export function localeWeekStart(locale: string): number {
  try {
    const l = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay?: number };
      weekInfo?: { firstDay?: number };
    };
    const info = l.getWeekInfo?.() ?? l.weekInfo;
    return weekStartFrom(info?.firstDay);
  } catch {
    return 0;
  }
}

export function monthLabel(
  year: number,
  month: number,
  locale = "en-US",
): string {
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/** Column headers, starting from `weekStart`. 2023-01-01 was a Sunday. */
export function weekdayLabels(weekStart = 0, locale = "en-US"): string[] {
  const fmt = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  });
  return Array.from({ length: 7 }, (_, i) =>
    fmt.format(new Date(Date.UTC(2023, 0, 1 + ((weekStart + i) % 7)))),
  );
}

/** What the trigger shows for a stored value: "Tue, May 12, 2026". */
export function formatDateLabel(iso: string, locale = "en-US"): string | null {
  const p = parseIsoDate(iso);
  if (!p) return null;
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(p.year, p.month - 1, p.day)));
}
