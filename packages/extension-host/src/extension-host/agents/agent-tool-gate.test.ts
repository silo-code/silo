import { describe, expect, it } from "vitest";
import {
  decideToolGate,
  gateAnswerForOption,
  TOOL_GATE_ALLOW_OPTION,
  TOOL_GATE_DENY_OPTION,
} from "./agent-tool-gate";

describe("decideToolGate (RFC 0070 R6)", () => {
  it("runs an ungated tool without an answer", () => {
    expect(decideToolGate({ gate: "none" })).toEqual({ allowed: true });
  });

  it("runs a gated tool the user allowed", () => {
    expect(decideToolGate({ gate: "ask", answer: "allowed" })).toEqual({
      allowed: true,
    });
  });

  it("refuses a gated tool the user declined, and says so to the model", () => {
    const decision = decideToolGate({ gate: "ask", answer: "denied" });
    expect(decision.allowed).toBe(false);
    // The reason is handed to the model as the tool's error text: an agent
    // told why it was refused stops, one given a bare failure retries.
    expect(decision.reason).toMatch(/declined/i);
  });

  // The important case, and not an edge one: a surface the user did not
  // initiate is often one nobody is watching. Codex, Cursor and OpenCode ask
  // nothing of their own before calling an MCP tool, so "nobody answered"
  // must not mean "go ahead".
  it("refuses a gated tool when nobody answered at all", () => {
    const decision = decideToolGate({ gate: "ask" });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBeTruthy();
  });

  it("has no input at all that allows a gated tool without an allow", () => {
    const answers = [undefined, "denied"] as const;
    for (const answer of answers) {
      expect(decideToolGate({ gate: "ask", answer }).allowed).toBe(false);
    }
  });
});

describe("gateAnswerForOption", () => {
  it("maps the allow option to an allow", () => {
    expect(gateAnswerForOption(TOOL_GATE_ALLOW_OPTION)).toBe("allowed");
  });

  it("maps the deny option to a denial", () => {
    expect(gateAnswerForOption(TOOL_GATE_DENY_OPTION)).toBe("denied");
  });

  // A request answered with something unrecognised was still *answered*, so it
  // reads as a denial rather than as an unanswered ask. Both deny; the
  // distinction only changes the sentence the model gets.
  it("treats an unknown option id as a denial", () => {
    expect(gateAnswerForOption("allow_always")).toBe("denied");
    expect(gateAnswerForOption("")).toBe("denied");
  });

  it("distinguishes 'not answered' from 'answered no'", () => {
    expect(gateAnswerForOption(undefined)).toBeUndefined();
  });

  it("offers option ids that cannot collide with an agent's own", () => {
    // These ride the same permission surface as an agent's requests, whose
    // ids are protocol vocabulary (`allow_once`, `reject_once`, …).
    expect(TOOL_GATE_ALLOW_OPTION).toMatch(/^silo-/);
    expect(TOOL_GATE_DENY_OPTION).toMatch(/^silo-/);
  });
});
