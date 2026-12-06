# charts Specification

## Purpose
Vue chart wrappers (`VdChart` and typed convenience charts) plus the
framework-agnostic chart core, scales, and helpers on the package root.

## Requirements

### Requirement: charts subpath exports Vue wrappers alongside the core

The package entry SHALL export the Vue wrappers (`VdChart` and typed
`VdBarChart`..`VdPieChart`) and re-export the framework-agnostic core factories
(`BarChart`..`PieChart`), scales (`scaleLinear`, `scaleTime`, `scaleBand`,
`scalePoint`, `scaleOrdinal`), helpers (`createAccessor`, `ticks`, `niceDomain`,
`linePath`, `areaPath`, `arcPath`), `resolveTheme`, and `VD_CHARTS_VERSION`.
Named exports only; the core MUST NOT import `vue`.

#### Scenario: consumer imports wrapper and core from one subpath

- **GIVEN** a Vue 3 project with `@vanduo-oss/vd3-charts` installed
- **WHEN** it executes
  `import { VdChart, BarChart, scaleLinear } from '@vanduo-oss/vd3-charts'`
- **THEN** `VdChart` is a mountable Vue component and `BarChart`/`scaleLinear`
  are the framework-agnostic factory and scale functions

#### Scenario: core factory renders without Vue

- **GIVEN** a browser DOM container element
- **WHEN** `BarChart({ target, data, x, y })` is invoked directly (no Vue in
  play)
- **THEN** an SVG bar chart is rendered into the container exactly as the
  old-line core did

### Requirement: charts vanilla layer is excised

The charts module SHALL NOT export `init`, `destroy` (module-level),
`destroyAll`, `reinit`, `instances`, `optionsFromElement`, `VanduoCharts`, or
`__testing`. Importing any package file MUST NOT read/write
`window.VanduoCharts`, call `window.Vanduo.register`, or scan for
`data-vd-chart`. Path and scale helpers (`linePath`, `areaPath`, `arcPath`,
`niceDomain`, `ticks`) remain direct named exports.

#### Scenario: importing the module registers no globals

- **GIVEN** a browser-like environment where `window.VanduoCharts` is
  undefined
- **WHEN** `@vanduo-oss/vd3-charts` is imported
- **THEN** `window.VanduoCharts` is still undefined and no chart instances
  have been created

#### Scenario: importing the module in Node does not throw

- **GIVEN** a Node process without a DOM (`window` undefined)
- **WHEN** the package entry is imported
- **THEN** the import succeeds (guarded helpers like `resolveTheme` return
  fallback values instead of touching the DOM)

### Requirement: charts version constant is 2.0.0

`VD_CHARTS_VERSION` SHALL be `'2.0.0'` (continuing the `1.0.0` → `1.1.0` →
`1.1.1` → `1.2.1` → `2.0.0` lineage for Vue wrapper prop parity, CSS color strings, polar
`color`, `legend.position`, automatic theme reactivity, and release QA gates)
and MUST equal `package.json` `version`.

#### Scenario: version constant matches the manifest

- **GIVEN** the charts core and `package.json`
- **WHEN** `VD_CHARTS_VERSION` is compared against `package.json` `version`
- **THEN** both are exactly `'2.0.0'`

### Requirement: charts stylesheet ships as a css subpath

The charts stylesheet SHALL live at `src/styles.css`
and be published as `dist/vd3-charts.css`, resolvable via the
`./css` export.

#### Scenario: stylesheet resolves through the exports map

- **GIVEN** a bundler that honors package `exports`
- **WHEN** the consumer imports `@vanduo-oss/vd3-charts/css`
- **THEN** it resolves to `dist/vd3-charts.css`, whose rules match the
  old-line `charts/src/styles.css`

### Requirement: charts unit and wrapper test coverage

The repo SHALL provide Vitest coverage for `createAccessor`, scales
(`scaleLinear`, `scaleBand`, `scalePoint`, `scaleTime`, `scaleOrdinal`),
`niceDomain`/`ticks`, path helpers (`linePath`, `areaPath`, `arcPath`), factory
options (`innerRadiusRatio`, row filtering), and `VdChart` mount/update/unmount.
The suite MUST assert `VD_CHARTS_VERSION === '2.0.0'` and matches `package.json`
`version`. Scale/path/accessor specs SHALL run in Node; factory and mount specs
run under jsdom.

