import { describe, expect, it } from "vitest";
import { isOpenUiFence, primePromptText } from "./fence";

describe("isOpenUiFence", () => {
  it("accepts both fence tags the primer and the shorthand use", () => {
    expect(isOpenUiFence("openui-lang")).toBe(true);
    expect(isOpenUiFence("openui")).toBe(true);
  });

  it("rejects a bare fence and every other language", () => {
    expect(isOpenUiFence(undefined)).toBe(false);
    expect(isOpenUiFence("")).toBe(false);
    expect(isOpenUiFence("ts")).toBe(false);
    expect(isOpenUiFence("html")).toBe(false);
    // The caller lowercases; the set is exact.
    expect(isOpenUiFence("OpenUI")).toBe(false);
  });
});

describe("primePromptText", () => {
  const primer = "PRIMER";

  it("leaves the text alone when the setting is off", () => {
    expect(
      primePromptText({
        text: "hi",
        enabled: false,
        alreadyPrimed: false,
        primer,
      }),
    ).toEqual({ text: "hi", primed: false });
  });

  it("leaves the text alone once the session is primed", () => {
    expect(
      primePromptText({
        text: "hi",
        enabled: true,
        alreadyPrimed: true,
        primer,
      }),
    ).toEqual({ text: "hi", primed: false });
  });

  it("prepends the primer, separated from the user's text, on the first turn", () => {
    const out = primePromptText({
      text: "show stars",
      enabled: true,
      alreadyPrimed: false,
      primer,
    });
    expect(out.primed).toBe(true);
    expect(out.text).toBe("PRIMER\n\n---\n\nshow stars");
  });

  it("sends the primer alone when the turn has no text (attachments only)", () => {
    const out = primePromptText({
      text: "",
      enabled: true,
      alreadyPrimed: false,
      primer,
    });
    expect(out).toEqual({ text: "PRIMER", primed: true });
  });
});
