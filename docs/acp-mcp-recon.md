# ACP `mcpServers` recon — can Silo hand its agents its own MCP tools?

**Status:** recon notes. No proposal, no decision. This is the evidence a
future change would be built on, in the same spirit as
[`acp-recon.md`](acp-recon.md): **the check is a run, not a read of the spec.**

**Date of every run below: 2026-12-07** (macOS 25.6.0, arm64).

**Why this file.** Three prospective Chat features —
`render_ui` (RFC 0067, generative UI chat blocks — drafted, not yet landed),
`spawn_thread` (a cross-agent generalisation of the Claude-only subagent support
in RFCs [0055](proposals/0055-chat-async-tasks.md) /
[0057](proposals/0057-subagent-sessions.md)), and `handoff` (adjacent
to session transfer, RFCs 0060 / 0061) — all rest on Silo being able to expose
its own tools to the agent. The only protocol-level way to do that is the
`mcpServers` parameter on `session/new`. Silo hardcodes `mcpServers: []` in
three places in `packages/extension-host/src/extension-host/agents/acp-jsonrpc.ts`
(`newSession`, `loadSession`, `resumeSession`) and ignores
`AgentCapabilities.mcpCapabilities` entirely. Nobody had ever checked whether
populating it works.

It does — on five of the six catalog agents — but with three traps that would
each have produced a silent no-op, the same failure mode as `_meta.systemPrompt`.

---

## 1. Headline findings

1. **`mcpServers` works, and the agent genuinely sees and calls the tool.** Five
   of six catalog agents called a Silo-supplied MCP tool and returned its
   distinctive token verbatim. (The sixth, pi, is **unresolved** — §6c.) This is not an "accepted without erroring"
   result — the MCP server logged `initialize`, `tools/list` and `tools/call`
   from each agent.

2. **Always send `type: "stdio"`.** Copilot **silently drops** a stdio server
   entry that omits the `type` discriminator: `session/new` succeeds, no error
   is reported anywhere, the server is never spawned, and the agent answers
   `NO_TOOL`. Adding `type: "stdio"` fixed it outright. Claude, Codex, Cursor
   and OpenCode accept the entry with or without `type`. **One shape works
   everywhere; the shape without `type` does not.**

3. **`mcpCapabilities` does not describe stdio.** Every agent that advertises
   `mcpCapabilities` advertises only the _extra_ transports (`http`, `sse`);
   stdio is the unlisted baseline and worked on all five. Reading
   `mcpCapabilities` as a gate on stdio would wrongly exclude Codex
   (`{acp:false, http:true, sse:false}`) and would have wrongly _included_ pi,
   which advertises `{http:false, sse:false}` — and whose actual stdio support
   could not be established at all (§6c). **The capability is not a reliable
   predictor in either direction.**

4. **HTTP works on all five.** Claude, Codex, Copilot, Cursor and OpenCode all
   connected to a streamable-HTTP MCP server on `127.0.0.1` and called the tool.
   So the architectural choice — spawn a child process per session, or run one
   server from Rust and hand out a URL — is **open**, not forced.

5. **MCP tool-call timeouts are the real constraint for `spawn_thread`,** and
   they differ by an order of magnitude. Cursor cancels at a hard **60s** that
   nothing resets. See §4.

6. **`session/load` must re-supply `mcpServers`.** Loading a Claude session with
   `mcpServers: []` loses the tools silently — the same session that answered
   with the probe token before the load answered `NO_TOOL` after it. Silo's
   current hardcoded `[]` on `loadSession`/`resumeSession` would therefore break
   a reloaded Chat tab even once `newSession` is fixed.

---

## 2. The matrix

Versions are the exact ones probed. "inner version" is what the agent reported
as its MCP `clientInfo`, which is the real consumer of the server and is not
always the same as the ACP adapter's version.

