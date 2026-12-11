/**
 * The input half of the component library (RFC 0067).
 *
 * Everything else a block can draw only shows things. These collect: a block
 * can ask the user a question in a surface the agent designed, and the answer
 * starts the next turn. That is the shape of an interactive panel rather than
 * a report.
 *
 * Text and select fields wrap the SDK kit (`Input`, `Select`, `Textarea`)
 * and the toggle wraps its `Switch`, so they match every other Silo input.
 * The chips, the choice cards, the stepper, the calendar (`DateField.tsx`)
 * and the slider (`RangeField.tsx`) are hand-rolled on purpose: the kit's
 * `CheckboxRow` and `RadioCard` are **settings-page** controls, one
 * full-width row per option, and a form built from them spreads six short
 * choices across the panel with dead space between. A form wants controls
 * that hug their own content and share one field height.
 *
 * Every control is a real one, visually restyled rather than replaced: the
 * chip and the card hide a real checkbox or radio, the stepper is a real
 * number input with buttons beside it, the slider is two real range inputs.
 * Roles, labels, the shared focus ring and keyboard behaviour all survive.
 *
 * State lives in OpenUI's own store via `useField` (`field-shell.tsx`),
 * keyed by the enclosing form's name — the same store `triggerAction` reads
 * when it hands `formState` to `onAction`. Labels, which that store does not
 * carry, live in the form's own registry (`form-context.tsx`).
 */

import { useEffect, useId, useRef, useState } from "react";
import { Check, Minus, Plus } from "@phosphor-icons/react";
import {
  defineComponent,
  FormNameContext,
  useGetFieldValue,
  useIsStreaming,
  useTriggerAction,
  type ComponentRenderProps,
} from "@openuidev/react-lang";
import { z } from "zod";
import {
  Button as KitButton,
  Input,
  Select,
  Switch,
  Textarea,
} from "@silo-code/sdk";
import { childrenOf } from "./children";
import { answersMessage, formAnswers, type FormField } from "./form-answers";
import { FormRegistryContext, type FormRegistry } from "./form-context";
import { FieldShell, useField } from "./field-shell";
import { clampTo, decimalsOf } from "./range-field";
import { DateField } from "./DateField";
import { RangeField } from "./RangeField";

type Render<P> = ComponentRenderProps<P>;

/** An option as the agent writes it: a bare string, or a labelled value. */
const OPTION = z.union([
  z.string(),
  z.object({ value: z.string(), label: z.string().optional() }),
]);
type OptionInput = z.infer<typeof OPTION>;

interface Option {
  readonly value: string;
  readonly label: string;
}

/** Normalize the two option spellings into one shape. */
export function optionsOf(raw: readonly OptionInput[] | undefined): Option[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((o) =>
      typeof o === "string"
        ? { value: o, label: o }
        : { value: o.value, label: o.label ?? o.value },
    )
    .filter((o) => typeof o.value === "string" && o.value.length > 0);
}

// --- the form itself -----------------------------------------------------

function FormBody({
  props,
  renderNode,
}: Render<{
  name: string;
  children: unknown;
  title?: string;
  description?: string;
  submitLabel?: string;
}>) {
  const fields = useRef<Map<string, FormField>>(new Map());
  const registry: FormRegistry = { fields, formName: props.name };
  const get = useGetFieldValue();
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  const submitLabel = props.submitLabel ?? "Send";

  const submit = () => {
    const values: Record<string, unknown> = {};
    for (const name of fields.current.keys()) {
      values[name] = get(props.name, name);
    }
    const answers = formAnswers([...fields.current.values()], values);
    // The message is built here, not in `onAction`, because only the form
    // knows the labels. It rides as the action's human-friendly message, so
    // the block's single action handler stays the one place that talks to
    // the panel.
    void trigger(answersMessage(submitLabel, answers), props.name, {
      type: "continue_conversation",
    });
  };

  return (
    <FormNameContext.Provider value={props.name}>
      <FormRegistryContext.Provider value={registry}>
        <form
          className="acp-openui__form"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {props.title ? (
            <div className="acp-openui__form-head">
              <div className="acp-openui__form-title">{props.title}</div>
              {props.description ? (
                <div className="acp-openui__form-desc">{props.description}</div>
              ) : null}
            </div>
          ) : null}
          <div className="acp-openui__form-fields">
            {childrenOf(props.children).map((child, i) => (
              <div key={i} className="acp-openui__form-item">
                {renderNode(child)}
              </div>
            ))}
          </div>
          <div className="acp-openui__form-actions">
            {/* Disabled while the block is still arriving: submitting a form
                whose last two fields have not rendered sends a half-answer. */}
            <KitButton type="submit" variant="primary" disabled={streaming}>
              {submitLabel}
            </KitButton>
          </div>
        </form>
      </FormRegistryContext.Provider>
    </FormNameContext.Provider>
  );
}

