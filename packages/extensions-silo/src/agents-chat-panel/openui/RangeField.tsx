/**
 * `RangeField` — a two-handle slider for a band between a low and a high
 * (RFC 0067). Form state holds `[low, high]` as numbers; the answer the agent
 * reads is formatted ("$1,000 – $2,500") through the field's own formatter.
 *
 * Two handles rather than one because a band is what the question usually
 * is — a budget, a size window, a latency the user will accept — and a single
 * handle answers "at most" when the user meant "between". The arithmetic is
 * in `range-field.ts`.
 *
 * Built on two real `<input type="range">` stacked over one drawn track.
 * The native inputs keep the slider role, arrow-key stepping, and the value
 * text a screen reader announces; only their own track and thumb are
 * restyled. Both inputs ignore the pointer except at their thumb, so the
 * one on top does not swallow drags meant for the other, and when the
 * handles meet the one that can still move is raised.
 */

import { useId, useMemo, type CSSProperties } from "react";
import {
  defineComponent,
  type ComponentRenderProps,
} from "@openuidev/react-lang";
import { z } from "zod";
import { FieldShell, uiLocale, useField } from "./field-shell";
import {
  formatAmount,
  formatBand,
  moveHigh,
  moveLow,
  normalizeBand,
  normalizeBounds,
  percentOf,
  type Band,
} from "./range-field";

interface Props {
  name: string;
  label: string;
  min?: number;
  max?: number;
  values?: number[];
  step?: number;
  prefix?: string;
  suffix?: string;
  hint?: string;
}

function RangeFieldBody({ props }: ComponentRenderProps<Props>) {
  const bounds = useMemo(
    () => normalizeBounds(props.min, props.max, props.step),
    [props.min, props.max, props.step],
  );
  const fmt = useMemo(
    () => ({ prefix: props.prefix, suffix: props.suffix, step: bounds.step }),
    [props.prefix, props.suffix, bounds.step],
  );
  const locale = uiLocale();
  // Memoized on the numbers, not the array: the parser hands a fresh array
  // each render, and `useSetDefaultValue` keys its write on identity.
  const valuesKey = Array.isArray(props.values) ? props.values.join(",") : "";
  const initial = useMemo(
    () =>
      normalizeBand(
        valuesKey === "" ? undefined : valuesKey.split(",").map(Number),
        bounds,
      ),
    [valuesKey, bounds],
  );
  const field = useField<Band>(props.name, props.label, initial, (v) =>
    formatBand(normalizeBand(v, bounds), fmt, locale),
  );
  const band = normalizeBand(field.value, bounds);
  const [lo, hi] = band;
  const labelId = useId();
  const style = {
    "--acp-lo": `${percentOf(lo, bounds)}%`,
    "--acp-hi": `${percentOf(hi, bounds)}%`,
  } as CSSProperties;
  // When the handles sit on each other in the upper half, only the low one
  // can still move, so it takes the pointer.
  const lowOnTop = lo === hi && lo > (bounds.min + bounds.max) / 2;

  return (
    <FieldShell
      label={props.label}
      hint={props.hint}
      labelId={labelId}
      wide
      aside={
        <span className="acp-openui__range-value">
          {formatBand(band, fmt, locale)}
        </span>
      }
    >
      <div
        className="acp-openui__range"
        role="group"
        aria-labelledby={labelId}
        style={style}
      >
        <div className="acp-openui__range-track" aria-hidden="true">
          <div className="acp-openui__range-fill" />
        </div>
        <input
          type="range"
          className="acp-openui__range-input"
          aria-label={`${props.label}, low`}
          aria-valuetext={formatAmount(lo, fmt, locale)}
          min={bounds.min}
          max={bounds.max}
          step={bounds.step}
          value={lo}
          disabled={field.disabled}
          data-front={lowOnTop ? "" : undefined}
          onChange={(e) =>
            field.set(moveLow(band, Number(e.target.value), bounds))
          }
        />
        <input
          type="range"
          className="acp-openui__range-input"
          aria-label={`${props.label}, high`}
          aria-valuetext={formatAmount(hi, fmt, locale)}
          min={bounds.min}
          max={bounds.max}
          step={bounds.step}
          value={hi}
          disabled={field.disabled}
          onChange={(e) =>
            field.set(moveHigh(band, Number(e.target.value), bounds))
          }
        />
        <div className="acp-openui__range-axis" aria-hidden="true">
          <span>{formatAmount(bounds.min, fmt, locale)}</span>
          <span>{formatAmount(bounds.max, fmt, locale)}</span>
        </div>
      </div>
    </FieldShell>
  );
}

export const RangeField = defineComponent({
  name: "RangeField",
  description:
    'A two-handle slider for a band between a low and a high — a budget, a size window, a latency the user will accept. Set min, max and step; `values` pre-selects [low, high]; prefix and suffix dress the numbers ("$", " ms").',
  props: z.object({
    name: z.string(),
    label: z.string(),
    min: z.number(),
    max: z.number(),
    values: z
      .array(z.number())
      .optional()
      .describe("Pre-selected [low, high]; defaults to the whole span"),
    step: z.number().optional(),
    prefix: z.string().optional().describe('e.g. "$"'),
    suffix: z.string().optional().describe('e.g. " ms"'),
    hint: z.string().optional(),
  }),
  component: RangeFieldBody,
});
