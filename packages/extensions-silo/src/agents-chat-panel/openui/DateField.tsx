/**
 * `DateField` — a calendar picker that round-trips a plain `YYYY-MM-DD`
 * through form state (RFC 0067).
 *
 * Hand-rolled: the webview's native `<input type="date">` draws the
 * platform's own control, which neither themes nor sizes like the rest of a
 * form, and a calendar library is a dependency the bundle does not need for
 * forty-two buttons. The arithmetic lives in `date-field.ts`; this file is
 * the markup and the focus choreography.
 *
 * The calendar is a native `popover`. It renders in the top layer, so the
 * transcript's scroll box cannot clip it and no z-index has to win against
 * the next message; light dismiss (click outside, Escape) is the browser's.
 * The trigger is the popover's invoker (`popoverTarget`), which is what makes
 * "click the field again to close it" work without a race between the
 * browser's dismiss and our toggle. Where `popover` is unsupported the same
 * markup opens inline under the field instead.
 *
 * Real controls throughout: the trigger is a `<button>` the field's
 * `<label>` points at, and every day is a `<button role="gridcell">` with
 * roving `tabIndex`, so arrows, Home/End and PageUp/Down move the focused
 * day and Enter picks it.
 */

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { CalendarBlank, CaretLeft, CaretRight } from "@phosphor-icons/react";
import {
  defineComponent,
  type ComponentRenderProps,
} from "@openuidev/react-lang";
import { z } from "zod";
import { IconButton, Tooltip } from "@silo-code/sdk";
import { FieldShell, uiLocale, useField } from "./field-shell";
import {
  clampIsoDate,
  formatDateLabel,
  inRange,
  localeWeekStart,
  monthGrid,
  monthLabel,
  moveCursor,
  parseIsoDate,
  shiftMonths,
  toIsoDate,
  todayIso,
  weekdayLabels,
} from "./date-field";
import { popoverPosition } from "./popover-position";

interface Props {
  name: string;
  label: string;
  value?: string;
  min?: string;
  max?: string;
  hint?: string;
}

const supportsPopover = () =>
  typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

/** Only a real date is a bound; a malformed one is no bound at all. */
const asBound = (s: string | undefined) =>
  s && parseIsoDate(s) ? s : undefined;

