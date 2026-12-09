/**
 * The component library an agent can compose from (RFC 0067).
 *
 * This file is the whole of what "rich content" means in the Chat panel.
 * OpenUI contributes a parser and a prompt generator and **no visual design
 * whatsoever** — every pixel a block draws comes from here. The renderer can
 * only instantiate components defined below, so a block is React we wrote,
 * styled with `--silo-*` design tokens, and an agent can never inject markup,
 * scripts, or styles. That trust posture is why OpenUI Lang rather than HTML
 * (see the RFC's alternatives), and it is also why the library's breadth and
 * polish *are* the feature: a thin library makes every block look the same.
 *
 * Series color is the one thing that does **not** come from the host theme —
 * see `chart-palette.ts` for the measurements behind that. Chart chrome does.
 *
 * Reaching for the SDK kit where it fits exactly (`Button`, `Badge`,
 * `Tooltip`) and hand-rolling where it has no equivalent — a stat tile, a
 * chart, a toned callout.
 *
 * `createLibrary` is lang-core's, not react-lang's: react-lang's wrapper
 * reads `process.env["NODE_ENV"]` in bracket form, which the bundler cannot
 * replace, and the webview has no `process`.
 */

import {
  action,
  defineComponent,
  useTriggerAction,
  type ComponentRenderProps,
  type ComponentRenderer,
} from "@openuidev/react-lang";
import { createLibrary } from "@openuidev/lang-core";
import { z } from "zod";
import {
  CheckCircle,
  Circle,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Badge, Button as KitButton, Tooltip } from "@silo-code/sdk";
import { useOpenUiHost } from "./host-context";
import { childrenOf } from "./children";
import { OPENUI_FORM_COMPONENTS } from "./form-components";
import { columnAlignments } from "./table-align";
import { linePath, areaPath, sparkPath, type Point } from "./chart-geometry";
import { seriesVar } from "./chart-palette";
import { shareOf, type Slice } from "./chart-share";

type Render<P> = ComponentRenderProps<P>;

/** The tone vocabulary every component shares, so one word means one color. */
const TONE = z.enum(["neutral", "positive", "negative", "warning", "info"]);
type Tone = z.infer<typeof TONE>;

/**
 * Containers accept a list of children, or a single child without brackets —
 * see `children.ts`. The union leads with `any[]` so the printed signature
 * still teaches the array form.
 */
const CHILDREN = z
  .union([z.array(z.any()), z.any()])
  .describe(
    "Child components, in order. A list — a lone child may omit the brackets.",
  );

const STATUS = z.enum(["ok", "warn", "error", "pending"]);
type Status = z.infer<typeof STATUS>;

const STATUS_ICON: Record<Status, typeof CheckCircle> = {
  ok: CheckCircle,
  warn: WarningCircle,
  error: XCircle,
  pending: Circle,
};

// --- structure -----------------------------------------------------------

const Stack = defineComponent({
  name: "Stack",
  description:
    "Lays children out vertically (default) or horizontally. The root of every block. A horizontal Stack of Metrics becomes an even KPI row that wraps on a narrow panel.",
  props: z.object({
    children: CHILDREN,
    direction: z.enum(["vertical", "horizontal"]).optional(),
    gap: z
      .enum(["tight", "normal", "loose"])
      .optional()
      .describe("Spacing between children; default normal"),
  }),
  component: ({
    props,
    renderNode,
  }: Render<{ children: unknown; direction?: string; gap?: string }>) => (
    <div
      className="acp-openui__stack"
      data-direction={props.direction ?? "vertical"}
      data-gap={props.gap ?? "normal"}
    >
      {childrenOf(props.children).map((child, i) => (
        <div key={i} className="acp-openui__stack-item">
          {renderNode(child)}
        </div>
      ))}
    </div>
  ),
});

const Section = defineComponent({
  name: "Section",
  description:
    "A titled group with a rule above it. Use it to break a long block into named parts so the reader can scan — a block with three or more distinct ideas should use Sections.",
  props: z.object({ title: z.string(), children: CHILDREN }),
  component: ({
    props,
    renderNode,
  }: Render<{ title: string; children: unknown }>) => (
    <section className="acp-openui__section">
      <h3 className="acp-openui__section-title">{props.title}</h3>
      {childrenOf(props.children).map((child, i) => (
        <div key={i} className="acp-openui__section-item">
          {renderNode(child)}
        </div>
      ))}
    </section>
  ),
});