const Form = defineComponent({
  name: "Form",
  description:
    "Asks the user something. Wraps fields and a submit button; pressing it sends their answers back to you as your next turn, labelled the way you asked them. Use it when you need a decision or details you cannot infer — not to confirm something you could just do.",
  props: z.object({
    name: z
      .string()
      .describe('Short identifier for this form, e.g. "refactor"'),
    children: z
      .union([z.array(z.any()), z.any()])
      .describe("Field components, in order"),
    title: z.string().optional(),
    description: z.string().optional().describe("One line under the title"),
    submitLabel: z
      .string()
      .optional()
      .describe('The button, phrased as the action, e.g. "Start the refactor"'),
  }),
  component: FormBody,
});

// --- fields --------------------------------------------------------------

const TextField = defineComponent({
  name: "TextField",
  description: "A single-line or multi-line free-text answer.",
  props: z.object({
    name: z.string(),
    label: z.string(),
    placeholder: z.string().optional(),
    multiline: z.boolean().optional(),
    value: z.string().optional().describe("Pre-filled answer"),
    hint: z.string().optional(),
  }),
  component: ({
    props,
  }: Render<{
    name: string;
    label: string;
    placeholder?: string;
    multiline?: boolean;
    value?: string;
    hint?: string;
  }>) => {
    const field = useField<string>(props.name, props.label, props.value);
    const id = useId();
    return (
      <FieldShell
        label={props.label}
        hint={props.hint}
        htmlFor={id}
        wide={props.multiline === true}
      >
        {props.multiline ? (
          <Textarea
            id={id}
            className="acp-openui__textarea"
            rows={3}
            placeholder={props.placeholder}
            value={field.value ?? ""}
            disabled={field.disabled}
            onChange={(e) => field.set(e.target.value)}
          />
        ) : (
          <Input
            id={id}
            className="acp-openui__input"
            block
            placeholder={props.placeholder}
            value={field.value ?? ""}
            disabled={field.disabled}
            onChange={(e) => field.set(e.target.value)}
          />
        )}
      </FieldShell>
    );
  },
});

const ChoiceField = defineComponent({
  name: "ChoiceField",
  description:
    "Pick exactly one, shown as cards. The right field for two to five mutually exclusive options the user should read in full.",
  props: z.object({
    name: z.string(),
    label: z.string(),
    options: z.array(
      z.object({
        value: z.string(),
        label: z.string().optional(),
        description: z.string().optional(),
      }),
    ),
    value: z.string().optional().describe("Pre-selected option"),
    hint: z.string().optional(),
  }),
  component: ({
    props,
  }: Render<{
    name: string;
    label: string;
    options: { value: string; label?: string; description?: string }[];
    value?: string;
    hint?: string;
  }>) => {
    const field = useField<string>(props.name, props.label, props.value);
    const labelId = useId();
    return (
      <FieldShell label={props.label} hint={props.hint} labelId={labelId} wide>
        {/* Same reasoning as the chips below: the kit's `RadioCard` stacks
            full-width, which turns three short options into 230px of
            scrolling. These sit side by side and wrap only when they must.
            A real radio input underneath keeps arrow-key navigation and the
            shared focus ring; the card's own edge and check mark report the
            state, so the radio circle is hidden rather than drawn twice. */}
        <div
          className="acp-openui__choices"
          role="radiogroup"
          aria-labelledby={labelId}
        >
          {(props.options ?? []).map((o, i) => {
            const on = field.value === o.value;
            return (
              <label
                key={i}
                className="acp-openui__choice"
                data-on={on ? "" : undefined}
              >
                <input
                  type="radio"
                  name={`${labelId}-${props.name}`}
                  value={o.value}
                  checked={on}
                  disabled={field.disabled}
                  onChange={() => field.set(o.value)}
                />
                <span className="acp-openui__choice-title">
                  {o.label ?? o.value}
                </span>
                {o.description ? (
                  <span className="acp-openui__choice-desc">
                    {o.description}
                  </span>
                ) : null}
                <Check
                  className="acp-openui__choice-check"
                  size="1em"
                  weight="bold"
                  aria-hidden="true"
                />
              </label>
            );
          })}
        </div>
      </FieldShell>
    );
  },
});

