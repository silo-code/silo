import { describe, expect, it } from "vitest";
import { childrenOf } from "./children";

describe("childrenOf", () => {
  it("passes an array through unchanged", () => {
    const kids = [{ a: 1 }, { b: 2 }];
    expect(childrenOf(kids)).toBe(kids);
  });

  it("wraps the lone child an agent forgot to bracket", () => {
    const one = { type: "element", typeName: "CardGrid" };
    expect(childrenOf(one)).toEqual([one]);
  });

  it("treats nothing as an empty container rather than one null child", () => {
    expect(childrenOf(null)).toEqual([]);
    expect(childrenOf(undefined)).toEqual([]);
  });

  it("wraps a primitive, so a stray string still renders as one child", () => {
    expect(childrenOf("hi")).toEqual(["hi"]);
    expect(childrenOf(0)).toEqual([0]);
  });
});
