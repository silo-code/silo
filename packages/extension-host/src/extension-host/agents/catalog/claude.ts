import { detectClaudeCode } from "../agent-osc-detectors";
import type { AgentDefinition, HookAgentDeps } from "../agent-catalog";

/**
 * Claude Code's catalog entry. Plain data — no runtime quirks (ADR 0042
 * decision 2 would keep this inline in `agent-catalog.ts` on quirk grounds
 * alone), but split into its own module in phase 7 alongside every other
 * thin entry purely so `agent-catalog.ts` stays navigable as the catalog
 * grows. Takes `deps` rather than importing `SILO_HOOK_MARKER`/
 * `buildHookCommand` directly, the same shape `catalog/pi.ts` established, so
 * `agent-catalog.ts` stays the SSOT for those constants with no runtime
 * import cycle back into it.
 */
export function buildClaudeAgentDefinition(
  deps: HookAgentDeps,
): AgentDefinition {
  const { marker, buildHookCommand } = deps;
  return {
    id: "claude",
    displayName: "Claude Code",
    leaderNames: ["claude"],
    // RFC 0033 recon (2026-08-31, macOS): CLAUDE_CONFIG_DIR moves both config
    // and credentials — empirically created `.claude.json` + `backups/` under
    // the override and `claude mcp list` read it there. The hook `configPath`
    // (`.claude/settings.json`) also sits inside it, which is what makes the
    // deferred (agentId, configDir) hook keying (phase 6) work cleanly.
    configDirEnvVar: "CLAUDE_CONFIG_DIR",
    // RFC 0033 phase-3 recon (2026-09-02, macOS, claude 2.1.252): `claude
    // "<prompt>"` answered the prompt and left the TUI up. `-p/--print` is
    // the non-interactive mode and is deliberately NOT what this field means.
    promptDelivery: { kind: "argv" },
    // RFC 0038 §5h — `claude` does not speak ACP; `claude-agent-acp` (npx)
    // wraps it, reusing the existing Claude Code login (verified: an empty
    // CLAUDE_CONFIG_DIR still let `session/new` succeed). Session 3.6 recon
    // (2026-09-08) resolved the vendor prefix and pinned the version: `npx -y
    // @agentclientprotocol/claude-agent-acp@0.75.1` completed `initialize` and
    // `session/new`, and honoured CLAUDE_CONFIG_DIR=~/.claude-personal.
    //
    // Bumped 0.75.1 → 0.120.1 (2026-12-29) to escape a **retired model**. The
    // adapter vendors its own Claude Code binary, and 0.75.1's was 2.1.257
    // (built 2026-09-01), whose hand-maintained model catalog still lists
    // `claude-3-5-sonnet` as a live first-party model. Once Anthropic retired
    // that model server-side, any resolution path landing on it answered 404
    // ("There's an issue with the selected model (claude-3-5-sonnet-20241022)")
    // and killed the turn. It is not a model Silo or the user ever selects —
    // neither adapter offers it in `configOptions` — so the only lever is the
    // vendored binary. 2.1.355 (0.120.1) has dropped the entry entirely;
    // 2.1.300 (0.93.0) still carries it, which is why this goes to latest
    // rather than to the last adapter on the ACP v1 wire shape.
    //
    // Re-probed live against 0.120.1 (2026-12-29), the bump-is-a-probe rule
    // below: `initialize` → protocolVersion 1, `session/new` → the same five
    // `configOptions` (`model`/`effort`/`ultracode`/`mode`/`agent`) carrying
    // `id`, and `session/set_config_option` accepted for both mode and model.
    // That negotiation is conditional on Silo offering **1**, not 2 — see the
    // `protocolVersion` comment in `acp-jsonrpc.ts`.
    acpLaunch: {
      kind: "adapter",
      package: "@agentclientprotocol/claude-agent-acp",
      version: "0.120.1",
      mcpServers: "verified",
      env: {
        // Claude Code turns its `Artifact` tool off whenever something else
        // hosts it — the Agent SDK, `-p`, an MCP server — and the ACP adapter
        // is one of those hosts, so a Chat session gets no artifacts while the
        // same account gets them at the `claude` prompt. Its own
        // `enableArtifact` setting does not reach that gate; this variable is
        // the only thing that clears it. Verified 2026-12-03 against
        // claude-code 2.1.3x by listing the spawned agent's tools with and
        // without it: `Artifact` appears only with it set.
        //
        // Undocumented, so treat it as a pin to re-run rather than a fact:
        // the day it stops working, artifacts go quietly missing again rather
        // than failing loudly. Everything else artifacts need is the user's —
        // a paid plan, a `/login` claude.ai session rather than an API key,
        // and the Anthropic API as the provider — so setting this is
        // necessary, not sufficient.
        CLAUDE_CODE_ARTIFACT: "1",
        // Publishing otherwise opens the system browser from under the app.
        // The URL still arrives in the transcript, which is where a Silo user
        // is looking.
        CLAUDE_CODE_ARTIFACT_AUTO_OPEN: "0",
      },
      // Probed live against this pinned version (2026-12-04): a `session/new`
      // carrying `_meta.systemPrompt.append` with an instruction produced the
      // instructed answer on the next `session/prompt`. The adapter forwards
      // an object's preset options while locking the preset to `claude_code`
      // (`acp-agent.js`), so `append` composes with Claude Code's own prompt
      // rather than replacing it.
      systemPromptAppend: true,
    },
    activityDetectors: [detectClaudeCode],
    resume: {
      kind: "hook",
      installStrategy: "claude-settings",
      configPath: ".claude/settings.json",
      hookEvent: "SessionStart",
      marker,
      buildCommand: () => buildHookCommand("claude"),
      buildResumeCommand: (sessionId) => `claude --resume ${sessionId}`,
    },
    docsUrl: "https://getsilo.dev/guide/agent-sessions#claude-code",
    contract:
      "Exact resume depends on Claude Code's SessionStart hook: (1) hooks are " +
      "configured in ~/.claude/settings.json under hooks.SessionStart[].hooks[] " +
      "as { type: 'command', command }; (2) the hook receives a JSON stdin " +
      "payload carrying a session id (field `session_id`, or `sessionId`) and " +
      "`cwd`; (3) the hook walks parents from its PPID to find the agent " +
      "process and records that process's pgid (used to correlate against the " +
      "terminal's foreground pgid — raw PPID alone misses Cursor workers that " +
      "setpgrp). Activity detection " +
      "depends on Claude prefixing its OSC 0 title with an animated spinner " +
      "glyph while working and a '✳' marker when awaiting input. CONFIRMED " +
      "against claude-code 2.1.228 (2026-08-11): the spinner glyphs are now the " +
      "half-filled circles ◐/◑ (U+25D0–U+25D3 accepted) — they were braille " +
      "(U+2800–28FF) in earlier builds, and Silo accepts BOTH ranges so old " +
      "installs (and Codex/Grok, which still use braille) keep working. The " +
      "title itself is '<glyph> <conversation title>'; the '✳' idle marker is " +
      "unchanged. A future glyph change here silently breaks 'working' only — " +
      "idle detection would keep working, so the symptom is an agent terminal " +
      "that never lights up as busy. RFC 0033 phase-3 recon (2026-09-02, " +
      "claude 2.1.252): `claude [options] [command] [prompt]` takes an " +
      "opening prompt POSITIONALLY and stays interactive — run in a real PTY, " +
      "it answered the prompt and was still at its input box afterwards, so " +
      "`promptDelivery` is { kind: 'argv' }. `-p/--print` also takes prompt " +
      "text but prints and exits, which is a NO for this field. RFC 0038 " +
      "Session 3.6 ACP recon (2026-09-08, macOS, claude-code 2.1.252): `npx " +
      "-y @agentclientprotocol/claude-agent-acp@0.75.1` over piped stdio " +
      "answered `initialize` (agentInfo name " +
      "'@agentclientprotocol/claude-agent-acp', protocolVersion 1) and then " +
      "`session/new`, and honoured CLAUDE_CONFIG_DIR — which is what makes a " +
      "second-account Chat profile authorable. The pinned version in " +
      "`acpLaunch` is the version that probe ran against; bumping it is " +
      "another probe, not a guess. Artifacts recon (2026-12-03, claude-code " +
      "2.1.291): Claude Code withholds its `Artifact` tool from every hosted " +
      "surface — the Agent SDK, `-p`, MCP-server contexts — and an ACP " +
      "adapter is one, so Chat saw no artifacts while the same account had " +
      "them at the `claude` prompt. The documented `enableArtifact` setting " +
      "does NOT reach that gate; the UNDOCUMENTED CLAUDE_CODE_ARTIFACT=1 " +
      "does, which is why `acpLaunch.env` sets it. Confirmed by listing the " +
      "spawned agent's tools with and without the variable: `Artifact` is " +
      "present only with it. Being undocumented, this is the entry's most " +
      "fragile dependency — when it breaks, artifacts go quietly missing " +
      "rather than erroring, so re-run that tool-list check on an audit. " +
      "MCP recon (2026-12-07): a populated `mcpServers` on " +
      "`session/new` is honoured and the agent CALLED a Silo-supplied " +
      "tool, over stdio and streamable HTTP alike, which is what " +
      "the `acpLaunch.mcpServers` fact records. `session/load` " +
      "DROPS the servers unless they are re-supplied (the same " +
      "session answered NO_TOOL after one load with `[]`), and the " +
      "tool arrives behind `ToolSearch` rather than in the first " +
      "tools list.",
    upstreamRefs: [
      "https://docs.claude.com/en/docs/claude-code/hooks",
      "https://docs.claude.com/en/docs/claude-code/settings",
      "https://docs.claude.com/en/docs/claude-code/cli-reference",
      "https://code.claude.com/docs/en/artifacts",
    ],
    lastVerified: "2026-12-03",
    verifiedAgainstVersion: "claude-code@2.1.291",
  };
}