const MultiChoiceField = defineComponent({
  name: "MultiChoiceField",
  description:
    "Pick any number, shown as checkboxes. The field that makes a block worth drawing — “which of these twelve files should I change?” is far better answered by ticking boxes than by retyping names.",
  props: z.object({
    name: z.string(),
    label: z.string(),
    options: z.array(OPTION),
    values: z.array(z.string()).optional().describe("Pre-ticked options"),
    hint: z.string().optional(),
  }),
  component: ({
    props,
  }: Render<{
    name: string;
    label: string;
    options: OptionInput[];
    values?: string[];
    hint?: string;
  }>) => {
    const field = useField<string[]>(props.name, props.label, props.values);
    const selected = Array.isArray(field.value) ? field.value : [];
    const options = optionsOf(props.options);
    const labelId = useId();
    return (
      <FieldShell label={props.label} hint={props.hint} labelId={labelId} wide>
        {/* Chips, not the kit's `CheckboxRow`. That component is built for a
            settings page — one full-width row per option — and six of them
            laid out in a form read as scattered text with dead space between.
            A chip hugs its own label and wraps, which is what makes a set of
            options look like a set. */}
        <div
          className="acp-openui__chips"
          role="group"
          aria-labelledby={labelId}
        >
          {options.map((o, i) => {
            const on = selected.includes(o.value);
            return (
              <label
                key={i}
                className="acp-openui__chip"
                data-on={on ? "" : undefined}
              >
                {/* The input is the control — visually hidden rather than
                    removed, so it keeps the checkbox role, the label
                    association, and the shared focus ring. The chip's own
                    fill is what reports state; a raw checkbox square inside
                    a chip says the same thing twice. */}
                <input
                  type="checkbox"
                  checked={on}
                  disabled={field.disabled}
                  onChange={() =>
                    field.set(
                      on
                        ? selected.filter((v) => v !== o.value)
                        : [...selected, o.value],
                    )
                  }
                />
                <Check
                  className="acp-openui__chip-check"
                  size="1em"
                  weight="bold"
                  aria-hidden="true"
                />
                <span>{o.label}</span>
              </label>
            );
          })}
        </div>
      </FieldShell>
    );
  },
});

