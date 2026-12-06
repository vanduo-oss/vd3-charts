# Proposal: v2 capabilities — interaction layer, scales, stacking, animation, export, i18n/RTL, plugin chart types

## Why

1.2.1 has tooltips/click/keyboard but none of the interactions users expect from
best-in-class 2026 charting: no zoom/brush, no crosshair/shared tooltip, no
legend toggling, no stacking (the single most-requested chart feature), no
animation API, no export, no log scales, no calendar-aware time axis, no
locale/RTL. And the six chart types are a ceiling — gauge, heatmap, boxplot,
candlestick, histogram, waterfall, funnel, radar, bubble, combo are all
missing.

## What changes (all additive options on existing factories + registry types)

**Interaction**
- `zoom: { x?: boolean, y?: boolean, brush?: boolean }` — brush-drag selects a
  plot region and narrows the view domain; `instance.resetZoom()` restores.
  Pairs with existing `xMin/xMax/yMin/yMax`.
- `crosshair: boolean` on line/area/scatter — vertical guide + one shared
  tooltip listing the nearest point of every series at the hovered x.
- Legend: click a swatch to toggle series visibility (excluded from render and
  domain, `series.hidden` persisted in options); overflow past 8 items becomes
  a paged "+N more" control instead of silent truncation.
- Hover emphasis via CSS class `vd-chart-mark-active` (themeable).

**Scales & axes**
- New exported scales: `scaleLog`, `scaleSqrt`, `scaleSymlog`; option
  `yScale: 'linear' | 'log' | 'sqrt' | 'symlog'` (default `linear`, unchanged).
- Calendar-aware time axis: interval-based tick selection
  (second/minute/hour/day/week/month/year) with multi-level formats, plus
  `xTickCount` (y already has `yTickCount`; x was hardcoded to 5).
- Secondary y axis: `yAxis: { position: 'left' }` default, series may set
  `series[].axis: 'right'`; right axis gets its own scale/domain/ticks.
- Curves: `curve: 'linear' | 'step' | 'monotone'` for line/area (monotone =
  Fritsch–Carlson cubic). `connectNulls: true` bridges null y gaps.

**Stacking**
- `stack: true | 'percent' | <group key fn|string>` on bar and area.
  Stacked domain computation, stacked bars (grouped stays default), stacked
  100% mode, legend/domain reflect stacking. Fully backwards compatible:
  absent `stack` = current behavior.

**Animation**
- `animation: false | { duration?, easing?, delay?, stagger? }` (default
  `false` = current instant behavior). Implemented with WAAPI
  (`element.animate`) on opacity/transform only (portable across browsers for
  SVG), honoring `prefers-reduced-motion` (forces duration 0). Enter = rise/fade
  for bars, fade+scale for points/slices; update = FLIP transform tween.

**Export**
- `instance.toSVG()` (serialized standalone SVG string with inlined theme),
  `instance.toCSV()` (data table as CSV), `instance.toPNG({ scale?, background? })`
  via `XMLSerializer` → `Image` → canvas. No deps; PNG font rendering caveat
  documented.

**i18n / RTL / theming**
- `locale: string` option threaded into `Intl.NumberFormat`/`Intl.DateTimeFormat`
  for ticks, data labels, tooltips, aria-labels, and the data table;
  `setNumberFormatter(fn)` global override.
- `direction: 'ltr' | 'rtl'` mirrors margins, y-axis side, legend alignment.
- `palette: 'default' | 'colorblind' | string[]` categorical palette presets
  (Okabe–Ito based colorblind set) alongside CSS var overrides.
- `styles.css` gains dark fallbacks for chart chrome (`[data-theme='dark']`,
  `prefers-color-scheme`) matching what tooltip/table already had.

**New chart types via the v2-foundation registry** (each its own module +
tests + recipe): `gauge` (radial arc + needle + thresholds), `heatmap`
(rect grid, color scale), `boxplot`, `candlestick` (OHLC), `histogram`
(auto-binning), `waterfall`, `funnel`, `radar`, `bubble` (`r` accessor),
`combo` (bar + line on one chart, uses secondary axis). Sankey/treemap/sunburst
are stretch goals for 2.x if time allows — declared non-goal for 2.0.0.

## Semver impact

**Additive within the 2.0.0 major.** No 1.x option changes meaning; all new
options default to current behavior. New exports: the new scales, registry
functions, `useChart`. `VdChart` gains the new props with 1.x defaults.

## Non-goals

- No runtime deps; no canvas renderer (performance change); no WebGL/WebGPU.
- No sankey/treemap/sunburst in 2.0.0 (stretch).
- No dataZoom slider widget (brush only); no drill-down.
- No changes to vd3-docs site (separate docs phase); in-repo docs updated.
