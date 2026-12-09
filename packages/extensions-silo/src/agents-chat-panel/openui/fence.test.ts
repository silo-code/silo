import { describe, expect, it } from "vitest";
import { isOpenUiFence } from "./fence";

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
