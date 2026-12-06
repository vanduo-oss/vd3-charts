# Design: v2 performance

## Principles

- SVG stays the default and the a11y/SSR/print surface. Canvas is an opt-in
  marks layer, never the chrome.
- Internal refactors (delegation, keyed updates) must not change emitted DOM
  structure for existing options — pinned by the existing suite plus new
  "DOM stability" tests that render with 1.x options before/after the refactor.
- Perf numbers are measured, not asserted in unit tests (jsdom is not a
  browser); budgets live in Playwright e2e against built dist.

## Event delegation

`attachTooltip`/`attachClick`/keyboard currently bind per mark. Replace with
listeners on the marks group (`pointerover`, `pointermove`, `pointerout`,
`click`, `focusin`, `focusout`, `keydown`) resolving the mark via
`closest('[data-vd-mark-key]')`. Roving tabindex stays on marks (focusin/out
delegation works). Tests: same behaviors, assert listener count on group not
per-mark (spy on addEventListener).

## Keyed partial updates

`renderMarks` becomes: build desired mark list (key = existing
`data-vd-mark-key` scheme); diff against existing children of the marks group;
reuse node → update attrs (`x/y/width/height/d/fill/...`) in place; insert new;
remove stale. Order normalized by appending in order. Focus: if the focused key
still exists, keep focus (existing behavior). Theme changes still full chrome
rebuild. The bounded "second pass if table height changed the chart area"
logic is preserved.

## LTTB decimation

`src/decimate.js`: pure LTTB (leeoniya algorithm, ~60 lines, MIT-clean-room
implementation from the published algorithm description — no code copied).
Applied per series on sorted-by-x points when `count > threshold`. Always keep
first/last. Decimated points drive path + canvas; tooltip/click on decimated
chart maps back to nearest original point. Option: `decimation: false | { threshold?: number }`.

## Canvas renderer

`src/renderers/canvas.js` implements the foundation interface:
`{ name:'canvas', mount(instance, svg) -> creates <canvas> layered under the
marks group (same pixel box, devicePixelRatio-aware), render(instance, marks)
-> draws bars/lines/areas/points/slices as paths with resolved theme colors,
hitTest(instance, x, y) -> { key, datum, index } | null, resize(), destroy() }`.
Marks group in SVG stays empty (aria-hidden canvas; the sr-only/visible data
table + mark-less keyboard model: keyboard nav operates on the *logical* mark
list — expose `instance.getMarks()` and drive focus ring as an SVG overlay
circle/rect `.vd-chart-focus-ring` so keyboard a11y is identical across
renderers). `renderer:'auto'`: after computing mark count, pick canvas if
`marks > autoThreshold`, re-evaluate on `update()` (switching renderers
re-mounts the layer cleanly). Interactions (tooltip/click/keyboard/crosshair)
route through `hitTest` when canvas is active.

## Streaming

`appendData(rows)`: push rows, recompute domain incrementally (expand only),
keyed update — no full rebuild when `data` only grew (track a dirty flag).
`maxPoints`: drop from the front (shift) and recompute. Emits normal
`update` semantics (theme observer etc. untouched). Tests: domain growth,
ring buffer, focus preservation.

## Budgets

`scripts/check-size.mjs`: gzip budgets — index.js ≤ 30 KB, core.js ≤ 26 KB,
css ≤ 6 KB (2.0.0 targets; bump deliberately per release, CI fails on
regression). Wired into `release:check` before pack-smoke.
`tests/e2e/perf.spec.ts`: fixture page rendering 10k / 100k point line chart
with `renderer:'auto'` and `'svg'`; measure `performance.now()` around
`update()` and a hover hit-test; assert budgets (canvas 100k < 400 ms render;
svg 10k < 1500 ms; hit-test < 16 ms), 5-trial median, fail on p95 breach.
Recorded numbers go into SKILL.md (replacing/extending the flowchart-style
methodology note).
