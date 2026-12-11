/**
 * The registry a `Form` keeps of its own fields (RFC 0067).
 *
 * OpenUI's runtime stores submitted values keyed by field *name*; it has no
 * idea what question each name was asked under, or what order they appeared
 * in. The summary a submit sends needs both, so each field registers its
 * label with the enclosing form on mount, and the form reads the registry
 * back when the user presses the button.
 *
 * A ref rather than state: registration happens during the children's mount,
 * and storing it in state would re-render the form for every field as the
 * block streams in.
 */

import { createContext, useContext, type MutableRefObject } from "react";
import type { FormField } from "./form-answers";

export interface FormRegistry {
  /** Field metadata by name, in registration order. */
  readonly fields: MutableRefObject<Map<string, FormField>>;
  /** The form's name, which scopes its values in the OpenUI store. */
  readonly formName: string;
}

export const FormRegistryContext = createContext<FormRegistry | null>(null);

/** The enclosing form's registry, or `null` for a field used outside one. */
export function useFormRegistry(): FormRegistry | null {
  return useContext(FormRegistryContext);
}

/**
 * Register a field's label with the enclosing form. Called during render
 * rather than in an effect so a submit that happens before effects flush
 * (a streamed block the user clicks immediately) still sees every field.
 */
export function useRegisterField(
  name: string,
  label: string,
  format?: FormField["format"],
): void {
  const registry = useFormRegistry();
  if (registry && !registry.fields.current.has(name)) {
    registry.fields.current.set(name, {
      name,
      label,
      order: registry.fields.current.size,
      format,
    });
  } else if (registry) {
    const existing = registry.fields.current.get(name)!;
    // A streaming block revises a label as it arrives; keep the latest text
    // but never renumber, or fields would reorder mid-stream. The formatter
    // is a fresh closure each render, so it is refreshed without comparing.
    if (existing.label !== label || existing.format !== format) {
      registry.fields.current.set(name, { ...existing, label, format });
    }
  }
}
