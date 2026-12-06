# Delta for charts (v2 capabilities)

## ADDED Requirements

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
