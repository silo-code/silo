/**
 * A sample block covering the whole component library (RFC 0067), opened from
 * **View → Rich UI Blocks Demo**. (Silo has no command palette, so the menu
 * entry registered in `index.tsx` is how the command is reached.)
 *
 * Why this exists: judging the library by prompting an agent is slow, costs a
 * turn, and conflates two questions — whether the components look right, and
 * whether the model chose well. The demo answers only the first, instantly,
 * in the reader's own theme. It is also the fastest way to see a change to
 * `library.tsx` or `openui.css` land.
 *
 * Kept as OpenUI Lang source rather than as React, so it exercises exactly
 * the path an agent's reply takes: parser, renderer, component library. A
 * component that works here works for an agent.
 */

export const DEMO_TITLE = "Rich UI blocks — demo";

export const DEMO_SOURCE = `root = Stack([head, kpis, secCards, secCharts, secAudit, secDecide, secAsk, cta])

head = Heading("Rich UI blocks — every component", "A sample block. Nothing here was measured; it exists to show the shapes an agent can reach for.")

kpis = Stack([k1, k2, k3, k4], "horizontal")
k1 = Metric("Bundle", "412 kB", "-8% vs last tag", "positive", [470, 462, 455, 448, 441, 430, 412])
k2 = Metric("Tests", "1,339", "4 skipped", "neutral")
k3 = Metric("Coverage", "82%", "+3 pts", "positive", [71, 74, 73, 76, 79, 80, 82])
k4 = Metric("Open issues", "17", "3 need triage", "warning")

secCards = Section("Cards — for objects rather than measurements", [grid])
grid = CardGrid([c1, c2, c3], "three")
c1 = Card("packages/sdk", "The public, types-first leaf", null, c1f, c1t, "positive")
c1f = [{label: "Exports", value: "214"}, {label: "Version", value: "0.63.1"}]
c1t = ["published", "stable"]
c2 = Card("packages/extension-host", "Workbench host runtime", null, c2f, c2t, "info")
c2f = [{label: "Exports", value: "96"}, {label: "Internal", value: "yes"}]
c2t = ["privileged"]
c3 = Card("extensions-silo", "Bundled silo.* extensions", null, c3f, c3t, "warning")
c3f = [{label: "Extensions", value: "9"}, {label: "Tests", value: "1,339"}]
c3t = ["bundled"]

secCharts = Section("Charts", [stack, bars, line])
stack = StackedBar(stackData, "Lines by package", "48,210 lines")
stackData = [p1, p2, p3, p4, p5]
p1 = {label: "extension-host", value: 21400}
p2 = {label: "extensions-silo", value: 17890}
p3 = {label: "sdk", value: 5120}
p4 = {label: "extensions-core", value: 2900}
p5 = {label: "git-api", value: 900}
bars = BarChart(barData, "Slowest test files", "ms")
barData = [q1, q2, q3, q4, q5]
q1 = {label: "acp-jsonrpc", value: 1840}
q2 = {label: "editor-service", value: 1120}
q3 = {label: "transcript-model", value: 760}
q4 = {label: "git-explorer", value: 410}
q5 = {label: "table-align", value: 90}
line = LineChart(lineData, "Build time per release", "s")
lineData = [n1, n2, n3, n4, n5, n6, n7]
n1 = {label: "0.75", value: 41}
n2 = {label: "0.76", value: 44}
n3 = {label: "0.77", value: 39}
n4 = {label: "0.78", value: 37}
n5 = {label: "0.79", value: 38}
n6 = {label: "0.80", value: 33}
n7 = {label: "0.81", value: 29}

secAudit = Section("Findings and facts", [audit, kv, prog, tl])
audit = StatusList(auditItems)
auditItems = [s1, s2, s3, s4]
s1 = {label: "Boundary lint", status: "ok", note: "no violations"}
s2 = {label: "Published SDK docs", status: "warn", note: "2 symbols undocumented"}
s3 = {label: "Changelog", status: "error", note: "missing for 0.81.1"}
s4 = {label: "Release notes", status: "pending", note: "drafted, unpublished"}
kv = KeyValue(kvItems)
kvItems = [v1, v2, v3]
v1 = {label: "Node", value: "24.21.0"}
v2 = {label: "pnpm", value: "10.30.1"}
v3 = {label: "Tauri", value: "2.9.0", tone: "warning"}
prog = Progress("Migration complete", 72, "neutral", "13 of 18 panels moved")
tl = Timeline(tlItems)
tlItems = [t1, t2, t3]
t1 = {when: "Nov 02", label: "RFC accepted", detail: "0066 verified file links"}
t2 = {when: "Nov 28", label: "Shipped in 0.81", detail: "behind a setting", tone: "positive"}
t3 = {when: "Today", label: "Follow-up open", detail: "link policy for remote paths", tone: "warning"}

secDecide = Section("A decision", [cmp, code, note])
cmp = Comparison(cmpRows, cmpOpts)
cmpRows = ["Effort", "Risk", "Reversible"]
cmpOpts = [o1, o2]
o1 = {name: "Pin the adapter version", values: ["1 day", "Low", "Yes"], recommended: true, note: "Every checkout resolves the same version, so a live probe result keeps meaning something."}
o2 = {name: "Track the latest release", values: ["1 hour", "Medium", "No"], note: "Picks up fixes the day they ship, but a protocol change can land without warning."}
code = Code("pnpm why @zed-industries/claude-code-acp", "How to check what actually resolved")
note = Callout("Everything above is sample data. Use this page to judge the components, then prompt an agent to judge the choices it makes with them.", "info", "About this demo")

secAsk = Section("Asking the user — the input half", [form])
form = Form("demo", formFields, null, "Answers come back as your next turn, labelled the way they were asked.", "Start the work")
formFields = [ff1, ff2, ff3, ff4, ff5, ff6, ff7, ff8, ff9]
ff1 = MultiChoiceField("files", "Which files should I touch?", fileOpts, fileDefaults)
fileOpts = ["AcpChatPanel.tsx", "library.tsx", "openui.css", "primer.ts", "demo-source.ts"]
fileDefaults = ["library.tsx", "openui.css"]
ff2 = ChoiceField("depth", "How far should I go?", depthOpts, "surgical")
depthOpts = [d1, d2, d3]
d1 = {value: "surgical", label: "Surgical", description: "Smallest change that works"}
d2 = {value: "refactor", label: "Refactor", description: "Fix the shape while I am in there"}
d3 = {value: "rewrite", label: "Rewrite", description: "Start the module over"}
ff3 = SelectField("branch", "Branch", branchOpts, "feat/verified-file-links")
branchOpts = ["feat/verified-file-links", "main", "new branch"]
ff4 = NumberField("rounds", "Review rounds", 2, 0, 5, 1)
ff5 = DateField("start", "Start on", "2026-12-08", "2026-12-04")
ff6 = DateField("ship", "Ship by", null, "2026-12-04", null, "Leave empty for no deadline")
ff7 = ToggleField("tests", "Run the test suite after", true, "Adds about 40 seconds")
ff8 = TextField("note", "Anything else?", "Constraints, files to avoid…")
ff9 = RangeField("budget", "Token budget per turn", 0, 200, budgetDefault, 5, null, "k", "Rough cap; the agent stops and asks past it")
budgetDefault = [40, 120]

cta = Stack([b1, b2], "horizontal")
b1 = Button("Looks right", null, "primary")
b2 = Button("Needs work")
`;
