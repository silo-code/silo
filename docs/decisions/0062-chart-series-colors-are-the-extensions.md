---
status: accepted
date: 2026-12-09
---

# 0062. Chart series colors are the extension's, not the theme's

## Context

Rich UI blocks let a Chat agent answer with a chart, and a chart needs
something Silo's theming contract does not have: a data-visualization ramp.
[ADR 0017](./0017-css-theming-contract.md) gives an extension the **design
tokens** — one accent, four status hues, a set of surfaces, fonts, radii — and
that vocabulary is for UI chrome. Asked to carry series colors it is not merely
thin but measurably wrong:

- In Core Dark, `--silo-color-accent` is `#a0a0a0` — OKLCH chroma **0**. Every
  bar drawn with the accent is literally gray.
- `--silo-color-ok` against `--silo-color-warn` separates by **ΔE 0.8** under
  deuteranopia (11.7 unsimulated). Two series painted with them are the same
  color to a reader with the most common form of color-vision deficiency.
- The status tokens carry **reserved meaning**. A series that borrows
  `--silo-color-error` tells the reader "this one is broken", which is a claim
  the data did not make.

So a chart has to get its series colors from somewhere other than the theming
contract. The wrinkle is that nothing in the repo's gates says so, and nothing
stops the obvious alternative either. The stylelint rule
`silo/extension-design-tokens-only` reads **CSS**; these values are TypeScript
literals injected at runtime as inline custom properties under
extension-private `--acp-*` names rather than `--silo-*` ones. `pnpm lint` has
nothing to say about them in either direction. The design-token contract was
not violated so much as stepped around — which is exactly the case that wants a
record rather than a suppression, because a reader who meets the hard-coded
hexes before the measurements above reads them as a direct contradiction of the
repo's design-token rule.

## Decision

A rich block's **series colors belong to the extension**, not to the user's
theme. `silo.agents-chat-panel` ships a documented, validated palette — eight
categorical slots per color scheme plus one sequential fill/track pair — as
values in its own source, and injects them on a block's root element as
`--acp-series-1…8`, `--acp-seq-fill` and `--acp-seq-track`. Components
reference those variables and never a literal, so there is one place a color is
chosen and one place to re-validate.

Three rules come with it:

- **Chart chrome stays themed.** Axis text, gridlines, surfaces and borders
  keep consuming `--silo-*` design tokens, so a block still sits inside the
  user's theme; only the data marks are the extension's.
- **The slot order is fixed and assigned in sequence, never cycled.** That
  ordering _is_ the color-vision-deficiency safety mechanism — the first pairs
  are the ones measured to separate. A ninth series folds into "Other" rather
  than minting or reusing a hue.
- **The relief rule.** Light carries one WARN: three slots sit under 3:1
  contrast on white. That is accepted only because every chart here ships
  **direct value labels**, so no value is reachable by color alone. A chart that
  drops its labels loses the basis for the palette passing.

The values are the `dataviz` skill's documented default palette, re-validated
against Silo's own surfaces (`#ffffff` light, `#0f1115` dark) rather than the
skill's; the commands are recorded in the palette module's own header so a
future edit re-runs them instead of eyeballing a replacement.

## Consequences

- **A theme author cannot restyle a chart.** This is the cost, stated plainly:
  a strongly-tinted custom theme will have blocks that do not match it, and the
  first bug report will be "my charts don't match my theme". The answer today is
  that they are not supposed to — the same way VS Code ships `charts.*` theme
  colors separately from its chrome, because the two have different jobs.
- **Shipped blocks fix their series colors**, which is what makes this hard to
  reverse. A transcript is a record; a block rendered last month keeps the
  colors it was drawn with.
- **Accessibility is a property of the palette, not of each chart.** A
  component author picks a slot and inherits the validation. The flip side is
  that the palette is now a thing to maintain: editing a slot means re-running
  both validator commands, and adding a ninth is a decision, not a line.
- **`pnpm lint` still says nothing.** Nobody is stopped from hard-coding a
  color in a block component, and the lint gate cannot see it. The defense is
  this record plus the single-source palette module, not a rule.
- **Nothing moves on the host ↔ extension boundary.** The palette is private to
  one extension: no public symbol, no `ctx` addition, no new token in the
  theming contract. A third-party extension that wants charts today has the same
  problem and no help from the SDK.

## Alternatives considered

- **Draw charts from the design tokens.** The option the repo's rules imply,
  and the one the measurements rule out — a gray accent and two
  indistinguishable status hues are not a categorical ramp, and reserved
  meaning is not borrowable.
- **Promote `--silo-chart-*` tokens into the SDK now**, so a theme author gets
  the chart ramp as part of the theming contract and every extension gets the
  same vocabulary. **Deferred, not rejected** — and it is the likely eventual
  answer. It is a public-surface addition with the version asymmetry that comes
  with one ([ADR 0026](./0026-sdk-component-set.md)): internal consumers ride
  HEAD while third parties ride the last published SDK, so the shape wants to be
  right before it is published. Nothing here commits to it, and nothing here
  blocks it: the extension-private `--acp-*` names are the indirection that lets
  the values move later without touching a component.
- **A lint suppression for the hard-coded values.** Not available (the rule
  never fires) and not wanted if it were: the question is not whether a literal
  is allowed in this file but whether charts are themed at all, which is a
  design decision and belongs here.
- **Let the agent choose colors.** Rejected on the same grounds the palette
  exists: a model asked for a hue cannot validate contrast or deuteranopia
  separation, and the slot order is the safety mechanism.

## References

- [ADR 0017](./0017-css-theming-contract.md) — the CSS theming contract: design
  tokens vs. component tokens vs. internal tokens, and what an extension may
  consume.
- [ADR 0026](./0026-sdk-component-set.md) — one source for the design-system
  kit, and the published-SDK version asymmetry a `--silo-chart-*` promotion
  would inherit.
- Rich UI blocks in the Chat transcript (RFC 0067) is the feature this palette
  serves; the palette module's own header carries the validator commands and the
  measured values.
