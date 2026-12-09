# Tasks: v2.0.1 stress-audit fixes

Proper order: openspec proposal first (this change), then source fixes with
tests alongside each, then docs/skills, then full QA gates, then local commit.

- [x] 1. Scales & format primitives: `ticks()` two-sided epsilon (LIB-14/NEW-04);
  `isDateLike()` strict date formats (LIB-18); sub-milli formatter fix (LIB-09);
  unit tests in `tests/charts/primitives.spec.ts` + new spec
- [x] 2. `buildSeriesList()` keeps null-y rows; multi-series X domain order +
  `connectNulls: false` splitting (LIB-01); tests in `multi-series.spec.ts`
- [x] 3. `resolveTheme()` palette precedence + full-length custom arrays;
  theme observer forwards `palette` (LIB-02); tests in `v2-i18n.spec.ts` /
  `factories.spec.ts`
- [x] 4. Chrome layout core: `adjustChromeLayout` post-draw pass + `layoutExtra`
  merge in `createSvgShell`; title/top-legend layout (LIB-03); `layoutXTicks`
  thinning/truncation/rotation + edge anchors shared with heatmap (LIB-04);
  dynamic left/right margins incl. axis labels + right-axis gutter for right
  legend (LIB-05/LIB-15); percent-stack tick formatting (LIB-15)
- [x] 5. Mark fixes: negative bar labels (LIB-10); funnel contrast/outside
  labels (LIB-06); donut center-label scaling + working slice toggle + top
  legend margin (LIB-07); pie/donut label luminance via `drawDataLabel(onFill)`
  (LIB-13); gauge filled arcs + scaled text (LIB-08); radar polar margins,
  angle anchors, toggle (LIB-11)
- [x] 6. Plugin parity: bubble `series`/`color`/`legend` + categorical x labels
  (LIB-16); `dataLabels` on histogram/waterfall/combo (LIB-16); heatmap
  `mixColor` rgb()/3-hex (LIB-15); RTL category mirroring (LIB-15)
- [x] 7. Canvas/export: descriptor clip flag + plot clipping; `withinPlot` both
  axes (NEW-02); `chartToSVG` focus-ring strip + canvas `<image>` embed (LIB-17/
  NEW-03); tests incl. canvas export
- [x] 8. Sizing: explicit width/height without floors + inline min-height
  mirror/restore (LIB-12/NEW-01)
- [x] 9. Tests: new `tests/charts/v2-stress-fixes.spec.ts` covering every fix;
  dom-stability `REGEN_GOLDEN` mode + regenerate intentionally-changed goldens;
  e2e visual invariants (no phantom tick above plot.top, no title/legend
  overlap, canvas toPNG non-blank); type tests for bubble series + plugin
  dataLabels props
- [x] 10. Docs/skills: SKILL.md per-plugin prop table + palette precedence +
  `-90°` layout behavior; README palette note; CHANGELOG 2.0.1 section; version
  consolidated at 2.0.1 in package.json + `VD_CHARTS_VERSION`;
  `pnpm run test:skills` green
- [x] 11. 2-tier visual/geometric stress QA gates: shared browser invariant
  engine (`tests/e2e/fixtures/visual-audit.js`), self-contained Vue 3 stress
  workbench (`tests/e2e/fixtures/stress-workbench.html`), Tier 1 crucial-core
  CI checks (`ci:check` + hardened `tests/e2e/stress-fixes.spec.ts`), Tier 2
  sliceable & full local stress runner (`scripts/stress-audit.mjs` via
  `test:stress` / `test:stress:full`), and `release:check` integration
- [x] 12. `openspec validate --all --strict` green; local commit on `dev-v201`
  (no push, no merge to main)