#### Scenario: primitives pass without a DOM

- **GIVEN** the charts scale/path/accessor specs running under vitest's node
  environment
- **WHEN** `pnpm test` runs
- **THEN** they pass without touching `window` or `document`
  (e.g. `scaleLinear({ domain: [0, 100], range: [0, 500] })(50) === 250`,
  `areaPath` output ends with `Z`)

#### Scenario: wrapper mount renders and cleans up

- **GIVEN** a jsdom mount of `VdChart` with `type="bar"` and three data rows
- **WHEN** the component mounts and is then unmounted
- **THEN** an `svg` with the chart root class exists inside the wrapper
  element after mount, and the container is emptied on unmount

#### Scenario: version constant is pinned

- **GIVEN** the charts unit suite
- **WHEN** it compares `VD_CHARTS_VERSION` with `package.json` `version`
- **THEN** the test fails unless both are exactly `'2.0.0'`

### Requirement: charts real-browser smoke coverage

The Playwright smoke suite SHALL run against a harness page that imports the
built `dist/index.js` ESM entry (with `vue` resolved via an import map). It MUST
assert real rendering for bar (marks, hover tooltip, click callback), line and
area (non-empty `d` attributes, area closed with `Z`), and donut vs pie
inner-radius arc geometry.

#### Scenario: built charts entry renders in a real browser

- **GIVEN** `pnpm build` has produced `dist/index.js` and the static
  test server is running
- **WHEN** the Playwright charts spec loads the harness and invokes the
  render helpers
- **THEN** the SVG marks are present across bar / line / area / donut / pie,
  bar hover shows tooltip text, bar click data flows through the built entry,
  and donut vs pie path geometry differs as specified — proving the shipped
  artifact renders outside jsdom

### Requirement: bar chart baselines clamp to the rendered y-domain

`renderBarChart` and `renderMultiBarChart` SHALL anchor bars to a baseline clamped **into** the rendered y-domain — `yScale(Math.min(Math.max(0, yDomain[0]), yDomain[1]))` — matching the area/line renderers' clamp. An explicit `yMin > 0` (or `yMax < 0`), which `niceDomain` honors, MUST NOT cause bars to extrapolate past the axis floor.

#### Scenario: an explicit yMin > 0 keeps bars inside the plot

- **GIVEN** a `BarChart` (single- or multi-series) with `yMin: 10` and data values `≥ 10`
- **WHEN** the chart renders
- **THEN** every `rect.vd-chart-bar`'s bottom edge (`y + height`) is anchored to the plot floor and never extends below it (no overflow past the axis)

### Requirement: charts wrapper forwards mark clicks as Vue emits

`VdChart` and the typed convenience wrappers SHALL forward the core's mark-click
callbacks as kebab-case Vue emits (`bar-click`, `point-click`, `slice-click`),
each carrying the core `ClickEvent` payload (`{ event, datum, index }`)
unchanged. The emits MUST be typed by `VdChartEmits` exported from the package
entry.

#### Scenario: clicking a bar emits bar-click with the ClickEvent

- **GIVEN** a mounted `<VdChart type="bar" :data="rows" x="cat" y="val" />`
- **WHEN** a rendered `rect.vd-chart-bar` receives a `click`
- **THEN** the wrapper emits exactly one `bar-click` whose payload is the core `ClickEvent` — `datum` equals the clicked row and `index` is its position — and no `point-click` or `slice-click` is emitted

#### Scenario: clicking a scatter point emits point-click

- **GIVEN** a mounted `<VdChart type="scatter" :data="rows" x="a" y="b" />`
- **WHEN** a rendered `circle.vd-chart-scatter-point` receives a `click`
- **THEN** the wrapper emits exactly one `point-click` carrying the core `ClickEvent` for that datum (`datum`, `index`)

#### Scenario: clicking a pie slice emits slice-click

- **GIVEN** a mounted `<VdChart type="pie" :data="rows" label="cat" value="val" />`
- **WHEN** a rendered `path.vd-chart-slice` receives a `click`
- **THEN** the wrapper emits exactly one `slice-click` carrying the core `ClickEvent` for that slice

