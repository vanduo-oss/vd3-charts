# Design: v2.0.1 stress-audit fixes

## Constraints (from `openspec/config.yaml`)

- No `window.*` globals at module load, no auto-init/DOM-scan layers, no IIFE.
- Core stays framework-agnostic and DOM-free at import; Vue layer stays thin.
- No new runtime npm dependencies.
- `package.json` version and `VD_CHARTS_VERSION` move together (2.0.0 → 2.0.1).
- Specs use Given/When/Then; normative requirements use SHALL/MUST.

## Key design decisions

### D1. Adaptive chrome layout via a bounded post-draw layout pass

Margins are computed in `createSvgShell()` before scales/ticks exist, so exact
label widths are unknowable there. Instead of a full two-pass renderer,
`ChartInstance.render()` gets a **bounded layout pass**: after the normal draw,
`adjustChromeLayout(instance)` (new, in `src/chrome.js`) reads the just-rendered
chrome from the DOM *attributes* (deterministic in jsdom and browsers alike — no
`getBBox` dependency):

- `.vd-chart-tick-y` / `.vd-chart-tick-y2` text lengths → required left/right
  margin: `pad + maxTickChars * CHAR_W + TICK_GAP`, where `CHAR_W = 6.8`
  (11 px font), `TICK_GAP = 10`, `pad = yAxis.label ? 28 : 12`.
- `.vd-chart-tick-x` labels + their applied `transform` → required bottom
  margin: vertical (`-90°`) rotated labels measure actual max label width and
  leftward projection into `left` margin; horizontal labels keep the 1.x `46`.
- legend texts' `y` attributes + title presence + data labels poking above
  plot top → required top margin: `max(title ? 24 : 0, legendLastBaseline + 6)`.

`ChartInstance.render()` resets `this.layoutExtra = null` before drawing and
`createSvgShell()` stashes `instance.baseMargin`; `computeLayoutExtra` measures
deltas against `baseMargin` across up to 3 bounded draws so simultaneous
left/right + top/bottom growth converges and never oscillates on re-renders
(theme toggle, `update()`, resize, legend click, `resetZoom()`). When nothing
overflows, `layoutExtra` stays zero and output is byte-identical to 2.0.0 —
this is what keeps the 1.x dom-stability goldens green for non-defective inputs.
After the final layout pass, `pruneOverlappingDataLabels` deterministically
hides clashing `.vd-chart-data-label` nodes (`hideOverlap`-style).

### D2. Top chrome layout (title + top legend)

`renderTopLegend()` computes, before placing items:

- `titleW = title ? title.length * 8 : 0` (14 px semibold ≈ 8 px/char).
- `fitsBeside = !title || titleW + 16 + legendTotal <= plotWidth`.
- Row 0 baseline `y = fitsBeside ? 14 : (title ? 26 : 14)`; when `fitsBeside`,
  `x = plot.right - total` (1.x geometry, goldens preserved); otherwise items
  wrap from `plot.left` at `y += 16` per row (existing wrap loop).

The post-draw pass (D1) grows `margin.top` to cover wrapped rows, so legend
rows can no longer bleed into `plot.top`. Donut/pie re-center/re-radius from the
grown plot on the same second draw, fixing legend-over-slices on narrow
containers.

### D3. X-tick collision handling (`layoutXTicks` helper in `chrome.js`)

Shared by `drawCartesianAxes()` and the heatmap's own axis block. Given tick
positions `px[i]` and formatted labels:

1. `slot = min over i of (px[i+1] - px[i])`, and edge slots `px[0] - plot.left`,
   `plot.right - px[last]` (half-widths).
2. If every label width `w <= 0.95 * slot` → render as today (goldens safe).
3. Else if `slot >= 34 px` → keep all ticks, truncate labels with `…` to
   `floor(slot / 6.5) - 1` chars.
