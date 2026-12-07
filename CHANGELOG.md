# Changelog

All notable changes to `@vanduo-oss/vd3-charts` are documented here.

## 2.0.2 — 2026-12-07

Patch release fixing the four regressions (REG-01..REG-04) and the residual
defects that the independent stress audit of 2.0.1 (v2.0.1) found. No API
changes; rendering is unchanged for inputs that did not exhibit a defect.
Regression coverage: `tests/charts/v2-regression-fixes.spec.ts`.

### Fixed

- **REG-01 — adaptive margins no longer oscillate on re-render.**
  `ChartInstance.render()` now resets `layoutExtra` and recomputes the extras
  against the new `instance.baseMargin` (the configured margin without extras),
  with up to 3 bounded layout passes so simultaneous left/right + top/bottom
  growth converges. Theme toggles, `update()`, resize, legend clicks and
  `resetZoom()` now keep the same grown margins as the first render (previously
  every even re-render collapsed `plot.top`/`plot.left` back to the base and
  legend/ticks collided with marks or clipped).
- **REG-02 — `y: null` is a gap, never zero.** Grouped multi-bar, combo
  (bars and line points) and multi-series bubble now guard
  `isFiniteNumber(row.y)` before calling the y scale (`yScale(null)` evaluated
  to `yScale(0)` because `Number(null) === 0`), and combo line paths map nulls
  to null points so `connectNulls: false` splits the line instead of plunging
  it to the zero baseline.
- **REG-03 — rotated X ticks never shoot into the plot.** All `-35°` rotated
  ticks (including the first) use `text-anchor="end"`, which extends
  down-and-left away from the plot; `computeLayoutExtra` additionally grows the
  left margin by the first tick's `cos(35°) * width` leftward projection.
  Rotated ticks are also thinned to >= 22 px spacing (22·sin35° ≈ 12.6 px
  perpendicular baseline distance) so 11 px labels no longer graze.
- **REG-04 — donut/pie `legend.toggle` is two-way.** Slice colors and legend
  items are built from ALL rows (not just visible ones), so toggling a slice
  off no longer deletes its legend item or shifts the remaining slices'
  colors; hiding every slice renders the "No data" empty state while the full
  legend stays rendered so items can be toggled back on.
- **LIB-03 residual** — data labels drawn above the plot top (tall bars /
  peak points) now grow the top margin when they horizontally overlap the
  title band or a top-legend row.
- **LIB-05 residual** — the visible title is ellipsis-truncated to
  `width - margin.left`, so a grown left margin can no longer push it off the
  right edge (the full title stays in `<title>`/aria); the top-legend
  side-by-side fit check uses the truncated width.
- **LIB-06 residual** — funnel stage labels move outside the trapezoid only
  when the outside room fits more characters than the inside; wide top stages
  on narrow plots now stay inside and truncate to the usable width instead of
  collapsing to `"O…"`.
- **LIB-07 residual** — an over-long donut center label is truncated to the
  hole width even at the 9 px font floor (it used to cross the ring), and a
  single top-legend item wider than the plot is truncated instead of clipping.
- **LIB-08 residual** — the gauge bottom label baseline now clears the needle
  hub circle (`cy + max(14, …)` instead of `cy + min(14, max(8, …))`).
- **LIB-12 residual** — the default y tick count shrinks on very short plots
  (< 100 px plot height) so 6–7 ticks no longer graze vertically on 130–180 px
  banners; normal-size charts keep the 1.x default of 5, an explicit
  `yTickCount` always wins.
- **LIB-15 residual** — `direction: 'rtl'` now also reverses categorical
  order on line/area/scatter/bubble (point/band x domain), histogram bins,
  boxplot categories and candlestick categories (bar, multi-bar, waterfall,
  combo and heatmap already did).
- **LIB-18 residual** — `isDateLike` word positions are restricted to real
  month names and every pattern match is additionally gated on a finite
  `Date.parse`, so `"Cohort 2024"`, `"Wave 1 2024"`, `"Plan 2024"` and
  `"2024-99-99"` stay categorical instead of corrupting into time axes or
  collapsing onto a single tick.

## 2.0.1 — 2026-12-07

