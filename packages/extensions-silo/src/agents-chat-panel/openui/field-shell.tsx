/**
 * What every form field shares (RFC 0067): the hook that wires it into the
 * form's store and registry, and the shell that gives it the same anatomy —
 * small label, control, optional hint.
 *
 * Split out of `form-components.tsx` so a field that earns its own file
 * (`DateField`, `RangeField`) can import these without a cycle back through
 * the list that registers it.
 */

import type { ReactNode } from "react";
import {
  useGetFieldValue,
  useSetDefaultValue,
  useSetFieldValue,
} from "@openuidev/react-lang";
import type { FormField } from "./form-answers";
import { useFormRegistry, useRegisterField } from "./form-context";

/**
 * Shared plumbing for one field: register the label, read the current value,
 * write a new one.
 *
 * A pre-filled `defaultValue` is **written into the store**, not merely
 * displayed. Showing it without storing it was the first bug the interactive
 * harness caught: a form where the user accepted every default and pressed
 * submit sent an empty answer for each untouched field, while the screen
 * showed those answers selected. `useSetDefaultValue` does the write once
 * streaming settles and never over an answer the user already gave, so a
 * late chunk cannot clobber a choice. Pass an object or array default through
 * `useMemo` — the hook keys its effect on the value's identity.
 */
export function useField<T>(
  name: string,
  label: string,
  defaultValue: T | undefined,
  format?: FormField["format"],
) {
  useRegisterField(name, label, format);
  const registry = useFormRegistry();
  const formName = registry?.formName;
  const get = useGetFieldValue();
  const set = useSetFieldValue();
  const stored = formName !== undefined ? get(formName, name) : undefined;
  useSetDefaultValue({
    formName,
    componentType: undefined,
    name,
    existingValue: stored,
    defaultValue,
    shouldTriggerSaveCallback: true,
  });
  const value = (stored === undefined ? defaultValue : stored) as T | undefined;
  return {
    value,
    set: (next: T) => set(formName, undefined, name, next, true),
    disabled: formName === undefined,
  };
}

/**
 * Label + control + optional hint, so every field has the same anatomy.
 *
 * A field with one focusable control passes `htmlFor` and gets a real
 * `<label>`; a group (chips, cards, a two-handle slider) passes `labelId` and
 * points its `aria-labelledby` at it. `aside` sits on the label's row at the
 * right — the slider's current band lives there. `wide` is a layout hint:
 * the form lays compact fields two across and a wide one on its own row.
 */
export function FieldShell({
  label,
  hint,
  htmlFor,
  labelId,
  aside,
  wide,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  labelId?: string;
  aside?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="acp-openui__field" data-wide={wide ? "" : undefined}>
      <div className="acp-openui__field-head">
        {htmlFor ? (
          <label className="acp-openui__field-label" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <span className="acp-openui__field-label" id={labelId}>
            {label}
          </span>
        )}
        {aside ? (
          <span className="acp-openui__field-aside">{aside}</span>
        ) : null}
      </div>
      {children}
      {hint ? <div className="acp-openui__field-hint">{hint}</div> : null}
    </div>
  );
}

/** The user's UI locale, or a fixed one where there is no browser (SSR, tests). */
export function uiLocale(): string {
  return typeof navigator !== "undefined" && navigator.language
    ? navigator.language
    : "en-US";
}