### Requirement: charts stylesheet respects dark mode

The charts stylesheet (`styles.css`) SHALL provide dark-mode overrides for
the tooltip element following vd3's dual-declaration pattern: an explicit
`[data-theme="dark"]` rule block AND a `@media (prefers-color-scheme: dark)
{ :root:not([data-theme]) }` fallback. The dark tooltip MUST swap
`background`, `border-color`, `color`, and `box-shadow` to dark-aware
values using `var(--vd-bg-primary)`, `var(--vd-border-color)`,
`var(--vd-text-primary)`, and an increased shadow opacity.

#### Scenario: tooltip appearance in dark mode

- **GIVEN** a page with `data-theme="dark"` on the root element
- **WHEN** a chart tooltip is shown
- **THEN** the tooltip background, border, text, and shadow use dark-mode
  values (not the light defaults)

### Requirement: interactive chart marks provide a focus indicator

Interactive chart marks (elements with `tabindex="0"`) SHALL receive a
visible `:focus-visible` indicator via the charts stylesheet. The indicator
MUST use `var(--vd-color-primary)` for the outline color, matching vd3's
button focus-ring convention (`outline: 2px solid …; outline-offset`).

#### Scenario: keyboard user sees focus ring on a bar

- **GIVEN** a rendered bar chart with keyboard focus on a `rect.vd-chart-bar`
- **WHEN** the element receives `:focus-visible` state
- **THEN** a 2px primary-colored outline is displayed around the bar

### Requirement: tooltip transition respects prefers-reduced-motion

The charts stylesheet SHALL include a `@media (prefers-reduced-motion:
reduce)` guard that disables the tooltip opacity transition.

#### Scenario: no tooltip animation under reduced motion

- **GIVEN** an OS or browser setting for reduced motion
- **WHEN** a chart tooltip is shown or hidden
- **THEN** the tooltip appears/disappears instantly with no transition

### Requirement: bar chart renders negative y-values correctly

When a bar chart row has a negative `y` value, the bar SHALL extend
downward from the zero baseline (or the clamped baseline when `yMin > 0`).
The bar MUST still have a positive `height`, and its `aria-label` MUST
include the negative number.

#### Scenario: mixed positive and negative bar data

- **GIVEN** a `BarChart` with data `[{x:'a', y:10}, {x:'b', y:-5}]`
- **WHEN** the chart renders
- **THEN** both bars have `height > 0`, the negative bar's `rect.y` is at
  or below the baseline, and the negative bar's `aria-label` contains `-5`

### Requirement: annotations render reference lines when provided

When `options.annotations` contains entries with a numeric `y`, the chart
SHALL draw a horizontal reference line at the scaled `y` position. When an
entry has an `x` value, the chart SHALL draw a vertical reference line. The
line SHALL use a dashed stroke by default (`stroke-dasharray: 4 3`) and a
solid stroke when `dash: false`. If a `label` is present, it SHALL be
rendered as a text element near the line.

#### Scenario: horizontal annotation with label

- **GIVEN** a `BarChart` with `annotations: [{ y: 5, label: 'Target' }]`
- **WHEN** the chart renders
- **THEN** a dashed horizontal line appears at the y=5 position and the
  text "Target" is visible near the line

### Requirement: WAI-ARIA Graphics Module semantics and structure

The chart SVG shell SHALL provide `role="graphics-document document"` (or an
explicit `role` / Vue `svgRole`) and `aria-roledescription="[kind] chart"` (or
`ariaRoleDescription`). Mark groups SHALL provide `role="graphics-object"` and
individual marks SHALL provide `role="graphics-symbol"` with an appropriate
`aria-roledescription`. Decorative axes and grid lines SHALL have
`aria-hidden="true"`.

#### Scenario: graphics roles present on chart elements

- **GIVEN** a rendered `BarChart` with data
- **WHEN** assistive technology inspects the chart DOM
- **THEN** the root `svg` has `role="graphics-document document"` and
  `aria-roledescription="bar chart"`, the mark container has
  `role="graphics-object"`, each bar mark has `role="graphics-symbol"` and
  `aria-roledescription="bar"`, and `vd-chart-axes` has `aria-hidden="true"`

