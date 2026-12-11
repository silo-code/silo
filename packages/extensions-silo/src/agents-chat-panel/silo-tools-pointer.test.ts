import { describe, expect, it } from "vitest";
import { SILO_TOOLS_SYSTEM_PROMPT_POINTER } from "./silo-tools-pointer";

const p = SILO_TOOLS_SYSTEM_PROMPT_POINTER;

describe("SILO_TOOLS_SYSTEM_PROMPT_POINTER", () => {
  // It rides the system prompt, where every token is paid on every turn for
  // the life of the session. The ~4,000-token palette stays pulled on demand.
  it("is a pointer, not a primer", () => {
    expect(p.length).toBeLessThan(800);
    for (const component of ["Stack(", "Heading(", "Metric(", "root ="])
      expect(p).not.toContain(component);
  });

  it("establishes the host, which is what makes the tools make sense", () => {
    expect(p).toMatch(/inside Silo/i);
  });

  // The failure this file exists to prevent: a tool ships, lists, describes
  // and calls correctly, and claude never finds it because nothing here names
  // it. Adding a tool without adding it here is a silent no-op.
  it("names every tool the agent is expected to reach for", () => {
    for (const tool of ["render_ui_help", "render_ui", "silo_handoff"])
      expect(p).toContain(tool);
  });

  it("names render_ui's help tool before render_ui itself", () => {
    expect(p.indexOf("render_ui_help")).toBeLessThan(
      p.lastIndexOf("render_ui"),
    );
  });

  // Same trigger phrasings as each tool description: the model matches what
  // the user says far more readily than it judges when a tool would be better.
  it("enumerates the phrasings that should trigger a visual", () => {
    for (const phrase of [/visual/i, /summary/i, /chart/i, /breakdown/i])
      expect(p).toMatch(phrase);
  });

  it("enumerates the phrasings that should trigger a handoff", () => {
    for (const phrase of [/hand off/i, /delegate/i, /another agent/i])
      expect(p).toMatch(phrase);
  });

  it("names the fallbacks render_ui displaces", () => {
    for (const rival of [/ASCII/i, /markdown table/i, /HTML or image/i])
      expect(p).toMatch(rival);
  });

  // A handoff is not sent by Silo. An agent that waits for a result waits
  // forever, and tells the user work is running that has not started.
  it("tells the agent a handoff is the user's to send", () => {
    expect(p).toMatch(/user sends it|the user sends/i);
    expect(p).toMatch(/do not wait/i);
  });
});
