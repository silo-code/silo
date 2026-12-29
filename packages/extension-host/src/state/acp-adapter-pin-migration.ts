/**
 * Re-pin a saved Chat profile's ACP adapter version on hydration.
 *
 * ## Why this exists
 *
 * A Chat profile stores its launch line as literal argv — for the adapter
 * agents that is `npx -y <package>@<version>`, with the version the catalog
 * pinned *at the moment the profile was authored*. `chatAgentForLaunch`
 * (`agents/chat-launch-model.ts`) then matches a saved profile on **package,
 * ignoring version**, on the principle that a profile belongs to the user and
 * a catalog change is not their edit.
 *
 * That principle is right about the *command* and wrong about the *version*,
 * and the gap is what made a retired model un-fixable in the field: the
 * adapter vendors its own agent binary, so the pin is the only thing deciding
 * which Claude Code a user runs. Bumping the catalog reached new profiles only
 * — every existing install kept re-running the stale adapter forever, with no
 * UI able to change it (the Chat launch line is composed, not free text).
 *
 * So the narrowing is deliberate: **Silo owns the adapter version; the user
 * owns everything else about their launch line.** The user never typed that
 * number — the profile editor wrote it from the catalog — so keeping it
 * frozen protects nothing and strands them on whatever shipped that month.
 *
 * ## What it will not touch
 *
 * Only an argv still in the exact shape Silo composes is rewritten. Anything
 * hand-built — a different command, extra flags, a package Silo does not pin —
 * is left byte-for-byte, because that argv *is* the user's edit. The rewrite
 * is also version-direction-agnostic on purpose: it re-pins to the catalog,
 * whether the saved value is older or newer, so a downgrade ships as reliably
 * as a bump.
 *
 * The pin table is duplicated here rather than imported: `state/` is a leaf
 * layer and may not import from `extension-host/agents/`. `agent-catalog.test.ts`
 * owns the drift guard that keeps the two literals equal.
 */

/**
 * Adapter package → the version the catalog pins, mirrored from
 * `AGENT_CATALOG`'s `acpLaunch` entries. Kept in lockstep by a test in
 * `agents/agent-catalog.test.ts`, which can see both sides.
 */
export const PINNED_ADAPTER_VERSIONS: Readonly<Record<string, string>> = {
  "@agentclientprotocol/claude-agent-acp": "0.120.1",
  "@agentclientprotocol/codex-acp": "1.10.0",
  "pi-acp": "0.0.33",
};

/** Split an npm spec into package and version, keeping a leading `@scope`. */
function splitSpec(spec: string): { pkg: string; version: string } | null {
  const at = spec.lastIndexOf("@");
  if (at <= 0) return null;
  const pkg = spec.slice(0, at);
  const version = spec.slice(at + 1);
  if (!pkg || !version) return null;
  return { pkg, version };
}

/**
 * The catalog's current argv for a saved Chat launch, or `null` to keep what
 * was saved.
 *
 * Returns `null` — meaning "leave it alone" — for every case but the one this
 * exists for: `npx -y <pinned-package>@<stale-version>`, exactly as the
 * profile editor composes it.
 */
export function migrateAdapterPin(
  command: string,
  args: readonly string[],
): string[] | null {
  if (command !== "npx") return null;
  // The composed shape is exactly `-y <spec>`. Anything else is hand-authored.
  if (args.length !== 2 || args[0] !== "-y") return null;
  const parsed = splitSpec(args[1] ?? "");
  if (!parsed) return null;
  const pinned = PINNED_ADAPTER_VERSIONS[parsed.pkg];
  if (!pinned || pinned === parsed.version) return null;
  return ["-y", `${parsed.pkg}@${pinned}`];
}
