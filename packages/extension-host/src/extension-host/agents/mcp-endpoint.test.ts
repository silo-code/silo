import { beforeEach, describe, expect, it, vi } from "vitest";

/** Event handlers the bridge registered, by event name. */
const handlers = new Map<string, (e: { payload: unknown }) => void>();
const emitted: { name: string; payload: unknown }[] = [];

const invoke = vi.fn();
const listen = vi.fn(
  async (name: string, h: (e: { payload: never }) => void) => {
    handlers.set(name, h as (e: { payload: unknown }) => void);
    return () => handlers.delete(name);
  },
);

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...a: unknown[]) => invoke(...a),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: (...a: unknown[]) => (listen as (...x: unknown[]) => unknown)(...a),
  emit: async (name: string, payload: unknown) => {
    emitted.push({ name, payload });
  },
}));
vi.mock("../../services/tauri-app", () => ({
  appVersion: async () => "9.9.9",
  appName: async () => "Silo",
}));

import {
  bindAgentMcp,
  registerAgentMcpConnection,
  releaseAgentMcp,
  resetAgentMcpEndpointForTests,
} from "./mcp-endpoint";

const flush = () => new Promise((r) => setTimeout(r, 0));

/** Push one frame in as Rust would, and return the frame sent back. */
async function roundTrip(
  connectionId: string,
  frame: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const before = emitted.length;
  handlers.get("agent-mcp://request")!({
    payload: { id: 1, connectionId, frame },
  });
  await flush();
  await flush();
  const reply = emitted
    .slice(before)
    .find((e) => e.name === "agent-mcp://reply");
  expect(reply, "the bridge always answers").toBeTruthy();
  return (reply!.payload as { frame: Record<string, unknown> }).frame;
}

function toolCall(name: string, args: Record<string, unknown> = {}) {
  return {
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: { name, arguments: args },
  };
}

function isError(frame: Record<string, unknown>): boolean {
  return (frame.result as { isError: boolean }).isError;
}

beforeEach(() => {
  resetAgentMcpEndpointForTests();
  handlers.clear();
  emitted.length = 0;
  invoke.mockReset();
  listen.mockClear();
});

describe("bindAgentMcp (RFC 0070 R7)", () => {
  it("returns the binding Rust minted", async () => {
    invoke.mockResolvedValue({ url: "http://127.0.0.1:5/mcp", token: "t" });
    await expect(bindAgentMcp("c1")).resolves.toEqual({
      url: "http://127.0.0.1:5/mcp",
      token: "t",
    });
    expect(invoke).toHaveBeenCalledWith("agent_mcp_bind", {
      connectionId: "c1",
    });
  });

  // The fail-safe the whole phase rests on. The caller passes this straight to
  // `buildMcpServers`, which turns null into `[]` — so a dead endpoint means a
  // session with no Silo tools, never a session that failed to start. A
  // `session/new` rejection is how Silo reports "this agent needs you to sign
  // in", which is what the user would otherwise see.
  it.each([
    ["the endpoint never bound", new Error("not listening")],
    ["the command does not exist", new Error("unknown command")],
  ])("resolves null rather than throwing when %s", async (_why, error) => {
    invoke.mockRejectedValue(error);
    await expect(bindAgentMcp("c1")).resolves.toBeNull();
  });

  it("attaches the bridge once across many connections", async () => {
    invoke.mockResolvedValue({ url: "u", token: "t" });
    await bindAgentMcp("c1");
    await bindAgentMcp("c2");
    // Two listeners (request + log), registered on the first bind only.
    expect(listen).toHaveBeenCalledTimes(2);
  });
});

describe("releaseAgentMcp", () => {
  it("revokes the token through Rust", async () => {
    invoke.mockResolvedValue(undefined);
    await releaseAgentMcp("c1");
    expect(invoke).toHaveBeenCalledWith("agent_mcp_release", {
      connectionId: "c1",
    });
  });

  it("never throws, since it runs during teardown", async () => {
    invoke.mockRejectedValue(new Error("app is going away"));
    await expect(releaseAgentMcp("c1")).resolves.toBeUndefined();
  });
});

describe("answering a frame", () => {
  beforeEach(async () => {
    invoke.mockResolvedValue({ url: "http://127.0.0.1:5/mcp", token: "t" });
    await bindAgentMcp("c1");
    emitted.length = 0;
  });

  it("serves the registered connection's tools", async () => {
    registerAgentMcpConnection("c1", { requestGate: async () => "allowed" });
    const frame = await roundTrip("c1", {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    const tools = (frame.result as { tools: { name: string }[] }).tools;
    expect(tools.map((t) => t.name)).toContain("silo_echo");
  });

  it("runs a tool the connection's gate allowed", async () => {
    registerAgentMcpConnection("c1", { requestGate: async () => "allowed" });
    const frame = await roundTrip("c1", toolCall("silo_echo", { text: "hi" }));
    expect(isError(frame)).toBe(false);
  });

  it("refuses a tool the connection's gate denied", async () => {
    registerAgentMcpConnection("c1", { requestGate: async () => "denied" });
    expect(
      isError(await roundTrip("c1", toolCall("silo_echo", { text: "hi" }))),
    ).toBe(true);
  });

  // A frame can arrive for a connection that has just been disposed: the token
  // is revoked, but one request may already be in Rust's hands. No session
  // means nobody to ask, which the gate reads as a denial.
  it("serves no tools at all to an unregistered connection", async () => {
    const frame = await roundTrip("ghost", {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    expect((frame.result as { tools: unknown[] }).tools).toEqual([]);
  });

  it("refuses a tool call on an unregistered connection", async () => {
    expect(isError(await roundTrip("ghost", toolCall("silo_echo")))).toBe(true);
  });

  it("stops serving a connection once it is disposed", async () => {
    const reg = registerAgentMcpConnection("c1", {
      requestGate: async () => "allowed",
    });
    reg.dispose();
    expect(isError(await roundTrip("c1", toolCall("silo_echo")))).toBe(true);
  });

  it("reports Silo's own version in the handshake", async () => {
    registerAgentMcpConnection("c1", { requestGate: async () => "allowed" });
    const frame = await roundTrip("c1", {
      jsonrpc: "2.0",
      id: 3,
      method: "initialize",
    });
    expect(
      (frame.result as { serverInfo: { version: string } }).serverInfo,
    ).toEqual({ name: "silo", version: "9.9.9" });
  });

  // Rust is blocking an HTTP request on the reply, and an agent left waiting
  // retries the call — so a throwing gate must still produce an answer.
  it("answers even when the gate throws", async () => {
    registerAgentMcpConnection("c1", {
      requestGate: async () => {
        throw new Error("boom");
      },
    });
    expect(isError(await roundTrip("c1", toolCall("silo_echo")))).toBe(true);
  });
});