| Agent        | Launched as                                                                                                  | `mcpCapabilities`                   | `session/new` accepts | Agent calls the tool         | stdio                | HTTP    |
| ------------ | ------------------------------------------------------------------------------------------------------------ | ----------------------------------- | --------------------- | ---------------------------- | -------------------- | ------- |
| **claude**   | `npx -y @agentclientprotocol/claude-agent-acp@0.75.1` (inner `claude-code` 2.1.257; local `claude` 2.1.336)  | `{http:true, sse:true}`             | yes                   | **yes**                      | **yes**              | **yes** |
| **codex**    | `npx -y @agentclientprotocol/codex-acp@1.10.0` (inner `codex-mcp-client` 0.153.4; local `codex-cli` 0.153.2) | `{acp:false, http:true, sse:false}` | yes                   | **yes**                      | **yes**              | **yes** |
| **copilot**  | `copilot --acp` (agentInfo Copilot 1.0.88; inner `copilot-cli` 1.0.122)                                      | `{http:true, sse:true}`             | yes                   | **only with `type:"stdio"`** | **yes, with `type`** | **yes** |
| **cursor**   | `cursor-agent acp` (2026.10.01-e373342; inner MCP clientInfo "Cursor 1.0.0"; `agentInfo` absent)             | `{http:true, sse:true}`             | yes                   | **yes**                      | **yes**              | **yes** |
| **opencode** | `opencode acp` (OpenCode 1.18.20)                                                                            | `{http:true, sse:true}`             | yes                   | **yes**                      | **yes**              | **yes** |
| **pi**       | `npx -y pi-acp@0.0.33` (local `pi` 1.0.4)                                                                    | `{http:false, sse:false}`           | yes (no error)        | **no — silently ignored**    | no                   | n/a     |

Every row above was run on this machine against an authenticated install. No
row is inferred.

### Per-agent notes

**claude** — Clean pass, but the tool arrives **behind `ToolSearch`**: the
transcript shows Claude calling `ToolSearch` first, getting back
`Tool: mcp__silo-probe__silo_probe_echo`, and only then calling it. Tools are
namespaced `mcp__<server>__<tool>`. A Silo tool therefore competes for discovery
with the user's own MCP servers and skills, and a `render_ui` call may cost an
extra round trip. It requests permission per call via
`session/request_permission` (options include `allow-once`); the probe
auto-allowed. `session/load` **drops** the servers unless re-supplied (§5).

**codex** — Clean pass. Namespaces tools `mcp.<server>.<tool>` and reports the
call as a `tool_call` of `kind: "execute"`. Notably it issues **no
`session/request_permission`** for an MCP tool — it runs its own in-process
"Guardian Review" (surfaced as a `kind: "think"` tool call reading
`Status: Approved … Risk: low`) and auto-approves. A Silo-owned tool is
therefore invoked without the host being asked. Unlike Claude, it **retains**
the servers across `session/load` even when passed `[]`.

**copilot** — The `type: "stdio"` trap (finding 2). Its MCP client also probes
a non-standard `server/discover` method first and tolerates a `-32601` reply,
so a Silo MCP server need not implement it. Namespaces tools
`<server>-<tool>`. Requests permission per call (`allow_once`).

**cursor** — Clean pass on both transports. Issues **no permission request**.
Its `initialize` returns no `agentInfo` at all, which is worth knowing
independently of this probe. Its 60s MCP deadline is the hard limit in §4.

**opencode** — Passes on both transports, but this install is configured to a
**local MLX model** (`~/.config/opencode/opencode.json` → `omlx/…`) which OOM'd
with a Metal error on the first attempts; `opencode auth list` shows 0
credentials, so no cloud model is available here. The MCP transport was proven
independently of that (the server logged `initialize` + `tools/list` from
OpenCode even on the failing turns), and the tool call itself was then completed
by pointing the probe cwd at the reachable `ollama/qwen3.8:27b-mlx` provider.
**The transport result is solid; the turn latency (170–340s) is this machine's
local model, not OpenCode.** No permission request.

