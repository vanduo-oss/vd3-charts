# Delta for charts (v2.0.1 stress-audit fixes)

## ADDED Requirements

### Requirement: multi-series null gaps preserve X-domain order and honor connectNulls

Multi-series line/area/bar charts SHALL build the categorical X domain from the
union of all series rows (including rows with null/non-finite y) in original
data order, and `connectNulls: false` SHALL split SVG and canvas line paths at
gaps in every series.

#### Scenario: staggered nulls keep Mon..Sun order

- **GIVEN** two series over `Mon..Sun` where series A has `null` on `Wed` and
  series B has `null` on `Thu`
- **WHEN** the multi-series line chart renders
- **THEN** the X-axis tick order is `Mon, Tue, Wed, Thu, Fri, Sat, Sun` and no
  path segment loops backwards

#### Scenario: connectNulls false splits multi-series paths

- **GIVEN** the same chart with `connectNulls: false`
- **WHEN** it renders
- **THEN** each series' line path contains one subpath per contiguous run of
  finite-y points

### Requirement: explicit palette option takes precedence over CSS palette tokens

An explicit `palette` option (`'colorblind'` or a custom array) SHALL determine
`theme.colors` in full (arrays longer than 8 SHALL NOT be truncated) even when
`--vd-chart-N` custom properties resolve; without a `palette` option the CSS
token cascade SHALL be unchanged, and `theme.colors` overrides SHALL still win.
The theme observer SHALL re-resolve with the current `palette` on theme changes.

#### Scenario: colorblind palette with library CSS imported

- **GIVEN** an app importing `@vanduo-oss/vd3-charts/css` (so `:root` defines
  `--vd-chart-1..8`) and a bar chart with `palette: 'colorblind'`
- **WHEN** the chart renders and the global theme toggles
- **THEN** bar fills use the Okabe–Ito set before and after the toggle

#### Scenario: custom palette longer than 8 colors

- **GIVEN** `palette` with 10 colors and a 10-slice donut
- **WHEN** it renders
- **THEN** slices 9 and 10 use palette entries 9 and 10 (not a truncated wrap)

### Requirement: title and top legend never overlap

When `title` and a top legend are both present, the legend SHALL share the
title row only when `titleWidth + gap + legendWidth <= plotWidth`; otherwise it
SHALL start below the title band, and wrapped legend rows SHALL be accommodated
by growing the top margin so no legend row enters the plot area.

#### Scenario: long title with wide legend

- **GIVEN** a chart with a long `title` and a 3-item legend whose combined width
  exceeds the plot width
- **WHEN** it renders
- **THEN** the legend's first row baseline is below the title band and the
  plot's top edge is at or below the last legend row

### Requirement: ticks never exceed the scale domain

`ticks(min, max, count)` SHALL NOT emit values strictly outside `[min, max]`
(beyond a `step * 1e-9` epsilon), on either end, including when the domain was
nice-rounded by `niceDomain`.

#### Scenario: domain [0, 180] with 5 ticks

- **GIVEN** a linear y scale with domain `[0, 180]`
- **WHEN** `ticks(0, 180, 5)` runs
- **THEN** every returned tick satisfies `0 <= t <= 180` (no phantom `200`)

### Requirement: X-axis tick labels auto-fit via thinning, truncation, or rotation

Categorical, band, linear, and time X-axis labels SHALL be laid out so that
adjacent labels do not overlap: labels SHALL be thinned (every k-th tick), or
truncated with an ellipsis, or rotated `-90°` vertically (`text-anchor="end"` on
a `>= 22 px` grid with bottom and left margins grown to fit), and edge labels
SHALL be anchored to stay inside the SVG. The same rules SHALL apply to heatmap
axes.

#### Scenario: 35-category candlestick in a 333 px card

- **GIVEN** a cartesian chart with 35 band categories in a ~333 px plot
- **WHEN** it renders
- **THEN** no two rendered x-tick label boxes overlap and none is clipped at
  the SVG edge

### Requirement: dynamic left/right margins fit Y tick labels and axis labels

