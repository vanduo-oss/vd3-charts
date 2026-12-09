# Changelog

All notable changes to `@vanduo-oss/vd3-charts` are documented here.

## 2.0.1 — 2026-12-09

Patch release fixing the library defects and visual-stress edge cases found
across the 8-page stress-test workbench (`tests/charts/v2-stress-fixes.spec.ts`
and `tests/charts/v2-regression-fixes.spec.ts`), plus expanded 2-tier visual and
geometric Playwright QA gates. No API changes; rendering is unchanged for inputs
that did not exhibit a defect. Full change record:
`openspec/changes/2026-12-07-stress-audit-fixes-v201/`.

### Fixed

- **Data correctness** — multi-series null gaps no longer corrupt the
  categorical X order or draw backwards-looping lines, `connectNulls: false`
  splits multi-series paths at gaps, and grouped multi-bar, combo (bars and
  line points), and multi-series bubble guard `isFiniteNumber(row.y)` so
  `y: null` is always a gap and never coerced to zero (`yScale(0)`); ordinal
  labels like `"Day 1"`, `"Cohort 2024"`, `"Wave 1 2024"`, `"Plan 2024"`, and
  `"2024-99-99"` stay categorical instead of corrupting into time axes
  (`isDateLike` restricts word positions to real month names and gates every
  match on a finite `Date.parse`); the default number formatter preserves
  significant digits on sub-milli values instead of rounding to `"0"`.
- **Scales, axes & RTL** — `ticks()` uses a two-sided float epsilon and never
  emits phantom ticks beyond the domain; crowded X-tick labels auto-fit via
  thinning, ellipsis truncation, or `-90°` vertical rotation (`text-anchor="end"`
  on a `>= 22 px` grid so rotated ticks extend down-and-left away from the plot
  and never intrude or overlap, shared with heatmap), with edge anchors adjusted
  instead of clipping; left/right margins grow dynamically for wide Y tick
  labels, rotated Y-axis labels, and the first rotated X tick's leftward extent;
  short plots (`< 150 px` plot height) scale down default Y tick density; a
  right legend anchors past the right-axis gutter; `stack: 'percent'` formats Y
  ticks as `0%..100%` unless `yFormat` is set; `direction: 'rtl'` mirrors
  categorical order across all categorical chart types (including line, area,
  scatter, bubble, histogram bins, boxplot, and candlestick).
- **Palette & theming** — an explicit `palette` (`'colorblind'` or a custom
  array of any length) wins over CSS `--vd-chart-N` tokens even when the
  package stylesheet is imported, custom arrays keep their full length (`> 8`),
  and the theme observer forwards `palette` while also watching `data-theme`
  (and related attributes) on ancestor elements. Without a `palette` option the
  CSS token cascade is unchanged.
- **Chrome layout & re-render stability** — `ChartInstance.render()` resets
  `layoutExtra` and recomputes adaptive extras against `instance.baseMargin`
  across up to 3 bounded passes so theme toggles, `update()`, resize, legend
  clicks, and `resetZoom()` preserve grown margins without oscillating; chart
  `title` ellipsis-truncates to `width - margin.left` and shares the top row
  with a top legend only when both fit (otherwise the legend wraps below and
  grows `margin.top`); data labels poking above the plot top grow `margin.top`
  when colliding with chrome; `pruneOverlappingDataLabels` deterministically
  hides clashing value labels (`hideOverlap`-style) after the final layout pass.
- **Marks & legend toggle** — negative bar labels render below negative bars
  in all three bar paths; funnel stage labels use a contrasting fill inside the
  stage or move outside only when outside room fits more characters (preventing
  invisible 1:1 text or `"O…"` truncation on wide top stages); pie/donut slice
  labels adapt to slice luminance; donut `centerLabel`/`centerSubLabel` scale to
  the hole and truncate at the 9 px floor; donut/pie `legend.toggle` is two-way
  (colors and legend items stay keyed on all rows, hiding all slices renders
  `"No data"` while keeping the full legend interactive, also radar series);
  gauge arcs render as filled ring sectors with radius-scaled value text and a
  hub-clearing bottom label; radar uses symmetric polar margins, angle-aware
  label anchors, and truncation.