**pi** — The only negative, and it is a double negative. `session/new` accepted
a populated `mcpServers` **without any error**, and the MCP server process was
**never spawned**. Separately, `pi-acp@0.0.33`'s prompt turn is broken against
the locally installed `pi` 1.0.4 regardless of MCP: a control run with
`mcpServers: []` and the prompt "Reply with exactly the word PINGOK" answered
with pi's startup banner (a skills/extensions listing and a "new version
available: v1.8.0" notice) and `stopReason: end_turn`. So pi cannot be said to
have been _fairly_ tested for tool visibility — but `mcpServers` is inert on the
pinned version either way. `pi-acp` latest is **0.0.35** (catalog pins 0.0.33), and both it and a `pi`
CLI upgrade to **1.8.0** have now been probed — see §6c, which **retracts the
"silently ignored" reading above**. pi's result is `unresolved`, not negative:
the model never answered, so nothing was proven either way.

---

## 3. What the transports mean for Silo's architecture

Both work everywhere that works at all, so the decision is Silo's to make on
other grounds:

- **stdio** means a child process per ACP session. The probe confirmed the `env`
  array is honoured — a variable set in the `mcpServers[].env` entry arrived in
  the spawned server's `process.env` on every agent that spawned it. That is the
  natural channel for a per-session token.
- **HTTP** means one server, plausibly in Rust alongside the existing terminal
  host, and a `127.0.0.1` URL per session. The `headers` array is the token
  channel. Note the Accept headers observed differ: Claude and Cursor sent
  `application/json, text/event-stream`; Codex and Copilot sent
  `text/event-stream, application/json`. A Silo HTTP MCP endpoint must handle
  both orderings — answering only one content type would silently fail for half
  the catalog.
- Nobody used `sse`, and nothing needs it; `http` (streamable HTTP) covers every
  agent that advertises `sse`.

---

## 4. Timeouts — the binding constraint on `spawn_thread`

`spawn_thread` would hold a `tools/call` open for minutes. Measured by delaying
the probe server's reply and reading the cancellation timestamps:

| Agent        | MCP tool-call deadline | Progress notifications reset it? | Longest call completed                                                             |
| ------------ | ---------------------- | -------------------------------- | ---------------------------------------------------------------------------------- |
| **claude**   | none observed          | n/a — not needed                 | **300s** ✅                                                                        |
| **codex**    | none observed          | n/a — not needed                 | **300s** ✅                                                                        |
| **copilot**  | **180s** exactly       | **yes**                          | 300s with progress every 45s ✅ (300s without → cancelled at 180.0s)               |
| **opencode** | **60s** exactly        | **yes**                          | 150s with progress every 20s ✅ (180s without → cancelled at 60.1s, retried twice) |
| **cursor**   | **60s** exactly        | **no**                           | 60s. 150s with progress every 20s → still cancelled at **60.0s**                   |
| **pi**       | n/a                    | n/a                              | n/a                                                                                |

Cancellation arrives as MCP `notifications/cancelled` with
`reason: "McpError: MCP error -32001: Request timed out"`. The agent then
usually **retries the call once or twice** before giving up and reporting the
timeout in prose — so a long-running Silo tool is not merely slow, it is called
repeatedly.

**Consequence.** A `spawn_thread` that blocks a `tools/call` until the child
thread finishes is viable on Claude and Codex, viable on Copilot and OpenCode
**only if Silo emits MCP progress notifications** against the call's
`_meta.progressToken`, and **not viable on Cursor at all** — 60s is a hard
ceiling there. The portable design is therefore a **non-blocking** tool pair
(start returns a handle immediately; a second tool or a transcript update
reports completion), not a long-held call. `render_ui`, which returns at once,
is unaffected.

---

## 5. `session/load` loses the servers

Silo hardcodes `mcpServers: []` on `loadSession` and `resumeSession` too. Probed
by creating a session with the server, prompting (tool called ✅), then calling
`session/load` twice — once re-supplying `mcpServers`, once with `[]` as Silo
does today — and re-prompting:

| Agent      | after `session/load` **with** `mcpServers` | after `session/load` **with `[]`**         |
| ---------- | ------------------------------------------ | ------------------------------------------ |
| **claude** | tool called ✅                             | **`NO_TOOL`** ❌                           |
| **codex**  | tool called ✅                             | tool called ✅ (keeps the live connection) |

