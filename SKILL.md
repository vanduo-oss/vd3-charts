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
