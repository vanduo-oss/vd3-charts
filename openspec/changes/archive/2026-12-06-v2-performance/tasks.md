# Tasks: v2 performance

- [x] Event delegation refactor + listener-count tests; all existing tooltip/click/keyboard tests stay green
- [x] Keyed partial mark updates + DOM-stability tests (1.x options render identical structure); focus-preservation tests
- [x] `src/decimate.js` LTTB + unit tests (peak preservation, first/last kept, threshold off) + wiring for line/area/scatter + tooltip maps to original points
- [x] Canvas renderer module (draw bars/lines/areas/points/slices, DPR-aware, hitTest spatial index, focus-ring overlay) + unit tests (hitTest math) + e2e visual smoke (raster non-blank, crosshair works)
- [x] `renderer: 'svg'|'canvas'|'auto'` option + `setRenderer` + auto threshold + renderer switching on update; d.ts + type tests
- [x] `appendData`/`prependData`/`maxPoints` streaming + tests
- [x] `scripts/check-size.mjs` gzip budgets wired into release:check + CI
- [x] `tests/e2e/perf.spec.ts` budgets (10k/100k points, render + hit-test, 5-trial median) green on this machine's Chromium
- [x] SKILL.md perf methodology + measured numbers section for charts
- [x] In-repo docs: README perf section (when auto switches, decimation caveat, streaming example)
- [x] Gates: full `pnpm run release:check` green including perf spec and size check