function DateFieldBody({ props }: ComponentRenderProps<Props>) {
  const min = asBound(props.min);
  const max = asBound(props.max);
  const initial = parseIsoDate(props.value) ? props.value : undefined;
  const field = useField<string>(props.name, props.label, initial);
  const stored = parseIsoDate(field.value) ? field.value : undefined;

  const id = useId();
  const popId = `${id}-cal`;
  const locale = uiLocale();
  const weekStart = useMemo(() => localeWeekStart(locale), [locale]);
  const headers = useMemo(
    () => weekdayLabels(weekStart, locale),
    [weekStart, locale],
  );
  const today = todayIso();

  const [open, setOpen] = useState(false);
  // The focused day; also decides which month the grid shows.
  const [cursor, setCursor] = useState(
    () => stored ?? clampIsoDate(today, min, max),
  );
  const view = parseIsoDate(cursor) ?? parseIsoDate(today)!;
  const cells = useMemo(
    () => monthGrid(view.year, view.month, weekStart),
    [view.year, view.month, weekStart],
  );

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const native = supportsPopover();

  // A top-layer popover is positioned from the trigger's rectangle, and
  // closed if the transcript scrolls out from under it.
  useEffect(() => {
    const el = popRef.current;
    const trigger = triggerRef.current;
    if (!open || !el || !trigger || !native) return;
    const { top, left } = popoverPosition(
      trigger.getBoundingClientRect(),
      { width: el.offsetWidth, height: el.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    el.style.top = `${top}px`;
    el.style.left = `${left}px`;
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && el.contains(e.target)) return;
      if (el.matches(":popover-open")) el.hidePopover();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open, native]);

  // Focus follows: into the cursor day on open (and as it moves), back to
  // the trigger on close — unless the close was the user clicking somewhere
  // else, in which case that somewhere keeps the focus.
  const wasOpen = useRef(false);
  useEffect(() => {
    const grid = gridRef.current;
    if (open) {
      grid?.querySelector<HTMLElement>("[data-cursor]")?.focus();
    } else if (wasOpen.current) {
      const active = document.activeElement;
      if (
        !active ||
        active === document.body ||
        popRef.current?.contains(active)
      ) {
        triggerRef.current?.focus();
      }
    }
    wasOpen.current = open;
  }, [open, cursor]);

  const pick = (iso: string) => {
    field.set(iso);
    setCursor(iso);
    if (native) popRef.current?.hidePopover();
    else setOpen(false);
  };

  const moveTo = (iso: string) => setCursor(clampIsoDate(iso, min, max));

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!native && e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
    const next = moveCursor(cursor, e.key, weekStart);
    if (next === null) return;
    e.preventDefault();
    moveTo(next);
  };

  const firstOfMonth = toIsoDate({
    year: view.year,
    month: view.month,
    day: 1,
  });
  const lastOfMonth = toIsoDate({
    year: view.year,
    month: view.month,
    day: cells.filter((c) => c.inMonth).length,
  });
  const prevDisabled = min !== undefined && min >= firstOfMonth;
  const nextDisabled = max !== undefined && max <= lastOfMonth;

  const label = stored ? formatDateLabel(stored, locale) : null;
  const calendarLabel = `Choose ${props.label}`;

  const calendar = (
    <div
      ref={popRef}
      id={popId}
      className="acp-openui__cal"
      data-inline={native ? undefined : ""}
      role="dialog"
      aria-label={calendarLabel}
      {...(native ? { popover: "auto" } : {})}
      onToggle={(e) => setOpen(e.newState === "open")}
    >
      <div className="acp-openui__cal-head">
        <Tooltip content="Previous month">
          <IconButton
            size="sm"
            variant="toolbar"
            aria-label="Previous month"
            disabled={prevDisabled}
            onClick={() => moveTo(shiftMonths(cursor, -1))}
          >
            <CaretLeft size="1em" weight="bold" aria-hidden="true" />
          </IconButton>
        </Tooltip>
        <div className="acp-openui__cal-month" aria-live="polite">
          {monthLabel(view.year, view.month, locale)}
        </div>
        <Tooltip content="Next month">
          <IconButton
            size="sm"
            variant="toolbar"
            aria-label="Next month"
            disabled={nextDisabled}
            onClick={() => moveTo(shiftMonths(cursor, 1))}
          >
            <CaretRight size="1em" weight="bold" aria-hidden="true" />
          </IconButton>
        </Tooltip>
      </div>
      <div
        ref={gridRef}
        className="acp-openui__cal-grid"
        role="grid"
        aria-label={calendarLabel}
        onKeyDown={onGridKey}
      >
        <div role="row" className="acp-openui__cal-row">
          {headers.map((h) => (
            <span key={h} role="columnheader" className="acp-openui__cal-dow">
              {h}
            </span>
          ))}
        </div>
        {Array.from({ length: 6 }, (_, r) => (
          <div key={r} role="row" className="acp-openui__cal-row">
            {cells.slice(r * 7, r * 7 + 7).map((c) => {
              const selected = c.iso === stored;
              const allowed = inRange(c.iso, min, max);
              return (
                <button
                  key={c.iso}
                  type="button"
                  role="gridcell"
                  className="acp-openui__cal-day"
                  aria-label={formatDateLabel(c.iso, locale) ?? c.iso}
                  aria-selected={selected}
                  aria-current={c.iso === today ? "date" : undefined}
                  tabIndex={c.iso === cursor ? 0 : -1}
                  disabled={!allowed || field.disabled}
                  data-cursor={c.iso === cursor ? "" : undefined}
                  data-selected={selected ? "" : undefined}
                  data-today={c.iso === today ? "" : undefined}
                  data-outside={c.inMonth ? undefined : ""}
                  onClick={() => pick(c.iso)}
                >
                  {c.day}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <FieldShell label={props.label} hint={props.hint} htmlFor={id}>
      <div className="acp-openui__date">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          className="acp-openui__box acp-openui__date-trigger"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={native || open ? popId : undefined}
          disabled={field.disabled}
          data-empty={label ? undefined : ""}
          {...(native
            ? { popoverTarget: popId, popoverTargetAction: "toggle" as const }
            : { onClick: () => setOpen((o) => !o) })}
        >
          <CalendarBlank
            className="acp-openui__date-icon"
            size="1.1em"
            aria-hidden="true"
          />
          <span className="acp-openui__date-text">
            {label ?? "Pick a date"}
          </span>
        </button>
        {native || open ? calendar : null}
      </div>
    </FieldShell>
  );
}

export const DateField = defineComponent({
  name: "DateField",
  description:
    "A calendar date picker. The value is a plain YYYY-MM-DD; give min and max in the same form when only some dates make sense.",
  props: z.object({
    name: z.string(),
    label: z.string(),
    value: z.string().optional().describe("Pre-selected, YYYY-MM-DD"),
    min: z.string().optional().describe("Earliest allowed, YYYY-MM-DD"),
    max: z.string().optional().describe("Latest allowed, YYYY-MM-DD"),
    hint: z.string().optional(),
  }),
  component: DateFieldBody,
});