#### Scenario: explicit role overrides the default graphics role

- **GIVEN** a `BarChart` rendered with `role: 'graphics-object'`
- **WHEN** the chart DOM is inspected
- **THEN** the root `svg` has `role="graphics-object"` instead of the default
  `graphics-document document`

#### Scenario: Vue svgRole preserves root role fallthrough

- **GIVEN** a `<VdChart role="region" svg-role="graphics-object" />`
- **WHEN** the wrapper mounts
- **THEN** the root container keeps `role="region"` and the inner SVG has
  `role="graphics-object"`

### Requirement: keyboard arrow navigation across interactive chart marks

When an interactive chart mark (`tabindex="0"`) has focus, `ArrowRight`/`ArrowDown`
SHALL move focus to the next mark (wrapping around), `ArrowLeft`/`ArrowUp` to
the previous mark, and `Home`/`End` to the first or last mark. Moving focus
SHALL update the active tooltip, and `Escape` SHALL blur the mark and dismiss
the tooltip.

#### Scenario: roving arrow navigation and tooltip activation

- **GIVEN** a rendered bar chart with focus on the first bar
- **WHEN** the user presses `ArrowRight`
- **THEN** focus moves to the second bar, and the tooltip becomes visible
  displaying the second bar's data

### Requirement: accessible HTML data table fallback for screen readers

Every rendered chart SHALL generate a `.vd-chart-sr-only` HTML `<table>`
(`<caption>`, `<thead>`, `<tbody>`) summarizing its data (WCAG 1.1.1). Setting
`dataTable: false` MUST suppress it, and `dataTable: 'visible'` MUST render it
visibly. Destroying the chart MUST remove the table. Multi-series line/area
tables MUST match each row's x value by normalized scale key so per-series
`Date`/object x values populate every column.

#### Scenario: default screen-reader data table generation

- **GIVEN** a `BarChart` rendered with title "Q3 Sales"
- **WHEN** the chart mounts
- **THEN** a `table.vd-chart-data-table.vd-chart-sr-only` exists inside the target
  containing a caption "Q3 Sales", column headers for Category and Value, and a
  row for each data point

#### Scenario: per-series Date x values fill every series column

- **GIVEN** a multi-series `LineChart` whose series each carry distinct `Date`
  instances at the same timestamps
- **WHEN** the data table is generated
- **THEN** every series column is populated for each timestamp and no cell is
  blank, with one table row per unique timestamp

### Requirement: responsive sizing excludes the visible data table

When no explicit `height` is supplied and `responsive` is enabled, the chart's
measured height SHALL exclude the layout height of a visible data table, and
`ResizeObserver` MUST compare the chart-area size so table-only growth does not
trigger a re-render. Visually hidden (`.vd-chart-sr-only`) tables MUST
contribute zero height.

#### Scenario: table growth does not re-render the chart

- **GIVEN** a responsive chart with `dataTable: 'visible'` and no explicit height
- **WHEN** the visible table grows and the container grows by the same amount
- **THEN** the chart area is unchanged and no re-render is triggered

#### Scenario: a real container resize still re-renders

- **GIVEN** the same responsive chart
- **WHEN** the container height changes independently of the table
- **THEN** the chart re-renders once with the new size

### Requirement: Vue wrapper forwards full core styling and layout options

`VdChart` and the typed convenience wrappers (`VdBarChart`, `VdLineChart`,
`VdAreaChart`, `VdScatterChart`, `VdDonutChart`, `VdPieChart`) SHALL declare
and forward the core styling, layout, and scale options (`ariaLabel`, `margin`,
`xScale`, `barPadding`, `stroke`, `strokeWidth`, `points`, `pointRadius`,
`pointFill`, `pointOpacity`, `fill`, `fillOpacity`, `centerLabel`,
`centerSubLabel`) and reactive changes to any of these props MUST update the
underlying chart instance in place.

#### Scenario: Vue wrapper forwards mark styling and donut center props