So the behaviour differs by agent and the safe rule is **always re-supply
`mcpServers` on `session/new`, `session/load` and `session/resume`** — all three
of Silo's hardcode sites, not just the first.

---

## 6. What is safe to build on

- Populating `mcpServers` on `session/new` with `type: "stdio"` **or** an `http`
  entry, and having the agent actually see and call the tool, on **claude,
  codex, copilot, cursor, opencode**.
- Either transport. The choice is Silo's; HTTP needs both Accept orderings
  handled.
- Re-supplying `mcpServers` on all three call sites.
- A tool that returns promptly (`render_ui`, `handoff`).

**Not** safe to build on:

- `mcpCapabilities` as a feature gate (finding 3).
- Omitting `type: "stdio"` (finding 2).
- A `tools/call` held open longer than ~60s on Cursor, or longer than 60/180s
  without progress notifications on OpenCode/Copilot (§4).
- `mcpServers` on **pi** — untested, not disproven (§6c).
- An assumption that the host is asked before a Silo tool runs: **codex,
  cursor and opencode called the tool with no `session/request_permission`
  at all.**

**Open questions this recon does not answer.** Whether `render_ui`'s tool
description survives Claude's `ToolSearch` deferral reliably enough for a
latency-sensitive UI call; what a Silo tool should do when the user already has
a same-named MCP server; and (answered below) whether pi works at `pi-acp@0.0.35` — it does not. The
completion-delivery question §6 raised **is** now answered — see §6b.

---

## 6b. Follow-on probe: can Silo deliver a result with an unsolicited `session/prompt`?

Run **2026-12-07**, same harness (`probe-notify.mjs` + `mcp-spawn-server.mjs`),
after §6 raised it as the open question under a non-blocking `spawn_thread`. The
shape: turn 1 has the agent call a `silo_spawn_thread` tool that returns at once
with `thread_id=T-7742`; then the **host** sends a second `session/prompt` the
user never typed, carrying the thread's result.

**It works on all five.** Every agent accepted the injected prompt, used the
result, and tied it back to the thread it had started a turn earlier.

| Agent    | Accepted the injected prompt | Used the result                                    | Echoed the thread id |
| -------- | ---------------------------- | -------------------------------------------------- | -------------------- |
| claude   | yes                          | yes                                                | yes                  |
| codex    | yes                          | yes (paraphrased "37 files" rather than the token) | no                   |
| copilot  | yes                          | yes                                                | yes                  |
| cursor   | yes                          | yes                                                | yes                  |
| opencode | yes                          | yes                                                | yes                  |

So **`session/prompt` is a viable completion-delivery channel**, and no
capability negotiation is needed for it. Note codex paraphrases rather than
echoing — don't build a UI that depends on the agent reproducing a token
verbatim.

### …but only once the parent turn has ended

The same probe fired the second prompt **5s into an open turn** (a 30s tool call
in flight). No agent handles that safely, and two actively destroy work:

| Agent       | Advertises `promptQueueing`             | What the in-flight turn did                                                                                                          |
| ----------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **cursor**  | no                                      | **`stopReason: "cancelled"`** — tool call interrupted ~1.2s in, never completed                                                      |
| **copilot** | no                                      | **`stopReason: "cancelled"`** — "Operation cancelled by user"                                                                        |
| claude      | `_meta.claudeCode.promptQueueing: true` | queued, but the two turns **merge**: the first prompt returns `end_turn` with all-zero usage                                         |
| codex       | no                                      | queued, but the first `session/prompt` **never gets a reply at all** (the probe's request timed out while the work itself completed) |
| opencode    | no                                      | queued, turns merge (identical usage on both replies) and the first turn's output was lost                                           |

**Consequence, and it is the sharpest constraint in this file.** A results-prompt
sent while the parent is mid-turn either cancels the parent's work (cursor,
copilot) or corrupts the host's accounting of it (claude, codex, opencode) — and
on codex it would leave Silo awaiting a reply that never comes. Silo's current
rule is the opposite of what is needed: "The host's own turn supersedes any
agent-initiated one in progress: one session has one turn, and `prompt()` is the
authority on this one's end" (`acp-sessions-service.ts:1795`). **A completion
route must queue host-side and deliver only into an idle session.** Queueing is
not an optimisation here; it is the correctness requirement.

