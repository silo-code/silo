import { describe, expect, it } from "vitest";
import { optionsOf } from "./form-components";

describe("optionsOf", () => {
  it("accepts a bare string list, the form an agent reaches for first", () => {
    expect(optionsOf(["a", "b"])).toEqual([
      { value: "a", label: "a" },
      { value: "b", label: "b" },
    ]);
  });

  it("accepts labelled values and defaults the label to the value", () => {
    expect(
      optionsOf([{ value: "ts", label: "TypeScript" }, { value: "go" }]),
    ).toEqual([
      { value: "ts", label: "TypeScript" },
      { value: "go", label: "go" },
    ]);
  });

  it("drops junk instead of rendering an unselectable row", () => {
    expect(optionsOf([{ value: "" }, "ok"])).toEqual([
      { value: "ok", label: "ok" },
    ]);
    expect(optionsOf(undefined)).toEqual([]);
  });
});