- **GIVEN** a mounted `VdLineChart` or `VdDonutChart`
- **WHEN** `stroke`, `strokeWidth`, `points: false`, `centerLabel`, or
  `centerSubLabel` is passed or updated
- **THEN** the rendered SVG marks and center text reflect the prop values

### Requirement: color option supports CSS color strings, field names, and callbacks across Cartesian and polar charts

When `options.color` is a CSS color string (`#...`, `rgb(...)`, `hsl(...)`,
`oklch(...)`, `var(...)`), the chart SHALL apply that color to marks instead of
treating the string as a data property key. When `options.color` is a field
name or callback `(row) => color`, Cartesian (`BarChart`, `LineChart`,
`AreaChart`, `ScatterChart`) and polar (`DonutChart`, `PieChart`) charts SHALL
resolve mark colors accordingly.

#### Scenario: CSS color string and polar slice color

- **GIVEN** a `BarChart` or `DonutChart` with `color: '#40c057'` or a per-slice
  callback
- **WHEN** the chart renders
- **THEN** the rendered bars or slices use the resolved CSS color

### Requirement: legend position and automatic theme reactivity

`options.legend` SHALL honor `{ position: 'top' | 'right' }` across Cartesian
and polar charts. Every `ChartInstance` SHALL observe theme attribute mutations
(`data-theme`, `data-primary`, `data-palette`, `data-neutral`, `class`, `style`)
on `document.documentElement` and its target container, re-rendering when the
resolved theme tokens change and disconnecting the observer on `destroy()`.

#### Scenario: document theme change re-renders chart colors automatically

- **GIVEN** a mounted chart instance and a CSS variable change on
  `document.documentElement` or the chart target
- **WHEN** `data-theme` or inline theme variables mutate
- **THEN** the chart re-renders with the updated resolved theme without
  requiring a manual `refresh()` call

### Requirement: core and vue subpath exports

The package SHALL expose `./core` (framework-agnostic core only, zero imports)
and `./vue` (Vue wrappers) subpaths alongside the unchanged root `"."` export.
The `./core` build output MUST NOT import `vue`; `assertIsolation()` SHALL fail
the build otherwise.

#### Scenario: vanilla consumer imports the core without vue

- **GIVEN** a Node process without a DOM and without `vue` installed
- **WHEN** `@vanduo-oss/vd3-charts/core` is imported
- **THEN** the import succeeds and `BarChart`, `scaleLinear`, and
  `VD_CHARTS_VERSION` are available

#### Scenario: pack smoke verifies subpaths

- **GIVEN** the packed tarball
- **WHEN** `pack-smoke.mjs` runs
- **THEN** `require.resolve('@vanduo-oss/vd3-charts/core')` and
  `.../vue` succeed and the ESM/CJS consumers import both

### Requirement: chart type plugin registry

The core SHALL provide `registerChartType(kind, definition)`,
`unregisterChartType(kind)`, `getChartType(kind)`, and `listChartTypes()`.
Factories SHALL resolve `type` through the registry first, then the six
built-ins, then fall back to `BarChart` for unknown types (1.x behavior).

#### Scenario: a registered custom type renders through VdChart

- **GIVEN** `registerChartType('gauge', { render })` has been called
- **WHEN** `<VdChart type="gauge" :data="..." />` mounts
- **THEN** the custom renderer produces the marks and unknown types still
  fall back to bar

### Requirement: chart instance lifecycle hooks

`ChartInstance` SHALL emit `beforeRender`, `afterRender`, `beforeUpdate`, and
`destroy` to listeners registered via `on`/`off`. A throwing hook SHALL be
isolated and reported via `console.warn` without breaking the render.

#### Scenario: hook observes render

- **GIVEN** `instance.on('afterRender', spy)`
- **WHEN** `instance.update({ data })` runs
- **THEN** `spy` was called exactly once after the DOM was rebuilt

### Requirement: renderer interface with svg default

`ChartInstance` SHALL accept `renderer: 'svg'` (default) and expose
`setRenderer(name)`. The render pipeline SHALL delegate mark drawing to the
active renderer implementing the documented interface. Only `'svg'` is required
in this change.

#### Scenario: default renderer is svg

- **GIVEN** a `BarChart` created without a `renderer` option
- **WHEN** it renders
- **THEN** marks are SVG elements inside `.vd-chart-marks` (unchanged from 1.x)

