import { describe, expect, it } from "vitest";
import { assistantMessageFromAction } from "./OpenUiBlock";

describe("assistantMessageFromAction", () => {
  it("ignores every action type but continue_conversation", () => {
    expect(
      assistantMessageFromAction({
        type: "open_url",
        params: { url: "https://x" },
        humanFriendlyMessage: "Open",
      }),
    ).toBeUndefined();
  });

  it("prefers the action's own message over the button label", () => {
    expect(
      assistantMessageFromAction({
        type: "continue_conversation",
        params: { context: "Explain the chart" },
        humanFriendlyMessage: "Explain",
      }),
    ).toBe("Explain the chart");
  });

  it("falls back to the button label, and to nothing when both are blank", () => {
    expect(
      assistantMessageFromAction({
        type: "continue_conversation",
        params: {},
        humanFriendlyMessage: "Show more",
      }),
    ).toBe("Show more");
    expect(
      assistantMessageFromAction({
        type: "continue_conversation",
        params: { context: "" },
        humanFriendlyMessage: "  ",
      }),
    ).toBeUndefined();
  });
});
