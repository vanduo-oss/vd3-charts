# Design: v2 capabilities

All features ride the 1.2.1 render pipeline: `resolveData → scales → layout →
chrome → marks → table`. Each feature is an option consumed inside the existing
stage it affects, so a chart with none of the new options renders byte-identical
output to 1.2.1 (regression-pinned by existing snapshot-ish DOM assertions).

## Interaction

- **Zoom/brush.** When `zoom.brush` is on, pointer-drag on the plot background
  (not on a mark) draws a rubber-band rect (`.vd-chart-brush-rect`,
  aria-hidden); on release, compute the selected domain range, set view
  `xMin/xMax` (+`yMin/yMax` if `zoom.y`), re-render. `instance.resetZoom()`
  clears. Wheel-zoom optional (`zoom.wheel`) around cursor when `zoom.x/y`.
  Keyboard: `+`/`-` zoom around center, `0` reset (added to the existing
  keyboard map; Escape already blurs).
- **Crosshair.** On pointermove over plot with `crosshair: true`: find nearest
  x across each visible series (binary search on sorted x), draw one
  `.vd-chart-crosshair` line + per-series dots, and show the shared tooltip
  (one row per series: color swatch, label, formatted value). Reuses the
  existing tooltip element/`role="status"` live region. Touch: tap shows it,
  outside-tap dismisses (existing touch path).
- **Legend toggle.** Each legend item becomes a `<button class="vd-chart-legend-item">`
  (still aria-hidden visuals + sr-only table carries the data). Click sets
  `series.hidden = true`, re-renders without that series and recomputes
  domains. >8 items: render first 7 + a "+N more" button cycling pages of 8.
- **Hover emphasis.** CSS only: `.vd-chart-marks :hover` / `.vd-chart-mark-active`
  raise opacity/stroke via styles.css; no JS.

## Scales

- `scaleLog({domain, range})`: log10 transform with `ticks()` returning
  powers (or 1-2-5 minor ticks); domain must be > 0 (clamp, warn in dev).
  `scaleSqrt`, `scaleSymlog(linearThreshold)` analogous. All share the
  existing scale interface (`(v)`, `.domain()`, `.range()`, `.ticks(n)`,
  `.invert` where meaningful).
- Time axis: replace linear-epoch ticks with interval selection — pick the
  largest interval whose tick count ≤ `xTickCount ?? 8` (intervals: 1s,5s,15s,
  1m,5m,15m,1h,3h,6h,12h,1d,7d,1mo,3mo,1y), ticks at interval boundaries
  (UTC-safe, month/year via calendar math), format per interval (multi-level:
  show day when interval ≥ day, month when ≥ month, etc. — d3 multi-format
  pattern, implemented in ~40 lines, no dep).
- Secondary axis: `options.yAxisRight = { label?, format?, tickCount? }` +
  `series[].axis === 'right'`. Plot box unchanged; right gutter added when
  used; right ticks rendered in the same `.vd-chart-axes` group with
  `.vd-chart-tick-y2` class. Scatter/line/bars bind per-series.
- `curve`: `linePath(points, curve)` gains step (H/V segments) and monotone
  (Fritsch–Carlson) variants; `areaPath` closes through the same top line.
  `connectNulls` splits rows on null y into subpaths joined visually.

## Stacking

`stack` on bar/area: group rows by `stack` key (true → single group,
'percent' → single group normalized, string/function → group id). Bar:
within each band, stack bars bottom-up from baseline 0 (negative values stack
downward); grouped+multi-series+stack composes (series clusters, stacks within
cluster? no — stack replaces grouping: stacked series share the band). Area:
stacked area paths with cumulative baselines. Domain: stacked max = sum of
positives (or 1 for percent). Legend unchanged. Data table shows raw values.

## Animation

`animation` option → instance flag. On render, marks that are new get
`el.animate([{opacity:0, transform: rise/scale}, {opacity:1, transform:none}],
{duration, easing, delay: delay + i*stagger, fill:'both'})`; marks that
persisted (keyed updates from the performance change) get FLIP:
record old transform, apply new, animate inverse→none. Under
`matchMedia('(prefers-reduced-motion: reduce)')` or `animation:false`, skip all.
CSS transitions avoided (attribute animation unreliable); WAAPI on SVG
elements is supported in all modern browsers. Tooltip keeps its CSS fade.

## Export

- `toSVG()`: clone the svg, inline resolved theme vars as a `<style>`,
  strip interactive attrs, return `XMLSerializer` string.
- `toCSV()`: headers from accessors/series names, rows formatted with the
  active `locale`/formatters.
- `toPNG({scale=2, background})`: `toSVG()` → `Blob` URL → `Image` →
  `canvas` → `toDataURL('image/png')` (async). Documented caveat: external
  fonts may not embed.

## i18n / RTL / palettes

- `locale` stored on options; `formatNumber(v, locale)` / `formatDate(d,
  locale)` helpers used everywhere including aria-labels and table cells.
- `direction: 'rtl'`: y axis and its ticks render on the right
  (`.vd-chart-rtl` class on root svg flips margins via CSS vars where possible;
  layout code reads `direction` for axis side + legend anchor).
- `palette`: resolved in `resolveTheme` — `palette: 'colorblind'` maps
  `--vd-chart-1..8` to Okabe–Ito; array overrides per index; CSS vars still
  win when set.

## New chart types (registry plugins, `src/types/*.js`)

Each: `registerChartType('gauge', { defaults, render })` + spec file +
recipe. They reuse scales/axes/tooltip/legend/a11y helpers — that is the point
of the registry. Combo uses the secondary axis. Bubble uses `r` accessor →
`pointRadius` per point. Histogram bins numeric `x` or `value` with
`bins: number | number[]`. Candlestick reads `open/high/low/close` accessors.