### Requirement: useChart composable

The Vue entry SHALL export `useChart(options)` returning
`{ el, instance, update, refresh, destroy }`, mounting on `onMounted` and
destroying on `onBeforeUnmount`.

#### Scenario: composable lifecycle

- **GIVEN** a component calling `useChart({ type: 'bar', data })` with the
  returned `el` bound to a div
- **WHEN** the component mounts and later unmounts
- **THEN** a chart renders into `el` and `destroy()` runs on unmount with no
  leaked observers

### Requirement: zoom and brush interaction

When `zoom.brush` is enabled, dragging on the plot background SHALL draw a
selection rect and, on release, narrow the view domain to the selection;
`instance.resetZoom()` SHALL restore the full domain. Absent `zoom`, behavior
SHALL be identical to 1.x.

#### Scenario: brush narrows the x domain

- **GIVEN** a line chart with `zoom: { x: true, brush: true }` and 12 months of data
- **WHEN** the user brushes from March to June and releases
- **THEN** the x axis shows only March–June and `resetZoom()` restores all 12

### Requirement: crosshair with shared tooltip

When `crosshair: true` on line/area/scatter, hovering the plot SHALL draw a
vertical guide at the nearest x and show one tooltip listing every visible
series' value at that x, announced through the existing `role="status"` live
region.

#### Scenario: shared tooltip lists all series

- **GIVEN** a two-series line chart with `crosshair: true`
- **WHEN** the pointer moves over the plot
- **THEN** the tooltip contains one row per series with swatch, label, and value

### Requirement: legend toggle and overflow paging

Clicking a legend item SHALL toggle its series' visibility (excluded from
render and domain). More than 8 legend entries SHALL render a paged "+N more"
control instead of silently truncating.

#### Scenario: hidden series leaves the domain

- **GIVEN** a bar chart with series A (values up to 100) and B (up to 10)
- **WHEN** legend item A is clicked
- **THEN** A's marks are gone and the y domain max derives from B alone

### Requirement: stacking for bar and area

`stack: true | 'percent' | <key>` on bar/area SHALL stack series (100% mode
normalizes to 1). Without `stack`, rendering SHALL match 1.x grouped/overlapping
behavior exactly.

#### Scenario: stacked domain is the sum

- **GIVEN** two stacked series with maxima 60 and 40
- **WHEN** `stack: true` renders
- **THEN** the y domain reaches 100 and bars are drawn bottom-up from zero

### Requirement: extended scales and calendar-aware time axis

The core SHALL export `scaleLog`, `scaleSqrt`, `scaleSymlog`; `yScale` SHALL
accept `'log' | 'sqrt' | 'symlog'`; time axes SHALL pick calendar intervals
(second…year) to satisfy `xTickCount` (default 8) with multi-level formats.

#### Scenario: monthly data ticks land on month starts

- **GIVEN** a time line chart spanning 2026 with `xTickCount: 6`
- **WHEN** it renders
- **THEN** ticks fall on month boundaries, not mid-month epoch steps

### Requirement: animation option honoring reduced motion

`animation: { duration, easing, delay, stagger }` SHALL animate mark
enter/update via WAAPI on opacity/transform only. Under
`prefers-reduced-motion: reduce` or `animation: false`, no animation SHALL run.

#### Scenario: reduced motion disables animation

- **GIVEN** a chart with `animation: { duration: 300 }` in a reduced-motion
  environment
- **WHEN** data updates
- **THEN** marks swap instantly and no `animate()` call occurs

### Requirement: export APIs

`instance.toSVG()` SHALL return a standalone SVG string with inlined theme;
`toCSV()` SHALL serialize the visible data; `toPNG({ scale, background })`
SHALL resolve a PNG data URL via canvas.

#### Scenario: exported PNG is not blank

- **GIVEN** a rendered bar chart in a browser
- **WHEN** `await instance.toPNG()` resolves
- **THEN** the decoded image has more than 1000 non-background pixels

### Requirement: locale, rtl, and palette options