Patch release fixing the library defects found by the 2026-12-07 stress-test &
visual audit (8-page, 115-mount workbench; findings triple-checked against
`src/`). No API changes; rendering is unchanged for inputs that did not exhibit
a defect. Full change record: `openspec/changes/2026-12-07-stress-audit-fixes-v201/`.

### Fixed

- **Data correctness** — multi-series null gaps no longer corrupt the
  categorical X order or draw backwards-looping lines, and `connectNulls:
  false` now splits multi-series paths at gaps (LIB-01); ordinal labels like
  `"Day 1"` / `"Sprint 3"` are no longer auto-detected as year-2001 dates —
  `isDateLike` accepts only strict date formats (LIB-18); the default number
  formatter no longer rounds non-zero sub-milli values to `"0"` (LIB-09).
- **Scales & axes** — `ticks()` no longer emits phantom ticks beyond the
  domain (they rendered above the plot and clipped the SVG top, LIB-14);
  X-tick labels auto-fit via thinning, ellipsis truncation, or `-35°`
  rotation with a grown bottom margin, and edge labels switch anchors instead
  of clipping (LIB-04, heatmap included); the left/right margins grow to fit
  wide Y tick labels and the rotated axis label (LIB-05); a right legend no
  longer collides with the right y axis (LIB-15); `stack: 'percent'` formats
  y ticks as `0%..100%` unless `yFormat` is set (LIB-15); RTL mirrors
  categorical order right-to-left (LIB-15).
- **Palette** — an explicit `palette` (`'colorblind'` or a custom array) now
  wins over CSS `--vd-chart-N` tokens even when the package stylesheet is
  imported, custom arrays keep their full length (> 8 no longer truncates),
  and theme-change re-renders keep the palette (LIB-02). Without a `palette`
  option the CSS token cascade is unchanged.
- **Chrome layout** — chart `title` and top legend no longer overlap: the
  legend shares the title row only when both fit, otherwise starts below it,
  and wrapped rows grow the top margin instead of bleeding into the plot
  (LIB-03; also keeps narrow donut/pie top legends off the slices, LIB-07).
- **Marks** — negative bar labels render below negative bars in all three bar
  paths (LIB-10); funnel labels use a contrasting fill inside the stage or
  move outside with truncation on narrow stages — never invisible 1:1 text
  (LIB-06); pie/donut slice labels adapt to slice luminance (LIB-13); donut
  `centerLabel`/`centerSubLabel` scale to the hole (LIB-07); `legend.toggle`
  now hides donut/pie slices and radar series (LIB-07/LIB-11); gauge arcs are
  filled ring sectors (no more double-stroke) with radius-scaled value text
  (LIB-08); radar uses symmetric polar margins, angle-aware label anchors and
  truncation (LIB-11).
- **Plugin parity** — `bubble` supports `series` / `color` / `legend` and keeps
  categorical x labels in tooltips/aria (LIB-16); `histogram`, `waterfall` and
  `combo` honor `dataLabels` (LIB-16); heatmap `colorScale` accepts
  `rgb()/rgba()` and 3-digit hex (LIB-15).
- **Canvas & export** — canvas marks are clipped to the plot (zoom-safe) and
  hit-testing respects both plot axes; `toSVG()` / `toPNG()` embed the canvas
  layer as an image and strip the focus ring, so canvas-mode exports contain
  the marks (LIB-17).
- **Sizing & theming** — explicit `width` / `height` are used as-is (the
  160/140 px floors apply only to measured sizes) and an explicit height sets
  the container `min-height` so the CSS `220px` floor can't inflate short
  banners (LIB-12); the theme observer now also reacts to `data-theme` toggles
  on ancestor elements (LIB-15).

### Changed

- `tests/charts/fixtures/dom-golden-1x.json` regenerated for the additive
  marker classes only (`vd-chart-title-text`, `vd-chart-axis-label-x`,
  `vd-chart-center-label`, `vd-chart-center-sublabel`,
  `vd-chart-legend-top/-right`); all geometry of the pinned 1.x cases is
  unchanged. Regenerate with `REGEN_GOLDEN=1 pnpm exec vitest run
  tests/charts/dom-stability.spec.ts`.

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