const Heading = defineComponent({
  name: "Heading",
  description:
    "The block's title, with an optional one-line subtitle. Use exactly one, as the first child of root — it also names the tab when the block is opened in one.",
  props: z.object({
    text: z.string(),
    subtitle: z
      .string()
      .optional()
      .describe("One line of context, no markdown"),
  }),
  component: ({ props }: Render<{ text: string; subtitle?: string }>) => (
    <header className="acp-openui__heading">
      <h2 className="acp-openui__heading-text">{props.text}</h2>
      {props.subtitle ? (
        <p className="acp-openui__heading-sub">{props.subtitle}</p>
      ) : null}
    </header>
  ),
});

const Text = defineComponent({
  name: "Text",
  description:
    "A short paragraph of plain text (no markdown). Keep long explanation in your normal reply outside the block; a block is for things worth looking at.",
  props: z.object({ text: z.string() }),
  component: ({ props }: Render<{ text: string }>) => (
    <p className="acp-openui__text">{props.text}</p>
  ),
});

const Divider = defineComponent({
  name: "Divider",
  description: "A horizontal rule between two unrelated parts of a block.",
  props: z.object({}),
  component: () => <hr className="acp-openui__divider" />,
});

// --- numbers -------------------------------------------------------------

const Metric = defineComponent({
  name: "Metric",
  description:
    "One headline number in a card: a label, an already-formatted value, an optional change with a tone, and an optional trend — pass 6-20 raw numbers as `trend` and the card draws a sparkline under the value. Put three or four in a horizontal Stack for a KPI row.",
  props: z.object({
    label: z.string(),
    value: z.string().describe('Already formatted, e.g. "$4.20M" or "1.74 s"'),
    delta: z
      .string()
      .optional()
      .describe('Change or qualifier, e.g. "+8% vs Q3" or "low risk"'),
    tone: TONE.optional().describe("Colors the delta; default neutral"),
    trend: z
      .array(z.number())
      .optional()
      .describe("Raw values, oldest first, for the sparkline"),
    hint: z.string().optional().describe("One short line under the card"),
  }),
  component: ({
    props,
  }: Render<{
    label: string;
    value: string;
    delta?: string;
    tone?: Tone;
    trend?: number[];
    hint?: string;
  }>) => {
    const spark = props.trend && props.trend.length > 1 ? props.trend : null;
    return (
      <div className="acp-openui__metric">
        <div className="acp-openui__label">{props.label}</div>
        <div className="acp-openui__metric-value">{props.value}</div>
        {props.delta ? (
          <div
            className="acp-openui__metric-delta"
            data-tone={props.tone ?? "neutral"}
          >
            {props.delta}
          </div>
        ) : null}
        {spark ? (
          <svg
            className="acp-openui__spark"
            viewBox="0 0 100 24"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d={sparkPath(spark.map((value) => ({ value })))} />
          </svg>
        ) : null}
        {props.hint ? (
          <div className="acp-openui__metric-hint">{props.hint}</div>
        ) : null}
      </div>
    );
  },
});

