import { describe, expect, it } from "vitest";
import {
  answersMessage,
  formAnswers,
  formatAnswer,
  type FormField,
} from "./form-answers";

const f = (name: string, label: string, order: number): FormField => ({
  name,
  label,
  order,
});

describe("formatAnswer", () => {
  it("writes booleans and lists the way a person would read them", () => {
    expect(formatAnswer(true)).toBe("Yes");
    expect(formatAnswer(false)).toBe("No");
    expect(formatAnswer(["a", "b"])).toBe("a, b");
    expect(formatAnswer(3)).toBe("3");
  });

  it("treats nothing as nothing rather than as the string 'undefined'", () => {
    expect(formatAnswer(undefined)).toBe("");
    expect(formatAnswer(null)).toBe("");
    expect(formatAnswer("  ")).toBe("");
    expect(formatAnswer([])).toBe("");
    expect(formatAnswer([null, "a", undefined])).toBe("a");
  });
});

describe("formAnswers", () => {
  const fields = [f("b", "Second", 1), f("a", "First", 0), f("c", "Third", 2)];

  it("answers in registration order, under the labels the user read", () => {
    const out = formAnswers(fields, { a: "x", b: "y", c: "z" });
    expect(out).toEqual([
      { label: "First", value: "x" },
      { label: "Second", value: "y" },
      { label: "Third", value: "z" },
    ]);
  });

  it("drops a field the user never answered", () => {
    expect(formAnswers(fields, { a: "x", c: "" })).toEqual([
      { label: "First", value: "x" },
    ]);
  });

  it("lets a field say how its own value reads", () => {
    const band: FormField = {
      ...f("budget", "Budget", 0),
      format: (v) => (Array.isArray(v) ? `$${v[0]} – $${v[1]}` : ""),
    };
    expect(formAnswers([band], { budget: [1000, 2500] })).toEqual([
      { label: "Budget", value: "$1000 – $2500" },
    ]);
    // Never asked to format an absent value — that is "not answered".
    expect(formAnswers([band], {})).toEqual([]);
    expect(formAnswers([band], { budget: null })).toEqual([]);
  });

  it("keeps an explicit No, which is an answer", () => {
    expect(formAnswers([f("t", "Run tests", 0)], { t: false })).toEqual([
      { label: "Run tests", value: "No" },
    ]);
  });
});

describe("answersMessage", () => {
  it("leads with the button's intent, then the answers as a list", () => {
    const msg = answersMessage("Start the refactor", [
      { label: "Files", value: "a.ts, b.ts" },
      { label: "Run tests", value: "Yes" },
    ]);
    expect(msg).toBe(
      "Start the refactor\n\n- Files: a.ts, b.ts\n- Run tests: Yes",
    );
  });

  it("says so plainly when nothing was filled in", () => {
    expect(answersMessage("Go", [])).toBe("Go (no fields filled in).");
  });

  it("falls back to a neutral intent for a blank label", () => {
    expect(answersMessage("  ", [{ label: "A", value: "b" }])).toBe(
      "Submitted\n\n- A: b",
    );
  });
});