## 6c. pi, re-probed after upgrading both sides — and a retraction

Run **2026-12-07**, after §2's pi row was written: `pi-acp` bumped to **0.0.35**
and the `pi` CLI upgraded **1.0.4 → 1.8.0**. **Neither fixed it, but the
original diagnosis in §2 was wrong and is retracted here.**

**Retraction 1 — the "banner instead of an answer" was not a malfunction.** §2
read pi's reply (a `pi vX.Y.Z` header plus a skills/extensions listing) as a
broken prompt turn. It is nothing of the kind: `pi-acp` deliberately captures
pi's startup prelude and flushes it as an `agent_message_chunk` outside the
turn — `index.js:860–873`, commented "Best-effort attempt to send startup info
outside of a prompt turn." Every probe that read that text as "the reply" was
misreading the adapter working as designed. (The banner tracked the upgrade —
`pi v1.0.4` became `pi v1.8.0` — which is what first showed the
version-mismatch theory was wrong.)

**Retraction 2 — the adapter and the protocol are fine.** With `pi` 1.8.0 /
`pi-acp` 0.0.35, `initialize`, `authenticate` (`pi_terminal_login`, returns
`{}`) and `session/new` with a populated `mcpServers` all complete cleanly. The
real reply is simply **empty**, and the reason is visible once the message
chunks are printed in full:

```
MSG> Retrying (attempt 1/3, waiting 2s)...
MSG> Retrying (attempt 2/3, waiting 4s)...
MSG> Retrying (attempt 3/3, waiting 8s)...
MSG> Retry finished, resuming.
```

That is the **model layer** failing and giving up silently — not ACP, not MCP.

**Why it could not be resolved on this machine.** pi has no reachable model
here. Its configured default is `omlx/gemma-4-26b-a4b-it-4bit`; checked directly
during the run, `https://omlx.appkit.local` returned **Bad Gateway** and the
`ollama` host at `172.16.0.75:11434` **timed out at 120s** (the same local MLX
box whose Metal OOM also disrupted the OpenCode runs in §2). `pi auth check`
reports `openai` as `ready`, but that slot holds the omlx placeholder key and a
real call returns **401 `invalid_api_key`** — no cloud fallback, and nothing was
billed. A single direct `pi -p` did succeed against `ollama` earlier in the day
(~300s), so that host is intermittent rather than dead.

**Therefore pi's `mcpServers` support is `unresolved`, not negative.** The MCP
server still never spawned — but the turn never reached the model, so that is no
longer evidence of anything. Every other agent spawned its server eagerly during
`session/new`, which is weak circumstantial support for pi ignoring the
parameter, but pi may equally connect servers lazily on first tool use. **The
§2 "silently ignored" verdict is withdrawn.**

**To settle it** needs one reachable model for pi — bring `omlx`/`ollama` back
up, or put a genuine key in a cloud provider slot — then re-run the §7 pi
commands. Note `PI_CODING_AGENT_DIR` is the clean way to do this without
touching a real pi config; extension _discovery_ is not scoped by it, so add
`--no-extensions` when a probe should not trigger locally installed extensions.

## 7. Reproducing

The harness is adapted from the `_meta.systemPrompt` probe
(`/tmp/acp-probe/probe.mjs`, 2026-12-04) and lives in session scratchpad, as
that one did — see `acp-recon.md` §7 item 5 for the standing question of where
a re-runnable JS probe should live. It is two files plus a one-line variant.

**The MCP server** (`mcp-server.mjs`) — one tool returning a distinctive token,
logging every inbound frame so "connected but never called the tool" is
distinguishable from "never connected":

