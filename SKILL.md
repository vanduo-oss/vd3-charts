---
name: vanduo-vd3-charts
description: Add or update Vue 3 SVG charts using @vanduo-oss/vd3-charts, including data, events, themes, and responsive behavior.
---

# Vanduo charts

Install `@vanduo-oss/vd3-charts` alongside Vue. Import the named component and
`@vanduo-oss/vd3-charts/css`; no global registration is needed. The stylesheet
has token fallbacks. If the app uses VD3, import its base CSS once in the app
entry to share the theme; choose `/css` or `/css/core`, not both.

## Tasks

- [Interactive bar chart](recipes/bar.vue): complete rows, field accessors,
  title/description, a visible data table, and the `bar-click` event.
- [Pie with theme refresh](recipes/pie.vue): complete data and a template ref.
  A pie defaults to a filled center; a donut defaults to a 0.62 inner radius.
  `VdLineChart`, `VdAreaChart`, `VdScatterChart`, and `VdDonutChart` share the same prop/event surface as these recipes.
- [Built-in gauge](recipes/gauge.vue): `<VdChart type="gauge" :data="[{ value, max }]">`
  with `min`/`max`/`thresholds` — one of ten plugin types registered from the package
  entry (`gauge`, `heatmap`, `boxplot`, `candlestick`, `histogram`, `waterfall`,
  `funnel`, `radar`, `bubble`, `combo`); each renders graphics roles, a data table,
  and roving keyboard focus. Recipes: [heatmap](recipes/heatmap.vue),
  [boxplot](recipes/boxplot.vue), [candlestick](recipes/candlestick.vue),
  [histogram](recipes/histogram.vue), [waterfall](recipes/waterfall.vue),
  [funnel](recipes/funnel.vue), [radar](recipes/radar.vue), [bubble](recipes/bubble.vue),
  [combo](recipes/combo.vue) (bar+line with `yAxisRight` + `series[].axis="right"`).
- [Custom chart type](recipes/custom-type.vue): `registerChartType('meter', { render })`
  from the core (also on the root export and `@vanduo-oss/vd3-charts/core`), then
  `<VdChart type="meter" />`. Type resolution is registry → built-ins → bar fallback,
  so unknown `type` values still render a bar chart.
- [Zoom interactions](recipes/zoom.vue): `zoom: { x, brush, wheel }` with
  `instance.resetZoom()` from `useChart`; plus `crosshair: true` for the shared
  nearest-x tooltip.
- [Export](recipes/export.vue): `instance.toSVG()` / `toCSV()` / `toPNG()` from
  `useChart`.

Copy a recipe and replace its data. Keep stable row `id` values when data may
reorder; mark focus follows the id, then category/x and series. Removing a
focused mark moves focus to a remaining neighbor; an empty chart focuses its SVG.

Changing props redraws the chart. Charts also observe `data-theme`,
`data-primary`, `data-palette`, `data-neutral`, `class`, and `style` mutations
on `document.documentElement` and the chart container, re-rendering
automatically when resolved `--vd-*` theme tokens change. For other ancestor
CSS changes, await Vue's next tick and call `chartRef.refresh()`. Every Vue
chart export exposes it. Core callers use `instance.render()`. Responsive
observation follows the current `responsive` option.

Vue wrappers accept all core styling and layout options (`stroke`,
`strokeWidth`, `points`, `pointRadius`, `pointFill`, `pointOpacity`, `fill`,
`fillOpacity`, `barPadding`, `xScale`, `margin`, `centerLabel`,
`centerSubLabel`, `ariaLabel`, and `color` as a CSS color string, field name,
or `(row) => color` callback). `legend.position` is `'top'` or `'right'`.

v2 capability props (all optional, defaulting to 1.x behavior): `yScale` /
`yScaleRight` (`'linear'` | `'log'` | `'sqrt'` | `'symlog'`), `yAxisRight` with
`series[].axis: 'right'`, `xTickCount` + `timeTicks` for calendar-aware time
axes, `curve` (`'linear'` | `'step'` | `'monotone'`), `connectNulls`, `stack`
(`true` | `'percent'` | group key), `zoom`, `crosshair`, `animation` (WAAPI,
skipped under reduced motion), `locale`, `direction: 'rtl'`, `palette`
(`'colorblind'` or an array), `legendToggle`, and the plugin-type accessors
(`r`, `bins`, `thresholds`, `open`/`high`/`low`/`close`, `values`,
`colorScale`, `min`/`max`).

### Palette precedence (2.0.1)

An explicit `palette` prop (`'colorblind'` or a custom array, any length) wins
over the CSS `--vd-chart-N` slots — including the `:root` defaults the package
stylesheet defines — so `palette="colorblind"` works with
`@vanduo-oss/vd3-charts/css` imported. Without a `palette` prop, the `--vd-*`
token cascade themes charts exactly as before; `theme: { colors: [...] }`
still wins over everything.

### Layout behavior (2.0.1)

