import { describe, expect, it } from "vitest";
import {
  PINNED_ADAPTER_VERSIONS,
  migrateAdapterPin,
} from "./acp-adapter-pin-migration";

const CLAUDE = "@agentclientprotocol/claude-agent-acp";

describe("migrateAdapterPin", () => {
  it("re-pins a stale composed adapter argv to the catalog version", () => {
    expect(migrateAdapterPin("npx", ["-y", `${CLAUDE}@0.75.1`])).toEqual([
      "-y",
      `${CLAUDE}@${PINNED_ADAPTER_VERSIONS[CLAUDE]}`,
    ]);
  });

  it("re-pins a version ahead of the catalog too — it re-pins, not upgrades", () => {
    expect(migrateAdapterPin("npx", ["-y", `${CLAUDE}@99.0.0`])).toEqual([
      "-y",
      `${CLAUDE}@${PINNED_ADAPTER_VERSIONS[CLAUDE]}`,
    ]);
  });

  it("leaves an argv already on the pin alone", () => {
    const pinned = PINNED_ADAPTER_VERSIONS[CLAUDE];
    expect(migrateAdapterPin("npx", ["-y", `${CLAUDE}@${pinned}`])).toBeNull();
  });

  it("leaves a package Silo does not pin alone", () => {
    expect(migrateAdapterPin("npx", ["-y", "some-other-acp@1.0.0"])).toBeNull();
  });

  it("leaves a hand-authored argv alone (extra flags)", () => {
    expect(
      migrateAdapterPin("npx", ["-y", `${CLAUDE}@0.75.1`, "--verbose"]),
    ).toBeNull();
    expect(migrateAdapterPin("npx", [`${CLAUDE}@0.75.1`])).toBeNull();
  });

  it("leaves a non-npx command alone", () => {
    expect(migrateAdapterPin("pnpm", ["-y", `${CLAUDE}@0.75.1`])).toBeNull();
    expect(migrateAdapterPin("cursor-agent", ["acp"])).toBeNull();
  });

  it("leaves a spec with no version alone", () => {
    expect(migrateAdapterPin("npx", ["-y", CLAUDE])).toBeNull();
  });

  it("keeps the leading @scope when splitting the spec", () => {
    // The naive `split("@")` bug this guards: a scoped package has an `@` at
    // index 0, so only the LAST one separates the version.
    const out = migrateAdapterPin("npx", ["-y", `${CLAUDE}@0.75.1`]);
    expect(out?.[1]).toMatch(/^@agentclientprotocol\/claude-agent-acp@/);
  });
});