`locale` SHALL drive all `Intl.NumberFormat`/`Intl.DateTimeFormat` output
including aria-labels and the data table; `direction: 'rtl'` SHALL mirror axis
side and margins; `palette: 'colorblind' | string[]` SHALL override the default
categorical colors.

#### Scenario: locale formats ticks

- **GIVEN** `locale: 'de-DE'` and a y value of 1234.5
- **WHEN** the chart renders
- **THEN** the tick label uses German formatting (`1.234,5`)

### Requirement: plugin-registered chart types

The registry SHALL support at least these additional types in 2.0.0: `gauge`,
`heatmap`, `boxplot`, `candlestick`, `histogram`, `waterfall`, `funnel`,
`radar`, `bubble`, `combo`, each with unit tests, a recipe, and the standard
a11y surface (roles, data table, keyboard nav).

#### Scenario: gauge renders through VdChart

- **GIVEN** the gauge type registered
- **WHEN** `<VdChart type="gauge" :data="[{ value: 72, max: 100 }]" />` mounts
- **THEN** an SVG arc and needle render with `role="graphics-document document"`

### Requirement: delegated mark events

Mark interactions SHALL be handled by listeners on the marks group resolving
marks via `data-vd-mark-key`, not by per-mark listeners. Behavior (tooltip,
click, keyboard, touch) SHALL be unchanged.

#### Scenario: one listener set for 1000 marks

- **GIVEN** a scatter chart with 1000 points
- **WHEN** the chart renders
- **THEN** the marks group carries the delegated listeners and individual
  marks carry none; hovering any mark still shows its tooltip

### Requirement: keyed partial mark updates

Re-renders SHALL reuse existing mark nodes by `data-vd-mark-key`, updating
attributes in place and inserting/removing only the diff. With 1.x options the
resulting DOM SHALL be structurally identical to a full rebuild; focused mark
keeps focus.

#### Scenario: focus survives a data update

- **GIVEN** a focused mark with key `k` and a data update that keeps a mark `k`
- **WHEN** `update()` runs
- **THEN** `document.activeElement` is still the mark node for `k`

### Requirement: LTTB decimation above threshold

Line/area/scatter SHALL apply LTTB downsampling to the drawn path when in-view
points exceed `decimation.threshold` (default 2000), always keeping first and
last, and SHALL map tooltip/click back to the nearest original point.
`decimation: false` SHALL disable it.

#### Scenario: 10k points decimate to the threshold

- **GIVEN** a 10k-point line chart
- **WHEN** it renders
- **THEN** the path has at most `threshold` points, includes the true
  first/last, and preserves the global maximum pixel

### Requirement: canvas renderer and auto switching

`renderer: 'canvas'` SHALL draw the marks layer on a DPR-aware canvas while
axes/legend/tooltip/table remain SVG/DOM; `renderer: 'auto'` SHALL switch to
canvas when marks exceed `autoThreshold` (default 2000). Keyboard focus SHALL
use an SVG focus ring over the logical mark list in canvas mode. Default
`renderer: 'svg'` output SHALL be unchanged.

#### Scenario: auto picks canvas for 100k points

- **GIVEN** a 100k-point line chart with `renderer: 'auto'`
- **WHEN** it renders
- **THEN** a canvas element is present, no per-point SVG circles exist, and
  hover hit-testing still shows the nearest point's tooltip

### Requirement: streaming data API

`instance.appendData(rows)` and `prependData(rows)` SHALL update the chart
incrementally; `maxPoints` SHALL cap the buffer by dropping from the opposite
end.

#### Scenario: append grows the domain cheaply

- **GIVEN** a line chart with `maxPoints: 5000`
- **WHEN** 6000 rows are appended in batches
- **THEN** the chart shows the last 5000 and the domain spans them

### Requirement: size and perf budgets are gated

`scripts/check-size.mjs` SHALL enforce gzip budgets per dist entry inside
`release:check`, and `tests/e2e/perf.spec.ts` SHALL assert render/hit-test
budgets at 10k and 100k points (5-trial median) against the built dist.

#### Scenario: release gate fails on budget breach

- **GIVEN** a change that pushes dist/index.js gzip over budget
- **WHEN** `pnpm run release:check` runs
- **THEN** check-size exits non-zero before pack-smoke
