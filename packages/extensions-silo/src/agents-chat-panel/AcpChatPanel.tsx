/**
 * The **Chat panel** (RFC 0038 / 0039) — a center-dock transcript for one Chat
 * session: streaming text, the agent's thinking, tool-call rows, its plan, and
 * inline permission requests.
 *
 * ## It is built on the SDK and nothing else
 *
 * `silo.agents-chat-panel` (`packages/extensions-silo/src/agents-chat-panel/`)
 * depends on `@silo-code/sdk` **only** — `@silo-code/extensions-silo` resolves
 * the privileged `@silo-code/extension-host/internal` surface nowhere in its
 * dependency graph, so anything this panel needed from it would fail to
 * resolve rather than pass review. It started life as
 * `examples/extensions/acp-chat`, a separately-built example package proving
 * the same constraint from outside the workspace; Session 8 of the Agent
 * Sessions sprint relocated it here (same constraint, faster inner loop — Vite
 * HMR instead of a manual `node build.mjs`). The whole panel runs on
 * `ctx.agents.sessions` plus `@silo-code/sdk` types and kit components — if
 * something here needed more, the fix is to widen `ctx`, never to reach around
 * it (RFC 0038 acceptance criterion 2, now met by the shipping UI).
 *
 * The spike's `@acp-components` dependency is gone. That library owns the
 * protocol client and wants a *transport*, which the SDK deliberately does not
 * hand out (the connection is host-owned); feeding it would have meant
 * re-encoding the SDK's stream back into JSON-RPC frames for a second protocol
 * client to re-parse. The transcript projection it used to provide now lives in
 * `transcript-model.ts` as a pure reducer over `AgentSessionUpdate` — a
 * fraction of the code, no second state library, and testable.
 *
 * ## Chrome
 *
 * Host-drawn (RFC 0039). The panel kind declares `toolbar: { breadcrumb: true }`
 * and the dock frame draws the cwd strip — the same one the editor and terminal
 * panels get — which the panel fills through `api.setBreadcrumb`. The panel
 * body is the SDK kit for every control and design tokens for every colour, so
 * a Chat tab and a terminal tab read as the same kind of thing and both follow
 * the active theme. Nothing in this directory imports a chrome component.
 *
 * ## Reaching it
 *
 * The panel kind declares `chatProfileHost: true`, so starting a **Chat** Agent
 * Profile opens it — from the agent-profile section of a dock's **+** menu, the
 * "New Agent" empty-workspace action, or `core.newAgent`.
 * `ctx.agents.sessions` needs the `"agents"` permission; as a trusted built-in
 * this extension is exempt from declaring it, the same way built-ins are
 * exempt from `fs:*`/`process`.
 *
 * ## Surviving a restart (RFC 0042)
 *
 * `params.sessionId` is this panel's `DockPanelState` (RFC 0041) — restored on
 * mount, cleared on a profile switch. `ctx.agents.sessions.readJournal` paints
 * the prior conversation the moment the panel mounts, independent of
 * `connect({ resume })`, which separately negotiates `session/resume` /
 * `session/load` and falls back to journal-only (composer disabled, "Continue
 * in a new session" offered) rather than ever refusing to open. See
 * `session-restore.ts` for the pure decision logic.
 */

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  lazy,
  Suspense,
} from "react";
import {
  ArrowRight,
  ArrowUp,
  ArrowsClockwise,
  ArrowsLeftRight,
  CaretDown,
  CaretRight,
  CheckCircle,
  Circle,
  Command,
  Copy,
  FileText,
  Globe,
  Lightbulb,
  MagnifyingGlass,
  PencilSimple,
  Plug,
  Plus,
  Robot,
  Shield,
  Stop as StopIcon,
  TerminalWindow,
  Trash,
  Wrench,
  type IconProps,
} from "@phosphor-icons/react";
import type {
  AgentCommand,
  AgentDelegationState,
  AgentElicitationQuestion,
  AgentElicitationRequest,
  AgentInfo,
  AgentPermissionRequest,
  AgentProfileSummary,
  AgentPromptBlock,
  AgentSessionConfigOption,
  AgentSessionHandle,
  AgentSessionSummary,
  AgentSessionUsage,
  Disposable,
  DockPanelProps,
  ExtensionContext,
  MenuEntry,
} from "@silo-code/sdk";
import {
  AgentIconGlyph,
  Badge,
  Button,
  CheckboxRow,
  DND_MIME,
  EmptyState,
  IconButton,
  Input,
  List,
  ListRow,
  MenuButton,
  RadioCard,
  RadioGroup,
  TabPanel,
  Tabs,
  Textarea,
  Tooltip,
  usePanelEntryFocus,
  useServiceState,
} from "@silo-code/sdk";
import { chatProfiles, resolveChatProfile } from "./profile-selection";
import {
  applyRestoreStep,
  isClampedScroll,
  isPinnedToBottom,
  persistedScroll,
  restoreIsStable,
  restoreTargetFor,
  scrollToBottom,
  SCROLL_SAVE_DEBOUNCE_MS,
  shouldAbandonRestore,
  transcriptScrollKey,
  type ScrollSnapshot,
} from "./scroll";
import { confirmProfileSwitch } from "./profile-switch";
import { addAttachments, toAttachment, type Attachment } from "./attachments";
import {
  classifyClipboardPaste,
  pastedFileName,
  pastedFilePath,
} from "./paste-attachments";
import {
  clampPaletteIndex,
  commandDisplayTitle,
  commandQueryFromDraft,
  draftAfterCommandPick,
  filterCommands,
  clearShortcutLabel,
  isClearShortcut,
  reservedCommandForDraft,
  paletteNavAction,
  stepPaletteIndex,
  withReservedCommands,
} from "./command-palette";
import {
  ClearSessionDialog,
  type ClearSessionChoice,
} from "./ClearSessionDialog";
import { ResumeSessionDialog } from "./ResumeSessionDialog";
import { chatPanelSettingsService } from "./settings-store";
import { primePromptText } from "./openui/fence";
import { OpenUiHostContext, type OpenUiHost } from "./openui/host-context";
import { loadImage as loadBlockImage } from "./openui/image-source";
import { OPENUI_PANEL_KIND } from "./openui/panel-kind";
import {
  caretOnFirstLine,
  caretOnLastLine,
  composerCanSend,
  composerSubmitAction,
  composerInputEnabled,
  composerPlaceholder,
  composerShowConnecting,
  appendPushedDraft,
  composerTextareaHeightPx,
  historyNavDown,
  historyNavUp,
  isDoubleEscape,
  lineEndIndex,
  lineStartIndex,
  NOT_NAVIGATING_HISTORY,
  type HistoryNavState,
} from "./composer-model";
import {
  appendNotice,
  appendUserMessage,
  applyUpdate,
  backgroundShellNotice,
  backgroundTaskSignature,
  backgroundTaskView,
  closeDanglingTools,
  delegatedDispatchNotice,
  delegatedSummaryLabel,
  delegationOutcome,
  delegationSignature,
  delegationStateTone,
  delegationView,
  dispatchLabel,
  emptyBackgroundTaskView,
  emptyDelegationView,
  emptyTranscript,
  foldToolRuns,
  formatMessageSentAt,
  formatToolInput,
  groupTurns,
  isBlankMessageText,
  isToolRunning,
  sameTurn,
  toolOutputIsMarkdown,
  nextEntryKey,
  seedFromJournal,
  stopReasonNotice,
  toolGroupLabel,
  toolGroupCollapsed,
  toolGroupSummaryLabel,
  toolStatusTone,
  userPromptHistory,
  workedForLabel,
  TOOL_GROUP_INLINE_COUNT,
  type BackgroundTaskView,
  type DelegationView,
  type RenderEntry,
  type Transcript,
  type Turn,
} from "./transcript-model";
import {
  agentHasBypassMode,
  autoAcceptOptionId,
  permissionButtonVariant,
} from "./permission-options";
import {
  answeredCount,
  canSubmit,
  controlValue,
  customValue,
  initialFormState,
  isOptionSelected,
  setAnswerValue,
  setCustomAnswer,
  toggleMultiSelect,
  type QuestionFormState,
} from "./question-form";
import { patchByKey, removeByKey } from "./pending-list";
import { questionOutcome, showQuestionRow } from "./question-row";
import {
  activeQuestion,
  CUSTOM_OPTION_VALUE,
  customIsAnOption,
  effectiveAnswers,
  isCustomChosen,
  questionTabs,
  setCustomChosen,
  typeCustomAnswer,
} from "./question-tabs";
import { CopyButton } from "./CopyButton";
import { PromptBubble } from "./PromptBubble";
import { TranscriptMarkdown } from "./TranscriptMarkdown";
import {
  isRenderUiCall,
  renderUiSource,
  RENDER_UI_SYSTEM_PROMPT_POINTER,
} from "./openui/render-ui-call";
/** Same lazy boundary `TranscriptMarkdown` uses — the OpenUI runtime is
 *  heavy and most transcripts never draw a block. */
const OpenUiBlock = lazy(() => import("./openui/OpenUiBlock"));
import {
  ChatLinkSpan,
  ChatLinkVerifyContext,
  LinkifiedText,
  chatLinkCandidates,
  chatLinkFromTarget,
} from "./LinkifiedText";
import { createPathVerifier } from "./link-verify";
import { toolKnownPaths } from "./tool-known-paths";
import { isLinkActivationClick } from "./link-policy";
import { isPanelBackgroundClick } from "./panel-focus";
import { fileDropPaths } from "./file-drop";
import { resolveChatFilePath } from "./resolve-chat-path";
import { buildChatSelectionMenu } from "./selection-menu";
import {
  formatToolKindLabel,
  toolIconId,
  type ToolIconId,
} from "./tool-display";
import {
  diffHeading,
  diffHeadingParts,
  diffLines,
  toolInputIsDiffOnly,
  toolShowsInlineDiff,
  type ToolDiff,
} from "./tool-diff";
import {
  filePathFromUrl,
  matchChatLinks,
  type ChatLinkSpan as ChatLinkSpanModel,
} from "./link-match";
import {
  carriesUsageForward,
  isReadOnly,
  panelStateAfterConnect,
  resolveChatCwd,
  restoreOptionFor,
  seedTitleFor,
  shouldSkipInstantPaint,
  type RestartIntent,
} from "./session-restore";
import { LiveElapsed } from "./LiveElapsed";
import { usagePercent, usageTone, usageValueText } from "./usage-model";
import {
  CONTROL_DENSITIES,
  TIGHTEST_DENSITY,
  chooseControlDensity,
  showsFullContext,
  showsPills,
  type ControlDensity,
  type DensityWidths,
} from "./control-density";
import {
  HEAD_MEASURE_DEBOUNCE_MS,
  HEAD_REVEAL_SETTLE_MS,
  headBoundary,
  TRANSCRIPT_TAIL_TURNS,
  planIdleDrop,
  revealScrollAdjustment,
  shouldRevealHead,
  spacerHeightPx,
  transcriptWindow,
} from "./transcript-mount";
import { PromptRail } from "./PromptRail";
import {
  PROMPT_RAIL_MIN_PROMPTS,
  PROMPT_SCROLL_MARGIN_PX,
  promptTicks,
} from "./prompt-rail";

export interface AcpChatPanelParams {
  /**
   * Seed tab label, shown until the agent declares its own name. `null` once
   * Clear (RFC 0048) has discarded the old session's agent-given title along
   * with its conversation — see {@link seedTitleFor}.
   */
  title?: string | null;
  /**
   * Which **Chat** Agent Profile this tab is bound to, persisted so a reopened
   * panel comes back on the same agent. A profile the user has since deleted
   * (or switched to the Terminal arm) falls back to another Chat profile
   * rather than refusing to open — see `resolveChatProfile`.
   */
  profileId?: string;
  /**
   * The session to restore on mount — Chat session resurrection (RFC 0042).
   * `null`/absent means a brand-new session; written back once connected
   * (`AgentSessionHandle.sessionId`), and again whenever `ctx.agents` reports
   * a different one (an in-place `session/load` id-adoption). Cleared on a
   * profile switch — a session belongs to the agent that created it.
   */
  sessionId?: string | null;
  /**
   * The working directory this session runs in, persisted alongside `sessionId`
   * (RFC 0042 `ChatPanelState`) and **authoritative** since RFC 0046: it is the
   * folder the user chose when starting the profile, which in a multi-root
   * workspace is not necessarily the primary one. Absent (or empty) falls back
   * to the workspace's primary folder — see `resolveChatCwd`.
   */
  cwd?: string;
  /**
   * Whether this session has already been taught the rich-UI component
   * library (RFC 0067). Persisted, because the primer costs ~3,700 tokens and
   * lands in the **agent's own** session store as a user message — Claude
   * Code writes its sessions under its config directory's `projects` folder,
   * where anything ingesting those transcripts reads five pages of component
   * docs as something the user said.
   *
   * A reconnect (app restart, profile switch, panel reopen) builds a new
   * session handle but resumes the *same* agent context, which already
   * carries the primer. Keying the guard on the handle alone re-sent it every
   * time: one real session was measured with four copies.
   */
  openUiPrimed?: boolean;
  /**
   * Last transcript scroll offset — read when this panel is created (a
   * restart, or a close-and-reopen from its `DockPanelRecord`). Only applies to
   * the conversation it was saved for; see `persistedScroll`. Tab and
   * workspace switches inside one panel's life are served from a ref, which
   * doesn't wait on this field's debounce.
   */
  scrollTop?: number;
  /**
   * Whether {@link scrollTop} was at the bottom of the transcript. Saved
   * alongside it because a transcript that gained entries while the panel was
   * away should keep *following the stream* rather than come back to the
   * absolute offset the bottom used to be at.
   */
  scrollPinned?: boolean;
  /**
   * The last value seen for each `AgentSessionConfigOption.id` this tab has
   * advertised — permission mode, model, whatever the agent offers. A
   * reconnect (a real restart, or a dev-only Fast Refresh remount) spins up
   * a *new* agent process for `session/resume`, which has no memory of a
   * config choice that only ever lived in that process's own head; this is
   * what lets the panel reassert it instead of falling back to the fresh
   * process's default. Kept current whenever {@link configOptions} changes,
   * from the user's own pick or the agent moving one itself.
   */
  configOptionValues?: Readonly<Record<string, string>>;
  /**
   * The last Context reading the agent reported, persisted so a reconnect —
   * or a whole app restart, where the journal repaints the conversation — can
   * show it instead of a blank until the next turn ends.
   *
   * `usage_update` is per-turn, so nothing refills this at connect or resume
   * time; without persisting it, Context reads `—` next to a fully repainted
   * transcript. Carried forward only for a reconnect that resumes the same
   * conversation, and `null` once the context is genuinely empty (Clear,
   * "Continue in a new session", a profile switch) — see
   * {@link carriesUsageForward}.
   */
  usage?: AgentSessionUsage | null;
  /**
   * The composer's in-progress text, persisted so a restart (or a
   * close-and-reopen of this `DockPanelRecord`) doesn't lose an unsent draft.
   * Written back on a debounce (`DRAFT_SAVE_DEBOUNCE_MS`), same shape as
   * {@link scrollTop}, so a keystroke doesn't churn the panel record.
   */
  draft?: string;
}

/** Debounce before persisting the composer draft into the panel's
 *  `DockPanelRecord` — short enough that a restart loses at most a beat of
 *  typing, long enough that every keystroke doesn't rewrite the record. */
const DRAFT_SAVE_DEBOUNCE_MS = 300;

/** What the panel is doing. `"no-profile"` is a state to render, not an error:
 *  the user simply has no Chat profile yet. */
type Phase =
  | { status: "no-profile" }
  | { status: "connecting" }
  | { status: "ready" }
  | { status: "error"; message: string };

/** One unanswered {@link AgentPermissionRequest}, plus the key its row is
 *  rendered under. */
interface PendingPermission {
  readonly key: string;
  readonly request: AgentPermissionRequest;
}

/**
 * An open agent **question** (RFC 0062) and the answers typed into it so far.
 *
 * The in-progress answers live with the request rather than in one shared map,
 * because two questions can be open at once and each owns its own form.
 */
interface PendingQuestion {
  readonly key: string;
  readonly request: AgentElicitationRequest;
  readonly form: QuestionFormState;
  /** Which question's tab is showing. */
  readonly activeId: string;
  /**
   * Questions whose free-text box the user has opened. UI state, not answer
   * state, which is why it is here and not in {@link QuestionFormState} —
   * that model is about what the agent will receive, and an open-but-empty
   * box contributes nothing to it.
   */
  readonly customChosen: ReadonlySet<string>;
}

/**
 * One question's control, by kind (RFC 0062 phase 5).
 *
 * Thin glue over `question-form.ts` — every rule about what counts as an
 * answer lives there, so this file only picks a control and renders it.
 *
 * `boolean` is a two-option chooser rather than a `Switch` on purpose: a
 * toggle has no "not yet answered" position, so an untouched one would submit
 * an answer the user never gave. Everything else about this feature exists to
 * avoid exactly that.
 */
