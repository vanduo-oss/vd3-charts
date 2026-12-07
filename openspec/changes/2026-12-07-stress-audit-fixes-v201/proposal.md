# Proposal: v2.0.1 stress-audit fixes — layout, data-correctness, palette, and plugin parity

## Why

The third (independent) check of the 2026-12-07 stress-test & visual audit
report triple-confirmed all 18 reported library findings against `src/` (the
report's `dist/` line numbers map 1:1 onto `src/*.js`) and uncovered additional
defects in the same areas. The report was produced against
`@vanduo-oss/vd3-charts@2.0.0` with an 8-page, 115-mount workbench; every finding
below was re-verified in this repo's source:

- **Critical**
  - LIB-01: multi-series null gaps are stripped by `buildSeriesList()` before
    `renderMultiLineChart()` sees them, so the categorical X domain is rebuilt
    from filtered rows (`Wed` pushed last), `connectNulls: false` is a no-op on
    multi-series charts, and lines loop backwards across the plot.
  - LIB-02: an explicit `palette` prop (`'colorblind'` or a custom array) is
    silently ignored whenever the package CSS is imported, because
    `:root { --vd-chart-1..8 }` always resolves and wins in `resolveTheme()`;
    custom arrays longer than 8 are truncated; `setupThemeObserver()` drops the
    palette on theme-change re-renders.
  - LIB-03: chart `title` (y=18) and a top legend (y=14) render on top of each
    other whenever `titleWidth + legendWidth > plotWidth`; wrapped legend rows
    bleed into the plot.
  - LIB-18: `isDateLike()` delegates to raw `Date.parse()`, so labels like
    `"Day 1"`, `"Step 1"`, `"Phase 2"` parse as year-2001 dates in V8 and
    silently turn a categorical axis into a time axis.
- **High**
  - LIB-14: `ticks()` loops `value <= stop + step / 2`, emitting phantom ticks
    beyond `domain[1]` that render ~19 px above `plot.top` and clip past the
    SVG top edge.
  - LIB-04: no X-tick collision handling anywhere (categorical, histogram bin
    ranges, linear, time): overlapping smears, edge labels clipped by
    `overflow-x: clip`.
  - LIB-05: fixed `margin.left = 56` clips long Y-tick labels (billions) and
    collides with the rotated `yAxis.label`.
  - LIB-06: funnel stage labels use `fill: backgroundColor` with no fit check
    → invisible (1:1 contrast) overhanging text on narrow stages.
  - LIB-07: donut/pie top legend (containers < 520 px) overlaps slices; fixed
    18 px `centerLabel` overflows even wide donuts; `legend.toggle` is
    non-functional for donut/pie (no `onToggle` wired).
  - LIB-08: gauge arcs stroke a closed annular path with
    `stroke-width = radius - innerRadius` → double-thickness distorted arc;
    fixed font sizes/offsets overlap in compact gauges.
  - LIB-09: `legacyFormatNumber` rounds every `|v| < 0.0005` to `"0"`.
- **Medium / Low**
  - LIB-10 negative bar labels render above the zero baseline (all 3 bar
    paths). LIB-11 radar: asymmetric cartesian margins, all labels
    `text-anchor: middle`, no legend toggle. LIB-12: `measureTarget` clamps
    explicit `height` to a 140 px floor and CSS `min-height: 220px` inflates
    short containers. LIB-13: pie/donut data labels ignore slice-fill
    luminance. LIB-16: `bubble` ignores `series`/`color`/`legend` and formats
    categorical x as `Number("Q1") → NaN`; no v2 plugin implements
    `dataLabels`. LIB-17: `toSVG()`/`toPNG()` export empty marks in canvas
    mode; canvas renderer doesn't clip zoomed marks to the plot. LIB-15:
    right legend collides with the right y axis; theme observer misses
    ancestor `data-theme` changes; heatmap `mixColor` only parses 6-digit hex;
    RTL doesn't mirror bar categories; `stack: 'percent'` Y ticks render as raw
    decimals.
- **Additional defects found during the third check (beyond the report)**
  - NEW-01: `measureTarget` also clamps an explicit `width` to a 160 px floor.
  - NEW-02: canvas hit-testing only clamps the x coordinate to the plot, not y.
  - NEW-03: `chartToSVG()` doesn't strip the transient `.vd-chart-focus-ring`
    overlay (canvas keyboard focus) from exports.
  - NEW-04: `ticks()` can also emit a first tick below `min` under float error
    (`Math.ceil(start / step) * step`); needs a two-sided epsilon guard.

## What changes

All fixes are in `src/` (plus `src/styles.css` where noted), each with unit
coverage in `tests/charts/` and, where visual, e2e coverage in `tests/e2e/`:

1. **Data correctness**: `buildSeriesList()` keeps null-y rows so the X domain
   preserves original order across series; `connectNulls: false` splits
   multi-series SVG/canvas paths (LIB-01). `isDateLike()` accepts only strict
   date formats (ISO 8601, `YYYY/MM/DD`, RFC 2822, month-name forms), never
   bare `"<word> <number>"` strings (LIB-18).
2. **Scales/formatting**: `ticks()` uses a `step * 1e-9` epsilon on both ends
   (LIB-14, NEW-04). Default number formatter keeps 1.x `toFixed(3)` output for
   all values it already rendered non-zero, and uses `toPrecision(3)` only for
   non-zero magnitudes below 0.0005 (LIB-09).
3. **Palette precedence**: an explicit `palette` option wins over CSS-derived
   `--vd-chart-N` slot values, keeps the full custom array length, and is
   forwarded by the theme observer (LIB-02). CSS variables still theme charts
   when no `palette` prop is set.
4. **Adaptive chrome layout**: a deterministic post-draw layout pass measures
   rendered tick/legend/title extents (character-count estimation, no DOM
   measurement dependency) and grows `margin.top/left/right/bottom` once when
   needed — fixing title/legend collision (LIB-03), Y-label clipping and
   yAxis-label collision (LIB-05), X-label collisions via tick thinning +
   ellipsis truncation + `-35°` rotation with bottom-margin growth (LIB-04),
   and top-legend-over-slices for narrow donut/pie (LIB-07). When nothing
   overflows, output is byte-identical to 2.0.0 (the 1.x dom-stability goldens
   stay green except where a defect intentionally changes output).
5. **Mark-level fixes**: negative bar labels below negative bars (LIB-10);
   funnel labels pick a WCAG-contrasting fill when they fit inside the stage
   and move outside with a leader position (truncated) when they don't
   (LIB-06); donut/pie slice labels adapt to slice luminance (LIB-13) and
   `centerLabel`/`centerSubLabel` font sizes scale to the inner radius
   (LIB-07); gauge arcs are filled annular sectors (no double stroke) with
   radius-scaled value/label text (LIB-08); radar gets polar margins,
   angle-aware label anchors, label truncation, and a working legend toggle
   (LIB-11); donut/pie legend items get working `onToggle` slice hiding
   (LIB-07).
6. **Plugin parity**: `bubble` supports `series`/`color`/`legend` and formats
   categorical x via `formatCategory` (LIB-16); `histogram`, `waterfall`, and
   `combo` honor `dataLabels` (LIB-16); supported props per plugin type are
   documented in SKILL.md.
7. **Canvas/export**: canvas marks are clipped to the plot for cartesian
   charts (descriptor records whether its group carries `clip-path`);
   `chartToSVG()` embeds the canvas layer as a data-URL `<image>` and strips
   the focus ring, so `toSVG()`/`toPNG()` export marks in canvas mode
   (LIB-17, NEW-03); canvas hit-testing clamps both axes to the plot (NEW-02).
8. **Sizing/RTL/misc**: explicit `width`/`height` options are respected without
   the 160/140 px floors (LIB-12, NEW-01; Vue already sets inline
   `min-height`, core now mirrors it for explicit heights); right legend is
   offset past the right-axis gutter (LIB-15); the theme observer watches
   ancestors (`subtree` on `documentElement`) so intermediate `data-theme`
   toggles re-render (LIB-15); heatmap `mixColor` parses `rgb()/rgba()` and
   3-digit hex (LIB-15); RTL mirrors categorical band order (LIB-15);
   `stack: 'percent'` formats Y ticks as percentages unless `yFormat` is set
   (LIB-15).

## Semver impact

Patch release **2.0.1** for `package.json` **and** `VD_CHARTS_VERSION` (they
stay equal per `openspec/config.yaml`). No public API is added or removed; all
changes are bug fixes behind existing options. Rendering output is unchanged
for inputs that did not exhibit a defect; inputs that did (phantom ticks,
colliding legends, ignored palettes, corrupted null-gap axes, invisible funnel
labels, …) intentionally render differently. The `dom-golden-1x.json` fixture is
regenerated where a pinned case intentionally changes (donut data-label
contrast) and stays byte-pinned for all other cases.

## Non-goals

- No new chart types, no new options (except internal layout state), no new
  runtime dependencies; Vue layer stays a thin wrapper.
- No redesign of the tooltip, zoom, or streaming behavior (audited as PASS).
- No changes to the demo workbench (it lives outside this repo); DEMO-* items
  were already fixed there.
- No perf work beyond keeping existing budgets green (canvas/LTTB stay as-is).
- Does not publish: local commit on `dev-v201` only, no push, no merge to main.
