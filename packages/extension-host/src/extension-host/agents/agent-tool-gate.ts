/**
 * Whether a Silo-owned tool call may run (RFC 0070 phase 1, ADR 0061).
 *
 * **Silo asks, not the agent.** The probe behind RFC 0070 measured that three
 * of the five agents that support `mcpServers` — codex, cursor and opencode —
 * issue **no** `session/request_permission` at all for an MCP tool call; codex
 * auto-approves through its own in-process review. So an agent's permission
 * flow cannot be the consent step for a tool that spends tokens or writes
 * files: on three of five agents it would happen with nobody asked.
 *
 * Note the asymmetry with the permission requests that come *from* an agent.
 * `AgentPermissionRequest`'s own documentation says it "is not a safety
 * boundary", because an agent routes a request through it only if it chooses
 * to. That is true in that direction and **not** true here: a Silo tool runs
 * inside Silo, so this decision is the only thing that can start it. The
 * delivery mechanism is shared; the authority is not.
 *
 * The decision is a pure function so the fail-closed rule is testable without
 * a session, a listener, or a timer. The *asking* lives in
 * `acp-sessions-service.ts`, which owns the listeners.
 */

/** How a tool is gated. Declared per tool in `agent-tool-registry.ts`. */
export type AgentToolGate =
  /** Inert and read-only — runs without asking. */
  | "none"
  /** Ask the user every call. */
  | "ask";

/** What the user answered, or `undefined` if nothing came back. */
export type AgentToolGateAnswer = "allowed" | "denied";

/** The option ids Silo's own gate prompt offers. */
export const TOOL_GATE_ALLOW_OPTION = "silo-allow-once";
export const TOOL_GATE_DENY_OPTION = "silo-deny-once";

export interface AgentToolGateDecision {
  readonly allowed: boolean;
  /**
   * Why, when it was refused — this is handed to the **model** as the tool's
   * error text, so it reads as a sentence rather than a code. An agent that is
   * told why it was refused stops retrying; one that gets a transport failure
   * tries again.
   */
  readonly reason?: string;
}

const ALLOWED: AgentToolGateDecision = { allowed: true };

/**
 * Decide one call.
 *
 * **Fails closed, and there is no branch that does otherwise.** A gated tool
 * with no answer — nobody listening, the session disposed mid-ask, the user
 * closing the tab — is denied. That matters because the absence of an answer is
 * the *common* case for a surface the user did not initiate, not an edge one.
 */
export function decideToolGate(input: {
  readonly gate: AgentToolGate;
  readonly answer?: AgentToolGateAnswer;
}): AgentToolGateDecision {
  if (input.gate === "none") return ALLOWED;
  if (input.answer === "allowed") return ALLOWED;
  if (input.answer === "denied") {
    return { allowed: false, reason: "The user declined this tool call." };
  }
  return {
    allowed: false,
    reason:
      "Silo could not ask the user to approve this tool call, so it was not run.",
  };
}

/**
 * Map an answered option id back to a decision input. Anything that is not the
 * allow option — an unknown id, a cancelled request — reads as a denial rather
 * than as an unanswered ask, because the user *was* asked.
 */
export function gateAnswerForOption(
  optionId: string | undefined,
): AgentToolGateAnswer | undefined {
  if (optionId === undefined) return undefined;
  return optionId === TOOL_GATE_ALLOW_OPTION ? "allowed" : "denied";
}