4. Else → rotate `-90°` (`transform=rotate(-90 x y)`, all `text-anchor=end`),
   thin ticks to every `k`-th on a `>= 22 px` grid, and truncate to fit the
   bottom margin; the D1 pass grows `margin.bottom` and `margin.left`
   accordingly.
5. Edge anchoring: first label `text-anchor=start` when `px[0] - w/2 < 0`,
   last `text-anchor=end` when `px[last] + w/2 > size.width`.

### D4. `ticks()` epsilon (LIB-14 / NEW-04)

`for (let v = first; v <= stop + step * 1e-9; v += step)` plus a lower guard
`v >= start - step * 1e-9` filter. Boundary ticks equal to `stop` are kept
(goldens: `ticks(0,100,5)` unchanged); strictly-out-of-domain phantoms are
dropped.

### D5. Palette precedence (LIB-02)

In `resolveTheme(target, overrides, palette)`: when `palette != null && palette
!== 'default'`, `colors = resolvePalette(palette)` **in full** (no truncation at
8) and it wins over CSS-derived slot values; `overrides.colors` still wins over
everything. When no `palette` is set, the existing token cascade is untouched, so
VD3/`--vd-chart-N` theming keeps working. `setupThemeObserver()` passes
`this.options.palette` through so theme-change re-renders keep the palette.
Existing behavior only changes when an explicit `palette` prop coexists with CSS
tokens — precisely the reported bug.

### D6. Multi-series null gaps (LIB-01)

`buildSeriesList(options)` keeps rows with `x != null` even when `y` is not
finite (the `isFiniteNumber(row.y)` filter moves to consumers that need it).
Consequences verified per consumer: `inferXScale(allRows)` now sees every
category in original order; `niceDomain`/`computeStack`/data tables already
skip non-finite y; `renderMultiLineChart` maps null-y rows to `y: null` points
and `linePath(..., connectNulls)` splits (or bridges) exactly like the
single-series path. Bar renderers skip non-finite bars but keep the category in
the domain.

### D7. `isDateLike()` strictness (LIB-18)

Accept `Date` instances and strings matching only: ISO 8601
(`YYYY-MM-DD[THH:MM[:SS[.fff]]][Z|±HH:MM]`), `YYYY/MM/DD`, RFC 2822
(`Tue, 01 Jan 2024 00:00:00 GMT`), and month-name forms (`Jan 1 2024`,
`1 Jan 2024`, `January 1, 2024`, `Jan 2024`). Everything else (notably
`"Day 1"`, `"Step 1"`) is categorical. `toTime()` keeps `Date.parse` for
explicitly-typed time axes (user intent), but auto-detection no longer relies
on it.

### D8. Number formatting (LIB-09)

`legacyFormatNumber` / `formatNumber`: keep `toLocaleString()` for `|v| >= 1000`
and `String(Number(v.toFixed(3)))` whenever that is non-zero or `v === 0`
(byte-identical to 1.x for all previously-visible values); only for non-zero
`|v| < 0.0005` fall back to `String(Number(v.toPrecision(3)))` (e.g. `0.0001`).

### D9. Funnel / pie / donut / gauge mark fixes

- Funnel: estimate label width (`chars * 6.5`, 11 px semibold). If it fits
  within `2 * min(topHalf, bottomHalf) - 8`, fill = higher-contrast of
  `theme.textColor` / `theme.backgroundColor` against the segment fill
  (relative-luminance pick in a new `contrastFill()` helper). Otherwise render
  the label outside the right edge (`x = cx + maxHalf + 6`, anchor `start`,
  `fill: theme.textColor`) truncated to `plot.right - x`; symmetric left side
  if the right side is too narrow.
- Donut/pie: `drawDataLabel` gains an optional `onFill` argument; slice labels
  pass the slice fill and get the luminance-adapted foreground (LIB-13).
  `centerLabel`/`centerSubLabel` font sizes scale as
  `clamp(9, base, 2 * innerRadius * 0.92 / (chars * 0.62))` (LIB-07).
  Legend items for donut/pie/radar carry `hidden` + `onToggle` backed by a
  per-instance `Set` of hidden keys, so `legend: { toggle: true }` hides slices
  / radar series and re-renders (LIB-07/LIB-11).