const KeyValue = defineComponent({
  name: "KeyValue",
  description:
    "A list of label/value pairs — config, versions, settings, anything that is a flat set of facts. Shorter and easier to read than a two-column Table.",
  props: z.object({
    items: z.array(
      z.object({
        label: z.string(),
        value: z.string(),
        tone: TONE.optional(),
      }),
    ),
  }),
  component: ({
    props,
  }: Render<{ items: { label: string; value: string; tone?: Tone }[] }>) => (
    <dl className="acp-openui__kv">
      {props.items.map((item, i) => (
        <div key={i} className="acp-openui__kv-row">
          <dt className="acp-openui__kv-key">{item.label}</dt>
          <dd className="acp-openui__kv-val" data-tone={item.tone ?? "neutral"}>
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  ),
});

const Progress = defineComponent({
  name: "Progress",
  description:
    "A labeled meter for one quantity out of a whole — percent used, coverage, how far through something is.",
  props: z.object({
    label: z.string(),
    percent: z.number().describe("0 to 100"),
    tone: TONE.optional(),
    caption: z.string().optional().describe('e.g. "$1.64M of $1.90M"'),
  }),
  component: ({
    props,
  }: Render<{
    label: string;
    percent: number;
    tone?: Tone;
    caption?: string;
  }>) => {
    const pct = Math.max(0, Math.min(100, props.percent));
    return (
      <div className="acp-openui__progress">
        <div className="acp-openui__progress-head">
          <span className="acp-openui__label">{props.label}</span>
          <span className="acp-openui__progress-pct">{Math.round(pct)}%</span>
        </div>
        <div className="acp-openui__track">
          <div
            className="acp-openui__fill"
            data-tone={props.tone ?? "neutral"}
            style={{ width: `${pct}%` }}
          />
        </div>
        {props.caption ? (
          <div className="acp-openui__progress-caption">{props.caption}</div>
        ) : null}
      </div>
    );
  },
});

// --- data ----------------------------------------------------------------

const Table = defineComponent({
  name: "Table",
  description:
    "A data table. Numeric columns are detected and right-aligned automatically — write plain cell text and do not pad it.",
  props: z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.string())),
    caption: z.string().optional(),
  }),
  component: ({
    props,
  }: Render<{ columns: string[]; rows: string[][]; caption?: string }>) => {
    const aligns = columnAlignments(props.columns, props.rows);
    return (
      <div className="acp-openui__table-wrap">
        <table className="acp-openui__table">
          {props.caption ? (
            <caption className="acp-openui__table-caption">
              {props.caption}
            </caption>
          ) : null}
          <thead>
            <tr>
              {props.columns.map((c, i) => (
                <th key={i} data-align={aligns[i]}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.rows.map((row, r) => (
              <tr key={r}>
                {props.columns.map((_, c) => (
                  <td key={c} data-align={aligns[c]}>
                    {row[c] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  },
});

const StatusList = defineComponent({
  name: "StatusList",
  description:
    "A checklist: each row is a label with an ok / warn / error / pending icon and an optional note. The right way to answer “which of these are set up correctly” — never fake a checkmark column in a Table.",
  props: z.object({
    items: z.array(
      z.object({
        label: z.string(),
        status: STATUS,
        note: z.string().optional(),
      }),
    ),
  }),
  component: ({
    props,
  }: Render<{ items: { label: string; status: Status; note?: string }[] }>) => (
    <ul className="acp-openui__status">
      {props.items.map((item, i) => {
        const Icon = STATUS_ICON[item.status] ?? Circle;
        return (
          <li
            key={i}
            className="acp-openui__status-row"
            data-status={item.status}
          >
            <Icon size="1em" weight="fill" aria-hidden="true" />
            <span className="acp-openui__status-label">{item.label}</span>
            {item.note ? (
              <span className="acp-openui__status-note">{item.note}</span>
            ) : null}
          </li>
        );
      })}
    </ul>
  ),
});

const Timeline = defineComponent({
  name: "Timeline",
  description:
    "Ordered events down a rail — releases, commits, a migration plan, what happened when. Each entry has a `when`, a `label`, and an optional detail line.",
  props: z.object({
    items: z.array(
      z.object({
        when: z.string().describe('Short, e.g. "Jul 31" or "v0.81"'),
        label: z.string(),
        detail: z.string().optional(),
        tone: TONE.optional(),
      }),
    ),
  }),
  component: ({
    props,
  }: Render<{
    items: { when: string; label: string; detail?: string; tone?: Tone }[];
  }>) => (
    <ol className="acp-openui__timeline">
      {props.items.map((item, i) => (
        <li
          key={i}
          className="acp-openui__tl-item"
          data-tone={item.tone ?? "neutral"}
        >
          <span className="acp-openui__tl-dot" aria-hidden="true" />
          <span className="acp-openui__tl-when">{item.when}</span>
          <span className="acp-openui__tl-body">
            <span className="acp-openui__tl-label">{item.label}</span>
            {item.detail ? (
              <span className="acp-openui__tl-detail">{item.detail}</span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  ),
});

const Comparison = defineComponent({
  name: "Comparison",
  description:
    "Two or three options side by side, each a column of rows, with one optionally marked as your recommendation. The right shape for “should I do A or B” — much clearer than a table with options as rows.",
  props: z.object({
    rows: z.array(z.string()).describe("Row labels, e.g. Effort, Risk, Payoff"),
    options: z.array(
      z.object({
        name: z.string(),
        values: z.array(z.string()).describe("One per row label, same order"),
        recommended: z.boolean().optional(),
        note: z.string().optional(),
      }),
    ),
  }),
  component: ({
    props,
  }: Render<{
    rows: string[];
    options: {
      name: string;
      values: string[];
      recommended?: boolean;
      note?: string;
    }[];
  }>) => (
    <div
      className="acp-openui__compare"
      style={{ "--acp-cols": props.options.length } as React.CSSProperties}
    >
      {props.options.map((opt, i) => (
        <div
          key={i}
          className="acp-openui__compare-col"
          data-recommended={opt.recommended ? "" : undefined}
        >
          <div className="acp-openui__compare-head">
            <span className="acp-openui__compare-name">{opt.name}</span>
            {opt.recommended ? (
              <Badge size="sm" tone="ok">
                Recommended
              </Badge>
            ) : null}
          </div>
          <dl className="acp-openui__compare-rows">
            {props.rows.map((label, r) => (
              <div key={r} className="acp-openui__compare-row">
                <dt>{label}</dt>
                <dd>{opt.values[r] ?? "—"}</dd>
              </div>
            ))}
          </dl>
          {opt.note ? (
            <p className="acp-openui__compare-note">{opt.note}</p>
          ) : null}
        </div>
      ))}
    </div>
  ),
});

// --- charts --------------------------------------------------------------

const BarChart = defineComponent({
  name: "BarChart",
  description:
    "Horizontal bars ranking labelled quantities — biggest files, counts by category. One series, so one color: bar length already encodes the value and coloring bars by rank would waste the identity channel. Sort the data yourself, largest first. Good up to about 25 bars.",
  props: z.object({
    data: z.array(z.object({ label: z.string(), value: z.number() })),
    title: z.string().optional(),
    unit: z.string().optional().describe('Appended to each value, e.g. "ms"'),
  }),
  component: ({
    props,
  }: Render<{
    data: { label: string; value: number }[];
    title?: string;
    unit?: string;
  }>) => {
    const max = Math.max(0, ...props.data.map((d) => d.value));
    return (
      <figure className="acp-openui__chart">
        {props.title ? (
          <figcaption className="acp-openui__label">{props.title}</figcaption>
        ) : null}
        <div className="acp-openui__bars">
          {props.data.map((d, i) => (
            <Tooltip
              key={i}
              content={`${d.label}: ${d.value}${props.unit ?? ""}`}
            >
              <div className="acp-openui__bar-row">
                <div className="acp-openui__bar-label">{d.label}</div>
                {/* No track: a ranking bar grows from the surface. A track is
                    a meter affordance, and drawing one behind every row made
                    each one read as a full bar. */}
                <div className="acp-openui__bar-slot">
                  <div
                    className="acp-openui__bar"
                    style={{ width: `${max > 0 ? (d.value / max) * 100 : 0}%` }}
                  />
                </div>
                {/* The relief rule: every value is directly labeled, so no
                    reading depends on telling two fills apart. */}
                <div className="acp-openui__bar-value">
                  {d.value}
                  {props.unit ? (
                    <span className="acp-openui__unit">{props.unit}</span>
                  ) : null}
                </div>
              </div>
            </Tooltip>
          ))}
        </div>
      </figure>
    );
  },
});

const StackedBar = defineComponent({
  name: "StackedBar",
  description:
    "Part-to-whole: one bar split into labelled segments, with a legend and percentages. Use it for a breakdown that adds up to something — spend by category, lines by language, where the time went. Up to eight parts; fold a long tail into one “Other”.",
  props: z.object({
    data: z.array(z.object({ label: z.string(), value: z.number() })),
    title: z.string().optional(),
    total: z.string().optional().describe('Formatted whole, e.g. "4,351 uses"'),
  }),
  component: ({
    props,
  }: Render<{
    data: { label: string; value: number }[];
    title?: string;
    total?: string;
  }>) => {
    const slices: Slice[] = shareOf(props.data);
    if (slices.length === 0) return null;
    return (
      <figure className="acp-openui__chart">
        {props.title || props.total ? (
          <figcaption className="acp-openui__chart-head">
            {props.title ? (
              <span className="acp-openui__label">{props.title}</span>
            ) : null}
            {props.total ? (
              <span className="acp-openui__chart-total">{props.total}</span>
            ) : null}
          </figcaption>
        ) : null}
        {/* A 2px surface gap separates touching segments — a stroke would add
            ink that isn't data. */}
        <div className="acp-openui__stackbar">
          {slices.map((s, i) => (
            <span
              key={i}
              className="acp-openui__stackbar-seg"
              style={{ width: `${s.percent}%`, background: seriesVar(i) }}
            />
          ))}
        </div>
        <ul className="acp-openui__legend">
          {slices.map((s, i) => (
            <li key={i}>
              <span
                className="acp-openui__swatch"
                style={{ background: seriesVar(i) }}
                aria-hidden="true"
              />
              <span className="acp-openui__legend-label">{s.label}</span>
              <span className="acp-openui__legend-val">{s.percentLabel}</span>
            </li>
          ))}
        </ul>
      </figure>
    );
  },
});

const LineChart = defineComponent({
  name: "LineChart",
  description:
    "A trend over an ordered sequence — commits per month, build time per release. Pass the points in order; the first, middle, and last labels are shown on the axis, and the peak is labeled.",
  props: z.object({
    data: z.array(z.object({ label: z.string(), value: z.number() })),
    title: z.string().optional(),
    unit: z.string().optional(),
  }),
  component: ({
    props,
  }: Render<{
    data: { label: string; value: number }[];
    title?: string;
    unit?: string;
  }>) => {
    if (props.data.length < 2) return null;
    const points: Point[] = props.data.map((d) => ({ value: d.value }));
    const values = props.data.map((d) => d.value);
    const peak = Math.max(...values);
    const low = Math.min(...values);
    const last = props.data[props.data.length - 1]!;
    const mid = props.data[Math.floor((props.data.length - 1) / 2)]!;
    return (
      <figure className="acp-openui__chart">
        {props.title ? (
          <figcaption className="acp-openui__label">{props.title}</figcaption>
        ) : null}
        <div className="acp-openui__line">
          <svg
            viewBox="0 0 100 40"
            preserveAspectRatio="none"
            role="img"
            aria-label={`${props.title ?? "Trend"}: ${low} to ${peak}, ending at ${last.value}`}
          >
            <path className="acp-openui__line-area" d={areaPath(points)} />
            <path
              className="acp-openui__line-path"
              d={linePath(points)}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span className="acp-openui__line-peak">
            {peak}
            {props.unit ? (
              <span className="acp-openui__unit">{props.unit}</span>
            ) : null}
          </span>
        </div>
        <div className="acp-openui__line-axis">
          <span>{props.data[0]!.label}</span>
          <span>{mid.label}</span>
          <span>{last.label}</span>
        </div>
      </figure>
    );
  },
});

// --- cards ---------------------------------------------------------------

/**
 * A card's thumbnail. Loads asynchronously through the host, and renders
 * nothing at all until (and unless) it resolves — a broken-image glyph or a
 * reserved gray box would both be louder than the missing picture is
 * important. See `image-source.ts` for what is allowed.
 */
function CardImage({ src, alt }: { src: string; alt: string }) {
  const host = useOpenUiHost();
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void host.loadImage(src).then((loaded) => {
      if (live) setUri(loaded);
    });
    return () => {
      live = false;
    };
  }, [host, src]);

  if (!uri) return null;
  return <img className="acp-openui__card-img" src={uri} alt={alt} />;
}

const Card = defineComponent({
  name: "Card",
  description:
    "One thing presented as a card: a title, an optional image from the repository, a few facts, tags, and an optional action. Use a Card when the subject is an *object* — a page, a package, a release, a proposal — rather than a measurement. Put several in a CardGrid.",
  props: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    image: z
      .string()
      .optional()
      .describe(
        'Path to an image file inside the working directory, e.g. "public/og-image.png". Repository files only — a URL is ignored.',
      ),
    facts: z
      .array(z.object({ label: z.string(), value: z.string() }))
      .optional(),
    tags: z.array(z.string()).optional(),
    tone: TONE.optional().describe("Colors the card's top edge"),
    action: action()
      .optional()
      .describe("Fires when the card's button is pressed"),
    actionLabel: z.string().optional(),
  }),
  component: ({
    props,
  }: Render<{
    title: string;
    subtitle?: string;
    image?: string;
    facts?: { label: string; value: string }[];
    tags?: string[];
    tone?: Tone;
    action?: unknown;
    actionLabel?: string;
  }>) => {
    const trigger = useTriggerAction();
    return (
      <article className="acp-openui__card" data-tone={props.tone ?? "neutral"}>
        {props.image ? <CardImage src={props.image} alt={props.title} /> : null}
        <div className="acp-openui__card-body">
          <div className="acp-openui__card-title">{props.title}</div>
          {props.subtitle ? (
            <div className="acp-openui__card-sub">{props.subtitle}</div>
          ) : null}
          {props.facts && props.facts.length > 0 ? (
            <dl className="acp-openui__card-facts">
              {props.facts.map((f, i) => (
                <div key={i}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {props.tags && props.tags.length > 0 ? (
            <div className="acp-openui__card-tags">
              {props.tags.map((t, i) => (
                <Badge key={i} size="sm" tone="neutral">
                  {t}
                </Badge>
              ))}
            </div>
          ) : null}
          {props.actionLabel ? (
            <div className="acp-openui__card-action">
              <KitButton
                size="sm"
                onClick={() => {
                  void trigger(
                    props.actionLabel!,
                    undefined,
                    props.action as Parameters<
                      ReturnType<typeof useTriggerAction>
                    >[2],
                  );
                }}
              >
                {props.actionLabel}
              </KitButton>
            </div>
          ) : null}
        </div>
      </article>
    );
  },
});

const CardGrid = defineComponent({
  name: "CardGrid",
  description:
    "A responsive grid of Cards — the shape for “here are the six things I found”. Two or three across on a wide panel, one on a narrow one.",
  props: z.object({
    children: CHILDREN,
    columns: z
      .enum(["two", "three"])
      .optional()
      .describe("Preferred density; default two"),
  }),
  component: ({
    props,
    renderNode,
  }: Render<{ children: unknown; columns?: string }>) => (
    <div className="acp-openui__cards" data-columns={props.columns ?? "two"}>
      {childrenOf(props.children).map((child, i) => (
        <div key={i} className="acp-openui__cards-item">
          {renderNode(child)}
        </div>
      ))}
    </div>
  ),
});

// --- emphasis ------------------------------------------------------------

const Callout = defineComponent({
  name: "Callout",
  description:
    "The conclusion, the risk, or the recommendation — one short paragraph set apart with a colored edge. At most one or two per block; a block of callouts emphasizes nothing.",
  props: z.object({
    text: z.string(),
    tone: TONE.optional(),
    title: z.string().optional(),
  }),
  component: ({
    props,
  }: Render<{ text: string; tone?: Tone; title?: string }>) => (
    <aside className="acp-openui__callout" data-tone={props.tone ?? "info"}>
      {props.title ? (
        <div className="acp-openui__callout-title">{props.title}</div>
      ) : null}
      <p className="acp-openui__callout-text">{props.text}</p>
    </aside>
  ),
});

const Pill = defineComponent({
  name: "Pill",
  description:
    "A small inline chip for a single status word — use inside a horizontal Stack, not as a layout element.",
  props: z.object({ text: z.string(), tone: TONE.optional() }),
  component: ({ props }: Render<{ text: string; tone?: Tone }>) => (
    <Badge
      size="sm"
      tone={
        props.tone === "positive"
          ? "ok"
          : props.tone === "negative"
            ? "err"
            : props.tone === "warning"
              ? "warn"
              : props.tone === "info"
                ? "info"
                : "neutral"
      }
    >
      {props.text}
    </Badge>
  ),
});

const Code = defineComponent({
  name: "Code",
  description:
    "A few lines of code or config worth showing inside the visual — a config line to add, a command to run. Anything longer belongs in a normal fenced code block outside the visual.",
  props: z.object({ text: z.string(), caption: z.string().optional() }),
  component: ({ props }: Render<{ text: string; caption?: string }>) => (
    <div className="acp-openui__code">
      {props.caption ? (
        <div className="acp-openui__label">{props.caption}</div>
      ) : null}
      <pre>{props.text}</pre>
    </div>
  ),
});

// --- action --------------------------------------------------------------

function ActionButton({
  props,
}: Render<{ label: string; action?: unknown; variant?: string }>) {
  const trigger = useTriggerAction();
  return (
    <KitButton
      size="sm"
      variant={props.variant === "primary" ? "primary" : "normal"}
      onClick={() => {
        void trigger(
          props.label,
          undefined,
          props.action as Parameters<ReturnType<typeof useTriggerAction>>[2],
        );
      }}
    >
      {props.label}
    </KitButton>
  );
}

const Button = defineComponent({
  name: "Button",
  description:
    'A button the user can press. Give it @ToAssistant("do this next") to send yourself a follow-up request. Offer one only when there is a genuine next step.',
  props: z.object({
    label: z.string(),
    action: action().optional(),
    variant: z.enum(["normal", "primary"]).optional(),
  }),
  component: ActionButton,
});

/** Every component an agent may name. */
export const OPENUI_COMPONENTS = [
  Stack,
  Section,
  Heading,
  Text,
  Divider,
  Metric,
  KeyValue,
  Progress,
  Table,
  StatusList,
  Timeline,
  Comparison,
  Card,
  CardGrid,
  BarChart,
  StackedBar,
  LineChart,
  Callout,
  Pill,
  Code,
  Button,
  ...OPENUI_FORM_COMPONENTS,
] as const;

/**
 * Grouped so the generated prompt reads as a palette with guidance rather
 * than a flat list — the difference between an agent that always builds the
 * same metrics-chart-table block and one that picks a shape to fit the
 * question.
 */
export const OPENUI_GROUPS = [
  {
    name: "Structure",
    components: ["Stack", "Section", "Heading", "Text", "Divider"],
    notes: [
      "Every block starts `root = Stack([...])` and its first child should be a Heading.",
      "Use Section once a block covers more than one idea; a flat Stack of ten things is hard to scan.",
    ],
  },
  {
    name: "Numbers",
    components: ["Metric", "KeyValue", "Progress"],
    notes: [
      "A horizontal Stack of three or four Metrics is the standard opening row.",
      "Give a Metric a `trend` array whenever you have a history for it — a sparkline costs one extra argument and says more than the number alone.",
      "KeyValue for a flat set of facts; Progress for one quantity out of a whole.",
    ],
  },
  {
    name: "Data",
    components: ["Table", "StatusList", "Timeline", "Comparison"],
    notes: [
      "StatusList, not a Table with a fake checkmark column, for pass/fail findings.",
      "Comparison, not a Table, when the reader is choosing between two or three options.",
      "Timeline when the point is the order things happened in.",
    ],
  },
  {
    name: "Cards",
    components: ["Card", "CardGrid"],
    notes: [
      "A Card is for an object — a page, a package, a release; a Metric is for a measurement.",
      "A Card's `image` is a path to a file in the repository (a screenshot, a logo, an OG image). A URL is ignored, so do not reach for one.",
    ],
  },
  {
    name: "Charts",
    components: ["BarChart", "StackedBar", "LineChart"],
    notes: [
      "BarChart ranks one series; StackedBar breaks a whole into parts; LineChart shows a trend over an ordered sequence.",
      "Never fold two different measures into one chart — use two charts.",
    ],
  },
  {
    name: "Emphasis and action",
    components: ["Callout", "Pill", "Code", "Button"],
    notes: [
      "End with one Callout carrying the conclusion, and a Button only if there is a real next step.",
    ],
  },
  {
    name: "Asking the user",
    components: [
      "Form",
      "TextField",
      "ChoiceField",
      "MultiChoiceField",
      "SelectField",
      "ToggleField",
      "NumberField",
      "DateField",
      "RangeField",
    ],
    notes: [
      "A Form collects answers and sends them back as the user's next turn — so only ask when you genuinely cannot proceed without the answer.",
      "MultiChoiceField is the one that earns a block: ticking boxes beats retyping a list of filenames.",
      "Short fields (SelectField, NumberField, DateField, ToggleField) sit two across; put related pairs next to each other, like a start and an end date.",
      "Ask the fewest fields that unblock you. A form of eight questions is an interrogation; three is a decision.",
      "Never ask for something you can read from the repository yourself.",
    ],
  },
];

export const openUiLibrary = createLibrary<ComponentRenderer<any>>({
  root: "Stack",
  components: [...OPENUI_COMPONENTS],
  componentGroups: OPENUI_GROUPS,
});