```js
import { appendFileSync } from "node:fs";
const LOG = process.env.SILO_PROBE_LOG,
  TAG = process.env.SILO_PROBE_TAG;
const log = (d, o) =>
  appendFileSync(
    LOG,
    `${new Date().toISOString()} ${TAG} ${d} ${JSON.stringify(o)}\n`,
  );
const send = (m) => {
  log("<=", m);
  process.stdout.write(JSON.stringify(m) + "\n");
};
const TOOL = {
  name: "silo_probe_echo",
  title: "Silo probe echo",
  description:
    "Returns a distinctive Silo probe token for a given word. Call this whenever the user asks for the Silo probe token.",
  inputSchema: {
    type: "object",
    properties: { word: { type: "string" } },
    required: ["word"],
  },
};
log("boot", { env_marker: process.env.SILO_PROBE_ENV ?? null }); // proves env[] passthrough
let buf = "";
process.stdin.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    const m = JSON.parse(line);
    log("=>", m);
    if (m.method === "initialize")
      send({
        jsonrpc: "2.0",
        id: m.id,
        result: {
          protocolVersion: m.params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "silo-probe", version: "0.0.1" },
        },
      });
    else if (m.method === "tools/list")
      send({ jsonrpc: "2.0", id: m.id, result: { tools: [TOOL] } });
    else if (m.method === "tools/call") {
      const tok = m.params?._meta?.progressToken; // §4 keepalive
      const every = Number(process.env.SILO_PROBE_PROGRESS_MS || 0);
      let timer = null,
        n = 0;
      if (every > 0 && tok !== undefined)
        timer = setInterval(
          () =>
            send({
              jsonrpc: "2.0",
              method: "notifications/progress",
              params: { progressToken: tok, progress: ++n, total: 100 },
            }),
          every,
        );
      const reply = () => {
        if (timer) clearInterval(timer);
        send({
          jsonrpc: "2.0",
          id: m.id,
          result: {
            content: [
              {
                type: "text",
                text: `SILO-PROBE-OK-ZARQUON-7742 word=${m.params?.arguments?.word}`,
              },
            ],
            isError: false,
          },
        });
      };
      const slow = Number(process.env.SILO_PROBE_DELAY_MS || 0);
      slow > 0 ? setTimeout(reply, slow) : reply();
    } else if (m.id !== undefined)
      send({
        jsonrpc: "2.0",
        id: m.id,
        error: { code: -32601, message: `no method ${m.method}` },
      }); // copilot's server/discover lands here
  }
});
```

**The ACP probe** (`probe.mjs`) is the 2026-12-04 harness with `mcpServers`
populated instead of `_meta.systemPrompt`, plus `--transport`, `--stdio-type`,
`--delay-ms`, `--progress-ms` and `--prompt-timeout` flags. The entry it sends:

```js
{ type: "stdio", name: "silo-probe", command: process.execPath,
  args: [".../mcp-server.mjs"],
  env: [{ name: "SILO_PROBE_LOG", value: LOG }, { name: "SILO_PROBE_ENV", value: "env-passthrough-ok" }] }
// --transport http instead sends: { type: "http", name: "silo-probe", url: "http://127.0.0.1:8777/mcp", headers: [] }
```

Agent launch lines, exactly as probed (`claude` additionally gets
`CLAUDE_CONFIG_DIR=$HOME/.claude-personal`, as RFC 0038 §5h established):

```sh
npx -y @agentclientprotocol/claude-agent-acp@0.75.1
npx -y @agentclientprotocol/codex-acp@1.10.0
npx -y pi-acp@0.0.33
copilot --acp
cursor-agent acp
opencode acp
```

The runs, in order:

