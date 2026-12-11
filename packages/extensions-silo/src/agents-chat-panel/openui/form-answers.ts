/**
 * Turning a submitted form into a message for the agent (RFC 0067).
 *
 * A block's form is the one place the user talks *back* through a surface the
 * agent drew, so what crosses that boundary is worth keeping in one tested
 * place rather than inline in a component.
 *
 * Two rules shape it:
 *
 * - **The agent asked in labels, so answer in labels.** `formState` is keyed
 *   by field name (`budget`, `interests`); the question the user actually
 *   read was the label ("Budget per person"). A message built from names
 *   makes the agent re-derive what it asked, and reads badly in the
 *   transcript, which is the same text.
 * - **What is sent is what is shown.** The transcript entry and the wire
 *   message are the same string. A form submit starts a turn with no review
 *   step (matching how an agent question answers under RFC 0062), so the
 *   record of what was sent has to be exact rather than a paraphrase.
 */

/** One field, as its component registered it with the enclosing form. */
export interface FormField {
  readonly name: string;
  readonly label: string;
  /** Registration order, so the message reads top to bottom. */
  readonly order: number;
  /**
   * How this field's stored value reads to a person, when the generic
   * `formatAnswer` would get it wrong — a `[low, high]` band is "$1,000 –
   * $2,500", not "1000, 2500". Only ever called with a present value.
   */
  readonly format?: (value: unknown) => string;
}

export interface FormAnswer {
  readonly label: string;
  /** Already rendered for a human — never a raw array or boolean. */
  readonly value: string;
}

/** How a stored value is written for a person to read. */
export function formatAnswer(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    return value
      .map((v) => formatAnswer(v))
      .filter((v) => v.length > 0)
      .join(", ");
  }
  return String(value).trim();
}

/**
 * The answered fields, in the order they appeared. A field the user left
 * alone is dropped rather than sent as an empty string: "they did not answer"
 * and "they answered with nothing" are different, and only the first is true.
 */
export function formAnswers(
  fields: readonly FormField[],
  values: Readonly<Record<string, unknown>>,
): FormAnswer[] {
  return [...fields]
    .sort((a, b) => a.order - b.order)
    .map((f) => {
      const raw = values[f.name];
      const value =
        raw === null || raw === undefined
          ? ""
          : f.format
            ? f.format(raw).trim()
            : formatAnswer(raw);
      return { label: f.label, value };
    })
    .filter((a) => a.value.length > 0);
}

/**
 * The message a submit sends. The button's own label leads, because that is
 * the intent the user expressed ("Plan my trip"); the answers follow as a
 * list the agent can read without being told the schema.
 */
export function answersMessage(
  submitLabel: string,
  answers: readonly FormAnswer[],
): string {
  const intent = submitLabel.trim() || "Submitted";
  if (answers.length === 0) return `${intent} (no fields filled in).`;
  const lines = answers.map((a) => `- ${a.label}: ${a.value}`);
  return `${intent}\n\n${lines.join("\n")}`;
}
