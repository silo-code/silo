import { describe, expect, it, vi } from "vitest";
import { handleMcpFrame } from "./mcp-protocol";
import type { McpHandlerDeps } from "./mcp-protocol";
import type { AgentTool } from "./agent-tool-registry";
import type { AgentToolGateAnswer } from "./agent-tool-gate";

function tool(over: Partial<AgentTool> = {}): AgentTool {
  return {
    name: "silo_probe",
    title: "Probe",
    description: "A probe.",
    inputSchema: { type: "object" },
    gate: "none",
    permissionTitle: () => "Silo wants to probe",
    run: () => "probed",
    ...over,
  };
}

function deps(over: Partial<McpHandlerDeps> = {}): McpHandlerDeps {
  return {
    tools: [],
    serverVersion: "0.85.0",
    requestGate: async () => "allowed",
    ...over,
  };
}

/** The `result` of a frame the handler answered successfully. */
function result(frame: unknown): Record<string, unknown> {
  expect(frame).toHaveProperty("result");
  return (frame as { result: Record<string, unknown> }).result;
}

/** The text a tool call came back with, plus whether it was an error. */
function toolText(frame: unknown): { text: string; isError: boolean } {
  const r = result(frame);
  const content = r.content as [{ text: string }];
  return { text: content[0].text, isError: r.isError as boolean };
}

describe("initialize", () => {
  it("echoes the client's protocol version rather than asserting one", () => {
    // The catalog spans several MCP client versions and none of them
    // negotiated anything in the probe.
    return handleMcpFrame(
      {
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05" },
      },
      deps(),
    ).then((frame) => {
      expect(result(frame).protocolVersion).toBe("2024-11-05");
    });
  });

  it("falls back to a known revision when the client names none", async () => {
    const frame = await handleMcpFrame({ id: 1, method: "initialize" }, deps());
    expect(result(frame).protocolVersion).toBe("2025-06-18");
  });

  it("advertises tools, and honestly says the list never changes", async () => {
    const frame = await handleMcpFrame({ id: 1, method: "initialize" }, deps());
    expect(result(frame).capabilities).toEqual({
      tools: { listChanged: false },
    });
  });

  it("identifies itself as silo, at the app's version", async () => {
    const frame = await handleMcpFrame({ id: 1, method: "initialize" }, deps());
    expect(result(frame).serverInfo).toEqual({
      name: "silo",
      version: "0.85.0",
    });
  });
});

describe("tools/list", () => {
  it("reports each tool in MCP's shape, not Silo's", async () => {
    const frame = await handleMcpFrame(
      { id: 2, method: "tools/list" },
      deps({ tools: [tool()] }),
    );
    expect(result(frame).tools).toEqual([
      {
        name: "silo_probe",
        title: "Probe",
        description: "A probe.",
        inputSchema: { type: "object" },
      },
    ]);
  });

  it("leaks neither the gate nor the implementation to the agent", async () => {
    const frame = await handleMcpFrame(
      { id: 2, method: "tools/list" },
      deps({ tools: [tool({ gate: "ask" })] }),
    );
    const [described] = result(frame).tools as [Record<string, unknown>];
    expect(described).not.toHaveProperty("gate");
    expect(described).not.toHaveProperty("run");
  });

  it("answers an empty list in a build that serves no tools", async () => {
    const frame = await handleMcpFrame({ id: 2, method: "tools/list" }, deps());
    expect(result(frame).tools).toEqual([]);
  });
});

describe("unknown methods", () => {
  // Copilot's MCP client probes this before anything else and tolerates a
  // method-not-found reply. A server that drops the frame leaves it waiting.
  it("answers Copilot's server/discover probe -32601 rather than dropping it", async () => {
    const frame = await handleMcpFrame(
      { id: 3, method: "server/discover" },
      deps(),
    );
    expect(frame).toMatchObject({
      id: 3,
      error: { code: -32601, message: "no method server/discover" },
    });
  });

  it("refuses a frame with no method at all", async () => {
    const frame = await handleMcpFrame({ id: 4 }, deps());
    expect(frame).toMatchObject({ id: 4, error: { code: -32600 } });
  });

  it("keeps a string id, which JSON-RPC permits", async () => {
    const frame = await handleMcpFrame({ id: "abc", method: "nope" }, deps());
    expect(frame.id).toBe("abc");
  });
});

