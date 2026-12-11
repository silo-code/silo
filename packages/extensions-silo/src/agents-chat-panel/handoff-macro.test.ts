import { describe, expect, it } from "vitest";

import type { AgentCommand } from "@silo-code/sdk";

import {
  HANDOFF_MACRO_COMMAND,
  MACRO_SENT_PREFIX,
  expandHandoffMacro,
  handoffMacroText,
  macroSummaryLine,
  parseHandoffMacro,
  withHandoffMacro,
} from "./handoff-macro";

describe("parseHandoffMacro", () => {
  it("matches a bare /handoff with no extras", () => {
    expect(parseHandoffMacro("/handoff")).toEqual({
      typed: "/handoff",
      extras: "",
    });
  });

  it("captures everything after the name as extras", () => {
    expect(parseHandoffMacro("/handoff focus on the failing tests")).toEqual({
      typed: "/handoff focus on the failing tests",
      extras: "focus on the failing tests",
    });
  });

  it("ignores surrounding and inner whitespace", () => {
    expect(parseHandoffMacro("  /handoff   to codex  ")).toEqual({
      typed: "/handoff to codex",
      extras: "to codex",
    });
  });

  it("is case-insensitive on the name", () => {
    expect(parseHandoffMacro("/Handoff")?.extras).toBe("");
  });

  it("takes multi-line extras", () => {
    expect(parseHandoffMacro("/handoff a\nb")?.extras).toBe("a\nb");
  });

  it("is not a match for anything else", () => {
    for (const draft of [
      "",
      "handoff",
      "/handoffs",
      "/handoff-now",
      "/clear",
      "please /handoff this",
    ]) {
      expect(parseHandoffMacro(draft), draft).toBeUndefined();
    }
  });
});

describe("expandHandoffMacro", () => {
  it("never starts the sent text with a slash", () => {
    // The regression this pins is total, not cosmetic: claude's adapter
    // dispatches on the first token of a prompt, so an expansion leading with
    // `/handoff` came back "Unknown command: /handoff" in 0s and the model
    // never saw the instruction underneath. Holds for every macro, so it is
    // asserted on the character and not on the prefix's current wording.
    for (const draft of ["/handoff", "/handoff say my name"]) {
      expect((expandHandoffMacro(draft) as string).startsWith("/"), draft).toBe(
        false,
      );
    }
  });

  it("leads with the typed line so the transcript records what was typed", () => {
    const sent = expandHandoffMacro("/handoff") as string;
    expect(sent.split("\n")[0]).toBe(`${MACRO_SENT_PREFIX}/handoff`);
  });

  it("sends the instruction the model acts on", () => {
    expect(expandHandoffMacro("/handoff")).toContain(
      handoffMacroText.instruction,
    );
  });

  it("points the model at the user's own words when there are extras", () => {
    const sent = expandHandoffMacro("/handoff to codex") as string;
    expect(sent.split("\n")[0]).toBe(`${MACRO_SENT_PREFIX}/handoff to codex`);
    expect(sent).toContain(handoffMacroText.extras("to codex"));
  });

  it("adds no extras clause when none were typed", () => {
    expect(expandHandoffMacro("/handoff")).not.toContain(
      "Follow my own instructions",
    );
  });

  it("leaves an ordinary prompt alone", () => {
    expect(expandHandoffMacro("summarize this")).toBeUndefined();
  });

  it("round-trips through macroSummaryLine", () => {
    for (const draft of ["/handoff", "/handoff focus on the tests"]) {
      const sent = expandHandoffMacro(draft) as string;
      expect(macroSummaryLine(sent), draft).toBe(draft);
    }
  });
});

describe("macroSummaryLine", () => {
  it("folds to the typed line, with the sent-prefix stripped off", () => {
    expect(
      macroSummaryLine(`${MACRO_SENT_PREFIX}/handoff x\n\nInstruction.`),
    ).toBe("/handoff x");
  });

  it("leaves an ordinary prompt to collapse by height", () => {
    expect(macroSummaryLine("line one\nline two")).toBeUndefined();
  });

  it("does not fold an expansion with nothing behind the fold", () => {
    expect(macroSummaryLine(`${MACRO_SENT_PREFIX}/handoff`)).toBeUndefined();
    expect(
      macroSummaryLine(`${MACRO_SENT_PREFIX}/handoff\n\n   `),
    ).toBeUndefined();
  });

  it("does not fold a /handoff the user typed to an agent that owns it", () => {
    // Without the prefix this is not Silo's expansion — it is whatever the
    // user sent, and folding it would hide text they wrote themselves.
    expect(macroSummaryLine("/handoff\n\nand then some")).toBeUndefined();
  });

  it("does not fold a prompt that merely mentions handoff later", () => {
    expect(
      macroSummaryLine(`do the thing\n${MACRO_SENT_PREFIX}/handoff`),
    ).toBeUndefined();
  });
});

describe("withHandoffMacro", () => {
  const agent: readonly AgentCommand[] = [
    { name: "compact", description: "Compact the context" },
    { name: "review", description: "Review changes" },
  ];

  it("appends the macro when the agent advertises nothing like it", () => {
    const out = withHandoffMacro(agent);
    expect(out.map((c) => c.name)).toEqual(["compact", "review", "handoff"]);
    expect(out.at(-1)).toBe(HANDOFF_MACRO_COMMAND);
  });

  it("appends to an empty list", () => {
    expect(withHandoffMacro([])).toEqual([HANDOFF_MACRO_COMMAND]);
  });

  it("shadows an agent's own handoff in place, keeping its position", () => {
    const out = withHandoffMacro([
      agent[0] as AgentCommand,
      { name: "Handoff", description: "the agent's own, whatever it does" },
      agent[1] as AgentCommand,
    ]);
    expect(out.map((c) => c.name)).toEqual(["compact", "handoff", "review"]);
    expect(out[1]).toBe(HANDOFF_MACRO_COMMAND);
  });

  it("offers a hint, since that is the only cue the argument is prose", () => {
    expect(HANDOFF_MACRO_COMMAND.input?.hint).toBeTruthy();
  });
});
