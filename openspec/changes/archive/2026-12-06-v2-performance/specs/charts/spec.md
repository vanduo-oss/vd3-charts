# Delta for charts (v2 performance)

## ADDED Requirements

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