describe("tools/call", () => {
  it("runs an ungated tool and returns its text", async () => {
    const frame = await handleMcpFrame(
      {
        id: 5,
        method: "tools/call",
        params: { name: "silo_probe", arguments: { word: "x" } },
      },
      deps({ tools: [tool()] }),
    );
    expect(toolText(frame)).toEqual({ text: "probed", isError: false });
  });

  it("passes the arguments through untouched", async () => {
    const run = vi.fn(() => "ok");
    await handleMcpFrame(
      {
        id: 5,
        method: "tools/call",
        params: { name: "silo_probe", arguments: { word: "x", n: 1 } },
      },
      deps({ tools: [tool({ run })] }),
    );
    expect(run).toHaveBeenCalledWith({ word: "x", n: 1 });
  });

  it("treats missing or malformed arguments as an empty object", async () => {
    const run = vi.fn(() => "ok");
    for (const params of [
      { name: "silo_probe" },
      { name: "silo_probe", arguments: "nope" },
      { name: "silo_probe", arguments: [1, 2] },
    ]) {
      await handleMcpFrame(
        { id: 5, method: "tools/call", params },
        deps({ tools: [tool({ run })] }),
      );
    }
    expect(run).toHaveBeenCalledTimes(3);
    for (const call of run.mock.calls) expect(call[0]).toEqual({});
  });

  // A *result* with isError, never a JSON-RPC error: the model reads the
  // former and moves on, and retries the latter.
  it("reports an unknown tool as a readable result, not a transport error", async () => {
    const frame = await handleMcpFrame(
      { id: 6, method: "tools/call", params: { name: "silo_handoff" } },
      deps({ tools: [tool()] }),
    );
    expect(frame).not.toHaveProperty("error");
    const { text, isError } = toolText(frame);
    expect(isError).toBe(true);
    expect(text).toContain("silo_handoff");
  });

  it("asks before running a gated tool", async () => {
    const requestGate = vi.fn(async () => "allowed" as AgentToolGateAnswer);
    const run = vi.fn(() => "probed");
    await handleMcpFrame(
      {
        id: 7,
        method: "tools/call",
        params: { name: "silo_probe", arguments: { word: "x" } },
      },
      deps({ tools: [tool({ gate: "ask", run })], requestGate }),
    );
    expect(requestGate).toHaveBeenCalledTimes(1);
    expect(requestGate.mock.calls[0][0]).toMatchObject({
      args: { word: "x" },
    });
    expect(run).toHaveBeenCalled();
  });

  it("never asks about an ungated tool", async () => {
    const requestGate = vi.fn(async () => "allowed" as AgentToolGateAnswer);
    await handleMcpFrame(
      { id: 7, method: "tools/call", params: { name: "silo_probe" } },
      deps({ tools: [tool({ gate: "none" })], requestGate }),
    );
    expect(requestGate).not.toHaveBeenCalled();
  });

  it("does not run a gated tool the user declined", async () => {
    const run = vi.fn(() => "probed");
    const frame = await handleMcpFrame(
      { id: 8, method: "tools/call", params: { name: "silo_probe" } },
      deps({
        tools: [tool({ gate: "ask", run })],
        requestGate: async () => "denied",
      }),
    );
    expect(run).not.toHaveBeenCalled();
    expect(toolText(frame).isError).toBe(true);
  });

  it("does not run a gated tool nobody could be asked about", async () => {
    const run = vi.fn(() => "probed");
    const frame = await handleMcpFrame(
      { id: 9, method: "tools/call", params: { name: "silo_probe" } },
      deps({
        tools: [tool({ gate: "ask", run })],
        requestGate: async () => undefined,
      }),
    );
    expect(run).not.toHaveBeenCalled();
    expect(toolText(frame).isError).toBe(true);
  });

  // A throwing gate must become a denial, not an allow and not a transport
  // error — the agent would retry the latter.
  it("denies when the gate itself throws", async () => {
    const run = vi.fn(() => "probed");
    const log = vi.fn();
    const frame = await handleMcpFrame(
      { id: 10, method: "tools/call", params: { name: "silo_probe" } },
      deps({
        tools: [tool({ gate: "ask", run })],
        requestGate: async () => {
          throw new Error("no session");
        },
        log,
      }),
    );
    expect(run).not.toHaveBeenCalled();
    expect(frame).not.toHaveProperty("error");
    expect(toolText(frame).isError).toBe(true);
    expect(log).toHaveBeenCalled();
  });

  it("reports a throwing tool as a result carrying its message", async () => {
    const frame = await handleMcpFrame(
      { id: 11, method: "tools/call", params: { name: "silo_probe" } },
      deps({
        tools: [
          tool({
            run: () => {
              throw new Error("disk is full");
            },
          }),
        ],
      }),
    );
    expect(frame).not.toHaveProperty("error");
    const { text, isError } = toolText(frame);
    expect(isError).toBe(true);
    expect(text).toContain("disk is full");
  });

  it("survives a tool that rejects rather than throwing", async () => {
    const frame = await handleMcpFrame(
      { id: 12, method: "tools/call", params: { name: "silo_probe" } },
      deps({
        tools: [tool({ run: async () => Promise.reject(new Error("nope")) })],
      }),
    );
    expect(toolText(frame).isError).toBe(true);
  });

  it("awaits an async tool's text", async () => {
    const frame = await handleMcpFrame(
      { id: 13, method: "tools/call", params: { name: "silo_probe" } },
      deps({ tools: [tool({ run: async () => "later" })] }),
    );
    expect(toolText(frame)).toEqual({ text: "later", isError: false });
  });

  it("reports a nameless call as an unknown tool rather than throwing", async () => {
    const frame = await handleMcpFrame(
      { id: 14, method: "tools/call", params: {} },
      deps({ tools: [tool()] }),
    );
    expect(toolText(frame).isError).toBe(true);
  });
});

describe("the answer always correlates", () => {
  // Rust is blocking an HTTP request on this reply, and an agent left waiting
  // retries the call. So every path answers, and answers with the same id.
  it.each([
    ["initialize", { id: 20, method: "initialize" }],
    ["tools/list", { id: 21, method: "tools/list" }],
    ["an unknown method", { id: 22, method: "nope" }],
    [
      "an unknown tool",
      { id: 23, method: "tools/call", params: { name: "nope" } },
    ],
    [
      "a denied tool",
      { id: 24, method: "tools/call", params: { name: "silo_probe" } },
    ],
  ])("answers %s with the id it was asked on", async (_case, request) => {
    const frame = await handleMcpFrame(
      request,
      deps({
        tools: [tool({ gate: "ask" })],
        requestGate: async () => "denied",
      }),
    );
    expect(frame.id).toBe(request.id);
    expect(frame.jsonrpc).toBe("2.0");
  });

  it("answers a frame that carried no id with a null id", async () => {
    // Rust acknowledges notifications 202 without a body, so this is only
    // reached if that ever changes — and a missing id must not become
    // `undefined`, which would serialise the key away.
    const frame = await handleMcpFrame({ method: "tools/list" }, deps());
    expect(frame.id).toBeNull();
  });
});