- **Plugin parity** — `bubble` supports `series` / `color` / `legend` and
  keeps categorical X labels in tooltips/aria; `histogram`, `waterfall`, and
  `combo` honor `dataLabels`; heatmap `colorScale` accepts `rgb()/rgba()` and
  3-digit hex.
- **Canvas & export** — canvas marks are clipped to the plot (zoom-safe) and
  hit-testing respects both plot axes; `toSVG()` / `toPNG()` embed the canvas
  layer as an `<image>` and strip `.vd-chart-focus-ring`, so canvas-mode
  exports contain the marks.
- **Sizing** — explicit `width` / `height` are used as-is (the 160/140 px floors
  apply only to measured sizes) and an explicit height sets the container
  `min-height` so the CSS `220px` floor can't inflate short banners.

### Changed

- `tests/charts/fixtures/dom-golden-1x.json` regenerated for the additive
  marker classes only (`vd-chart-title-text`, `vd-chart-axis-label-x`,
  `vd-chart-center-label`, `vd-chart-center-sublabel`,
  `vd-chart-legend-top/-right`); all geometry of the pinned 1.x cases is
  unchanged. Regenerate with `REGEN_GOLDEN=1 pnpm exec vitest run
  tests/charts/dom-stability.spec.ts`.
- Expanded QA gates with a 2-tier visual/geometric stress audit (`ci:check` for
  fast Tier 1 GitHub CI, `test:stress` / `test:stress:full` and `release:check`
  for full multi-viewport light/dark Vue 3 matrix, on-mark contrast, tooltip
  bounds/contrast, and `toSVG()` verification).

## 2.0.0 — 2026-12-06

Purely additive major release, aligned with the `@vanduo-oss/vd3` 2.0.0 wave:
every new option defaults to the 1.x behavior.

### Added

- **Foundation** — `./core` and `./vue` subpath exports alongside the unchanged
  root `"."` entry (`dist/core.*` has zero imports and loads in Node without a
  DOM); a chart-type plugin registry (`registerChartType`,
  `unregisterChartType`, `getChartType`, `listChartTypes`) plus instance
  lifecycle hooks (`on`/`off` for `beforeRender`, `afterRender`,
  `beforeUpdate`, `destroy`; a throwing hook is isolated and reported via
  `console.warn` without breaking the render); a renderer interface on
  `ChartInstance` (`setRenderer`, SVG stays the default); and a
  `useChart(options)` Vue composable returning
  `{ el, instance, update, refresh, destroy }`.
- **Scales & axes** — `scaleLog`, `scaleSqrt`, `scaleSymlog` continuous scales
  plus a `yScale`/`yScaleRight` option (`'linear'` default, `'log'`, `'sqrt'`,
  `'symlog'`) on cartesian charts; calendar-aware time axes via `xTickCount`
  (d3-like closest-interval selection, UTC-safe weeks/months/years; opt-in —
  pass `timeTicks: 'linear'` for the 1.x epoch ticks) with a `formatTimeTick`
  helper; secondary right y axis through `yAxisRight` + `series[].axis: 'right'`
  (`.vd-chart-tick-y2`, `.vd-chart-axis-label-y2`).
- **Curves & gaps** — `curve: 'step' | 'monotone'` for line/area paths and
  `connectNulls: false` to split paths at null y values (default `true` keeps
  the 1.x bridging).
- **Stacking** — `stack: true | 'percent' | groupKey` for bar and area series,
  recomputing domains and the data table.
- **Interaction** — `zoom: { x?, y?, brush?, wheel? }` (brush rubber-band,
  wheel zoom around the cursor, `+`/`-`/`0` keys) with `instance.resetZoom()`;
  `crosshair: true` for a crosshair plus shared nearest-x tooltip
  (`role="status"`); legend click-toggle via `legend: { toggle: true }` /
  `legendToggle: true` flipping `series[].hidden`; paged "+N more" legend
  beyond 8 items; hover emphasis classes on marks and legend items.
- **Animation** — `animation: { duration?, easing?, delay?, stagger? }` (or
  `true`) animates mark opacity/transform via the Web Animations API and is
  skipped entirely under `prefers-reduced-motion: reduce`.
