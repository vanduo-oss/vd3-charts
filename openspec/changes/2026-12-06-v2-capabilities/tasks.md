# Tasks: v2 capabilities

- [ ] Scales: implement + test `scaleLog`/`scaleSqrt`/`scaleSymlog`; `yScale` option wiring; `scaleSqrt` etc. exported from core + index + d.ts
- [ ] Time axis: interval tick selection + multi-level formats + `xTickCount`; tests incl. month/year boundaries, UTC, single-day range; old linear-epoch behavior kept when `xScale:'time'` + `timeTicks:'linear'` (escape hatch)
- [ ] Secondary y axis (`yAxisRight`, `series[].axis='right'`); layout gutter; tests
- [ ] `curve: 'step' | 'monotone'` for line/area + `connectNulls`; path tests
- [ ] `stack` for bar/area incl. `'percent'`; domain computation; tests vs 1.x grouped default unchanged
- [ ] `zoom.brush` rubber-band + `resetZoom()` + wheel + keyboard; crosshair + shared tooltip; legend toggle/paging; hover class — each with unit tests + a11y assertions (keyboard operable, aria-live tooltip)
- [ ] `animation` WAAPI API + reduced-motion; tests assert animate() called/skipped (jsdom stub)
- [ ] `toSVG`/`toCSV`/`toPNG`; tests (jsdom for svg/csv; e2e for png raster non-blank)
- [ ] `locale` threading (ticks, labels, tooltip, aria, table) + `setNumberFormatter`; `direction:'rtl'`; `palette:'colorblind'` + array; dark chrome fallbacks in styles.css; stylelint green
- [ ] Registry chart types: gauge, heatmap, boxplot, candlestick, histogram, waterfall, funnel, radar, bubble, combo — each module + spec + recipe + e2e smoke
- [ ] Vue props for all new options on VdChart (defaults = 1.x behavior) + d.ts + type tests; `VdChart type="gauge"` resolves via registry
- [ ] Perf-sensitive paths (crosshair binary search, legend paging) covered by unit tests
- [ ] In-repo docs: README/SKILL/CHANGELOG sections + recipes per feature
- [ ] Gates: full `pnpm run release:check` green; size budget updated if dist grows (see performance change)