- Gauge: track and value arcs are **filled** annular sectors
  (`fill: color, stroke: 'none'`) — no more double-stroked ring (LIB-08).
  Value font `clamp(11, 20, radius * 0.30)` at `cy - radius * 0.22`; label at
  `cy + min(14, radius * 0.2 + 4)`.
- Radar: sets `options.polar = true` (symmetric `POLAR_MARGIN`), angle-aware
  vertex label anchors (`start`/`end`/`middle` by cos), radius reserves 44 px,
  long labels truncated to the remaining edge space.

### D10. Plugin parity & canvas export (LIB-16 / LIB-17 / NEW-02 / NEW-03)

- `bubble`: when `options.series` is present, render via `buildSeriesList`
  (per-series color, legend items via `seriesLegendItems`, `legend !== false`);
  honor `options.color` like scatter; x labels/tooltips use `formatCategory`
  for non-numeric x instead of `Number(mapValue(x))`.
- `histogram` / `waterfall` / `combo`: honor `dataLabels` via the shared
  `dataLabelConfig` + `drawDataLabel` (positions: above bars / above line
  points).
- Canvas renderer: `appendMark` records `clipped: group has clip-path` on each
  descriptor; `canvasRenderer.render()` clips to `instance.plot` for those
  descriptors (zoom clipping fixed). `hitTest` clamps both axes
  (`withinPlot`). `chartToSVG()` removes `.vd-chart-focus-ring` and, when
  `instance.__canvasLayer` exists, appends `<image href="<canvas.toDataURL()>">`
  sized to the SVG, so `toSVG()`/`toPNG()` include canvas marks.

### D11. Sizing, RTL, misc (LIB-12/15, NEW-01)

- `measureTarget`: explicit `options.width`/`options.height` are used as-is;
  the 160/140 floors apply only to derived sizes. `createSvgShell` sets an
  inline `min-height` equal to the explicit height (tracked + restored on
  `destroy()`, mirroring the existing `position` handling) so CSS
  `min-height: 220px` can't inflate it.
- `renderRightLegend` anchors at `plot.right + (plot.rightAxis ? RIGHT_AXIS_GUTTER : 0) + 12`.
- Theme observer: `document.documentElement` is observed with `subtree: true`
  (same `attributeFilter`); the rAF-coalesced JSON theme compare already
  dedupes bursts.
- `mixColor` parses `#rgb`, `#rrggbb`, `rgb()`, `rgba()`.
- RTL: categorical band/point domains are reversed (`categories.slice().reverse()`)
  across bar / multi-bar / line / area / scatter / bubble / histogram / boxplot
  / candlestick / waterfall / combo / heatmap when `direction: 'rtl'`.
- `stack: 'percent'`: the multi-bar/multi-area renderers wrap `fmt` so y ticks
  render `0%..100%` unless `yFormat` is set.

## Test strategy

- New `tests/charts/v2-stress-fixes.spec.ts` covering every LIB-*/NEW-* item
  with DOM assertions (tick values, label positions/fills, palette fills,
  domain order, formatter output, canvas clip descriptors, export image
  embedding, funnel outside labels, gauge fill, etc.).
- Extend `tests/charts/dom-stability.spec.ts` with a `REGEN_GOLDEN=1` mode;
  regenerate `fixtures/dom-golden-1x.json` only for intentionally-changed cases
  and keep all others byte-pinned.
- Extend `tests/e2e/capabilities.spec.ts` (or a new spec) for visual invariants:
  no phantom tick above `plot.top`, title/legend no-overlap, canvas `toPNG`
  non-blank marks.
- `tests/types/*` extended for the bubble `series` prop and plugin `dataLabels`.
- SKILL.md gains a per-plugin-type prop support table; CHANGELOG gets a 2.0.1
  section; README notes the palette precedence rule.