- **Export** — `instance.toSVG()`, `instance.toCSV()`, `instance.toPNG()`.
- **Internationalization & theming** — `locale` threads a BCP-47 tag through
  every `Intl` output (ticks, labels, tooltip, aria, data table) with
  `setNumberFormatter`/`getNumberFormatter` overrides; `direction: 'rtl'`
  mirrors the layout (`.vd-chart-rtl`); `palette: 'colorblind'` or a custom
  `string[]`; dark-chrome fallbacks in the stylesheet for
  `[data-theme="dark"]` and `prefers-color-scheme: dark`.
- **Ten built-in plugin chart types** — `gauge`, `heatmap`, `boxplot`,
  `candlestick`, `histogram`, `waterfall`, `funnel`, `radar`, `bubble`
  (`r` accessor), and `combo` (bar+line with secondary axis), each with the
  standard accessibility surface (graphics roles, data table, roving keyboard
  focus) and a recipe in `recipes/`.
- **Vue surface** — `VdChart` (and the typed wrappers) declare props for all
  of the above; `VdChartType` covers the 16 registered kinds; updated
  `dist/*.d.ts` declarations.
- **Performance** — event delegation (one pointer/click/keyboard listener set
  on the marks group, resolved through `data-vd-mark-key`, instead of ~7
  listeners per mark); keyed partial mark updates that patch existing mark
  nodes in place and insert/remove only the diff (1.x options render
  byte-identical DOM, pinned by the golden snapshots); LTTB decimation for
  line/area/scatter above `decimation.threshold` (default 2000, `decimation:
  false` opts out) with the original points kept for tooltips and the data
  table; a canvas renderer behind `renderer: 'svg' | 'canvas' | 'auto'`
  (default `'svg'`; `'auto'` switches to canvas above `autoThreshold` marks
  while axes/legend/tooltip/table stay SVG/DOM, with spatial-index
  hit-testing); streaming `appendData`/`prependData`/`maxPoints`; and gated
  size/perf budgets (gzip budgets in `scripts/check-size.mjs`, Playwright
  budgets for 10k/100k-point renders and hit-tests).

### Backwards compatibility

2.0.0 is additive-only. All 1.x exports, props, events, options, and
`vd-chart-*` DOM classes are unchanged; an invalid `type` still falls back to
`BarChart`; and the published dist filenames are purely additive —
`dist/core.*` and `dist/vue.*` join the existing `dist/index.*` and
`dist/vd3-charts.css`. Consumers on 1.x upgrade by changing the version
number only.

## 1.2.1 — 2026-11-29

### Fixed

- **Line & Area `color` field support** — `LineChart` and `AreaChart` now color points using field-name `color` scales as well as callbacks.
- **Area baseline clamping & plot `<clipPath>`** — clamped area baselines into `[yDomain[0], yDomain[1]]` and clipped `.vd-chart-marks` and `.vd-chart-annotations` to the plot box so out-of-domain fills and annotations never escape the axes.
- **Narrow polar legends & tooltip ergonomics** — `PieChart` and `DonutChart` fall back to a top legend below `520px` instead of hiding it; tooltips clamp to the chart box accounting for their CSS transform (flipping below near the top edge) and dismiss on outside touch taps.
- **Scale pins, empty data tables & accessibility** — `BarChart` honors `yIncludeZero: false`; `scaleTime` honors `xMin`/`xMax`; `PieChart` treats `null`/`NaN` `innerRadiusRatio` as default `0`; empty charts still render `.vd-chart-data-table`; line/area paths expose `role="graphics-symbol"` when `points: false`; visual text labels/legends/titles use `aria-hidden="true"`; marks use roving `tabindex`; and `destroy()` cancels pending theme frames and restores container positioning.

## 1.2.0 — 2026-10-30

### Added

- **Vue wrapper prop parity** — `VdChart` and typed convenience wrappers
  (`VdBarChart`, `VdLineChart`, `VdAreaChart`, `VdScatterChart`,
  `VdDonutChart`, `VdPieChart`) now declare, forward, and reactively watch
  `ariaLabel`, `margin`, `xScale`, `barPadding`, `stroke`, `strokeWidth`,
  `points`, `pointRadius`, `pointFill`, `pointOpacity`, `fill`, `fillOpacity`,
  `centerLabel`, and `centerSubLabel`.