The left (or right, under `direction: 'rtl'`) margin SHALL grow to fit the
widest formatted Y tick label plus the rotated axis label when present, so tick
labels are never clipped by `overflow-x: clip` and never collide with the axis
title.

#### Scenario: billion-scale y ticks

- **GIVEN** a bar chart with values up to 3e9 and `yAxis.label` set
- **WHEN** it renders in a 375 px container
- **THEN** every `.vd-chart-tick-y` text box lies fully inside the SVG and does
  not intersect the axis label

### Requirement: ordinal-like labels are not auto-detected as dates

`isDateLike()` SHALL accept only strict date/timestamp formats (ISO 8601,
`YYYY/MM/DD`, RFC 2822, real month-name + day/year forms) gated on a finite
`Date.parse`; strings such as `"Day 1"`, `"Cohort 2024"`, `"Wave 1 2024"`,
`"Plan 2024"`, `"Step 1"`, `"Phase 2"`, `"Sprint 3"`, and `"2024-99-99"` SHALL
remain categorical.

#### Scenario: "Day 1".."Day 7" categories without xScale

- **GIVEN** a line chart with x values `"Day 1".."Day 7"` and no `xScale`
- **WHEN** it renders
- **THEN** the X axis is categorical with ticks `Day 1`..`Day 7` (no time axis)

### Requirement: sub-millisecond numbers are not formatted as "0"

The default number formatter SHALL render non-zero values with `|v| < 0.0005`
with significant digits (e.g. `0.0001`), while keeping byte-identical 1.x
output for all other magnitudes.

#### Scenario: tiny values axis

- **GIVEN** a chart with y values 0.0001..0.0004
- **WHEN** it renders
- **THEN** y tick labels and data labels distinguish the values (no all-`"0"`)

### Requirement: negative bar data labels render below negative bars

Bar (single, grouped, stacked) data labels SHALL render below the bar's bottom
edge when the value is negative, and above the top edge otherwise.

#### Scenario: mixed-sign bar chart with dataLabels

- **GIVEN** a bar chart with values `42, -18, ...` and `dataLabels: true`
- **WHEN** it renders
- **THEN** the `-18` label's y is greater than the bar rect's bottom edge

### Requirement: funnel labels remain readable on narrow stages

Funnel stage labels SHALL use a contrasting foreground when they fit inside the
trapezoid, and SHALL otherwise render outside the segment (right, or left when
the right side is too narrow) in `theme.textColor`, truncated with an ellipsis
to the available space.

#### Scenario: 7-stage funnel in a 220 px card

- **GIVEN** a 7-stage funnel whose lower stages are narrower than their labels
- **WHEN** it renders in light and dark themes
- **THEN** every stage label is fully readable (contrast >= 4.5:1 or rendered
  outside the fill)

### Requirement: donut/pie center labels scale to the hole and legends toggle slices

`centerLabel`/`centerSubLabel` font sizes SHALL shrink to fit the inner radius;
with `legend: { toggle: true }` (or `legendToggle: true`) clicking a donut/pie
legend item SHALL hide/show the corresponding slice and recompute totals; a top
legend on narrow containers SHALL be accommodated by the top margin so it does
not overlap slices.

#### Scenario: click a donut legend item

- **GIVEN** a donut with `legend: { toggle: true }` at 375 px width
- **WHEN** a legend item is clicked
- **THEN** that slice disappears, the center total updates, and the item shows
  `aria-pressed="true"`

### Requirement: gauge arcs render as filled ring sectors

Gauge track and value arcs SHALL be filled annular sectors (not stroked closed
paths), thresholds SHALL span the ring cleanly, and the value/label font sizes
SHALL scale with the radius so compact gauges stay readable.

#### Scenario: compact 180x160 gauge

- **GIVEN** a gauge with height 160 and value 94.6
- **WHEN** it renders
- **THEN** `.vd-chart-gauge-arc` has `fill` set and `stroke="none"`, and the
  value label does not intersect the arc

### Requirement: pie/donut data labels contrast with their slice fill