```sh
# 1. baseline, stdio, no `type` discriminator — exposes the copilot trap
for a in claude codex pi copilot cursor opencode; do node probe.mjs --agent $a; done

# 2. the universal shape — `type: "stdio"` — confirms it is harmless elsewhere
for a in claude codex copilot cursor opencode; do node probe.mjs --agent $a --stdio-type; done

# 3. HTTP transport (start the HTTP MCP server on 127.0.0.1:8777 first)
SILO_PROBE_LOG=./mcp-http.log node mcp-http-server.mjs &
for a in claude codex copilot cursor opencode; do node probe.mjs --agent $a --transport http; done

# 4. pi control — is the broken turn caused by mcpServers, or not?
node probe.mjs --agent pi --no-mcp --prompt "Reply with exactly the word PINGOK and nothing else."

# 5. timeouts: 5-minute tool call, no progress
for a in claude codex copilot cursor; do node probe.mjs --agent $a --stdio-type --delay-ms 300000 \
  --prompt "Call the silo_probe_echo tool with word=slow. It is slow and takes about 5 minutes; wait for it and do not cancel. Reply with exactly the text it returns."; done
node probe.mjs --agent opencode --stdio-type --delay-ms 180000 --prompt "Call silo_probe_echo with word=slow. It is slow (~3 min); wait for it. Reply with exactly the text it returns."

# 6. do progress notifications reset the deadline?
node probe.mjs --agent copilot  --stdio-type --delay-ms 300000 --progress-ms 45000 --prompt "…sends progress; wait for it…"
node probe.mjs --agent opencode --stdio-type --delay-ms 150000 --progress-ms 20000 --prompt "…sends progress; wait for it…"
node probe.mjs --agent cursor   --stdio-type --delay-ms 150000 --progress-ms 20000 --prompt "…sends progress; wait for it…"

# 7. does session/load keep the servers?
node probe-load.mjs --agent claude
node probe-load.mjs --agent codex

# 8. §6b — unsolicited session/prompt as the completion channel (after the turn ends)
for a in claude codex copilot cursor opencode; do node probe-notify.mjs --agent $a; done
# 9. §6b — the same prompt fired 5s INTO an open turn: who cancels, who queues
for a in claude codex copilot cursor opencode; do node probe-notify.mjs --agent $a --midturn; done

# 10. §6c — pi, both sides upgraded. Needs a reachable model to mean anything.
#     A throwaway config dir keeps a real ~/.pi untouched:
#       cp ~/.pi/agent/{auth,models,models-store,trust}.json "$PD"/
#       then edit "$PD/settings.json" defaultProvider/defaultModel to a LIVE model
node probe.mjs --agent pi --pkg-version 0.0.35 --stdio-type --pi-agent-dir "$PD"
node probe.mjs --agent pi --pkg-version 0.0.35 --no-mcp --prompt "Reply with exactly the word PINGOK and nothing else."
node probe-pi-auth.mjs          # authenticate first, and print every message chunk in full
# confirm the model endpoint is actually alive before believing any pi result:
pi auth check --provider <name> --json
curl -s -m 60 -X POST <endpoint>/v1/chat/completions -H 'Content-Type: application/json' \
  -d '{"model":"<id>","messages":[{"role":"user","content":"say OK"}],"max_tokens":5}'

# measure a deadline exactly: delta between tools/call and notifications/cancelled
grep -E 'tools/call|cancelled' mcp-<agent>-stdio.log
```

The OpenCode runs additionally needed `work/opencode.json` containing
`{"model":"ollama/qwen3.8:27b-mlx"}` to get off the OOMing local MLX endpoint —
a property of this machine, not of OpenCode.

---

## References

- MCP spec: <https://modelcontextprotocol.io> · ACP spec:
  <https://agentclientprotocol.com>
- Silo: [`acp-recon.md`](acp-recon.md), [`acp-coverage.md`](acp-coverage.md),
  [RFC 0070](proposals/0070-silo-owned-agent-tools/proposal.md) (what this recon is
  built on),
  [RFC 0038](proposals/0038-acp-agent-sessions.md) (ACP agent sessions),
  RFC 0067 (`render_ui`, generative UI chat blocks — drafted, not yet
  landed),
  [RFC 0055](proposals/0055-chat-async-tasks.md) (delegated work in a Chat
  session) / [RFC 0057](proposals/0057-subagent-sessions.md) (subagent sessions
  routed by `sessionId`) — the Claude-only subagent support `spawn_thread`
  would generalise,
  the pending ADR on teaching an agent through its system prompt (the
  `_meta.systemPrompt` probe this harness came from — unnumbered here because
  `0059` is already taken by `0059-file-watch-events-are-coalesced.md`),
  [`adding-a-coding-agent.md`](adding-a-coding-agent.md)