Axes and chrome adapt to the container instead of clipping/overlapping:
`ticks()` never renders outside the axis domain; crowded X labels are thinned,
truncated with `…`, or rotated `-90°` vertically (`text-anchor="end"`,
`>= 22px` spacing, bottom and left margins grow to fit); the left/right margins
grow to fit wide Y tick labels and the rotated axis label; `title` and a top
legend share a row only when both fit (otherwise the legend starts below the
title and the top margin grows to fit its rows); overlapping `dataLabels` are
pruned deterministically (`hideOverlap`-style); funnel stage labels keep a
contrasting fill inside the trapezoid or move outside on narrow stages;
donut/pie center labels scale to the hole (truncated at the 9 px floor) and
`legend: { toggle: true }` hides slices two-way (also radar series); explicit
`width`/`height` are honored without the 160/140 px floors. Charts that already
fit render byte-identical to 2.0.0.

### Plugin prop support (2.0.1)

All plugin types accept the common surface (`data`, `x`/`y`/`label`/`value`
accessors, `title`, `legend`, `tooltip`, `annotations`, `margin`, `theme`,
`palette`, `locale`, `direction`, `dataTable`, `width`/`height`, events).
Beyond that:

| Type | Extra props |
| --- | --- |
| `gauge` | `value`, `min`, `max`, `thresholds`, `label` |
| `heatmap` | `colorScale: [low, high]` (hex/rgb), `colorBy` |
| `boxplot` | `values` (per-group arrays) |
| `candlestick` | `open`/`high`/`low`/`close` |
| `histogram` | `bins` (count or thresholds), `dataLabels` |
| `waterfall` | `total` per row, `upColor`/`downColor`/`totalColor`, `dataLabels` |
| `funnel` | `label`/`value` |
| `radar` | `axis`, `series` (fields), legend toggle |
| `bubble` | `r`, `minRadius`, `maxRadius`, `series`, `color`, `legend`, `dataLabels` |
| `combo` | `series` with `type: 'bar' \| 'line'`, `axis: 'right'`, `yAxisRight`, `dataLabels` |

Verify keyboard arrows, Enter/Space events, a data update while focused, resize,
and touch details. Describe the chart's takeaway in prose; value labels and a
data table alone do not establish page accessibility.

Use [Vue declarations](dist/vue.d.ts) for props/events and
[core declarations](dist/core.d.ts) for factories, scales, and options. The
core factories share the root export and need a browser element; Vue components
create them on mount and can render an SSR shell. Always destroy manually
created core instances when their host is removed.

Entry points: the root export, `@vanduo-oss/vd3-charts/core` (framework-agnostic,
zero imports — safe in Node without a DOM), and `@vanduo-oss/vd3-charts/vue`
(wrappers + composable). Vanilla consumers can skip the `vue` peer via `./core`.
Without a component, use `useChart(options)` from the vue entry — bind the
returned `el` to a div; it returns `{ el, instance, update, refresh, destroy }`
and mounts/destroys with the component. Core instances also expose lifecycle
hooks `on/off('beforeRender' | 'afterRender' | 'beforeUpdate' | 'destroy')`, a
`renderer` option (`'svg'` default, `setRenderer(name)`, `hitTest(x, y)`), and
the chart-type registry `registerChartType` / `unregisterChartType` /
`getChartType` / `listChartTypes` / `createChart(type, options)`.

## Performance (large datasets)

v2 performance props (all optional, 1.x defaults unchanged): `renderer`
(`'svg'` default | `'canvas'` | `'auto'`), `autoThreshold` (default 2000),
`decimation` (`false` | `{ threshold? }`, default 2000), `maxPoints`, and
`dataTableMaxRows` (default 1000). `renderer: 'canvas'` draws only the marks
layer on a DPR-aware canvas (chrome/tooltip/table stay SVG/DOM; keyboard focus
uses an SVG focus ring over `instance.getMarks()`); `'auto'` picks canvas when
the mark count exceeds `autoThreshold` and re-evaluates on `update()`. The
canvas renderer is registered in the root and `./vue` entries — the minimal
`./core` entry stays svg-only. Streaming: `instance.appendData(rows)` /
`instance.prependData(rows)` with a `maxPoints` ring buffer. Line/area/scatter
above the decimation threshold draw an LTTB path (first/last + global peak
kept); tooltips map to the nearest original point.

**Measurement methodology** (numbers below are measured, not asserted in unit
tests — jsdom is not a browser): budgets live in `tests/e2e/perf.spec.ts`
(Playwright, Chromium, built `dist/`, fixture `tests/e2e/fixtures/perf.html`)
as 5-trial medians of `performance.now()` around `update()` plus a 200-iteration
`hitTest()` loop, asserting median < budget and p95 ≤ budget; size budgets are
gzip per dist entry in `scripts/check-size.mjs`, both wired into
`pnpm run release:check`. Run them with `pnpm build && pnpm test:e2e`.

**Measured numbers** (this machine, Chromium, 800×420 line chart, built dist,
5-trial median / p95 of `update()`): svg 10k points **25.2 / 25.9 ms**
(budget 1500); `auto` → canvas at 10k **11.8 / 15.3 ms** (budget 400); `auto` →
canvas at 100k **37.8 / 50.0 ms** (budget 400); canvas 100k `hitTest()`
**≈0.000 ms median, 0.100 ms p95** over 200 calls (budget 16). Gzip sizes:
index.js 48.0 KB, core.js 41.5 KB, vue.js 46.7 KB, css 1.9 KB (budgets in
`scripts/check-size.mjs`). Internal costs removed by the refactor: 7×N
per-mark listeners (now one delegated set on the marks group) and full
`innerHTML` mark rebuilds per update (now keyed in-place updates); the sr-only
data table renders at most 1000 rows by default.