function QuestionField({
  question,
  form,
  single,
  customChosen,
  onEdit,
  onToggleCustom,
}: {
  question: AgentElicitationQuestion;
  form: QuestionFormState;
  /** A single-question form already shows its prompt as the card's message. */
  single: boolean;
  /** The free-text box is showing — see {@link isCustomChosen}. */
  customChosen: boolean;
  onEdit: (edit: (form: QuestionFormState) => QuestionFormState) => void;
  onToggleCustom: (next: boolean) => void;
}) {
  const { id, kind, options = [], custom } = question;
  // "Type my own answer" as the last entry of the list rather than a box
  // standing permanently open beneath it. Only where there are options to
  // escape from; see `customIsAnOption`.
  const customAsOption = customIsAnOption(question);
  const customLabel = custom?.label ?? "Other";
  // The radio shows "Other" selected while the box is open, so picking it
  // visibly clears the options — which is what it does to the answer.
  const selected = customChosen ? CUSTOM_OPTION_VALUE : controlValue(form, id);
  const pickOption = (value: string) => {
    if (value === CUSTOM_OPTION_VALUE) {
      onToggleCustom(true);
      onEdit((f) => setAnswerValue(f, id, undefined));
      return;
    }
    // The typed draft **survives** — it is simply not the chosen answer any
    // more, and `effectiveAnswers` is what keeps it out of the payload.
    // Deleting it would throw away something the user wrote, on a click that
    // reads as "actually, this one instead" rather than "forget what I typed".
    onToggleCustom(false);
    onEdit((f) => setAnswerValue(f, id, value));
  };
  // Typing *is* choosing "Other": it moves the selection off the options, so
  // the control never shows an option the agent would be overruling anyway.
  // See `typeCustomAnswer` for why that holds for a multi-select too.
  const typeCustom = (text: string) => {
    onToggleCustom(text !== "");
    onEdit((f) => typeCustomAnswer(f, question, text));
  };

  let control: ReactNode;
  switch (kind) {
    case "select":
      control = (
        <RadioGroup value={selected} onChange={pickOption}>
          {options.map((option) => (
            <RadioCard
              key={option.value}
              value={option.value}
              title={option.label}
              {...(option.description !== undefined
                ? { description: option.description }
                : {})}
            />
          ))}
          {customAsOption ? (
            <RadioCard
              value={CUSTOM_OPTION_VALUE}
              title={`${customLabel}…`}
              {...(custom?.description !== undefined
                ? { description: custom.description }
                : {})}
            />
          ) : null}
        </RadioGroup>
      );
      break;
    case "multi-select":
      control = (
        <div className="acp-chat__question-checks">
          {options.map((option) => (
            <CheckboxRow
              key={option.value}
              label={option.label}
              checked={isOptionSelected(form, id, option.value)}
              onChange={() => {
                // Ticking is choosing the options, so the typed answer stops
                // being the chosen one — without this the card showed ticks
                // while the agent received only the text, which is the exact
                // mismatch `effectiveAnswers` exists to prevent (it cannot
                // catch this case: the custom answer *was* still chosen).
                onToggleCustom(false);
                onEdit((f) => toggleMultiSelect(f, id, option.value));
              }}
            />
          ))}
          {/* Ticking this clears the ticks above, exactly as the single-select
              case clears its radio. The earlier reading — that the user might
              be *adding* a typed note to their ticks — does not survive the
              protocol: the agent reads a non-empty custom answer instead of
              the selection, whatever the kind, so ticks kept beside it would
              be ticks nobody receives. */}
          {customAsOption ? (
            <CheckboxRow
              label={`${customLabel}…`}
              checked={customChosen}
              onChange={() => {
                const next = !customChosen;
                onToggleCustom(next);
                // Choosing it clears the ticks, for the reason above; letting
                // it go keeps whatever was typed, which `effectiveAnswers`
                // then holds back from the payload.
                if (next) onEdit((f) => setAnswerValue(f, id, undefined));
                else onEdit((f) => setCustomAnswer(f, id, ""));
              }}
            />
          ) : null}
        </div>
      );
      break;
    case "boolean":
      control = (
        <RadioGroup
          value={controlValue(form, id)}
          onChange={(value) =>
            onEdit((f) => setAnswerValue(f, id, value === "true"))
          }
        >
          <RadioCard value="true" title="Yes" />
          <RadioCard value="false" title="No" />
        </RadioGroup>
      );
      break;
    case "number":
      control = (
        <Input
          type="number"
          value={controlValue(form, id)}
          onChange={(e) => onEdit((f) => setAnswerValue(f, id, e.target.value))}
          placeholder="Type a number"
        />
      );
      break;
    case "text":
      control = (
        <Input
          value={controlValue(form, id)}
          onChange={(e) => onEdit((f) => setAnswerValue(f, id, e.target.value))}
          placeholder="Type your answer"
        />
      );
      break;
  }

  return (
    <div className="acp-chat__question-field">
      {/* The prompt, unless the card's own message already is it. */}
      {!single ? (
        <div className="acp-chat__question-prompt">{question.prompt}</div>
      ) : null}
      {/* No `Section` label: the tab above already carries the header, and a
          second copy of the same word is pure chrome. */}
      {control}
      {/* The companion free-text box, inline under its own question — it is
          structurally a sibling field, but it belongs to this question and the
          agent reads a non-empty one *instead of* the selection. */}
      {custom ? (
        <div className="acp-chat__question-custom">
          <Input
            value={customValue(form, id)}
            onChange={(e) => typeCustom(e.target.value)}
            placeholder={custom.label ?? "Other"}
          />
          {/* Where the box sits under an "Other" option, that option already
              carried this line — repeating it here would say it twice. */}
          {custom.description && !customAsOption ? (
            <div className="acp-chat__question-hint">{custom.description}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** FileList first (Finder / a copied file); fall back to `items` for a
 *  screenshot that never got a path. */
function filesFromDataTransfer(data: DataTransfer): File[] {
  if (data.files.length > 0) return Array.from(data.files);
  const out: File[] = [];
  for (const item of Array.from(data.items)) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file) out.push(file);
  }
  return out;
}

/** What a tool row needs beyond its own `TranscriptEntry` — whether *this*
 *  row is expanded, and how to toggle it. Lifted to the panel (not local
 *  state on a row component) because it must survive the row's own content
 *  changing shape mid-stream (a `tool_call_update` patches the entry in
 *  place; a component keyed on `entry.key` never remounts, so this doesn't
 *  strictly need lifting for that reason — it's lifted because collapse
 *  state is conceptually part of *the transcript's* interaction state, kept
 *  alongside `permissions` and the rest, not a single row's own business. */
interface ToolRowState {
  readonly expandedTools: ReadonlySet<string>;
  readonly onToggleTool: (key: string) => void;
  readonly isMac: boolean;
  /** Delegation facts a row can't see in itself — which dispatch a delegated
   *  call belongs to, and how many calls a dispatch has spawned (RFC 0055).
   *  Lifted for the same reason the rest of this is: it's a property of the
   *  transcript, not of one row. */
  readonly delegation: DelegationView;
  /** Backgrounded commands a row can't see in itself — whether the command its
   *  `backgrounded` marker refers to is still running (RFC 0058). Lifted for
   *  the same reason {@link delegation} is. */
  readonly backgroundTasks: BackgroundTaskView;
}

const TOOL_ICONS: Readonly<Record<ToolIconId, ComponentType<IconProps>>> = {
  shell: TerminalWindow,
  read: FileText,
  write: PencilSimple,
  search: MagnifyingGlass,
  delete: Trash,
  move: ArrowRight,
  think: Lightbulb,
  fetch: Globe,
  switch: ArrowsLeftRight,
  mcp: Plug,
  // Phosphor's Robot is already Silo's agent glyph — the Navigator's Agents
  // row, the settings rail, and both agent extensions. A dispatch row is the
  // same concept at a smaller scale, so it gets the same mark (RFC 0055).
  subagent: Robot,
  other: Wrench,
};

function ToolDiffBlock({ diff, inline }: { diff: ToolDiff; inline?: boolean }) {
  const lines = diffLines(diff.oldText, diff.newText);
  if (lines.length === 0) return null;
  const heading = diffHeadingParts(diff, lines);
  return (
    <div
      className={
        inline ? "acp-chat__tool-inline-diff" : "acp-chat__tool-section"
      }
    >
      <div className="acp-chat__tool-section-label">
        {heading.prefix}
        {diff.path ? (
          <ChatLinkSpan kind="path" href={diff.path}>
            {heading.name}
          </ChatLinkSpan>
        ) : (
          heading.name
        )}
        {heading.suffix}
      </div>
      <div
        className="acp-chat__diff"
        role="region"
        aria-label={diffHeading(diff, lines)}
      >
        {lines.map((line, i) => (
          <div
            key={`${line.kind}-${i}`}
            className="acp-chat__diff-line"
            data-kind={line.kind}
          >
            <span className="acp-chat__diff-gutter" aria-hidden="true">
              {line.line}
            </span>
            <span className="acp-chat__diff-mark" aria-hidden="true">
              {line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "}
            </span>
            {line.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function ToolKindGlyph({
  kind,
  title,
  subagent,
  className,
}: {
  kind?: string;
  title: string;
  subagent?: boolean;
  className?: string;
}) {
  const Glyph = TOOL_ICONS[toolIconId(kind, title, subagent)];
  return <Glyph className={className} size="1em" aria-hidden="true" />;
}

/** Stagger (ms) between one {@link WaveText} character's `animation-delay`
 *  and the next. */
const WAVE_CHAR_DELAY_MS = 40;

/** `text`, one `<span>` per character, each running the same `infinite`
 *  `acp-chat-tool-pulse` color animation but phase-shifted by {@link
 *  WAVE_CHAR_DELAY_MS} — reads as a wave crossing the label instead of the
 *  whole string pulsing in place. Every character loops forever off its own
 *  clock, so there's no seam where the wave "resets". A plain `color`
 *  crossfade per character, not a `background-clip: text` gradient sweep —
 *  that approach broke when the label's own text changed mid-animation (a
 *  `tool_call_update` patching the title while it streams): WebKit could
 *  leave a stale glyph clip-mask for a frame and blank part of a word.
 *  Spaces become ` ` so an inline `<span>` boundary can't collapse
 *  them — safe here because `.acp-chat__tool-head` is already
 *  `user-select: none`, so this never has to round-trip through copy/paste. */
function WaveText({ text }: { text: string }) {
  return (
    <>
      {[...text].map((ch, i) => (
        <span
          key={i}
          className="acp-chat__tool-wave-char"
          style={{ animationDelay: `${i * WAVE_CHAR_DELAY_MS}ms` }}
        >
          {ch === " " ? " " : ch}
        </span>
      ))}
    </>
  );
}

/**
 * One transcript row (RFC 0043 finding 1). A plain function, not a
 * component: every `RenderEntry` (plus, for a tool row, {@link
 * ToolRowState}) carries everything its row needs, so this is reusable for a
 * turn's user message, its `rest`, and a folded group's own members alike
 * without threading the rest of the panel's state through it.
 *
 * A routine tool call is a single compact line — kind glyph, a display
 * label from {@link formatToolKindLabel} (when the agent gave a kind), its
 * title. Only a call blocked on the user earns a
 * box while collapsed (`.acp-chat__permission`). `status` only earns a badge
 * when it's informative: `"pending"`/`"completed"` are the expected states a
 * call passes through silently. Collapsed by default: clicking a row with
 * something to show expands it into a bordered card with **Input** / **Output**
 * wells (`rawInput` vs. the modelled `content` lines).
 *
 * A `"tool-group"` is the one case {@link foldToolRuns} produces rather than
 * the transcript reducer itself — a long run of routine calls, folded to a
 * header plus its {@link TOOL_GROUP_INLINE_COUNT} most recent members. A
 * failed call breaks the run before it ever reaches a group, so a group is
 * never hiding one behind "N more, expand to see them all".
 */
/** What a row needs to know about *where it is being drawn*, as opposed to
 *  what it is — set only when a row is inside a `"delegated-group"` block,
 *  where the block's own structure already says what a label would. */
/** Module constants, not literals at the call site: `placement` is a prop of a
 *  memoized row, and a fresh object each render would defeat the memo. */
const EMPTY_PLACEMENT: RowPlacement = {};
const IN_DELEGATED_GROUP: RowPlacement = { inDelegatedGroup: true };

/** What each terminal subagent state means, for the badge's hover hint
 *  (RFC 0057). The badge itself shows the bare state; a reader who wants to
 *  know whether `"disconnected"` is bad news gets the sentence. */
const DELEGATION_OUTCOME_HINTS: Record<AgentDelegationState, string> = {
  started: "This background agent is still working.",
  completed: "This background agent finished its work.",
  failed: "This background agent stopped with an error.",
  cancelled: "This background agent was cancelled before it finished.",
  disconnected:
    "Silo lost contact with this background agent, so how it ended is unknown.",
};

interface RowPlacement {
  /** This row is a delegated call drawn under its dispatch, so the attribution
   *  label is redundant — the nesting is the attribution. */
  readonly inDelegatedGroup?: boolean;
}

function renderTranscriptEntry(
  entry: RenderEntry,
  tools: ToolRowState,
  placement: RowPlacement = {},
) {
  if (entry.type === "message") {
    // A provider can stream an agent/thought chunk that never carries real
    // content (RFC 0038 phase 3 follow-up: `omlx/Gemma 4 26B` via OpenCode
    // sends a lone "\n", sometimes as its own messageId alongside the
    // turn's real reply). Rendering it anyway puts a row — a labeled one
    // for "thought" — and the turn-body's standard 30px rhythm around it,
    // over nothing. A `"user"` turn is never skipped: it may carry only
    // attachments and no text.
    if (entry.role !== "user" && isBlankMessageText(entry.text)) return null;
    return (
      <div key={entry.key} className="acp-chat__message" data-role={entry.role}>
        {entry.role === "thought" ? (
          <div className="acp-chat__thought-label">Thinking</div>
        ) : null}
        {/* The agent writes markdown; the user wrote literal text and their
            asterisks must stay their asterisks. A user turn's text and
            attachments sit in their own bubble so the hover-only meta row
            below (time + copy) can sit outside the bubble's background,
            matching Dave's reference screenshot. The bubble also owns
            collapsing a long prompt (see `PromptBubble`). */}
        {entry.role === "user" ? (
          <PromptBubble
            entryKey={entry.key}
            text={entry.text}
            attachments={entry.attachments}
          />
        ) : (
          <TranscriptMarkdown text={entry.text} />
        )}
        {entry.role === "user" ? (
          <div className="acp-chat__message-meta">
            {entry.sentAt !== undefined ? (
              <span className="acp-chat__message-time">
                {formatMessageSentAt(entry.sentAt)}
              </span>
            ) : null}
            {/* Idle glyph is this row's own outline→fill hover stack; the
                check it flips to on copy is `CopyButton`'s, shared with a
                code block's gutter so one confirmation means one thing. */}
            <CopyButton
              text={entry.text}
              label="Copy message"
              className="acp-chat__message-copy"
              idle={
                <span className="acp-chat__message-copy-icon-stack">
                  <Copy
                    size="1em"
                    aria-hidden="true"
                    className="acp-chat__message-copy-icon acp-chat__message-copy-icon--outline"
                  />
                  <Copy
                    size="1em"
                    weight="fill"
                    aria-hidden="true"
                    className="acp-chat__message-copy-icon acp-chat__message-copy-icon--fill"
                  />
                </span>
              }
            />
          </div>
        ) : null}
      </div>
    );
  }
  if (entry.type === "tool") {
    // A `render_ui` call is a rich block, not a tool row (RFC 0067/0070).
    // Rendered from the call's **input**, which lands on the opening frame —
    // so the block appears as the agent asks for it, and does not depend on a
    // result that may never arrive (see `openui/render-ui-call.ts`).
    const renderUi = isRenderUiCall(entry.title)
      ? renderUiSource(entry.rawInput)
      : undefined;
    if (renderUi !== undefined) {
      return (
        <div key={entry.key} className="acp-chat__message" data-role="agent">
          <Suspense fallback={null}>
            <OpenUiBlock source={renderUi} />
          </Suspense>
        </div>
      );
    }
    const diffs = entry.diffs ?? [];
    const hideInput = diffs.length > 0 && toolInputIsDiffOnly(entry.rawInput);
    const inputText = hideInput ? undefined : formatToolInput(entry.rawInput);
    const outputIsDiffPlaceholder =
      diffs.length > 0 &&
      entry.lines.length > 0 &&
      entry.lines.every((line) => line.startsWith("diff "));
    const outputText =
      outputIsDiffPlaceholder || entry.lines.length === 0
        ? ""
        : entry.lines.join("\n");
    const showInlineDiff = toolShowsInlineDiff(entry.toolKind, diffs.length);
    const hasExtras = inputText !== undefined || outputText.length > 0;
    // An edit's hunk is already on the row (below), always visible — it isn't
    // a second, redundant disclosure the row can also expand into.
    const hasBody = !showInlineDiff && (diffs.length > 0 || hasExtras);
    const expanded = hasBody && tools.expandedTools.has(entry.key);
    const toggle = () => tools.onToggleTool(entry.key);
    const onHeadClick = (e: MouseEvent) => {
      const link = chatLinkFromTarget(e.target);
      if (link && isLinkActivationClick(e, tools.isMac)) return;
      toggle();
    };
    const kindLabel = formatToolKindLabel(
      entry.toolKind,
      entry.title,
      entry.subagent,
    );
    // The files this call is *known* to be about — the protocol's `locations`
    // first, then the call's own diff/input (RFC 0066). A title containing one
    // links exactly that, so a path with spaces in it is read off the agent's
    // own words instead of guessed out of the label.
    const knownPaths = toolKnownPaths(entry);
    // A title with no `/` (e.g. "Edit tool-demo.txt") doesn't match the
    // transcript's generic path regex, which requires one to avoid false
    // positives on things like version numbers. When the tool call names its
    // file directly, link the whole title to it instead of leaving it dead
    // text.
    const titleFallbackPath = knownPaths[0];
    const titleHasMatches = matchChatLinks(entry.title, knownPaths).length > 0;
    // RFC 0055. A dispatch reads as `Agent(<what it was asked to do>)`, and a
    // call a subagent made on its behalf names the dispatch it belongs to —
    // resolved by id, since the children routinely land in a later turn than
    // the dispatch and a replay may not carry the dispatch at all.
    const rowTitle = entry.subagent ? dispatchLabel(entry.title) : entry.title;
    // Suppressed inside a `"delegated-group"` block, where the nesting already
    // says what the label would — it would just repeat the heading above it.
    // It carries the attribution for the calls that *can't* be nested: a
    // subagent's work arriving in a later turn than its dispatch, or a journal
    // replayed from mid-delegation.
    const delegatedFrom =
      entry.parentToolCallId !== undefined && !placement.inDelegatedGroup
        ? tools.delegation.dispatchTitles.get(entry.parentToolCallId)
        : undefined;
    // The row's own label ripples while a call is still running (RFC 0043
    // tweak, Dave's call) instead of a separate "in_progress" badge —
    // `WaveText` is skipped for a title with its own embedded links (rare:
    // freeform text that happens to mention a second path/URL) rather than
    // untangling per-character spans around `matchChatLinks`' own spans; that
    // case still gets the plain, whole-row pulse (the CSS fallback below).
    // A **handed-off** dispatch is neither of those: it is a third state (RFC
    // 0055). The ripple means "this call is running", and the dispatch is
    // precisely what is *not* running — its `"completed"` describes the
    // hand-off. `isToolRunning` owns that rule for every renderer here.
    //
    // A **backgrounded** command (RFC 0058) does ripple, and that is the
    // deliberate opposite of the hand-off rule: the command really is running,
    // and a terminal state will come along to stop the animation. Its liveness
    // is not in the row, so the task has to be looked up by call id.
    const backgroundTask = entry.backgrounded
      ? tools.backgroundTasks.byToolCallId.get(entry.toolCallId)
      : undefined;
    const isRunning = isToolRunning(entry, backgroundTask);
    const titleNode =
      titleFallbackPath && !titleHasMatches ? (
        <ChatLinkSpan kind="path" href={titleFallbackPath}>
          {isRunning ? <WaveText text={rowTitle} /> : rowTitle}
        </ChatLinkSpan>
      ) : isRunning && !titleHasMatches ? (
        <WaveText text={rowTitle} />
      ) : (
        <LinkifiedText text={rowTitle} knownPaths={knownPaths} />
      );
    return (
      <div
        key={entry.key}
        className="acp-chat__tool"
        data-status={entry.status}
        data-expanded={expanded || undefined}
        data-handed-off={entry.handedOff || undefined}
        data-backgrounded={entry.backgrounded || undefined}
        data-delegated={entry.parentToolCallId !== undefined || undefined}
      >
        <div
          className="acp-chat__tool-head"
          data-interactive={hasBody || undefined}
          role={hasBody ? "button" : undefined}
          tabIndex={hasBody ? 0 : undefined}
          aria-expanded={hasBody ? expanded : undefined}
          onClick={hasBody ? onHeadClick : undefined}
          onKeyDown={
            hasBody
              ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggle();
                  }
                }
              : undefined
          }
        >
          {hasBody ? (
            <span className="acp-chat__tool-icon-stack" aria-hidden="true">
              <ToolKindGlyph
                kind={entry.toolKind}
                title={entry.title}
                subagent={entry.subagent}
                className="acp-chat__tool-icon acp-chat__tool-icon--default"
              />
              <CaretRight
                className="acp-chat__tool-icon acp-chat__tool-icon--hover"
                size="1em"
              />
            </span>
          ) : (
            <ToolKindGlyph
              kind={entry.toolKind}
              title={entry.title}
              subagent={entry.subagent}
              className="acp-chat__tool-icon"
            />
          )}
          {kindLabel ? (
            <span className="acp-chat__tool-kind">
              {isRunning ? <WaveText text={kindLabel} /> : kindLabel}
            </span>
          ) : null}
          {delegatedFrom !== undefined ? (
            <Tooltip content={`Run by the "${delegatedFrom}" agent`}>
              <span className="acp-chat__tool-delegated-from">
                {delegatedFrom}
              </span>
            </Tooltip>
          ) : null}
          <span className="acp-chat__tool-title">{titleNode}</span>
          {/* RFC 0055: the dispatch's own badge says *handed off*, never
              "completed" — the vendor settles the call seconds after the
              hand-off while the delegated work runs on. No duration and no
              success affordance either: there is nothing on the wire that
              would make either of them true.

              `outline`, not `neutral`: neutral derives its fill from 22%
              button ink mixed into the page background, which on a light
              theme lands as mid-grey under near-black text — illegible
              (Dave, 2026-10-07). Outline is body text on the panel's own
              background with a border, so it reads in every theme by
              construction. It is also the honest tone: this chip claims
              neither success (`ok`), nor a problem (`warn`/`err`), nor
              activity (`accent`) — a handed-off dispatch is none of those. */}
          {entry.handedOff ? (
            <Tooltip content="The agent handed this work to a background agent. Silo isn't told when it finishes.">
              <Badge tone="outline" size="sm">
                handed off
              </Badge>
            </Tooltip>
          ) : /* RFC 0058: a backgrounded command's own badge, which unlike the
                hand-off above **resolves**. The agent reports a terminal state
                per command (24s after turn end in the 2026-10-08 capture), so
                this chip is a live readout rather than a permanent disclaimer:
                it says the command is running, then what became of it.

                A plain `completed` gets no chip at all — that is an ordinary
                settled row, and a "finished in the background" badge on every
                past shell would be noise. Only the states a reader would want
                flagged keep one. */
          entry.backgrounded ? (
            backgroundTask?.state === "failed" ||
            backgroundTask?.state === "stopped" ? (
              <Tooltip
                content={
                  backgroundTask.state === "failed"
                    ? "This background command failed."
                    : "This background command was stopped before it finished."
                }
              >
                <Badge
                  tone={backgroundTask.state === "failed" ? "err" : "warn"}
                  size="sm"
                >
                  {backgroundTask.state}
                </Badge>
              </Tooltip>
            ) : isRunning ? (
              <Tooltip content="The agent put this command in the background. It's still running — Silo updates this row when it finishes.">
                <Badge tone="outline" size="sm">
                  running in background
                </Badge>
              </Tooltip>
            ) : null
          ) : entry.status === "failed" ? (
            <Badge tone={toolStatusTone(entry.status)} size="sm">
              {entry.status}
            </Badge>
          ) : null}
        </div>
        {showInlineDiff
          ? diffs.map((diff, i) => (
              <ToolDiffBlock
                key={`${diff.path ?? "file"}-${i}`}
                diff={diff}
                inline
              />
            ))
          : null}
        {expanded ? (
          <div className="acp-chat__tool-body">
            {!showInlineDiff
              ? diffs.map((diff, i) => (
                  <ToolDiffBlock
                    key={`${diff.path ?? "file"}-${i}`}
                    diff={diff}
                  />
                ))
              : null}
            {inputText !== undefined ? (
              <div className="acp-chat__tool-section">
                <div className="acp-chat__tool-section-label">Input</div>
                <pre className="acp-chat__tool-pre">
                  <LinkifiedText text={inputText} />
                </pre>
              </div>
            ) : null}
            {outputText.length > 0 ? (
              <div className="acp-chat__tool-section">
                <div className="acp-chat__tool-section-label">Output</div>
                {toolOutputIsMarkdown(outputText) ? (
                  <div className="acp-chat__tool-pre acp-chat__tool-pre--md">
                    <TranscriptMarkdown text={outputText} />
                  </div>
                ) : (
                  <pre className="acp-chat__tool-pre">
                    <LinkifiedText text={outputText} />
                  </pre>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }
  // RFC 0055. A dispatch and the calls its subagent made, drawn as one block
  // so several concurrent agents don't interleave into an unreadable (and
  // mis-attributed) chronological list.
  //
  // Presented as a {@link ToolGroupEntry} is (Dave's call): the **dispatch row
  // itself is the header** — caret, agent glyph, `Agent(…)` — and clicking it
  // discloses the delegated calls, last {@link TOOL_GROUP_INLINE_COUNT}
  // inline. So the dispatch row trades its own Input/Output disclosure for
  // this one, which is the right trade: a dispatch's `rawInput` is the
  // subagent's prompt and its `rawOutput` is the vendor's "Async agent
  // launched" blurb — internal metadata the agent is explicitly told not to
  // surface — while the delegated work is the thing the user asked to see.
  if (entry.type === "delegated-group") {
    const dispatch = entry.dispatch;
    const expanded = tools.expandedTools.has(entry.key);
    const toggle = () => tools.onToggleTool(entry.key);
    const hasWork = entry.work.length > 0;
    // RFC 0057: how the delegated worker ended, once it says so. `undefined`
    // while it is still working *or* against an agent that never reports —
    // which is why the `handed off` badge below stays as the fallback rather
    // than being replaced.
    const outcome = delegationOutcome(dispatch, tools.delegation.delegations);
    // **A finished worker's block collapses completely** (Dave's call): while
    // it runs, the tail of its calls is worth watching; once it has finished,
    // all of it — calls and final answer — is reference material, and leaving
    // it open buries the agent's own reply under a second agent's transcript.
    //
    // Keyed on the reported outcome, not on elapsed time or the dispatch's own
    // status: that status settled at the hand-off and says nothing about the
    // work. An agent that never reports a finish therefore never auto-collapses
    // — absence is not a finish (ADR 0057), and the running layout is the safe
    // one to be stuck in.
    const finished = outcome !== undefined;
    // The caret earns its place only when collapsing would actually hide
    // something (Dave's call). Below the inline limit every call is on screen
    // either way, so a disclosure control would promise a reveal it can't
    // deliver — and reserving its box indents a dispatch that has no calls at
    // all out of line with every other row. A finished block always hides
    // something, so it is always collapsible.
    const collapsible =
      hasWork && (finished || entry.work.length > TOOL_GROUP_INLINE_COUNT);
    // Same rule as a folded tool run: the calls still worth a glance without
    // expanding are the most recent, which is the end of the list. A finished
    // block shows none of them.
    const visible = expanded
      ? entry.work
      : finished
        ? []
        : collapsible
          ? entry.work.slice(-TOOL_GROUP_INLINE_COUNT)
          : entry.work;
    const hiddenCount = entry.work.length - visible.length;
    const elsewhereCount =
      tools.delegation.delegatedCounts.get(dispatch.toolCallId) ?? 0;
    // Shown only when the block has collapsed everything away — the running
    // case keeps its "N more" button under the rows it is counting, where a
    // count still reads against something visible.
    const summary =
      finished && !expanded && hasWork
        ? delegatedSummaryLabel(entry.work)
        : undefined;
    // Same rule as an ordinary row, from the same owner: a dispatch is
    // "running" only up to its hand-off.
    const dispatchRunning = isToolRunning(dispatch);
    return (
      <div
        key={entry.key}
        className="acp-chat__delegated-group"
        data-expanded={expanded || undefined}
        data-status={dispatch.status}
        data-handed-off={dispatch.handedOff || undefined}
        data-delegation-state={outcome}
      >
        <div
          className="acp-chat__delegated-group-head"
          data-interactive={collapsible || undefined}
          role={collapsible ? "button" : undefined}
          tabIndex={collapsible ? 0 : undefined}
          aria-expanded={collapsible ? expanded : undefined}
          onClick={collapsible ? toggle : undefined}
          onKeyDown={
            collapsible
              ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggle();
                  }
                }
              : undefined
          }
        >
          <div className="acp-chat__delegated-group-head-row">
            {collapsible ? (
              // The chip lives on this wrapper, not on the glyph: a `::before`
              // on an inline `<svg>` does not render, which is why the first
              // attempt at a caret highlight was invisible.
              <span className="acp-chat__delegated-group-caret-slot">
                <CaretRight
                  className="acp-chat__delegated-group-caret"
                  size="1em"
                  aria-hidden="true"
                />
              </span>
            ) : null}
            <ToolKindGlyph
              kind={dispatch.toolKind}
              title={dispatch.title}
              subagent
              className="acp-chat__tool-icon"
            />
            {/* Structured rather than one string so the `Agent` kind can carry
              its own weight — a dispatch is a different kind of row from a
              Read or a Shell and should read that way at a glance (Dave's
              call). `dispatchLabel` still owns the one-string spelling for the
              streaming case and for anything that needs it flat. */}
            <span className="acp-chat__tool-title acp-chat__dispatch-title">
              {dispatchRunning ? (
                <WaveText text={dispatchLabel(dispatch.title)} />
              ) : (
                <>
                  <span className="acp-chat__dispatch-kind">Agent</span>
                  <span className="acp-chat__dispatch-task">
                    ({dispatch.title})
                  </span>
                </>
              )}
            </span>
            {outcome ? (
              <Tooltip content={DELEGATION_OUTCOME_HINTS[outcome]}>
                <Badge tone={delegationStateTone(outcome)} size="sm">
                  {outcome}
                </Badge>
              </Tooltip>
            ) : dispatch.handedOff ? (
              <Tooltip content="The agent handed this work to a background agent. Silo reports its result here when it finishes.">
                <Badge tone="outline" size="sm">
                  handed off
                </Badge>
              </Tooltip>
            ) : dispatch.status === "failed" ? (
              <Badge tone={toolStatusTone(dispatch.status)} size="sm">
                {dispatch.status}
              </Badge>
            ) : null}
            {/* Only when the calls are *not* under this header: a count beside
              rows the reader can already see is noise, but a dispatch whose
              subagent reported in a later turn would otherwise look like it
              did nothing at all. */}
            {!hasWork && elsewhereCount > 0 ? (
              <Tooltip
                content={`${elsewhereCount} tool ${elsewhereCount === 1 ? "call" : "calls"} by this agent, shown later in the transcript`}
              >
                <span className="acp-chat__tool-delegated-count">
                  {elsewhereCount}
                </span>
              </Tooltip>
            ) : null}
          </div>
          {/* The summary belongs to the header, not to the body (Dave's call):
              a finished block's header and its status line are one unit, so
              they share one hover region and one click target. As plain text
              inside the already-clickable header it also stops being a second
              control that highlights on its own — and avoids a button nested
              in a `role="button"`. */}
          {summary !== undefined ? (
            <div className="acp-chat__delegated-group-summary">{summary}</div>
          ) : null}
        </div>
        {hasWork ? (
          <div className="acp-chat__delegated-group-body">
            {visible.map((item) => (
              <TranscriptRow
                key={item.key}
                entry={item}
                tools={tools}
                placement={IN_DELEGATED_GROUP}
              />
            ))}
            {!expanded && !finished && hiddenCount > 0 ? (
              <button
                type="button"
                className="acp-chat__delegated-group-more"
                onClick={toggle}
              >
                {hiddenCount} more, expand to see them all
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }
  if (entry.type === "tool-group") {
    const expanded = tools.expandedTools.has(entry.key);
    const toggle = () => tools.onToggleTool(entry.key);
    // Collapse completely once the run is over, exactly as a finished dispatch
    // block does (Dave's call). "Over" means closed *and* settled — see
    // `toolGroupCollapsed`; collapsing on "settled" alone made the block
    // flicker open and shut as the agent paused between calls.
    const settled = toolGroupCollapsed(entry);
    // "Most recent" is the end of the run — entries stream in chronological
    // order, so the calls still worth a glance without expanding are the
    // last ones, not the first.
    const visible = expanded
      ? entry.tools
      : settled
        ? []
        : entry.tools.slice(-TOOL_GROUP_INLINE_COUNT);
    const hiddenCount = entry.tools.length - visible.length;
    const summary =
      settled && !expanded ? toolGroupSummaryLabel(entry.tools) : undefined;
    return (
      <div
        key={entry.key}
        className="acp-chat__tool-group"
        data-expanded={expanded || undefined}
      >
        <div
          className="acp-chat__tool-group-head"
          data-interactive
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
          onClick={toggle}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggle();
            }
          }}
        >
          <div className="acp-chat__tool-group-head-row">
            <span className="acp-chat__tool-group-caret-slot">
              <CaretRight
                className="acp-chat__tool-group-caret"
                size="1em"
                aria-hidden="true"
              />
            </span>
            <span className="acp-chat__tool-group-label">
              {toolGroupLabel(entry)}
            </span>
          </div>
          {/* Part of the header, not the body — header and status line are one
              unit, sharing one hover region and one click target. */}
          {summary !== undefined ? (
            <div className="acp-chat__tool-group-summary">{summary}</div>
          ) : null}
        </div>
        {visible.length > 0 || (!expanded && !settled && hiddenCount > 0) ? (
          <div className="acp-chat__tool-group-body">
            {visible.map((tool) => (
              <TranscriptRow key={tool.key} entry={tool} tools={tools} />
            ))}
            {!expanded && !settled && hiddenCount > 0 ? (
              <button
                type="button"
                className="acp-chat__tool-group-more"
                onClick={toggle}
              >
                {hiddenCount} more, expand to see them all
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }
  if (entry.type === "question") {
    // The read-only twin of the live question card below (RFC 0062
    // follow-up). Deliberately *not* the same component: there is nothing to
    // answer here, and rendering real controls over a request that no longer
    // exists would offer the user an action that silently does nothing. The
    // prompts are shown and the options are not, for the same reason — a
    // choice nobody can pick is noise.
    const outcome = questionOutcome(entry.resolution);
    return (
      <div
        key={entry.key}
        className="acp-chat__question"
        data-settled
        data-resolution={entry.resolution}
      >
        <div className="acp-chat__question-title">{entry.message}</div>
        {/* `prompt`, not `title`: the title is a one-word header the bridge
            puts above the field ("Branch"), while the prompt is the question
            the agent actually asked. A row headed by the titles alone reads
            as a list of topics and never says what was wanted — caught live,
            2026-10-19. Only for a multi-question ask: a lone question's
            prompt repeats the message shown above. */}
        {entry.questions.length > 1 || entry.answers
          ? entry.questions.map((q) => {
              const said = entry.answers?.[q.id];
              return (
                <div key={q.id} className="acp-chat__question-asked">
                  {entry.questions.length > 1 ? (
                    <span className="acp-chat__question-asked-prompt">
                      {q.prompt}
                    </span>
                  ) : null}
                  {/* The pairing is the point: an answer alone ("develop") is
                      unreadable a screen later, and a question alone does not
                      say what the agent went away and acted on. */}
                  {entry.answers ? (
                    <span className="acp-chat__question-said">
                      {said ?? "Not answered"}
                    </span>
                  ) : null}
                </div>
              );
            })
          : null}
        {outcome !== undefined ? (
          <div className="acp-chat__question-outcome">{outcome}</div>
        ) : null}
      </div>
    );
  }
  if (entry.type === "plan") {
    return (
      <div key={entry.key} className="acp-chat__plan">
        <div className="acp-chat__plan-head">Plan</div>
        <ul className="acp-chat__plan-list">
          {entry.rows.map((row, i) => (
            <li
              key={`${entry.key}-${i}`}
              className="acp-chat__plan-row"
              data-status={row.status}
            >
              {row.content}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div
      key={entry.key}
      className="acp-chat__notice-line"
      data-tone={entry.tone}
    >
      {entry.text}
    </div>
  );
}

/**
 * {@link renderTranscriptEntry} as a memoized component — the unit React is
 * allowed to skip.
 *
 * Both props are stable for a row nothing happened to: `applyUpdate` shares
 * every entry it didn't patch, and the panel memoizes the {@link
 * ToolRowState} object. So the renders that have nothing to do with any
 * particular row — a workspace switch flipping `onScreen`, a chunk landing at
 * the bottom of a long transcript — reconcile one element per row and stop,
 * instead of rebuilding the whole transcript's subtree.
 *
 * `expandedTools` is deliberately passed as the whole set rather than a
 * per-row `expanded` boolean: a toggle is a rare, user-initiated render where
 * re-running every row is cheap (the markdown underneath is memoized on its
 * own text and stays cached), and threading one set is simpler than threading
 * a boolean through a folded group down to its members.
 */
const TranscriptRow = memo(function TranscriptRow({
  entry,
  tools,
  placement = EMPTY_PLACEMENT,
}: {
  entry: RenderEntry;
  tools: ToolRowState;
  /** Only a `"delegated-group"` block passes this, and always as one of the
   *  module constants above — so it stays identity-stable and the memo holds. */
  placement?: RowPlacement;
}) {
  return renderTranscriptEntry(entry, tools, placement);
});

/**
 * One turn — its user message, its folded body, and its footer — memoized on
 * {@link sameTurn}.
 *
 * `groupTurns` rebuilds every `Turn` object on each call, so the default
 * shallow compare would never hit; `sameTurn` compares the entries inside
 * instead, which do keep identity. That makes the folding work
 * ({@link foldToolRuns}) and the row reconciliation below it skippable for
 * every turn except the one currently streaming.
 */
const TranscriptTurn = memo(
  function TranscriptTurn({
    turn,
    tools,
    running,
    durationMs,
    startedAt,
  }: {
    turn: Turn;
    tools: ToolRowState;
    running: boolean;
    durationMs: number | undefined;
    startedAt: number | undefined;
  }) {
    const rest = useMemo(() => foldToolRuns(turn.rest), [turn.rest]);
    // `data-turn-key` is how the Prompt Rail finds a turn's row to scroll to —
    // the transcript carries no other DOM identity.
    return (
      <div className="acp-chat__turn" data-turn-key={turn.user?.key}>
        {turn.user ? <TranscriptRow entry={turn.user} tools={tools} /> : null}
        {rest.length > 0 ? (
          <div className="acp-chat__turn-body">
            {rest.map((e) => (
              <TranscriptRow key={e.key} entry={e} tools={tools} />
            ))}
          </div>
        ) : null}
        {/* The footer is per turn (RFC 0043 finding 1): "Worked for …"
            once this panel measured a duration for it, a live ticking
            readout for the turn currently streaming, and nothing for a
            leading (no user message) or journal-only turn — there's
            nothing this panel ever timed for either. */}
        {running ? (
          <div className="acp-chat__turn-footer" data-running>
            <ArrowsClockwise
              className="acp-chat__spin"
              size="1em"
              aria-hidden="true"
            />
            <LiveElapsed startedAt={startedAt ?? Date.now()} />
          </div>
        ) : durationMs !== undefined ? (
          <div className="acp-chat__turn-footer">
            {workedForLabel(durationMs)}
          </div>
        ) : null}
      </div>
    );
  },
  (a, b) =>
    a.tools === b.tools &&
    a.running === b.running &&
    a.durationMs === b.durationMs &&
    a.startedAt === b.startedAt &&
    sameTurn(a.turn, b.turn),
);

/** The densities whose width has to be measured — every one but the fallback,
 *  which always fits (see {@link TIGHTEST_DENSITY}). */
const MEASURED_DENSITIES = CONTROL_DENSITIES.filter(
  (d) => d !== TIGHTEST_DENSITY,
);

/**
 * Picks the control row's {@link ControlDensity} from the width it actually
 * has, and hands back the refs that do the measuring.
 *
 * The measurement can't come from the live row: its controls carry
 * `min-width: 0`, so flexbox shrinks them to fit instead of overflowing, and
 * `scrollWidth === clientWidth` no matter how cramped it gets. Instead the
 * panel renders one **probe** per measured density — the same markup, from the
 * same render function, inside a hidden `width: max-content` container — and
 * reads each probe's natural width. That keeps one source of truth for the
 * markup while still answering "what would this density need?".
 *
 * @returns `density` to render, plus `rowRef` (the live row, which supplies the
 * available width) and `probeRef` (the hidden container holding the probes, in
 * {@link MEASURED_DENSITIES} order).
 */
function useControlDensity(): {
  density: ControlDensity;
  rowRef: RefObject<HTMLDivElement | null>;
  probeRef: RefObject<HTMLDivElement | null>;
} {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const probeRef = useRef<HTMLDivElement | null>(null);
  const [density, setDensity] = useState<ControlDensity>("full");

  // A ref as well as state: the resize callback below is wired once, but the
  // hysteresis in `chooseControlDensity` needs whatever is on screen *now*.
  const densityRef = useRef(density);
  densityRef.current = density;

  useLayoutEffect(() => {
    const row = rowRef.current;
    const probeHost = probeRef.current;
    if (!row || !probeHost) return;

    const remeasure = () => {
      const required: DensityWidths = {};
      MEASURED_DENSITIES.forEach((d, i) => {
        const probe = probeHost.children[i];
        if (probe) required[d] = Math.ceil(probe.getBoundingClientRect().width);
      });

      const next = chooseControlDensity({
        available: Math.floor(row.getBoundingClientRect().width),
        required,
        current: densityRef.current,
      });
      if (next !== densityRef.current) setDensity(next);
    };

    remeasure();
    // Both sides of the comparison move: the row when the dock is resized, the
    // probes when the agent advertises a different set of controls or a label
    // changes length (a profile switch, a longer model name).
    const observer = new ResizeObserver(remeasure);
    observer.observe(row);
    observer.observe(probeHost);
    return () => observer.disconnect();
  }, []);

  return { density, rowRef, probeRef };
}

export function AcpChatPanel({
  api,
  params,
  workspaceId,
  onScreen,
  ctx,
}: DockPanelProps<AcpChatPanelParams> & { ctx: ExtensionContext }) {
  // This panel's own workspace, never "whichever one is active" — a
  // background workspace's dock stays mounted, so a re-render while the user
  // is elsewhere (e.g. an agent-activity update mid-turn) must not recompute
  // `cwd` off whatever workspace they've switched to. That mismatch fed the
  // connect effect's dependency array below, tearing the live session down
  // and reconnecting it under the wrong folder on every workspace switch.
  const ws = ctx.workspaces.getState();
  // The folder picked when this panel was started outranks the workspace's
  // primary one (RFC 0046) — that's the whole point in a multi-root workspace.
  // Safe in the connect effect's deps: it's a string compared by value, and the
  // write-back below stores the same value it read, so this is a fixed point.
  const cwd = resolveChatCwd(
    params.cwd,
    ws.all.find((w) => w.id === workspaceId)?.folder ?? "",
  );

  // Bumped to retry a failed connection (or a first one that found no profile).
  const [nonce, setNonce] = useState(0);
  // Read on every render rather than memoized: `list()` is already memoized
  // host-side and returns the same frozen array until the user edits their
  // profiles, so this is one `filter` over a handful of entries — and a
  // profile added on Settings → Agents while the panel is open shows up in the
  // picker without a nudge.
  const available = chatProfiles(ctx.agents.profiles.list());

  const [requestedId, setRequestedId] = useState(params.profileId);
  const profile: AgentProfileSummary | undefined = resolveChatProfile(
    available,
    requestedId,
  );
  const profileId = profile?.id;

  const [phase, setPhase] = useState<Phase>({ status: "connecting" });
  const [transcript, setTranscript] = useState<Transcript>(emptyTranscript);
  /** Host-reported working directory for this session — see the breadcrumb
   *  effect below. `undefined` until the session registers. */
  const [liveCwd, setLiveCwd] = useState<string | undefined>(undefined);
  // Latest `usage_update` reading, not folded into `transcript` — it isn't a
  // transcript row, it's a live header stat. Sender-optional: stays
  // `undefined` for the whole session on any agent that never sends one.
  //
  // Seeded from `params.usage` so a panel coming back from a restart shows the
  // reading its repainted transcript earned, rather than a blank until the
  // next turn ends (`usage_update` is per-turn — nothing re-sends it on
  // resume).
  const [usage, setUsage] = useState<AgentSessionUsage | undefined>(
    params.usage ?? undefined,
  );
  // Read by the connect effect, which must not take `usage` as a dependency:
  // that effect *is* the session's lifecycle, and re-running it on every
  // reading would tear the live session down mid-conversation.
  const usageRef = useRef(usage);
  usageRef.current = usage;
  // A local seq, not `toolCallId`: nothing stops an agent asking twice about
  // the same tool call, and two rows must never share a React key.
  const [permissions, setPermissions] = useState<PendingPermission[]>([]);
  const [questions, setQuestions] = useState<PendingQuestion[]>([]);
  const questionSeq = useRef(0);
  const permissionSeq = useRef(0);
  // Auto Accept (Dave's call, ported from Paseo): answers every permission
  // request itself instead of showing it. Off by default, and per-session —
  // deliberately not persisted the way `configOptionValues` is, so a
  // reconnect never silently carries a "stop asking me" choice forward. A
  // ref because `onPermission` below is wired once per connect, not
  // per-render, and needs the *current* value at request time.
  const [autoAccept, setAutoAccept] = useState(false);
  const autoAcceptRef = useRef(autoAccept);
  autoAcceptRef.current = autoAccept;
  const [agentName, setAgentName] = useState<string | undefined>();
  // The connected session's catalog key (`AgentSessionHandle.agentId`) — a
  // fallback for `profile.agentId` (same value) for the moments a session is
  // live but `profile` isn't resolved, e.g. reconnecting on a since-edited
  // profile id.
  const [agentId, setAgentId] = useState<string | undefined>();
  // The connected session's `AgentInfo.id`. Held in state (not just the handle
  // ref) because it is what the tab-chrome and title effects key on.
  const [sessionId, setSessionId] = useState<string | undefined>();
  const themeState = useServiceState(ctx.theme);
  const colorScheme = ctx.theme.resolve(themeState.activeId).base;
  const catalog = ctx.agents.catalog();
  // The profile pill's leading brand mark — `profile.agentId` resolves
  // before a session ever connects (RFC 0033's `resolveProfileAgentId`), so
  // the icon shows immediately rather than popping in once `connect()`
  // returns.
  const profileIcon = catalog.find(
    (a) => a.id === (profile?.agentId ?? agentId),
  )?.icon;
  // How this connection came to be (RFC 0042) — `"journal-only"` is the one
  // value that changes what the composer offers. Snapshotted once per
  // connect(); the panel doesn't need to react to it changing afterward.
  const [resumeOutcome, setResumeOutcome] =
    useState<AgentSessionHandle["resumeOutcome"]>("new");
  // Whether the connected agent supports `session/list` (Session Discovery,
  // RFC 0051) — gates the `/resume` reserved command's visibility. Snapshotted
  // once per connect(), same as `resumeOutcome`.
  const [canList, setCanList] = useState(false);
  // Why the next reconnect is happening — set by "Continue in a new session"
  // or by Clear (RFC 0048) just before bumping `nonce`, read and cleared at
  // the top of the connect attempt it triggers. A ref, not state: it must be
  // visible to that very effect run, with no extra render. `null` for a
  // remount or "Reconnect", which take the normal resume → load → journal
  // path.
  const restartIntentRef = useRef<{
    intent: RestartIntent;
    sessionId: string;
  } | null>(null);
  const [draft, setDraft] = useState(params.draft ?? "");
  // Mirrors `draft` into `params.draft` on a debounce — see
  // `DRAFT_SAVE_DEBOUNCE_MS`. `writtenDraftRef` starts at the value already in
  // `params` so mounting with a restored draft doesn't immediately re-write
  // the same value it just read.
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writtenDraftRef = useRef(params.draft ?? "");
  useEffect(() => {
    if (writtenDraftRef.current === draft) return;
    if (draftSaveTimerRef.current !== null) {
      clearTimeout(draftSaveTimerRef.current);
    }
    draftSaveTimerRef.current = setTimeout(() => {
      draftSaveTimerRef.current = null;
      writtenDraftRef.current = draft;
      api.updateParameters({ draft });
    }, DRAFT_SAVE_DEBOUNCE_MS);
    return () => {
      if (draftSaveTimerRef.current !== null) {
        clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
    };
  }, [api, draft]);
  // A draft pushed in from **outside** this panel — someone re-targeting this
  // tab with `ctx.layout.openPanel(kind, { draft }, { singleton: true })`,
  // which shallow-merges params into the panel that is already open. The
  // Local Web Viewer does this to send a second board item into a running
  // conversation.
  //
  // **Appended, never substituted.** The composer may hold something the user
  // is part-way through writing, and silently replacing it with text pushed
  // from a background surface would lose work with no way back. Appending is
  // always recoverable.
  //
  // The guard against our own mirror above is `writtenDraftRef`: that effect
  // records every value it writes into params, so a change still equal to it
  // is this panel's own save coming back, not a push. On mount the ref is
  // seeded with `params.draft`, which `useState` already consumed, so the
  // opening prompt is never appended to itself.
  useEffect(() => {
    const incoming = params.draft ?? "";
    if (!incoming || incoming === writtenDraftRef.current) return;
    writtenDraftRef.current = incoming;
    setDraft((cur) => appendPushedDraft(cur, incoming));
  }, [params.draft]);
  // ↑/↓ prompt history state, and the last Escape's timestamp for the
  // double-tap-to-clear gesture — a ref, since a timestamp on its own
  // doesn't need to trigger a render the way `historyNav` does.
  const [historyNav, setHistoryNav] = useState<HistoryNavState>(
    NOT_NAVIGATING_HISTORY,
  );
  const lastEscapeAtRef = useRef(0);
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [paletteDismissed, setPaletteDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  // The turn footer's "Worked for …" (RFC 0043 finding 1) — timing lives here,
  // not in `transcript-model.ts`, because a turn's start/end isn't part of the
  // wire protocol or the journal; it's only ever what this panel measured
  // itself. Keyed by the user message's own entry key (predicted via
  // `nextEntryKey` before `send()` appends it) rather than a turn index, so a
  // duration survives entries being re-grouped and never points at the wrong
  // turn. A turn with no entry here (a journal-restored one, or the very
  // first render of a still-running one) simply shows no footer.
  const [turnDurations, setTurnDurations] = useState<
    Readonly<Record<string, number>>
  >({});
  const turnStartRef = useRef<{ key: string; startedAt: number } | null>(null);
  // The agent process dying is not a separate channel — it lands on this
  // session's own `AgentInfo` as `activity: "error"`, exactly as it would for
  // a Terminal session. Reading it back through `ctx.agents` rather than
  // through a bespoke handle event is the observation-parity promise in
  // action, and it means the composer stops offering to send into a dead pipe.
  const [lost, setLost] = useState(false);
  // Whatever session controls the agent advertised (Cursor: mode + model;
  // Claude: permission mode only). Kept in sync with the handle — a mode the
  // agent moves itself lands here too.
  const [configOptions, setConfigOptions] = useState<
    readonly AgentSessionConfigOption[]
  >([]);
  // Snapshot every advertised control's current value into `params` (see
  // `AcpChatPanelParams.configOptionValues`) whenever it changes — the
  // user's own pick, or the agent moving one itself. Skipped while empty
  // (connecting, or between sessions) so a reconnect never overwrites the
  // choice it is trying to restore with nothing.
  useEffect(() => {
    if (configOptions.length === 0) return;
    const values: Record<string, string> = {};
    for (const opt of configOptions) values[opt.id] = opt.currentValue;
    api.updateParameters({ configOptionValues: values });
  }, [api, configOptions]);
  // Persist each Context reading as it arrives (see `AcpChatPanelParams.usage`).
  // Cheap to write on every change: `usage_update` is a per-turn frame, not a
  // stream, so this is one param write per turn — no debounce needed the way
  // `draft` needs one per keystroke. Skipped while unset so a reconnect's
  // clearing pass never overwrites a good reading with nothing; the paths that
  // genuinely empty the context write `null` themselves.
  useEffect(() => {
    if (!usage) return;
    api.updateParameters({ usage });
  }, [api, usage]);
  // The agent's slash commands (and, unmarked, its skills — RFC 0040): a live
  // snapshot backing the composer's `/` palette. Empty until the agent's
  // first `available_commands_update`, which is not guaranteed to ever come.
  const [commands, setCommands] = useState<readonly AgentCommand[]>([]);
  // Files staged for the next turn, sent as `resource_link` prompt blocks.
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  // Which tool rows are expanded (a tweak on top of RFC 0043) — collapsed by
  // default, toggled by clicking the row. Keyed by the entry's own key, not
  // `toolCallId`, matching how the transcript already keys everything else.
  const [expandedTools, setExpandedTools] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const toggleTool = useCallback((key: string) => {
    setExpandedTools((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  // Config options the agent advertised but then rejected a write for. An
  // advertisement is not a guarantee: `claude-agent-acp` lists a `fast` entry
  // its own handler answers `-32603 Unknown config option: fast` for. Once a
  // control is known not to work, stop offering it rather than leaving a
  // Select that only ever errors.
  const [deadConfigIds, setDeadConfigIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const handleRef = useRef<AgentSessionHandle | null>(null);
  // `reveal` is invoked long after the connect() that registered it, so it
  // reads the panel API through a ref rather than closing over one render's.
  const apiRef = useRef(api);
  apiRef.current = api;

  // Paint the transcript journal (RFC 0042) *before* connecting — a restored
  // panel shows its prior conversation immediately, independent of however
  // long `session/resume` / `session/load` takes. The connect effect below
  // paints its own (possibly more current — a `load`'s own replay lands
  // through it) copy of `handle.journal` once it resolves; this is only the
  // instant-paint half.
  //
  // Skipped for a pending Clear (`restartIntentRef.current.intent === "reset"`,
  // read here because this effect runs before the connect effect below
  // consumes it): `params.sessionId` still names the *old* session at this
  // point, and Clear discards that session's journal outright, so painting
  // it here would repaint the very transcript Clear just asked to empty —
  // right until the new session's own connect() replaces it, which read as
  // "clear doesn't happen until the new session initializes".
  useEffect(() => {
    if (!params.sessionId) return;
    if (shouldSkipInstantPaint(restartIntentRef.current?.intent ?? null)) {
      return;
    }
    let cancelled = false;
    void ctx.agents.sessions.readJournal(params.sessionId).then((journal) => {
      if (!cancelled) setTranscript(seedFromJournal(journal));
    });
    return () => {
      cancelled = true;
    };
    // Also re-runs on `nonce` (Reconnect / Continue in a new session), so a
    // manual reconnect gets the same instant paint a cold restart does.
    // Deliberately **not** keyed on the rest of the connect effect's
    // dependencies — this must run from whatever `params.sessionId` is right
    // now, before any connect() has had a chance to move it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, params.sessionId, nonce]);

  // --- the connection ------------------------------------------------------
  // Keyed on the profile: switching agents is a **teardown**, not a prop
  // change. The old process is reaped, the transcript is dropped, and a fresh
  // session is connected — the two conversations have nothing in common.
  useEffect(() => {
    if (!profileId) {
      setPhase({ status: "no-profile" });
      return;
    }
    let cancelled = false;
    const abortController = new AbortController();
    const subs: Disposable[] = [];
    // "Continue in a new session" (RFC 0042) and Clear (RFC 0048) set this
    // just before bumping `nonce` to force this reconnect past resume/load
    // and straight to a fresh `session/new` — carrying the journal for the
    // first, discarding it for the second. Consumed once: a later reconnect
    // (a crash, "Reconnect") goes through the normal resume → load → journal
    // flow again.
    const restart = restartIntentRef.current;
    restartIntentRef.current = null;
    setPhase({ status: "connecting" });
    setTranscript(emptyTranscript);
    // Unlike the transcript, the Context reading survives a reconnect that
    // resumes the same conversation — the context is still loaded, and nothing
    // will re-report it until the next turn ends. A genuinely fresh start
    // (Clear / "Continue in a new session") drops it — but the agent's
    // volunteered title (`seedTitle` below, see `seedTitleFor`) is not the
    // same rule: Clear alone drops it, since it alone discards the old
    // conversation's journal outright. "Continue in a new session" carries
    // that journal forward, so its title comes along too.
    if (carriesUsageForward(restart?.intent ?? null)) {
      setUsage(usageRef.current);
    } else {
      setUsage(undefined);
      // Clear the persisted copies too, not just the live ones. The write-back
      // effect skips an unset reading (so a reconnect can't blank a good
      // value), which means the emptying paths are the ones that have to say
      // so — otherwise closing and reopening the tab before the next turn
      // would seed Context (or the title) from the conversation Clear just
      // discarded.
      api.updateParameters({ usage: null, title: null, openUiPrimed: false });
      // Clear starts a fresh agent context, so the component library has to
      // be taught again (RFC 0067).
      openUiPrimedRef.current = false;
    }
    const seedTitle = seedTitleFor(params.title, restart?.intent ?? null);
    setPermissions([]);
    setAgentName(undefined);
    setAgentId(undefined);
    setSessionId(undefined);
    setResumeOutcome("new");
    setCanList(false);
    // A profile switch mid-turn abandons that turn's `prompt()` promise, whose
    // `finally` sees a different handle and leaves `busy` alone — so clear it
    // here or the composer keeps offering Stop for a session that is gone.
    setBusy(false);
    setLost(false);
    setConfigOptions([]);
    setDeadConfigIds(new Set());
    setAttachments([]);
    setCommands([]);
    setTurnDurations({});
    turnStartRef.current = null;
    setExpandedTools(new Set());

    // Restore a persisted session (RFC 0042 `ChatPanelState`) — `undefined`
    // for a brand-new panel, which is an ordinary `session/new`.
    // The restart's own id wins over the persisted one: a panel that has
    // connected but not yet written its `DockPanelRecord` still has a live
    // session (and a journal) to continue or clear.
    const restoreSessionId = restart?.sessionId ?? params.sessionId;
    const resume = restoreOptionFor(restoreSessionId, restart?.intent ?? null);

    // Rich UI blocks (RFC 0067): the component library is taught through the
    // agent's **system prompt** rather than the conversation, where it would
    // be recorded as the user's own words in every downstream transcript —
    // the agent's own session file included. Best effort: only some agents
    // honour the channel, so the handle reports whether it landed and
    // `deliverPrompt` falls back to an inline primer when it did not.
    //
    // Resolved before `connect` rather than passed as a promise, and behind a
    // dynamic import so the OpenUI runtime stays off the path of every panel
    // that never draws a block. The await costs one module load, and only
    // when the setting is on.
    void (async () => {
      // With "Rich UI blocks" on, the legacy fence route still needs the full
      // ~4,000-token palette up front. Off — the default, and the direction —
      // the agent gets a ~30-token pointer at the `render_ui` tools instead,
      // and pulls the palette itself only if it decides to draw. The host
      // delivers either through `_meta.systemPrompt.append`, and only to an
      // agent the catalog records as honouring it (claude alone), so this
      // costs nothing anywhere else.
      const systemPromptAppend = chatPanelSettingsService.getState()
        .richUiBlocks
        ? (await import("./openui/primer")).openUiPrimer()
        : RENDER_UI_SYSTEM_PROMPT_POINTER;
      if (cancelled) return;
      await ctx.agents.sessions
        .connect(profileId, {
          systemPromptAppend,
          cwd,
          resume,
          // This panel's own workspace, never "whichever one is active": a
          // background workspace's dock stays mounted, so a session connecting
          // (or reconnecting) while the user is elsewhere would otherwise be
          // filed under the workspace they are standing in — and would move
          // again on the next restart, when it is restored from its panel's
          // record. Caught by the restart-fidelity suite, 2026-09-10.
          ...(workspaceId ? { workspaceId } : {}),
          // The last title this session showed, painted immediately while
          // reconnecting (RFC 0042) — `initialize` alone can take several
          // seconds, and without this the tab, workspace row, and Agents
          // navigator all sit on the plain profile label until it resolves,
          // even though the agent's own title from before the app closed was
          // already known. `undefined` for a genuinely fresh start (see
          // `seedTitle` above) — Clear has nothing to paint ahead of, and
          // painting the old title would un-clear the tab it just reset.
          title: seedTitle,
          // `ctx.agents.reveal(id)` — from the Agents navigator, a command, a
          // notification — activates the workspace and then calls this, so a
          // kind-agnostic caller focuses this transcript without knowing it is
          // one.
          reveal: () => apiRef.current.setActive(),
          // Lets the effect cleanup abort a connect that is still in the
          // multi-step handshake (initialize → session/new or session/resume).
          // Without this, re-running the effect mid-handshake (nonce bump,
          // profile switch, unmount) leaves the spawned backend alive with no
          // owner — the root cause of the ACP backend accumulation bug.
          signal: abortController.signal,
        })
        .then((handle) => {
          // A profile switch (or a closed panel) that lands mid-handshake still
          // owes the agent process a kill — otherwise it orphans.
          if (cancelled) {
            handle.dispose();
            return;
          }
          handleRef.current = handle;
          // The system prompt carries the component library for this session,
          // so the inline fallback must not also send it (RFC 0067).
          if (handle.systemPromptApplied) openUiPrimedRef.current = true;
          // Paint prior turns before subscribing to live ones — the journal
          // (RFC 0042), whether from a `resume` reconnect (no replay: this is
          // the only record) or a `"journal-only"` degraded session.
          setTranscript(seedFromJournal(handle.journal));
          subs.push(
            handle.onUpdate((update) => {
              setTranscript((t) => applyUpdate(t, update));
              if (update.kind === "usage_update" && update.usage) {
                setUsage(update.usage);
              }
            }),
          );
          subs.push(
            handle.onPermission((request) => {
              if (autoAcceptRef.current) {
                const optionId = autoAcceptOptionId(request.options);
                if (optionId !== undefined) {
                  request.respond(optionId);
                  return;
                }
                // A genuine chooser (or no allow option at all) — nothing
                // safe to guess, so it still surfaces below like normal.
              }
              setPermissions((prev) => [
                ...prev,
                { key: `p${++permissionSeq.current}`, request },
              ]);
            }),
          );
          subs.push(
            // Auto Accept deliberately does **not** apply here (RFC 0047 is
            // permission-only): there is no safe answer to invent for a
            // question, and guessing would record words the user never said as
            // the tool's answer.
            handle.onElicitation((request) => {
              setQuestions((prev) => [
                ...prev,
                {
                  key: `q${++questionSeq.current}`,
                  request,
                  form: initialFormState(),
                  activeId: request.questions[0]?.id ?? "",
                  customChosen: new Set<string>(),
                },
              ]);
            }),
          );
          setAgentName(handle.agentName);
          setAgentId(handle.agentId);
          setSessionId(handle.id);
          setResumeOutcome(handle.resumeOutcome);
          setCanList(handle.canList);
          setConfigOptions(handle.configOptions);
          subs.push(
            handle.onConfigOptionsChanged(() =>
              setConfigOptions(handle.configOptions),
            ),
          );
          // Reassert this tab's last-known config choices — a resumed session
          // is a *new* agent process with no memory of the mode/model the old
          // one was left on (see `AcpChatPanelParams.configOptionValues`).
          // Only for a value the fresh session still actually offers; an
          // agent that rejects it lands in `deadConfigIds`, same as a live
          // pick that fails.
          const desiredConfig = params.configOptionValues;
          if (desiredConfig) {
            for (const opt of handle.configOptions) {
              const want = desiredConfig[opt.id];
              if (
                want !== undefined &&
                want !== opt.currentValue &&
                opt.options.some((c) => c.value === want)
              ) {
                handle.setConfigOption(opt.id, want).catch(() => {
                  setDeadConfigIds((prev) => new Set(prev).add(opt.id));
                });
              }
            }
          }
          setCommands(handle.commands);
          subs.push(
            handle.onCommandsChanged(() => setCommands(handle.commands)),
          );
          // Persist the identity to restore next time — keyed on the handle's
          // own `sessionId`, which may not be what was asked for (`session/load`
          // adopting a fresh id; a `startFresh` continuation deliberately
          // keeping the original — see `session-restore.ts`).
          apiRef.current.updateParameters(
            panelStateAfterConnect(profileId, handle, cwd),
          );
          setPhase({ status: "ready" });
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setPhase({ status: "error", message: errorMessage(err) });
        });
    })();

    return () => {
      cancelled = true;
      // Abort any in-flight handshake (initialize → session/new or
      // session/resume). Must fire before handle?.dispose() so the service
      // can kill the process even when connect() hasn't resolved yet and
      // handleRef.current is still null.
      abortController.abort();
      for (const sub of subs) sub.dispose();
      const handle = handleRef.current;
      handleRef.current = null;
      // Reap the process for a successfully-connected session (the abort
      // above covers the in-flight case; this covers the already-resolved one).
      handle?.dispose();
    };
    // Deliberately **not** keyed on `params.sessionId`: this effect is what
    // writes it (via `updateParameters` above), and re-running on every write
    // would tear a freshly-connected session down to reconnect it right back.
    // `nonce` covers every case where a reconnect using the *current*
    // `params.sessionId` is wanted (Reconnect, Continue in a new session).
    // `workspaceId` never changes for a mounted panel — a panel does not move
    // workspaces — so it costs nothing here and keeps the lint rule honest.
  }, [ctx, profileId, cwd, nonce, workspaceId]);

  // ## The panel is a subject of agent chrome, not an author of it
  //
  // One declaration — `api.setAgentSession(id)` — tells the host what this tab
  // is showing, and everything that used to be hand-rolled here follows from
  // it: the activity badge and the brand icon are painted by whoever observes
  // `ctx.agents` (`silo.agents`, or a replacement), which is also what makes
  // them honour that extension's icon-mode and focus-behaviour settings; and
  // the host can tell whether the user is looking at this session, so it never
  // raises attention for a finish they watched. The panel used to acknowledge
  // itself on becoming visible, which was a consumer reimplementing a host
  // rule from the outside.
  //
  // Its *contents* stay its own — that is what `ctx.agents.sessions` is for.
  // Its tab chrome is not its business.
  useEffect(() => {
    if (!sessionId) return;
    api.setAgentSession(sessionId);
    return () => api.setAgentSession(null);
  }, [api, sessionId]);

  // The cwd line in the host-drawn strip (RFC 0039). Same fact the panel used
  // to hand a `<Breadcrumb>` it imported; now it states it and the dock frame
  // draws it.
  //
  // `AgentInfo.cwd` is the session's *current* location and the session root is
  // the baseline it is relative to, so a worktree the agent moved into renders
  // as a deeper path under the root rather than as a second, competing crumb.
  // A checkout outside the root (`git worktree add ../name`) falls through to
  // the absolute path, which is long but true.
  const crumbPath = liveCwd ?? cwd;
  useEffect(() => {
    api.setBreadcrumb(
      cwd
        ? { filePath: crumbPath, workspaceFolder: cwd, leafIcon: "folder" }
        : null,
    );
    return () => api.setBreadcrumb(null);
  }, [api, cwd, crumbPath]);

  // The tab label is `AgentInfo.title` — host-computed, so the dock tab, the
  // workspace status row and the navigator row are the same string from the
  // same source. `params.title` is only a **seed** for before the session
  // exists: whoever opened the panel (the `+` menu's profile list,
  // `core.newAgent.<id>`) supplies the profile's label so the tab is never
  // briefly nameless.
  //
  // The agent process dying is not a separate channel either — it lands on
  // this same `AgentInfo` as `activity: "error"`, so `lost` reads off the one
  // snapshot and the composer stops offering to send into a dead pipe.
  useEffect(() => {
    const read = (all: readonly AgentInfo[]) => {
      const info = sessionId ? all.find((a) => a.id === sessionId) : undefined;
      setLost(info?.activity === "error");
      // Where the session is *working*, which is not always where it started:
      // an agent can relocate into a git worktree mid-session. The host owns
      // that derivation (it is the only side that can confirm a directory is a
      // real checkout), so the panel states nothing and renders one field.
      setLiveCwd(info?.cwd);
      api.setTitle(info?.title ?? params.title ?? profile?.label ?? "Agent");
      // Keep `DockPanelState` current with whatever this session's *live*
      // identity is, so the next restart's placeholder (RFC 0042 — painted
      // before `connect()`'s handshake even resolves) shows the real thing
      // instead of the plain profile label. Two independent facts can each
      // have moved: the agent's own volunteered title (a
      // `session_info_update` — never persisted before this, so it never
      // survived a restart even though it stuck around for the rest of the
      // live session), and the id itself (an in-place `ctx.agents.resume(id)`
      // — a reconnect that doesn't remount this panel, e.g. from the Agents
      // navigator — can adopt a new `session/load` id after this handle was
      // returned).
      const patch: {
        profileId?: string;
        sessionId?: string;
        cwd?: string;
        title?: string;
      } = {};
      if (info?.title && info.title !== params.title) patch.title = info.title;
      if (info?.sessionId && profileId && info.sessionId !== params.sessionId) {
        patch.profileId = profileId;
        patch.sessionId = info.sessionId;
        patch.cwd = cwd;
      }
      if (Object.keys(patch).length > 0) api.updateParameters(patch);
    };
    const sub = ctx.agents.subscribe(read, { allWorkspaces: true });
    read(ctx.agents.getState({ allWorkspaces: true }));
    return () => sub.dispose();
  }, [
    ctx,
    api,
    sessionId,
    params.title,
    params.sessionId,
    profile?.label,
    profileId,
    cwd,
  ]);

  /**
   * **Clear** — the session reset (RFC 0048), behind ⌘⇧K, the transcript
   * context menu, and a typed `/clear` alike. Ends this session, starts a new
   * one on the same profile and folder, and discards the transcript journal
   * the old one was writing.
   *
   * Nothing is repainted here: the reconnect effect below already resets the
   * transcript, permissions, commands, config options, attachments and turn
   * state on every run, so bumping `nonce` *is* the empty transcript. A
   * panel-local `setTranscript(emptyTranscript)` would only blank the view
   * while the agent and the journal remembered everything — which is the
   * behavior this replaced.
   */
  // Whether there is a session to reset at all — the same test `resetSession`
  // makes, hoisted so the menu row and the shortcut can stay quiet without it.
  const canReset = Boolean(params.sessionId ?? sessionId);

  const resetSession = useCallback(() => {
    // The persisted id first, the live one as the fallback for a session that
    // has connected but whose panel record has not been written yet. With
    // neither there is no journal and no agent context to clear, so a reset
    // would just be a reconnect.
    const target = params.sessionId ?? sessionId;
    if (!target) return;
    restartIntentRef.current = { intent: "reset", sessionId: target };
    setNonce((n) => n + 1);
  }, [params.sessionId, sessionId]);

  /**
   * The gesture behind every Clear Session entry point: confirm, then reset.
   *
   * The confirmation is the *entry point's* job, not `resetSession`'s — the
   * reconnect effect must be able to run a reset it has already been told to
   * do without asking again. Every gesture goes through here (⌘⇧K, the menu
   * row, and a typed `/clear` alike) so "do I get asked?" never depends on
   * which one the user reached for, the same reason R1 gave them one reset
   * path in the first place.
   *
   * Skipping the dialog is a persisted preference, not a modifier: it is set
   * from the dialog's own "Don't ask again" box and turned back on at
   * Settings → Agents → Chat, so it is never a one-way door.
   */
  const requestReset = useCallback(async (): Promise<boolean> => {
    if (!canReset) return false;
    if (!chatPanelSettingsService.getState().confirmBeforeClear) {
      resetSession();
      return true;
    }
    const choice = await ctx.ui.showModal<ClearSessionChoice | undefined>(
      (close) => (
        <ClearSessionDialog
          journalIsOnlyCopy={isReadOnly(resumeOutcome)}
          close={close}
        />
      ),
      {
        title: "Clear session?",
        size: "sm",
        dismissible: true,
        ariaLabel: "Clear session?",
      },
    );
    if (!choice) return false;
    if (choice.dontAskAgain) {
      chatPanelSettingsService.set({ confirmBeforeClear: false });
    }
    resetSession();
    return true;
  }, [canReset, ctx, resetSession, resumeOutcome]);

  /**
   * Session Discovery (RFC 0051) — `/resume` opens a picker of the agent's
   * other sessions (via `session/list`, scoped to this panel's own `cwd`) and
   * reconnects this panel to the one picked. Same mechanism as "Continue in a
   * new session": stash the target on `restartIntentRef` and bump `nonce`,
   * letting the connect effect's existing resume path do the rest.
   */
  const requestResume = useCallback(async (): Promise<boolean> => {
    const handle = handleRef.current;
    if (!handle?.canList) return false;
    const picked = await ctx.ui.showModal<AgentSessionSummary | undefined>(
      (close) => (
        <ResumeSessionDialog
          listSessions={() => handle.listSessions()}
          currentSessionId={handle.sessionId}
          cwd={cwd}
          close={close}
        />
      ),
      {
        title: "Resume a session",
        size: "md",
        dismissible: true,
        ariaLabel: "Resume a session",
      },
    );
    if (!picked) return false;
    restartIntentRef.current = {
      intent: "resume-other",
      sessionId: picked.sessionId,
    };
    setNonce((n) => n + 1);
    return true;
  }, [ctx, cwd]);

  // --- sending -------------------------------------------------------------
  // Whether this *session* has been taught the component library (RFC 0067).
  // Seeded from the persisted panel state rather than tracked per handle: a
  // reconnect makes a new handle but resumes the same agent context, so
  // priming again only duplicates five pages in the agent's transcript.
  // Cleared with the session itself — see the `/clear` reset below.
  const openUiPrimedRef = useRef<boolean>(params.openUiPrimed === true);
  /**
   * Deliver one prompt turn: append the user's entry, prime the session for
   * rich UI blocks if it has not been primed, send, and settle the turn.
   *
   * Extracted from `send` so a **form submit inside a rich block** (RFC 0067)
   * reaches exactly the same path. A form's answers are a turn like any
   * other — the alternative was a second, drifting copy of the priming and
   * turn-settling logic for a caller that is not the composer.
   */
  const deliverPrompt = useCallback(
    async (text: string, files: readonly Attachment[]) => {
      const handle = handleRef.current;
      if (!handle) return;
      // Predicted before the append below runs (RFC 0043 finding 1) — this
      // turn's footer is keyed to the user message's own entry key.
      turnStartRef.current = {
        key: nextEntryKey(transcript),
        startedAt: Date.now(),
      };
      setTranscript((t) =>
        appendUserMessage(
          t,
          text,
          files.map((f) => f.name),
        ),
      );
      setBusy(true);
      // Rich UI blocks (RFC 0067): the agent learns the component library in
      // this session's first prompt. On the wire only — the transcript entry
      // above shows what the user typed.
      const richUiBlocks = chatPanelSettingsService.getState().richUiBlocks;
      const alreadyPrimed = openUiPrimedRef.current;
      const primed = primePromptText({
        text,
        enabled: richUiBlocks,
        alreadyPrimed,
        // The primer module pulls the OpenUI runtime in — loaded only when it
        // is about to be sent.
        primer:
          richUiBlocks && !alreadyPrimed
            ? (await import("./openui/primer")).openUiPrimer()
            : "",
      });
      if (primed.primed) {
        openUiPrimedRef.current = true;
        api.updateParameters({ openUiPrimed: true });
      }
      const wireText = primed.text;
      const blocks: AgentPromptBlock[] = [
        ...files.map(
          (f): AgentPromptBlock => ({
            type: "resource_link",
            uri: f.uri,
            name: f.name,
          }),
        ),
        ...(wireText ? [{ type: "text" as const, text: wireText }] : []),
      ];
      try {
        const { stopReason } = await handle.prompt(blocks);
        const notice = stopReasonNotice(stopReason);
        if (notice) {
          setTranscript((t) => appendNotice(t, notice.tone, notice.text));
        }
      } catch (err) {
        setTranscript((t) => appendNotice(t, "error", errorMessage(err)));
      } finally {
        // The panel may have been torn down mid-turn; the state setters are
        // no-ops then, but `busy` must not be left stuck for a live one.
        if (handleRef.current === handle) setBusy(false);
        // Whatever ended the turn — success, an error like the upstream
        // connection dropping while a permission request sat unanswered, or a
        // cancel — any tool call still mid-flight gets no final update from a
        // dead stream, and any permission request or question from it can no
        // longer be answered into anything. Only one turn runs at a time, so
        // all three are unconditionally this turn's own leftovers, not a later
        // one's.
        setTranscript((t) => closeDanglingTools(t));
        setPermissions([]);
        setQuestions([]);
        const started = turnStartRef.current;
        if (started) {
          const durationMs = Date.now() - started.startedAt;
          setTurnDurations((prev) => ({ ...prev, [started.key]: durationMs }));
          turnStartRef.current = null;
        }
      }
    },
    [transcript],
  );

  const send = useCallback(async () => {
    const handle = handleRef.current;
    const text = draft.trim();
    const files = attachments;
    // `/clear` is reserved (RFC 0048): Silo answers it with a session
    // reset and the agent never sees it, so what the user typed matches what
    // happens whichever agent is connected — and the journal goes with the
    // agent's context, which an agent's own `/clear` leaves behind. The
    // precedence — a reset outranks the send guard rather than sitting
    // behind it — lives in `composerSubmitAction`, so the typed entry point
    // reaches the same `resetSession()` on the same `canReset` gate as ⌘⇧K
    // and the tab menu (R1: one implementation of clear).
    const action = composerSubmitAction({
      draft,
      reservedKind: reservedCommandForDraft(text, { canList }),
      canReset,
      canList,
      hasHandle: Boolean(handle),
      busy,
      ready: phase.status === "ready",
      lost,
      attachmentCount: files.length,
    });
    if (action === "none") return;
    if (action === "reset") {
      // The draft is cleared only once the reset is confirmed — cancelling
      // leaves the typed `/clear` in the composer to edit or re-send, rather
      // than swallowing it on the user's behalf.
      const confirmed = await requestReset();
      if (!confirmed) return;
      setDraft("");
      setHistoryNav(NOT_NAVIGATING_HISTORY);
      setAttachments([]);
      return;
    }
    if (action === "resume-picker") {
      // Same shape as reset above: the draft survives a cancelled picker so
      // the typed `/resume` stays there to edit or re-send.
      const picked = await requestResume();
      if (!picked) return;
      setDraft("");
      setHistoryNav(NOT_NAVIGATING_HISTORY);
      setAttachments([]);
      return;
    }
    // Narrowing only — `action === "send"` already implies `hasHandle`.
    if (!handle) return;
    setDraft("");
    setHistoryNav(NOT_NAVIGATING_HISTORY);
    setAttachments([]);
    await deliverPrompt(text, files);
  }, [
    draft,
    busy,
    attachments,
    transcript,
    phase.status,
    lost,
    canReset,
    canList,
    requestReset,
    requestResume,
    deliverPrompt,
  ]);

  const answer = useCallback((pending: PendingPermission, optionId: string) => {
    pending.request.respond(optionId);
    setPermissions((prev) => removeByKey(prev, pending.key));
  }, []);

  /**
   * Edit one open question's form without touching any other.
   *
   * Matched on `key`, never on object identity. Two of these can run from one
   * handler — picking an option both clears the typed answer and moves the
   * selection — and the first replaces the entry, so an identity check in the
   * second would no longer match anything and that update would vanish. That
   * is exactly what made every radio but "Other" unclickable.
   */
  const editQuestion = useCallback(
    (
      pending: PendingQuestion,
      edit: (form: QuestionFormState) => QuestionFormState,
    ) => {
      setQuestions((prev) =>
        patchByKey(prev, pending.key, (q) => ({ ...q, form: edit(q.form) })),
      );
    },
    [],
  );

  /** Switch which question's tab is showing, without touching its answers. */
  const selectQuestionTab = useCallback(
    (pending: PendingQuestion, activeId: string) => {
      setQuestions((prev) =>
        patchByKey(prev, pending.key, (q) => ({ ...q, activeId })),
      );
    },
    [],
  );

  /** Open or close one question's free-text box. */
  const toggleQuestionCustom = useCallback(
    (pending: PendingQuestion, id: string, next: boolean) => {
      setQuestions((prev) =>
        patchByKey(prev, pending.key, (q) => ({
          ...q,
          customChosen: setCustomChosen(q.customChosen, id, next),
        })),
      );
    },
    [],
  );

  /**
   * Answer a question and retire its card. `respond` / `decline` / `cancel`
   * are idempotent on the request itself, so a double click cannot send twice;
   * dropping the card here is what stops it being *shown* twice.
   */
  const answerQuestion = useCallback(
    (pending: PendingQuestion, action: "send" | "skip" | "cancel") => {
      if (action === "send") {
        pending.request.respond(
          effectiveAnswers(
            pending.form,
            pending.request.questions,
            pending.customChosen,
          ),
        );
      } else if (action === "skip") pending.request.decline();
      else pending.request.cancel();
      setQuestions((prev) => removeByKey(prev, pending.key));
    },
    [],
  );

  const stageAttachments = useCallback((incoming: readonly Attachment[]) => {
    setAttachments((prev) => addAttachments(prev, incoming));
  }, []);

  const attachFile = useCallback(async () => {
    const picked = await ctx.ui.pickFile({ defaultPath: cwd || undefined });
    if (!picked) return;
    stageAttachments([toAttachment(picked)]);
  }, [ctx, cwd, stageAttachments]);

  const pickCommand = useCallback((command: AgentCommand) => {
    const next = draftAfterCommandPick(command);
    setDraft(next);
    setPaletteDismissed(false);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
    });
  }, []);

  // Switching the profile is a teardown — the agent is reaped and the
  // transcript dropped (see the connect effect). A menu pick in a composer
  // does not look like that, so anything worth losing gets a confirmation
  // first; `confirmProfileSwitch` owns the rule and returns `null` when the
  // switch is free. Declining touches no state, and the profile MenuButton's
  // label is derived from `profileId` on every render, so it snaps back to
  // the live agent on its own.
  const switchProfile = useCallback(
    async (nextId: string) => {
      if (nextId === profileId) return;
      const ask = confirmProfileSwitch(
        transcript,
        busy,
        profile?.label ?? agentName ?? "The agent",
      );
      if (ask && !(await ctx.ui.confirm(ask))) return;
      // The tab remembers the choice, so reopening it comes back on the same
      // agent. The effect above does the teardown. `sessionId` is cleared,
      // not carried over — a session belongs to the agent that created it,
      // and resuming an unrelated one under a different profile is not a
      // thing `session/resume` / `session/load` are defined for.
      setRequestedId(nextId);
      api.updateParameters({
        profileId: nextId,
        sessionId: null,
        // The new agent's transcript is empty; it should follow its own stream
        // rather than inherit an offset measured against the old one.
        scrollTop: 0,
        scrollPinned: true,
        // A Context reading belongs to the session that reported it, and the
        // window it was measured against is the old model's. Cleared with
        // `sessionId` for the same reason.
        usage: null,
      });
    },
    [ctx, api, profileId, transcript, busy, agentName, profile?.label],
  );

  const setConfigOption = useCallback((id: string, value: string) => {
    handleRef.current?.setConfigOption(id, value).catch((err) => {
      setTranscript((t) => appendNotice(t, "error", errorMessage(err)));
      // The agent advertised this control but will not accept a write for it
      // — drop it so the user is not left poking a control that only errors.
      setDeadConfigIds((prev) => new Set(prev).add(id));
    });
    // Picking mode/model/effort from the menu should feel like a composer
    // option, not a navigation away from it — the next keystroke should go
    // straight back to typing, not land on the pill button the menu closed
    // onto. `requestAnimationFrame`, same as `pickCommand` above, so this
    // runs after the menu's own close-time focus return.
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  // `resumeOutcome === "journal-only"` (RFC 0042): the agent could resume
  // neither over `session/resume` nor `session/load`. There is no live
  // session to prompt — the transcript above is the journal alone — so the
  // composer offers one thing: start a new one, same panel and profile,
  // continuing the same journal. The connect effect's own
  // `panelStateAfterConnect` call persists whatever *new* id that connect
  // gets — never the one already known to be unresumable.
  const readOnly = isReadOnly(resumeOutcome);
  const inputEnabled = composerInputEnabled(lost, readOnly);

  const pasteClipboardFiles = useCallback(
    async (files: File[]) => {
      try {
        const dir = await ctx.storage.workspaceDir(workspaceId);
        const stamp = Date.now();
        const incoming: Attachment[] = [];
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (!file) continue;
          const name = pastedFileName(file.name, file.type);
          const dest = pastedFilePath(dir, name, stamp + i);
          await ctx.files.writeBytes(dest, await file.arrayBuffer());
          incoming.push(toAttachment(dest));
        }
        stageAttachments(incoming);
      } catch (err) {
        setTranscript((t) => appendNotice(t, "error", errorMessage(err)));
      }
    },
    [ctx, workspaceId, stageAttachments],
  );

  const onComposerPaste = useCallback(
    (e: ClipboardEvent<HTMLTextAreaElement>) => {
      if (!inputEnabled) return;
      const data = e.clipboardData;
      if (!data) return;
      const files = filesFromDataTransfer(data);
      const classified = classifyClipboardPaste({
        getData: (type) => data.getData(type),
        fileCount: files.length,
      });
      if (classified.kind === "none") return;
      e.preventDefault();
      if (classified.kind === "paths") {
        stageAttachments(classified.paths.map(toAttachment));
        return;
      }
      void pasteClipboardFiles(files);
    },
    [inputEnabled, stageAttachments, pasteClipboardFiles],
  );
  const canSend = composerCanSend({
    ready: phase.status === "ready",
    lost,
    draft,
    attachmentCount: attachments.length,
  });
  const connecting = composerShowConnecting(phase.status);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Grows the composer with the draft, up to a cap — before paint, so there
  // is never a flash of the wrong height. Resetting to "auto" first is what
  // lets it *shrink* back down too (e.g. on Send clearing the draft):
  // `scrollHeight` only ever reports a size at least as tall as whatever
  // height is already set, so skipping the reset would ratchet upward only.
  // Skipped while backgrounded: a hidden dock tab (`display: none`) reports
  // `scrollHeight` 0, which would collapse the textarea (e.g. on a hot
  // reload that re-runs this effect for every mounted panel, not just the
  // active one) — `onScreen` in the deps re-measures correctly once this
  // panel is shown again.
  useLayoutEffect(() => {
    if (!onScreen) return;
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${composerTextareaHeightPx(el.scrollHeight)}px`;
  }, [draft, onScreen]);

  // Entry focus: the composer is the one thing this panel has to type into, so
  // it takes the caret whenever the user enters the panel — on activation and
  // on a click of an already-active tab alike. The hook owns both signals and
  // the guarded frame retry that wins dockview's focus shuffle (RFC 0049); a
  // disabled composer makes `focus()` a no-op, so a lost/read-only session
  // needs no extra guard here.
  const focusComposer = usePanelEntryFocus(api, {
    focus: () => inputRef.current?.focus(),
    isFocused: () => document.activeElement === inputRef.current,
  });

  // The moment the composer accepts input is neither a mount nor an
  // activation, so it's the one entry point the hook can't see: drive it
  // imperatively. Fires on create — the input is enabled during connect, so
  // you can draft before the agent is live — and again if a read-only or lost
  // session becomes writable.
  useEffect(() => {
    if (inputEnabled) focusComposer();
  }, [inputEnabled, focusComposer]);

  // What a rendered rich block can ask of this panel (RFC 0067): a tab of its
  // own, and a `@ToAssistant` message — which lands in the composer rather
  // than being sent, so the user sees what a button is about to say.
  const openUiHost = useMemo<OpenUiHost>(
    () => ({
      scheme: ctx.theme.resolve(themeState.activeId).colorScheme,
      openInTab: (source, title) =>
        ctx.layout.openPanel(OPENUI_PANEL_KIND, { source, title, workspaceId }),
      toAssistant: (message) => {
        setDraft(message);
        setHistoryNav(NOT_NAVIGATING_HISTORY);
        focusComposer();
      },
      // `cwd` is this panel's own working directory, which is the only root a
      // block may read an image from (RFC 0067).
      loadImage: (relativePath) => loadBlockImage(relativePath, cwd, ctx.files),
      submitForm: (message) => {
        void deliverPrompt(message, []);
      },
    }),
    [ctx, cwd, deliverPrompt, focusComposer, themeState.activeId],
  );

  const continueInNewSession = useCallback(() => {
    const target = params.sessionId ?? sessionId;
    if (!target) return;
    restartIntentRef.current = { intent: "continue-fresh", sessionId: target };
    setNonce((n) => n + 1);
  }, [params.sessionId, sessionId]);

  // The `/` command palette (RFC 0040) — a filtered list on `session.commands`
  // while the draft is authoring a command name, no raw read. `commandQuery`
  // is `undefined` once a space follows the `/` (the user is now typing the
  // argument), which also closes the palette.
  const commandQuery = commandQueryFromDraft(draft);
  const paletteCommands =
    commandQuery !== undefined
      ? filterCommands(
          withReservedCommands(commands, { canList }),
          commandQuery,
        )
      : [];
  const showPalette =
    paletteCommands.length > 0 &&
    !paletteDismissed &&
    phase.status === "ready" &&
    !lost &&
    !readOnly;
  // Hide the Auto Accept toggle whenever the agent already advertises its
  // own full-bypass mode (Claude's) — see `agentHasBypassMode`.
  const showAutoAccept = !agentHasBypassMode(configOptions);
  const activePaletteIndex = clampPaletteIndex(
    paletteIndex,
    paletteCommands.length,
  );
  const paletteKey = paletteCommands.map((c) => c.name).join("\0");

  useEffect(() => {
    setPaletteIndex(0);
  }, [paletteKey]);

  useEffect(() => {
    setPaletteDismissed(false);
  }, [commandQuery]);

  const paletteRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!showPalette) return;
    paletteRef.current
      ?.querySelector<HTMLElement>('[data-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [showPalette, activePaletteIndex]);

  // --- transcript scroll ---------------------------------------------------
  // **This panel mounts once and stays mounted for as long as its tab exists.**
  // dockview renders React panels through a portal into a `<div>` it owns, and
  // deselecting a tab only *detaches* that div: with the default
  // `renderer: "onlyWhenVisible"`, `ContentContainer.renderPanel` does
  // `removeChild` on the outgoing panel and `appendChild` on the incoming one
  // — never a teardown, so the portal (and every ref and piece of state
  // below) survives untouched. Backgrounding a workspace doesn't even do that;
  // its dock stays in the tree behind `visibility: hidden`.
  //
  // So there is no remount for a restore to hang off. That is what sank both
  // earlier attempts at this feature: the restore effect ran exactly once, at
  // panel creation, when there was nothing to restore. What actually goes
  // wrong is narrower — **detaching an element from the document discards its
  // `scrollTop`** — so the transcript comes back at 0 with all of its React
  // state still perfectly intact.
  //
  // Two rules follow, and they are the whole design:
  //
  // 1. Re-assert the remembered position on every transition back **on
  //    screen** — `onScreen` (`DockPanelProps`), which the host resolves from
  //    both the tab and the workspace. Neither transition is a mount, and
  //    either can be the one that lost the offset.
  // 2. Learn the position **only from live scroll events on an on-screen
  //    scroller**. dockview detaches the element *before* it reports the
  //    change, so anything read from the DOM once it is off screen is 0 —
  //    reading it there is how the saved position got overwritten with 0.
  //
  // Two stores, and no third: `liveScrollRef` holds the current position (a
  // ref is enough precisely because the panel outlives every switch), and
  // `params.scrollTop` / `params.scrollPinned` in this panel's own
  // `DockPanelRecord` (RFC 0041) carry it across a close-and-reopen or a
  // restart, written on a debounce and flushed when the panel leaves screen.
  const scrollBucket = transcriptScrollKey(
    profileId,
    sessionId ?? params.sessionId,
  );

  const scrollerRef = useRef<HTMLDivElement | null>(null);

  // Whether the transcript's rows are in the DOM. See the long comment at the
  // render site for *why* they are dropped; this is the *when*.
  //
  // Not simply `onScreen`. Dropping the rows the instant a panel leaves screen
  // and rebuilding them on return costs ~1.4 s of main thread per switch
  // against a real 14,826-node transcript, versus ~0.44 s for leaving them
  // mounted — measured 2026-09-17, four warmed workspaces. Trading a ~3× worse
  // workspace switch for a smaller render tree is a bad deal in the one app
  // whose premise is instant switching.
  //
  // The cost only lands on a workspace you come *back to* soon, so the rows
  // survive a grace period. Bouncing between two or three workspaces stays
  // free; a workspace left alone for longer is released and stops contributing
  // to the document's render tree. That is where the multiplier actually comes
  // from — the six workspaces you have not looked at in minutes, not the one
  // you just left.
  // Rules and rationale in `transcript-mount.ts`. Two things matter here:
  // neither `idleDropped` nor `droppedFrom` is consulted directly — what
  // renders is **derived during render** by `transcriptWindow`, because an
  // effect runs after paint and storing the decision flashed one empty frame
  // on every return to a dropped panel.
  const [idleDropped, setIdleDropped] = useState(false);
  // First turn still rendered once the head has been dropped, frozen at that
  // moment — see `transcriptWindow`. `null` means everything renders.
  const [droppedFrom, setDroppedFrom] = useState<number | null>(null);
  const turnCountRef = useRef(0);
  // Height of everything above the tail, measured while on screen. Kept in a
  // ref rather than measured at drop time: by then the panel may be a
  // `display: none` tab, where every offset reads 0.
  const headSpanRef = useRef<number | null>(null);
  const [spacerPx, setSpacerPx] = useState<number | null>(null);

  // Swapping the spacer for the real head changes the content's height by
  // however wrong the measurement was. Recording the height before the swap
  // lets the layout effect below nudge `scrollTop` by exactly that error, so
  // what the user was reading stays put instead of jumping.
  const pendingRevealRef = useRef<number | null>(null);
  const revealHead = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    pendingRevealRef.current = el.scrollHeight;
    setDroppedFrom(null);
  }, []);
  // Its own listener rather than a branch inside `onScroll`. That handler
  // exists to *learn* a position and is guarded accordingly — it bails while a
  // restore is in flight and ignores anything that looks like a clamp, which is
  // exactly what a jump to the top looks like. Revealing the head is unrelated
  // to learning a position and must not inherit those guards.
  useEffect(() => {
    if (droppedFrom === null || !onScreen || spacerPx === null) return;
    const el = scrollerRef.current;
    if (!el) return;
    const check = () => {
      if (shouldRevealHead({ scrollTop: el.scrollTop, spacerPx })) revealHead();
    };
    el.addEventListener("scroll", check, { passive: true });
    // The scroll restore fires a scroll event of its own, which `check` picks
    // up. This backstop covers the case where it does not have to move the
    // scroller at all — without it the panel would sit showing the spacer's
    // blank space until the user happened to scroll.
    const settle = setTimeout(check, HEAD_REVEAL_SETTLE_MS);
    return () => {
      clearTimeout(settle);
      el.removeEventListener("scroll", check);
    };
  }, [droppedFrom, onScreen, spacerPx, revealHead]);

  useLayoutEffect(() => {
    if (droppedFrom !== null) return;
    const before = pendingRevealRef.current;
    pendingRevealRef.current = null;
    const el = scrollerRef.current;
    if (before === null || !el) return;
    const delta = revealScrollAdjustment({
      scrollHeightBefore: before,
      scrollHeightAfter: el.scrollHeight,
    });
    if (delta !== 0) el.scrollTop += delta;
  }, [droppedFrom]);
  useEffect(() => {
    const plan = planIdleDrop({ onScreen });
    if (plan.kind === "cancel") {
      setIdleDropped(false);
      return;
    }
    const t = setTimeout(() => {
      setIdleDropped(true);
      // Coming back should cost the tail, not the whole transcript. Only hide
      // the head if we have a believable height to stand in for it.
      const span = headSpanRef.current;
      const from = headBoundary({ turnCount: turnCountRef.current });
      if (span !== null && span > 0 && from !== null) {
        setSpacerPx(span);
        setDroppedFrom(from);
      }
    }, plan.delayMs);
    return () => clearTimeout(t);
  }, [onScreen]);

  // Shift-held file drops stage the file as an attachment — the same landing
  // spot a pasted path already takes via `classifyClipboardPaste`'s "paths"
  // case above. Plain (copy-mode) drops fall through to dockview, which opens
  // the file as a new editor pane. Capture phase keeps the event off
  // dockview's bubble-phase drop handler, matching the terminal and editor
  // panels' own drop targets.
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const reg = ctx.dnd.registerDropTarget(node, {
      accepts: [DND_MIME.filePath],
      capture: true,
      onDrop({ mode, items }) {
        const paths = fileDropPaths({ mode, items, inputEnabled });
        if (!paths) return;
        stageAttachments(paths.map(toAttachment));
        // Attaching is half the gesture — the next thing the user does is say
        // something about the file, so hand them the caret. After the frame
        // that paints the new chip, because the drag left focus on whatever
        // the drop started from, and at the end of the existing draft: a drop
        // adds no text of its own, so there is nothing to land behind.
        requestAnimationFrame(() => {
          const el = inputRef.current;
          if (!el) return;
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        });
        return true; // handled — host preventDefault + stopPropagation
      },
    });
    return () => reg.dispose();
  }, [ctx, inputEnabled, stageAttachments]);

  const onScreenRef = useRef(onScreen);
  onScreenRef.current = onScreen;
  // The live position, and the conversation it was measured in. Reset rather
  // than reused when the bucket changes — an offset from the previous agent's
  // transcript is meaningless in the new one.
  const liveScrollRef = useRef<ScrollSnapshot | null>(null);
  const liveScrollBucketRef = useRef(scrollBucket);
  if (liveScrollBucketRef.current !== scrollBucket) {
    liveScrollBucketRef.current = scrollBucket;
    liveScrollRef.current = null;
  }
  // Mirrors `liveScrollRef.current?.pinned` into render — a ref alone can't
  // drive the "jump to latest" button's visibility. Starts `true` so a fresh
  // or still-restoring panel never flashes the button before it knows better.
  const [pinnedToBottom, setPinnedToBottom] = useState(true);
  const restoreDoneRef = useRef(false);
  const scrollSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // What was last written into `params`, so a flush or a debounce that lands
  // on an unchanged position doesn't churn the panel record — and re-render
  // the whole dock — for nothing.
  const writtenScrollRef = useRef<ScrollSnapshot | null>(null);
  // When the transcript last changed shape, and whether it has painted
  // anything at all — the two inputs `shouldAbandonRestore` needs, read from
  // inside the retry loop rather than passed through its dependencies.
  const lastTranscriptChangeRef = useRef(Date.now());
  const hasEntriesRef = useRef(false);
  hasEntriesRef.current = transcript.entries.length > 0;
  // `params` as of this render, read by the restore driver without becoming
  // one of its dependencies — see the comment there.
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const writeScrollParams = useCallback(
    (snap: ScrollSnapshot | null) => {
      if (!snap) return;
      const prev = writtenScrollRef.current;
      if (prev && prev.top === snap.top && prev.pinned === snap.pinned) return;
      writtenScrollRef.current = snap;
      api.updateParameters({ scrollTop: snap.top, scrollPinned: snap.pinned });
    },
    [api],
  );

  const onScroll = useCallback(() => {
    // Rule 2. A detached scroller (this tab was just deselected) reads 0, and
    // a restore still in flight is assigning clamped values that arrive here
    // looking like user input. Neither is a position worth learning from.
    if (!onScreenRef.current || !restoreDoneRef.current) return;
    const el = scrollerRef.current;
    if (!el) return;
    // A transcript re-paint that momentarily shortens the content makes the
    // browser clamp the offset, which arrives here indistinguishable from the
    // user jumping to the top. Leave the remembered position alone.
    if (isClampedScroll(el, liveScrollRef.current?.top)) return;
    const snap = { top: el.scrollTop, pinned: isPinnedToBottom(el) };
    liveScrollRef.current = snap;
    setPinnedToBottom(snap.pinned);
    if (scrollSaveTimerRef.current !== null) {
      clearTimeout(scrollSaveTimerRef.current);
    }
    scrollSaveTimerRef.current = setTimeout(() => {
      scrollSaveTimerRef.current = null;
      writeScrollParams(snap);
    }, SCROLL_SAVE_DEBOUNCE_MS);
  }, [writeScrollParams]);

  const finishRestore = useCallback((el: HTMLElement | null) => {
    restoreDoneRef.current = true;
    if (!el) return;
    const pinned = isPinnedToBottom(el);
    liveScrollRef.current = { top: el.scrollTop, pinned };
    setPinnedToBottom(pinned);
  }, []);

  // The "jump to latest" button's click handler — scrolls to the bottom and,
  // by recording `pinned: true`, hands the transcript back to the autoscroll
  // effect below so it keeps following the stream, not just this one jump.
  const jumpToBottom = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    scrollToBottom(el);
    const snap = { top: el.scrollTop, pinned: true };
    liveScrollRef.current = snap;
    setPinnedToBottom(true);
    writeScrollParams(snap);
  }, [writeScrollParams]);

  // A Prompt Rail click whose turn is still behind the head spacer, waiting
  // for `revealHead` to put it in the DOM. See `scrollToPrompt`.
  const pendingPromptRef = useRef<string | null>(null);

  // The Prompt Rail's click handler — brings a turn's row to the top of the
  // viewport. Records `pinned: false` for the same reason `jumpToBottom`
  // records `pinned: true`: the autoscroll effect below runs on every commit
  // and would drag the scroller straight back to the bottom otherwise.
  const scrollToPrompt = useCallback(
    (key: string) => {
      const el = scrollerRef.current;
      if (!el) return;
      const row = el.querySelector<HTMLElement>(
        `.acp-chat__turn[data-turn-key="${CSS.escape(key)}"]`,
      );
      if (!row) {
        // Only the tail is mounted and this turn is in the head. Reveal it and
        // finish the jump once the real rows have replaced the spacer.
        pendingPromptRef.current = key;
        revealHead();
        return;
      }
      pendingPromptRef.current = null;
      // Rects rather than `offsetTop`: the turn's offset parent is the
      // transcript wrapper, not the scroller, so the two offsets differ by the
      // scroller's own border and padding. The delta between the live rects
      // needs no such correction.
      const delta =
        row.getBoundingClientRect().top - el.getBoundingClientRect().top;
      el.scrollTop = Math.max(
        0,
        el.scrollTop + delta - PROMPT_SCROLL_MARGIN_PX,
      );
      const snap = { top: el.scrollTop, pinned: false };
      liveScrollRef.current = snap;
      setPinnedToBottom(false);
      writeScrollParams(snap);
    },
    [revealHead, writeScrollParams],
  );

  // Finishes a jump that had to wait for the head. Ordered after the reveal's
  // own scroll adjustment above, so it lands on settled geometry rather than
  // being nudged by the spacer's measurement error.
  useLayoutEffect(() => {
    const key = pendingPromptRef.current;
    if (key === null || droppedFrom !== null) return;
    // Cleared before the retry, not by it: one attempt, so a key that somehow
    // still has no row can't sit in the ref and fire on an unrelated reveal.
    pendingPromptRef.current = null;
    scrollToPrompt(key);
  }, [droppedFrom, scrollToPrompt]);

  // Every transcript change is another chance for the content to grow tall
  // enough to hold a saved offset, so it also extends the retry window below.
  useEffect(() => {
    lastTranscriptChangeRef.current = Date.now();
  }, [transcript, permissions, questions, phase.status]);

  // The restore driver — rule 1. Re-runs on every transition on screen and on
  // every change of conversation, then retries the target once per frame until
  // it sticks. Frames rather than renders because the transcript's height also
  // settles without React (a web font landing, an image in a tool result), and
  // a `ResizeObserver` on the scroller can't see that either: its own box
  // never changes as its content grows, which is exactly why the first attempt
  // at this restored nothing.
  //
  // `params` is read through a ref on purpose: every later write to
  // `params.scrollTop` is one of this panel's own saves, and re-arming on
  // those would yank the scroller out from under the user mid-scroll.
  useLayoutEffect(() => {
    if (!onScreen) return;
    const p = paramsRef.current;
    const target = restoreTargetFor(
      liveScrollRef.current ??
        persistedScroll(
          profileId,
          p.sessionId,
          p.scrollTop,
          p.scrollPinned,
          scrollBucket,
        ),
    );
    restoreDoneRef.current = false;

    const armedAt = Date.now();
    lastTranscriptChangeRef.current = armedAt;
    let frame = 0;
    // Caught live (2026-09-14, Dave's words: "right for a split second, then
    // scrolls to top"): a workspace switch can read `scrollTop` back as
    // correct within the first couple of frames, then have it silently
    // clamped again a beat later — observed on WebKit, with no `scroll` event
    // to mark the change, so nothing downstream notices. Continuing to
    // re-assert the target across the whole `SCROLL_RESTORE_GUARD_MS` window
    // — instead of trusting the first good frame — is what catches that:
    // `applyRestoreStep` unconditionally re-writes `scrollTop` on every call,
    // so a late clamp gets overwritten on the very next retry instead of
    // standing unnoticed. See `restoreIsStable`.
    let firstReachedAt: number | null = null;
    const attempt = () => {
      const el = scrollerRef.current;
      const reached = !!el && applyRestoreStep(el, target);
      if (reached) {
        const now = Date.now();
        if (firstReachedAt === null) firstReachedAt = now;
        if (restoreIsStable(now, firstReachedAt)) {
          finishRestore(el);
          return;
        }
        frame = requestAnimationFrame(attempt);
        return;
      }
      firstReachedAt = null;
      if (
        shouldAbandonRestore(
          Date.now(),
          armedAt,
          lastTranscriptChangeRef.current,
          hasEntriesRef.current,
        )
      ) {
        // The offset was never reachable — the conversation came back shorter
        // than it was saved at (a `/clear`, a compaction, a journal that
        // replayed fewer entries). Take the clamped position and hand control
        // back, rather than suppressing saves for the life of the panel.
        finishRestore(el);
        return;
      }
      frame = requestAnimationFrame(attempt);
    };
    attempt();
    return () => cancelAnimationFrame(frame);
  }, [onScreen, scrollBucket, profileId, finishRestore]);

  // Keep a transcript that was following the stream pinned to the bottom as
  // entries arrive. No dependency array on purpose — every commit is a chance
  // for the content to have grown — and idempotent, so running it on an
  // unrelated re-render (a keystroke in the composer) changes nothing. Skipped
  // while off screen: the offset there is either discarded (detached) or the
  // user's parked position (backgrounded workspace), and neither wants
  // scrolling.
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el || !onScreen || !restoreDoneRef.current) return;
    if (liveScrollRef.current?.pinned === false) return;
    scrollToBottom(el);
  });

  // Leaving the screen is the moment to get `params` current, in case the
  // debounce above is still pending. The position comes from the ref, never
  // the DOM — rule 2.
  useEffect(() => {
    if (onScreen || !restoreDoneRef.current) return;
    if (scrollSaveTimerRef.current !== null) {
      clearTimeout(scrollSaveTimerRef.current);
      scrollSaveTimerRef.current = null;
    }
    writeScrollParams(liveScrollRef.current);
  }, [onScreen, writeScrollParams]);

  const isMac =
    typeof navigator !== "undefined" &&
    navigator.platform.toUpperCase().includes("MAC");
  const cmdKey = isMac ? "⌘" : "Ctrl";

  // One verifier per panel: it caches, and a cache that died with each render
  // would re-probe the same spans forever. `ctx.files` is the public surface for
  // this — nothing here reaches past the SDK (RFC 0066).
  const verifier = useMemo(
    () =>
      createPathVerifier({
        exists: (absolute) => ctx.files.pathExists(absolute),
        resolve: async (candidate) =>
          resolveChatFilePath(
            candidate,
            cwd,
            candidate.startsWith("~/")
              ? (await ctx.system.homeDir()).replace(/\/$/, "")
              : undefined,
          ),
      }),
    [ctx, cwd],
  );
  // Handed to the transcript's link spans, which call it on hover only.
  const verifyChatLink = useCallback(
    (line: string, span: ChatLinkSpanModel) => verifier.verify(line, span, cwd),
    [verifier, cwd],
  );

  const openChatLink = useCallback(
    (kind: "url" | "path", text: string, candidates?: readonly string[]) => {
      // A `file://` URL names a local file, so it opens in the editor like any
      // other path — handing it to the OS would open it in another app.
      const asFilePath = kind === "url" ? filePathFromUrl(text) : undefined;
      if (kind === "url" && !asFilePath) {
        void ctx.ui.openExternal(text);
        return;
      }
      void (async () => {
        // Activation never trusts the underline: a ⌘-click faster than the
        // hover probe resolves the ladder first (a cache hit, normally), so
        // the file that opens is the one that exists — not the reading the
        // regex happened to stop at.
        const matched =
          asFilePath ??
          (candidates && candidates.length > 1
            ? await verifier.verifyCandidates(candidates, cwd)
            : text);
        const home = matched.startsWith("~/")
          ? (await ctx.system.homeDir()).replace(/\/$/, "")
          : undefined;
        ctx.editors.open(resolveChatFilePath(matched, cwd, home), {
          workspaceId,
        });
      })();
    },
    [ctx, cwd, workspaceId, verifier],
  );

  const onTranscriptClick = useCallback(
    (e: MouseEvent) => {
      const link = chatLinkFromTarget(e.target);
      if (!link || !isLinkActivationClick(e, isMac)) return;
      e.preventDefault();
      openChatLink(
        link.kind,
        link.text,
        e.target instanceof Element ? chatLinkCandidates(e.target) : undefined,
      );
    },
    [openChatLink],
  );

  const onTranscriptContextMenu = useCallback(
    (e: MouseEvent) => {
      e.preventDefault();
      const selection = window.getSelection()?.toString() ?? "";
      const link = chatLinkFromTarget(e.target);
      const candidates =
        e.target instanceof Element ? chatLinkCandidates(e.target) : undefined;
      void ctx.ui.showMenu({
        at: { x: e.clientX, y: e.clientY },
        // A link here is the same thing as a link in a terminal, so it offers
        // the same extension rows (RFC 0068). The host collects and groups
        // them; this panel only says where they go, via the
        // `{ type: "contributions" }` placeholder the builder emits.
        ...(link
          ? {
              contribute: {
                surface: "link" as const,
                target: {
                  kind: link.kind,
                  text: link.text,
                  source: { surface: "chat" as const, sessionId },
                },
              },
            }
          : {}),
        items: buildChatSelectionMenu({
          selection,
          link,
          cmdKey,
          onCopy: () => void navigator.clipboard.writeText(selection),
          onSelectAll: () => {
            const el = scrollerRef.current;
            if (!el) return;
            const range = document.createRange();
            range.selectNodeContents(el);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
          },
          onOpenLink: link
            ? () => openChatLink(link.kind, link.text, candidates)
            : undefined,
          onCopyLink: link
            ? () => void navigator.clipboard.writeText(link.text)
            : undefined,
          // Hidden while there is no session yet — nothing to reset.
          onClear: canReset ? () => void requestReset() : undefined,
          clearAccelerator: clearShortcutLabel(isMac),
        }),
      });
    },
    [ctx, openChatLink, cmdKey, isMac, canReset, requestReset, sessionId],
  );

  // ⌘⇧K / Ctrl+Shift+K anywhere in the panel, including the composer — a
  // panel-local listener rather than a document one, so a terminal's own ⌘⇧K
  // (the `core.terminal.clear` keybinding) is untouched and a background Chat
  // panel never answers for the one the user is looking at.
  const onPanelKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!canReset || !isClearShortcut(e, isMac)) return;
      e.preventDefault();
      void requestReset();
    },
    [canReset, isMac, requestReset],
  );

  // Anything else in the panel that already handles its own click (a link
  // activation, a tool/tool-group toggle, any button) runs first and, for
  // the link case, calls preventDefault — this only fires for the
  // "background" of the panel, so clicking near the composer works like
  // clicking a text field instead of requiring the textarea itself.
  //
  // A single `focus()` is enough, even though the effect above needs a whole
  // rAF retry loop to beat dockview's focus shuffle. The two divide the work:
  // a background click on a panel that *isn't* active activates it, which
  // fires `onDidActiveChange`, and the retry loop takes it from there. This
  // handler uniquely serves the already-active case — no activation, so no
  // shuffle, so no race to lose.
  //
  // It is also deliberately unguarded, unlike every `retryFocus` caller. ADR
  // 0034 made `stillWanted` required to kill unguarded focus grabs, but those
  // were mount- and restore-time steals that ran without the user asking for
  // anything; a direct click on this panel *is* the activation intent — the
  // one case where focus and activation genuinely agree.
  const onPanelClick = useCallback((e: MouseEvent) => {
    if (e.defaultPrevented) return;
    const hasSelection = (window.getSelection()?.toString() ?? "") !== "";
    if (!isPanelBackgroundClick(e.target, hasSelection)) return;
    inputRef.current?.focus();
  }, []);

  // The delegation picture (RFC 0055), rebuilt only when it actually moved.
  // It rides `toolRowState`, which is a prop of every memoized row, so keying
  // it on `transcript.entries` directly would change that prop's identity on
  // every streamed chunk and defeat the row memos for the whole transcript.
  // The signature is cheap to recompute and changes only when a dispatch or a
  // delegated call appears — `exhaustive-deps` is off repo-wide, and this is a
  // case where the narrower dependency is the correct one.
  const delegationSig = useMemo(
    () => delegationSignature(transcript),
    [transcript],
  );
  const delegation = useMemo(
    () =>
      delegationSig.length === 0
        ? emptyDelegationView
        : delegationView(transcript),
    [delegationSig],
  );

  // The backgrounded-command picture (RFC 0058), on the same terms and for the
  // same memo reason as `delegation` above.
  const backgroundSig = useMemo(
    () => backgroundTaskSignature(transcript),
    [transcript],
  );
  const backgroundTasks = useMemo(
    () =>
      backgroundSig.length === 0
        ? emptyBackgroundTaskView
        : backgroundTaskView(transcript),
    [backgroundSig],
  );

  // Memoized because it is a prop of every memoized row: rebuilt each render,
  // it would defeat `TranscriptRow` entirely. `expandedTools` only changes
  // identity on a toggle, `delegation` only when a delegation appears,
  // `backgroundTasks` only when a command starts or finishes, and the other
  // two never do.
  const toolRowState: ToolRowState = useMemo(
    () => ({
      expandedTools,
      onToggleTool: toggleTool,
      isMac,
      delegation,
      backgroundTasks,
    }),
    [expandedTools, toggleTool, isMac, delegation, backgroundTasks],
  );
  // Keyed on the delegation signature, not the whole transcript: the count
  // changes only when a dispatch appears or a worker reports in, and the
  // signature already covers both.
  const delegatedWaiting = useMemo(
    () => delegatedDispatchNotice(transcript),
    [delegationSig],
  );
  // Same arrangement for backgrounded shells (RFC 0058). One signature is
  // enough here because it deliberately covers the marked rows too — see
  // `backgroundTaskSignature`, where the frame that marks a row is shown to
  // move nothing else.
  const backgroundWaiting = useMemo(
    () => backgroundShellNotice(transcript),
    [backgroundSig],
  );
  // The turn projection is pure in `entries`, and `entries` only changes when
  // the transcript does — so a render triggered by anything else (a workspace
  // switch, a composer keystroke) reuses it rather than re-grouping the whole
  // session.
  // The ids of the questions that are open **right now**, so each one is drawn
  // once: its interactive card while it is live, its transcript row after
  // (`showQuestionRow`). Keyed off `questions` by identity, which only changes
  // when a card arrives or retires.
  const liveQuestionIds = useMemo(
    () => new Set(questions.map((q) => q.request.id)),
    [questions],
  );
  const turns = useMemo(
    () =>
      groupTurns(
        transcript.entries.filter(
          (e) => e.type !== "question" || showQuestionRow(e, liveQuestionIds),
        ),
      ),
    [transcript.entries, liveQuestionIds],
  );
  const promptRailTicks = useMemo(() => promptTicks(turns), [turns]);

  turnCountRef.current = turns.length;
  const window_ = transcriptWindow({
    onScreen,
    idleDropped,
    droppedFrom,
    spacerPx,
  });

  // Keep the head's height current while it is on screen and fully rendered,
  // so the drop timer has a believable number to hand the spacer. Skipped
  // unless everything is rendered — measuring a tail-only transcript would
  // record the wrong span.
  //
  // A plain timeout, deliberately not `requestAnimationFrame`: rAF is
  // suspended while Silo's window is not frontmost, so a panel that is only
  // ever on screen in a background window would never get measured and would
  // never drop its head. The delay doubles as a debounce — a streaming
  // transcript changes many times a second, and each measurement forces a
  // layout read.
  useEffect(() => {
    if (!onScreen || window_.kind !== "all") return;
    const id = setTimeout(() => {
      const el = scrollerRef.current;
      if (!el) return;
      const rows = el.querySelectorAll<HTMLElement>(":scope > .acp-chat__turn");
      const boundary = rows.length - TRANSCRIPT_TAIL_TURNS;
      if (boundary <= 0) return;
      const first = rows[0];
      const cut = rows[boundary];
      if (!first || !cut) return;
      const gap = Number.parseFloat(getComputedStyle(el).rowGap) || 0;
      headSpanRef.current = spacerHeightPx({
        headSpanPx: cut.offsetTop - first.offsetTop,
        rowGapPx: gap,
      });
    }, HEAD_MEASURE_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [onScreen, window_.kind, turns]);

  const { density, rowRef, probeRef } = useControlDensity();

  /** The config pills the agent actually advertised, in row order. An entry
   *  whose `type` we don't recognise is skipped — the same tolerance rule the
   *  update stream follows. */
  const liveConfigOptions = configOptions.filter(
    (opt) => opt.type === "select" && !deadConfigIds.has(opt.id),
  );

  /**
   * Everything the pills offer, as menu rows — what the status line opens once
   * the pills themselves are off screen at `compact`. Each picker becomes a
   * submenu rather than a flattened list so "Model" still reads as one choice
   * with several options, the way its pill did.
   */
  const sessionMenuEntries = (): MenuEntry[] => [
    { type: "header", label: "Agent" },
    {
      label: profile?.label ?? "Profile",
      icon: (
        <AgentIconGlyph
          icon={profileIcon}
          mode="color"
          colorScheme={colorScheme}
          className="acp-chat__profile-icon"
        />
      ),
      submenu: available.map((p) => ({
        label: p.label,
        checked: p.id === profileId,
        icon: (
          <AgentIconGlyph
            icon={catalog.find((a) => a.id === p.agentId)?.icon}
            mode="color"
            colorScheme={colorScheme}
            className="acp-chat__profile-icon"
          />
        ),
        run: () => void switchProfile(p.id),
      })),
    },
    ...(liveConfigOptions.length > 0
      ? ([{ type: "separator" }] satisfies MenuEntry[])
      : []),
    ...liveConfigOptions.map(
      (opt): MenuEntry => ({
        label: opt.name,
        disabled: phase.status !== "ready" || lost || readOnly,
        submenu: opt.options.map((choice) => ({
          label: choice.name,
          checked: choice.value === opt.currentValue,
          run: () => setConfigOption(opt.id, choice.value),
        })),
      }),
    ),
    ...(showAutoAccept
      ? ([
          { type: "separator" },
          {
            label: "Auto Accept",
            checked: autoAccept,
            disabled: phase.status !== "ready" || lost || readOnly,
            run: () => setAutoAccept((v) => !v),
          },
        ] satisfies MenuEntry[])
      : []),
    ...(usage
      ? ([
          { type: "separator" },
          {
            label: `Context — ${usageValueText(usage)}`,
            disabled: true,
            run: () => {},
          },
        ] satisfies MenuEntry[])
      : []),
  ];

  /**
   * The composer's control row at one {@link ControlDensity}. The live row and
   * every hidden probe render from this one function, so a control added here
   * is measured automatically rather than silently breaking the fit.
   *
   * `at` is the density being drawn — deliberately a parameter rather than the
   * `density` in scope, because the probes draw densities that aren't current.
   */
  const renderControls = (at: ControlDensity): ReactNode => (
    <>
      {showsPills(at) ? (
        /* Pill + chevron, opening the host's own floating dropdown — Paseo's
           model/effort/permission-mode pickers are exactly this shape (RFC
           0043 finding 2), and it's the kit's own documented answer for "pick
           one of these". A native `<select>` can't float over the transcript
           the way this does — its popup is OS chrome, not the host's. */
        <MenuButton
          className="acp-chat__profile"
          size="sm"
          label={profile?.label ?? "Profile"}
          aria-label="Chat agent profile"
          onClick={(e) =>
            void ctx.ui.showMenu({
              anchor: e.currentTarget,
              items: available.map((p) => ({
                label: p.label,
                checked: p.id === profileId,
                icon: (
                  <AgentIconGlyph
                    icon={catalog.find((a) => a.id === p.agentId)?.icon}
                    mode="color"
                    colorScheme={colorScheme}
                    className="acp-chat__profile-icon"
                  />
                ),
                run: () => void switchProfile(p.id),
              })),
            })
          }
        >
          <AgentIconGlyph
            icon={profileIcon}
            mode="color"
            colorScheme={colorScheme}
            className="acp-chat__profile-icon"
          />
        </MenuButton>
      ) : (
        /* `compact`: every picker above collapses into one line of text that
           opens the same choices as a menu. The agent's name never shrinks —
           it's what identifies the session — so the value summary beside it is
           what ellipsizes, then drops out entirely on the narrowest docks. */
        <Tooltip content="Session options">
          <button
            type="button"
            className="acp-chat__status-line"
            aria-label="Session options"
            onClick={(e) =>
              void ctx.ui.showMenu({
                anchor: e.currentTarget,
                items: sessionMenuEntries(),
              })
            }
          >
            <AgentIconGlyph
              icon={profileIcon}
              mode="color"
              colorScheme={colorScheme}
              className="acp-chat__profile-icon"
            />
            <span className="acp-chat__status-name">
              {profile?.label ?? "Profile"}
            </span>
            {liveConfigOptions.length > 0 ? (
              /* Its leading separator is a CSS `::before`, so it clips away
                 with the summary rather than stranding a dot. */
              <span className="acp-chat__status-summary">
                {liveConfigOptions
                  .map(
                    (opt) =>
                      opt.options.find((c) => c.value === opt.currentValue)
                        ?.name ?? opt.currentValue,
                  )
                  .join(" · ")}
              </span>
            ) : null}
            {usage ? (
              <span
                className={`acp-chat__status-usage acp-chat__usage-value--${usageTone(usagePercent(usage))}`}
              >
                {usagePercent(usage)}%
              </span>
            ) : null}
            <CaretDown
              className="acp-chat__status-chevron"
              size="1em"
              aria-hidden="true"
            />
          </button>
        </Tooltip>
      )}
      {connecting ? (
        <div className="acp-chat__connecting" aria-live="polite">
          <ArrowsClockwise
            className="acp-chat__spin"
            size="1em"
            aria-hidden="true"
          />
          Connecting to agent…
        </div>
      ) : (
        <>
          {/* A plus icon, not the paperclip — keeps `size="normal"`'s larger
              glyph so it reads as its own affordance next to the pill buttons
              rather than a stray toolbar glyph, with the box trimmed to the
              row's height by `.acp-chat__attach`. Survives every density: it's
              an action, not a readout. */}
          <Tooltip content="Attach a file">
            <IconButton
              className="acp-chat__attach"
              aria-label="Attach a file"
              disabled={phase.status !== "ready" || lost || readOnly}
              onClick={() => void attachFile()}
            >
              <Plus size="1em" aria-hidden="true" />
            </IconButton>
          </Tooltip>
          {showsPills(at) ? (
            <>
              {/* One control per advertised session control — no per-agent
                  code. Cursor gets mode + model; Claude gets its permission
                  mode. */}
              {liveConfigOptions.map((opt) => (
                <div key={opt.id} className="acp-chat__option acp-chat__config">
                  <span className="acp-chat__option-label">{opt.name}</span>
                  <MenuButton
                    size="sm"
                    label={
                      opt.options.find((c) => c.value === opt.currentValue)
                        ?.name ?? opt.currentValue
                    }
                    aria-label={opt.name}
                    disabled={phase.status !== "ready" || lost || readOnly}
                    onClick={(e) =>
                      void ctx.ui.showMenu({
                        anchor: e.currentTarget,
                        items: opt.options.map((choice) => ({
                          label: choice.name,
                          checked: choice.value === opt.currentValue,
                          run: () => setConfigOption(opt.id, choice.value),
                        })),
                      })
                    }
                  />
                </div>
              ))}
              {/* Client-side stand-in for agents with no "stop asking me" mode
                  of their own (ported from Paseo) — hidden whenever the agent
                  already offers one (`showAutoAccept`), so this never sits
                  next to Claude's own Bypass mode as a second, confusing way
                  to do the same thing. */}
              {showAutoAccept ? (
                <Tooltip
                  content={
                    autoAccept
                      ? "Auto Accept: on — answering every permission request itself"
                      : "Auto Accept: off — click to answer every permission request itself, without asking"
                  }
                >
                  <Button
                    size="sm"
                    variant={autoAccept ? "primary" : "normal"}
                    className="acp-chat__auto-accept"
                    aria-label="Auto Accept permission requests"
                    aria-pressed={autoAccept}
                    disabled={phase.status !== "ready" || lost || readOnly}
                    onClick={() => setAutoAccept((v) => !v)}
                  >
                    <Shield size="1em" weight="bold" aria-hidden="true" />
                    Auto Accept
                  </Button>
                </Tooltip>
              ) : null}
              {/* `usage_update` is sender-optional — Claude, Codex, and Copilot
                  send it; Cursor and Gemini don't (2026-09 survey). Shown
                  alongside the config pills either way, so "this agent doesn't
                  report it" reads the same as any other unset value rather
                  than the row disappearing.

                  This is the first thing to give way as the row tightens: at
                  `condensed` it drops to the bare percentage, which is all the
                  reading anyone glances at, and keeps the exact figure in its
                  tooltip. */}
              <Tooltip
                content={
                  usage
                    ? `Context — ${usageValueText(usage)}`
                    : "Context — not reported by this agent"
                }
              >
                <div className="acp-chat__option acp-chat__usage">
                  <span className="acp-chat__option-label">Context</span>
                  <span
                    className={
                      usage
                        ? `acp-chat__usage-value acp-chat__usage-value--${usageTone(usagePercent(usage))}`
                        : "acp-chat__usage-value"
                    }
                  >
                    {usage
                      ? showsFullContext(at)
                        ? usageValueText(usage)
                        : `${usagePercent(usage)}%`
                      : "—"}
                  </span>
                </div>
              </Tooltip>
            </>
          ) : null}
        </>
      )}
      {/* Pinned to the far right regardless of how many config pills the agent
          advertised, and present at every density. */}
      <div className="acp-chat__send-slot">
        {readOnly ? (
          <Button size="sm" variant="primary" onClick={continueInNewSession}>
            Continue in a new session
          </Button>
        ) : lost ? (
          <Button size="sm" onClick={() => setNonce((n) => n + 1)}>
            Reconnect
          </Button>
        ) : busy ? (
          <Tooltip content="Stop">
            <IconButton
              className="acp-chat__stop"
              aria-label="Stop"
              onClick={() => handleRef.current?.cancel()}
            >
              <StopIcon size="1em" weight="fill" aria-hidden="true" />
            </IconButton>
          </Tooltip>
        ) : (
          <Tooltip content="Send">
            <IconButton
              className="acp-chat__send"
              aria-label="Send"
              disabled={!canSend}
              onClick={() => void send()}
            >
              <ArrowUp size="1em" weight="bold" aria-hidden="true" />
            </IconButton>
          </Tooltip>
        )}
      </div>
    </>
  );
  if (phase.status === "no-profile") {
    return (
      <div className="acp-chat" ref={rootRef}>
        <div className="acp-chat__notice">
          <EmptyState
            title="No Chat agent profile"
            description="A Chat panel connects to an Agent Profile whose interface is Chat. Add one on Settings → Agents → Profiles, then check again."
            action={
              <Button onClick={() => setNonce((n) => n + 1)}>
                Check again
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  return (
    // Every link span below reads its verifier from here — the one place that
    // has `ctx.files` and this session's working directory (RFC 0066).
    <OpenUiHostContext.Provider value={openUiHost}>
      <ChatLinkVerifyContext.Provider value={verifyChatLink}>
        <div
          className="acp-chat"
          ref={rootRef}
          onClick={onPanelClick}
          onKeyDown={onPanelKeyDown}
        >
          {/* Wraps the scroller purely to give the Prompt Rail a containing block
            that is exactly the transcript area. `.acp-chat` would be the wrong
            anchor — it includes the composer, and the rail would run underneath
            it. The flex sizing chain is unchanged: this takes the growth the
            scroller had, and the scroller keeps its own inside. */}
          <div className="acp-chat__transcript">
            <div
              className="acp-chat__scroller"
              ref={scrollerRef}
              onScroll={onScroll}
              onClick={onTranscriptClick}
              onContextMenu={onTranscriptContextMenu}
            >
              {phase.status === "error" ? (
                <div className="acp-chat__notice">
                  <EmptyState
                    title={`Could not start ${profile?.label ?? "the agent"}`}
                    description={phase.message}
                    action={
                      <Button onClick={() => setNonce((n) => n + 1)}>
                        Retry
                      </Button>
                    }
                  />
                </div>
              ) : null}

              {/* Off screen, the transcript renders no rows at all.
               *
               * Not a paint optimization — the browser already skips painting a
               * hidden dock. This is about **render-tree size**, which is the second
               * of the two factors behind RFC 0050's stall:
               *
               *  1. Once the WebContent process crosses WebKit's memory-pressure
               *     threshold (measured cliff 1.5-1.8 GB), WebKit's pressure handler
               *     starts dropping the style resolver and inline-layout caches. That
               *     invalidates style and layout for the **entire document**, on
               *     WebKit's own timer, with no JavaScript involved.
               *  2. The cost of each of those is proportional to the whole document's
               *     render tree — 390 ms at 87k nodes versus 52 ms at 698.
               *
               * `CenterDock` keeps every warmed workspace's dock in that one
               * document, and a real transcript is ~15,000 nodes, so N warmed
               * workspaces multiply factor 2 by N. Rendering only the on-screen
               * transcript keeps the tree at one transcript's worth no matter how
               * many workspaces are warm.
               *
               * Safe to drop the rows because **the panel does not unmount** — this
               * is the same component, returning fewer children. `transcript.entries`
               * stays in memory, so there is no re-seed from the journal, no second
               * fold, and no entry-identity churn. The only thing DOM detachment
               * costs is `scrollTop`, which this panel already stores twice over
               * (`liveScrollRef` plus `params.scrollTop` in its `DockPanelRecord`)
               * and already re-asserts on every transition back on screen — see the
               * scroll-restore design comment above.
               *
               * Terminals are deliberately untouched: this is why the fix lives here
               * and not in `CenterDock`. Unmounting a whole dock would force an xterm
               * refit, which is the very thing the warmed-dock design exists to avoid.
               */}
              {/* Stands in for the turns above the tail, at their measured height, so
              total content height — and therefore `scrollTop` — is unchanged by
              the swap. Scrolling up into it calls `revealHead`. */}
              {window_.kind === "tail" ? (
                <div
                  className="acp-chat__head-spacer"
                  style={{ height: window_.spacerPx }}
                  aria-hidden="true"
                />
              ) : null}

              {window_.kind !== "dropped"
                ? (window_.kind === "tail"
                    ? turns.slice(window_.from)
                    : turns
                  ).map((turn, i, all) => {
                    const running = busy && i === all.length - 1;
                    return (
                      <TranscriptTurn
                        key={turn.key}
                        turn={turn}
                        tools={toolRowState}
                        running={running}
                        durationMs={
                          turn.user ? turnDurations[turn.user.key] : undefined
                        }
                        // Only the running turn is told when the turn started —
                        // otherwise every *finished* turn would take a new
                        // `startedAt` the moment the next one begins, and all of them
                        // would re-render for a value none of them shows.
                        startedAt={
                          running ? turnStartRef.current?.startedAt : undefined
                        }
                      />
                    );
                  })
                : null}

              {/* Inline, in the flow of the transcript — never a modal. The agent is
              blocked on this answer, and a modal would both hide the transcript
              that explains what it is asking about and stop the user reading the
              rest of the app. */}
              {permissions.map((pending) => (
                <div key={pending.key} className="acp-chat__permission">
                  <div className="acp-chat__permission-title">
                    {pending.request.title}
                  </div>
                  {/* Recon Finding 1: an agent may touch the filesystem without ever
                  asking. Silo must not imply it gates anything. */}
                  <div className="acp-chat__permission-note">
                    The agent asked before doing this. It is not required to —
                    Silo does not gate what an agent can do.
                  </div>
                  <div className="acp-chat__permission-actions">
                    {pending.request.options.map((option) => (
                      <Button
                        key={option.optionId}
                        size="sm"
                        variant={permissionButtonVariant(option.kind)}
                        onClick={() => answer(pending, option.optionId)}
                      >
                        {option.name}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}

              {/* RFC 0062 — the agent asked a structured question. Inline for the
              same reason as the permission card above: a modal would hide the
              conversation that explains what is being asked. */}
              {questions.map((pending) => {
                const { request, form } = pending;
                const active = activeQuestion(
                  request.questions,
                  pending.activeId,
                );
                // What the agent would actually receive — an abandoned draft is
                // still in `form` (the box shows it) but counts for nothing here.
                const sending = effectiveAnswers(
                  form,
                  request.questions,
                  pending.customChosen,
                );
                const sendable = canSubmit(sending, request.questions);
                const answered = answeredCount(sending, request.questions);
                return (
                  <div key={pending.key} className="acp-chat__question">
                    <div className="acp-chat__question-title">
                      {request.message}
                    </div>
                    {/* One tab per question (RFC 0062 follow-up), always — including
                    a lone one, so every ask reads the same and the agent's
                    header always has somewhere to sit. The protocol has no
                    notion of tabs; this is presentation, and the CLI reads the
                    same flat payload the same way. */}
                    {active ? (
                      <>
                        <Tabs
                          tabs={questionTabs(request.questions, sending).map(
                            (t) => ({
                              id: t.id,
                              label: t.label,
                              icon: (
                                // Named, not `aria-hidden`. Showing one question at a
                                // time is what makes this marker necessary in the
                                // first place; hiding it from assistive tech would
                                // take the affordance away from exactly the users who
                                // cannot glance at the strip to recover it.
                                <span
                                  className="acp-chat__question-tab-state"
                                  data-answered={t.answered || undefined}
                                  role="img"
                                  aria-label={
                                    t.answered ? "Answered" : "Not answered"
                                  }
                                >
                                  {t.answered ? (
                                    <CheckCircle size="1em" weight="fill" />
                                  ) : (
                                    <Circle size="1em" />
                                  )}
                                </span>
                              ),
                            }),
                          )}
                          active={active.id}
                          onSelect={(id) => selectQuestionTab(pending, id)}
                        />
                        <TabPanel>
                          <QuestionField
                            question={active}
                            form={form}
                            single={request.questions.length === 1}
                            customChosen={isCustomChosen(
                              pending.customChosen,
                              active.id,
                            )}
                            onEdit={(edit) => editQuestion(pending, edit)}
                            onToggleCustom={(next) =>
                              toggleQuestionCustom(pending, active.id, next)
                            }
                          />
                        </TabPanel>
                      </>
                    ) : null}
                    <div className="acp-chat__question-actions">
                      <Tooltip
                        content={
                          sendable
                            ? "Send these answers to the agent"
                            : "Answer at least one question, or Skip"
                        }
                      >
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={!sendable}
                          onClick={() => answerQuestion(pending, "send")}
                        >
                          Send
                        </Button>
                      </Tooltip>
                      <Tooltip content="Don't answer. The agent carries on without this.">
                        <Button
                          size="sm"
                          onClick={() => answerQuestion(pending, "skip")}
                        >
                          Skip
                        </Button>
                      </Tooltip>
                      <Tooltip content="Stop what the agent was doing when it asked.">
                        <Button
                          size="sm"
                          onClick={() => answerQuestion(pending, "cancel")}
                        >
                          Cancel
                        </Button>
                      </Tooltip>
                      {request.questions.length > 1 ? (
                        <span className="acp-chat__question-progress">
                          {answered} of {request.questions.length} answered
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}

              {/* RFC 0042: neither `session/resume` nor `session/load` worked for
              this persisted session. The transcript above is the journal alone
              — there is no live agent to prompt in place. */}
              {readOnly ? (
                <div className="acp-chat__notice">
                  <EmptyState
                    title="This session can't be resumed"
                    description={`${profile?.label ?? agentName ?? "The agent"} could not reconnect this conversation. Nothing is lost — start a new one to keep going.`}
                    action={
                      <Button onClick={continueInNewSession}>
                        Continue in a new session
                      </Button>
                    }
                  />
                </div>
              ) : null}
            </div>

            {promptRailTicks.length >= PROMPT_RAIL_MIN_PROMPTS ? (
              <PromptRail ticks={promptRailTicks} onSelect={scrollToPrompt} />
            ) : null}
          </div>

          <div className="acp-chat__composer">
            {/* RFC 0055. Panel chrome, not a transcript entry: the entry stream is
              history, and this is a standing fact about the exchange. It counts
              dispatches and never names one — nothing on the wire says *which*
              background agent finished.

              The glyph is the static agent mark, not the spinner this used to
              carry: a spinner asserts work in progress, which is exactly the
              claim the wire cannot support. The text says what was dispatched;
              the tooltip carries the caveat that Silo is not told when they
              finish.

              Floated above the composer's divider rather than stacked in the
              flex column (Dave's call), by the same `bottom: 100%` trick as the
              jump-to-bottom button beside it: as a flex item it reserved height
              and left a dead gap the transcript couldn't scroll into. As an
              overlay it costs no layout, so the transcript runs all the way to
              the divider and this rides over it on its own background.

              Deliberately not inside the scroller: it is standing state, and
              anything in there scrolls out of view. */}
            {delegatedWaiting !== undefined ||
            backgroundWaiting !== undefined ? (
              <div className="acp-chat__activity-notices">
                {delegatedWaiting !== undefined ? (
                  <Tooltip content="Silo isn't told when a background agent finishes, so this counts what was dispatched — not what is still running.">
                    <div
                      className="acp-chat__delegated-waiting"
                      aria-live="polite"
                    >
                      <Robot size="1em" aria-hidden="true" />
                      {delegatedWaiting}
                    </div>
                  </Tooltip>
                ) : null}
                {/* RFC 0058. Its own pill rather than a combined count, because the
                  two say different things: a dispatched agent may already be
                  finished without Silo being told, while a running shell is
                  known to be running. Merging them into one number would drag
                  the shell count down to the weaker of the two guarantees. */}
                {backgroundWaiting !== undefined ? (
                  <Tooltip content="Commands the agent put in the background. Silo is told when each one finishes, so this count comes down on its own.">
                    <div
                      className="acp-chat__background-waiting"
                      aria-live="polite"
                    >
                      <TerminalWindow size="1em" aria-hidden="true" />
                      {backgroundWaiting}
                    </div>
                  </Tooltip>
                ) : null}
              </div>
            ) : null}
            {pinnedToBottom ? null : (
              <Tooltip content="Jump to latest">
                <IconButton
                  className="acp-chat__jump-to-bottom"
                  aria-label="Jump to latest"
                  onClick={jumpToBottom}
                >
                  <CaretDown size="1em" weight="bold" aria-hidden="true" />
                </IconButton>
              </Tooltip>
            )}
            {attachments.length > 0 ? (
              <div className="acp-chat__attachments" data-pending>
                {attachments.map((att) => (
                  <span key={att.uri} className="acp-chat__chip">
                    {att.name}
                    <button
                      type="button"
                      className="acp-chat__chip-remove"
                      aria-label={`Remove ${att.name}`}
                      onClick={() =>
                        setAttachments((prev) =>
                          prev.filter((a) => a.uri !== att.uri),
                        )
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            {showPalette ? (
              <div ref={paletteRef} className="acp-chat__command-palette">
                <List
                  aria-label="Slash commands"
                  onActivate={(i) => pickCommand(paletteCommands[i])}
                >
                  {paletteCommands.map((command, i) => (
                    <ListRow
                      key={command.name}
                      selected={i === activePaletteIndex}
                      leading={<Command size="1em" aria-hidden="true" />}
                      trailing={
                        <span className="acp-chat__cmd-slash">
                          /{command.name}
                        </span>
                      }
                      onSelect={() => pickCommand(command)}
                    >
                      <span className="acp-chat__cmd-title">
                        {commandDisplayTitle(command.name)}
                      </span>
                      {command.description ? (
                        <span className="acp-chat__cmd-desc">
                          {command.description}
                        </span>
                      ) : null}
                    </ListRow>
                  ))}
                </List>
              </div>
            ) : null}
            <Textarea
              ref={inputRef}
              className="acp-chat__input"
              value={draft}
              rows={3}
              placeholder={composerPlaceholder(lost, readOnly)}
              disabled={!inputEnabled}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setDraft(e.target.value);
                // Any real edit detaches from the recalled entry — the same way
                // a shell's readline history works.
                if (historyNav.index !== null)
                  setHistoryNav(NOT_NAVIGATING_HISTORY);
              }}
              onPaste={onComposerPaste}
              onKeyDown={(e) => {
                if (showPalette) {
                  const nav = paletteNavAction(e.key, e.shiftKey);
                  if (nav) {
                    e.preventDefault();
                    if (nav === "up" || nav === "down") {
                      setPaletteIndex(
                        stepPaletteIndex(
                          activePaletteIndex,
                          nav,
                          paletteCommands.length,
                        ),
                      );
                      return;
                    }
                    if (nav === "pick") {
                      const command = paletteCommands[activePaletteIndex];
                      if (command) pickCommand(command);
                      return;
                    }
                    setPaletteDismissed(true);
                    return;
                  }
                }
                // Smart Home/End: first press goes to the current line's
                // boundary; a second press from that boundary goes to the whole
                // draft's boundary — the convention a single-line input gives
                // for free, which a multi-line textarea otherwise overrides
                // per-line. Handled entirely ourselves (never falling through to
                // the browser default): WebKit on macOS maps a bare Home/End key
                // to viewport scrolling, not textarea caret movement, so relying
                // on the native behavior silently does nothing in the Tauri
                // webview.
                if (e.key === "Home" && !e.shiftKey) {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const caret = el.selectionStart ?? 0;
                  const lineStart = lineStartIndex(draft, caret);
                  const target = caret === lineStart ? 0 : lineStart;
                  el.setSelectionRange(target, target);
                  return;
                }
                if (e.key === "End" && !e.shiftKey) {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const caret = el.selectionEnd ?? 0;
                  const lineEnd = lineEndIndex(draft, caret);
                  const target = caret === lineEnd ? draft.length : lineEnd;
                  el.setSelectionRange(target, target);
                  return;
                }
                // ↑/↓ recall past prompts (terminal-shell convention) — but only
                // once the caret is already on the draft's first/last line, so a
                // multi-line draft still gets normal caret movement first.
                if (e.key === "ArrowUp" && !e.shiftKey) {
                  const el = e.currentTarget;
                  if (caretOnFirstLine(draft, el.selectionStart ?? 0)) {
                    const next = historyNavUp(
                      userPromptHistory(transcript),
                      historyNav,
                      draft,
                    );
                    if (next) {
                      e.preventDefault();
                      setHistoryNav(next.state);
                      setDraft(next.draft);
                      requestAnimationFrame(() => {
                        el.setSelectionRange(
                          next.draft.length,
                          next.draft.length,
                        );
                      });
                    }
                  }
                  return;
                }
                if (e.key === "ArrowDown" && !e.shiftKey) {
                  const el = e.currentTarget;
                  if (caretOnLastLine(draft, el.selectionStart ?? 0)) {
                    const next = historyNavDown(
                      userPromptHistory(transcript),
                      historyNav,
                    );
                    if (next) {
                      e.preventDefault();
                      setHistoryNav(next.state);
                      setDraft(next.draft);
                      requestAnimationFrame(() => {
                        el.setSelectionRange(
                          next.draft.length,
                          next.draft.length,
                        );
                      });
                    }
                  }
                  return;
                }
                // A single Escape while a turn is in flight cancels it and hands
                // the just-sent prompt back to the composer — "let me fix that"
                // is the whole reason to interrupt, so the text goes with it,
                // discarding whatever unrelated draft was mid-typing underneath.
                // Otherwise a *second* Escape within DOUBLE_ESCAPE_MS of the
                // first clears the draft; a lone Escape does nothing special.
                if (e.key === "Escape") {
                  if (busy) {
                    e.preventDefault();
                    handleRef.current?.cancel();
                    const history = userPromptHistory(transcript);
                    const lastSent = history[history.length - 1];
                    setHistoryNav(NOT_NAVIGATING_HISTORY);
                    if (lastSent !== undefined) {
                      setDraft(lastSent);
                      requestAnimationFrame(() => {
                        inputRef.current?.setSelectionRange(
                          lastSent.length,
                          lastSent.length,
                        );
                      });
                    }
                    lastEscapeAtRef.current = 0;
                    return;
                  }
                  const now = Date.now();
                  if (isDoubleEscape(lastEscapeAtRef.current, now)) {
                    lastEscapeAtRef.current = 0;
                    e.preventDefault();
                    setDraft("");
                    setHistoryNav(NOT_NAVIGATING_HISTORY);
                  } else {
                    lastEscapeAtRef.current = now;
                  }
                  return;
                }
                // Enter sends; Shift+Enter is a newline — the convention every
                // chat composer in the category uses.
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            {/* Hidden width probes — one per measured density, rendered from the
              same `renderControls` as the live row below so they can never drift
              from it. `width: max-content` makes each one report what that
              density actually needs; `useControlDensity` compares those against
              the live row's width. `inert` keeps the duplicate buttons out of
              the tab order and off the accessibility tree. */}
            <div className="acp-chat__controls-probe" ref={probeRef} inert>
              {MEASURED_DENSITIES.map((probed) => (
                <div key={probed} className="acp-chat__controls">
                  {renderControls(probed)}
                </div>
              ))}
            </div>
            <div
              className="acp-chat__controls"
              ref={rowRef}
              data-density={density}
              data-connecting={connecting ? "true" : undefined}
            >
              {renderControls(density)}
            </div>
          </div>
        </div>
      </ChatLinkVerifyContext.Provider>
    </OpenUiHostContext.Provider>
  );
}