const SelectField = defineComponent({
  name: "SelectField",
  description:
    "Pick one from a dropdown. Use it past about six options, where ChoiceField's cards would take over the block.",
  props: z.object({
    name: z.string(),
    label: z.string(),
    options: z.array(OPTION),
    value: z.string().optional(),
    hint: z.string().optional(),
  }),
  component: ({
    props,
  }: Render<{
    name: string;
    label: string;
    options: OptionInput[];
    value?: string;
    hint?: string;
  }>) => {
    const options = optionsOf(props.options);
    // A select always shows *something*, so the store must hold it: with no
    // pre-selection the first option is what the user sees and accepts.
    const field = useField<string>(
      props.name,
      props.label,
      props.value ?? options[0]?.value,
    );
    const id = useId();
    return (
      <FieldShell label={props.label} hint={props.hint} htmlFor={id}>
        <Select
          id={id}
          className="acp-openui__input acp-openui__select"
          value={field.value ?? ""}
          disabled={field.disabled}
          onChange={(e) => field.set(e.target.value)}
        >
          {options.map((o, i) => (
            <option key={i} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </FieldShell>
    );
  },
});

const ToggleField = defineComponent({
  name: "ToggleField",
  description: "A yes/no switch for one option.",
  props: z.object({
    name: z.string(),
    label: z.string(),
    value: z.boolean().optional(),
    hint: z.string().optional(),
  }),
  component: ({
    props,
  }: Render<{
    name: string;
    label: string;
    value?: boolean;
    hint?: string;
  }>) => {
    // Off is still an answer the user can see, so it is stored as one.
    const field = useField<boolean>(
      props.name,
      props.label,
      props.value ?? false,
    );
    const on = field.value === true;
    const labelId = useId();
    return (
      <FieldShell label={props.label} hint={props.hint} labelId={labelId}>
        {/* A boxed row the height of every other field, with the state
            spelled out beside the switch: a bare switch next to a label
            reads as a settings row, and in a two-column form a settings row
            is the one thing that does not look like a field. */}
        <label
          className="acp-openui__box acp-openui__toggle"
          data-on={on ? "" : undefined}
        >
          <span className="acp-openui__toggle-state">{on ? "Yes" : "No"}</span>
          <Switch
            checked={on}
            disabled={field.disabled}
            onChange={(next) => field.set(next)}
            aria-labelledby={labelId}
          />
        </label>
      </FieldShell>
    );
  },
});

function NumberFieldBody({
  props,
}: Render<{
  name: string;
  label: string;
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
}>) {
  const step = props.step && props.step > 0 ? props.step : 1;
  const min = typeof props.min === "number" ? props.min : undefined;
  const max = typeof props.max === "number" ? props.max : undefined;
  // What the box shows is what is stored: no pre-fill means the lowest
  // allowed value, or zero.
  const field = useField<number>(
    props.name,
    props.label,
    typeof props.value === "number" ? props.value : (min ?? 0),
  );
  const current = typeof field.value === "number" ? field.value : (min ?? 0);
  const id = useId();

  // The input keeps its own text while the user is mid-edit ("1." is not a
  // number yet); it snaps to the stored value on blur and when the steppers
  // move it.
  const [text, setText] = useState(String(current));
  useEffect(() => setText(String(current)), [current]);
  const commit = (n: number) => {
    const next = Number(clampTo(n, min, max).toFixed(decimalsOf(step)));
    field.set(next);
    setText(String(next));
  };

  return (
    <FieldShell label={props.label} hint={props.hint} htmlFor={id}>
      <div className="acp-openui__box acp-openui__stepper">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className="acp-openui__stepper-input"
          value={text}
          min={min}
          max={max}
          step={step}
          disabled={field.disabled}
          onChange={(e) => {
            setText(e.target.value);
            const n = e.target.valueAsNumber;
            if (Number.isFinite(n)) field.set(clampTo(n, min, max));
          }}
          onBlur={() => {
            const n = Number(text);
            commit(Number.isFinite(n) && text.trim() !== "" ? n : current);
          }}
        />
        <button
          type="button"
          className="acp-openui__stepper-btn"
          aria-label={`Decrease ${props.label}`}
          disabled={field.disabled || (min !== undefined && current <= min)}
          onClick={() => commit(current - step)}
        >
          <Minus size="1em" weight="bold" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="acp-openui__stepper-btn"
          aria-label={`Increase ${props.label}`}
          disabled={field.disabled || (max !== undefined && current >= max)}
          onClick={() => commit(current + step)}
        >
          <Plus size="1em" weight="bold" aria-hidden="true" />
        </button>
      </div>
    </FieldShell>
  );
}

const NumberField = defineComponent({
  name: "NumberField",
  description:
    "A number with − and + steppers. Give it min, max, and step when the range matters.",
  props: z.object({
    name: z.string(),
    label: z.string(),
    value: z.number().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().optional(),
    hint: z.string().optional(),
  }),
  component: NumberFieldBody,
});

/** The input components, in the order the primer lists them. */
export const OPENUI_FORM_COMPONENTS = [
  Form,
  TextField,
  ChoiceField,
  MultiChoiceField,
  SelectField,
  ToggleField,
  NumberField,
  DateField,
  RangeField,
] as const;