Slice data labels SHALL pick the higher-contrast of the theme text/background
colors against the slice fill's relative luminance.

#### Scenario: dark mode pie with bright yellow slice

- **GIVEN** a pie in dark mode with a `#F0E442` slice and `dataLabels: true`
- **WHEN** it renders
- **THEN** the label on that slice uses the dark foreground (contrast >= 4.5:1)

### Requirement: v2 plugin prop parity — bubble series/color/legend, dataLabels on histogram/waterfall/combo

`bubble` SHALL support `series`, `color`, and `legend` like scatter and SHALL
format categorical x values via `formatCategory`; `histogram`, `waterfall`, and
`combo` SHALL honor `dataLabels`.

#### Scenario: bubble with series only

- **GIVEN** `createChart('bubble', { series: [...], ... })` without flat `data`
- **WHEN** it renders
- **THEN** bubbles render (not `"No data"`), colored per series, with a legend

#### Scenario: histogram with dataLabels

- **GIVEN** `createChart('histogram', { data, dataLabels: true })`
- **WHEN** it renders
- **THEN** each bin has a `.vd-chart-data-label` with the bin count

### Requirement: canvas mode exports and clipping

In canvas mode, `toSVG()` SHALL embed the canvas layer as a data-URL `<image>`
(stripped of the focus ring) and `toPNG()` SHALL therefore include marks;
cartesian canvas marks SHALL be clipped to the plot rect (zoom-safe); canvas
hit-testing SHALL ignore hits outside the plot on both axes.

#### Scenario: export a 10k-point auto (canvas) line chart

- **GIVEN** a line chart with 10k points and `renderer: 'auto'`
- **WHEN** `toSVG()` and `toPNG()` run
- **THEN** the exported SVG contains an `<image>` with a non-empty data URL
  and the PNG rasterizes non-background pixels in the plot area

### Requirement: explicit width/height are respected without floors

Explicit `options.width` / `options.height` SHALL be used as-is (no 160/140 px
floors); the floors apply only to measured/default sizes. An explicit height
SHALL also set the container's inline `min-height` so the CSS `220px` floor
cannot inflate short banners (restored on `destroy()`).

#### Scenario: 600x130 banner

- **GIVEN** a chart with `height: 130` in a 130 px container
- **WHEN** it renders
- **THEN** the SVG height is exactly 130 and the container does not overflow

### Requirement: right legend clears the right y axis; theme observer watches ancestors

A right-positioned legend SHALL anchor past the right-axis gutter when a
secondary y axis is active. The theme observer SHALL also react to `data-theme`
(and the other theme attributes) toggled on any ancestor element.

#### Scenario: yAxisRight + right legend

- **GIVEN** a combo chart with `yAxisRight` and `legend: { position: 'right' }`
  on a wide container
- **WHEN** it renders
- **THEN** legend swatches start at `plot.right + RIGHT_AXIS_GUTTER + 12` and
  do not overlap `.vd-chart-tick-y2` labels

#### Scenario: data-theme on an intermediate wrapper

- **GIVEN** a chart inside `<div data-theme="dark"><div><div id=target>`
- **WHEN** the wrapper's `data-theme` toggles
- **THEN** the chart re-renders with the dark resolved theme

### Requirement: heatmap color mixing accepts rgb()/rgba() and 3-digit hex; RTL mirrors categories; percent stacks format as percentages

`mixColor` SHALL parse `#rgb`, `#rrggbb`, `rgb()`, `rgba()`; under
`direction: 'rtl'` categorical band charts SHALL order categories
right-to-left; `stack: 'percent'` SHALL format y ticks as percentages unless
`yFormat` is provided.

#### Scenario: heatmap with rgb() colorScale

- **GIVEN** a heatmap with `colorScale: ['rgb(255,255,255)', 'rgb(0,0,255)']`
- **WHEN** it renders
- **THEN** cells interpolate between white and blue (not all-solid high)

#### Scenario: percent stacked bar

- **GIVEN** a bar chart with `stack: 'percent'`
- **WHEN** it renders
- **THEN** y tick labels are `0%`, `20%`, … `100%`