- **Automatic theme reactivity** — `ChartInstance` observes `data-theme`,
  `data-primary`, `data-palette`, `data-neutral`, `class`, and `style` on
  `document.documentElement` and its target container via `MutationObserver`,
  re-rendering automatically when resolved `--vd-*` theme tokens change.
  `refresh()` remains available for imperative redraws.
- **Polar `color` and `legend.position` support** — `DonutChart` and `PieChart`
  now honor `color` (CSS color string, field name, or `(row) => color`
  callback) and `legend: { position: 'top' | 'right' }`; Cartesian charts now
  honor `legend: { position: 'right' }` in addition to `'top'`.
- **Release & pack consumer verification** — added `pnpm run release:check`,
  `scripts/pack-smoke.mjs` (packed tarball file allow-list plus temporary ESM
  and CJS consumer smoke tests), strict OpenSpec validation, and a Node
  `20.19.0` engine-floor CI job.

### Fixed

- **CSS color strings in `color` option** — passing a CSS color string (such as
  `'#40c057'`, `'rgb(...)'`, `'var(--vd-color-success)'`) to `color` now styles
  marks with that color across bar, line, area, scatter, donut, and pie charts
  instead of looking up a missing row property.
- **Typed convenience wrapper emits** — `VdBarChart`, `VdLineChart`,
  `VdAreaChart`, `VdScatterChart`, `VdDonutChart`, and `VdPieChart` explicitly
  declare and forward `bar-click`, `point-click`, and `slice-click`.
- **`centerLabel: true` renders the total** — passing `true` previously fell
  through to `String(true)` and drew the literal text `true` in the donut
  center. `true` now means "show the computed total"; a string still overrides
  it and `false` still hides it. `centerLabel` is typed `string | true | false`
  to match.
- **`xScale: 'band'` is implemented** — the option advertised `'band'` but
  `inferXScale` fell through to the point scale, so line/area/scatter silently
  ignored it. `'band'` now builds a real band scale, centers marks and axis
  ticks within each band, and keeps categorical tick labels (it previously
  formatted band ticks as numbers, rendering them blank). Bar charts continue
  to always use a band scale, and the declaration says so.
- **Multi-series area honors `fill`** — `fill: false` hid the fill on
  single-series area charts but not on multi-series ones, which always used the
  series color; a string fill was likewise ignored. Both paths now agree.
- **Right-side legends reserve their own space** — Cartesian charts drew a
  `legend: { position: 'right' }` legend inside the plot area, on top of the
  marks near the right edge. The plot now gives up a gutter for it, matching
  what donut and pie already did. Narrow charts fall back to the top legend
  rather than squeezing the marks.
- **Theme observer no longer leaks or thrashes** — the observer now disconnects
  when the chart's target is detached, and coalesces mutations into one theme
  resolution per animation frame instead of forcing a style recalc per
  `<html>` class or style change. `update()` re-arms observation, so a chart
  that was detached and re-attached keeps theme reactivity.
- **Color detection no longer depends on the environment** — without
  `CSS.supports`, any non-empty string was treated as a color whenever rows
  existed, so a misspelled field name silently became an invalid fill. Fallback
  detection now uses the CSS named-color list, and field lookup checks
  own-properties instead of inherited ones.
- **`pack-smoke` always cleans up** — a missing tarball filename threw a
  `TypeError` outside any `try`, skipping cleanup and leaking temp directories.
  Both the pack result and the filename are now guarded and routed through
  `fail()`.

## 1.1.1 — 2026-09-17

### Fixed

- **Pie defaults** — omitting `innerRadiusRatio` (or removing the Vue prop)
  keeps a filled pie. Donut still opens a hole.
- **Updates** — the resize observer follows `responsive` false→true→false.
  Data redraws keep logical keyboard focus when the mark still exists.
  Vue `refresh()` redraws after CSS-only theme changes. Touch can reveal
  details.

## 1.1.0 — 2026-09-13

Extracted from `@vanduo-oss/vd3-cbun@1.4.2` as a standalone package. Component
API and `VD_CHARTS_VERSION` remain `1.1.0` (Vue wrappers + core factories,
scales, helpers; WAI-ARIA Graphics roles; keyboard mark navigation; data table;
responsive height ignores visible table growth; mark-click emits; additive core
`role` / Vue `svgRole`).
