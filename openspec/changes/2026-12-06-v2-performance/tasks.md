# Tasks: v2 performance

- [ ] Event delegation refactor + listener-count tests; all existing tooltip/click/keyboard tests stay green
- [ ] Keyed partial mark updates + DOM-stability tests (1.x options render identical structure); focus-preservation tests
- [ ] `src/decimate.js` LTTB + unit tests (peak preservation, first/last kept, threshold off) + wiring for line/area/scatter + tooltip maps to original points
- [ ] Canvas renderer module (draw bars/lines/areas/points/slices, DPR-aware, hitTest spatial index, focus-ring overlay) + unit tests (hitTest math) + e2e visual smoke (raster non-blank, crosshair works)
- [ ] `renderer: 'svg'|'canvas'|'auto'` option + `setRenderer` + auto threshold + renderer switching on update; d.ts + type tests
- [ ] `appendData`/`prependData`/`maxPoints` streaming + tests
- [ ] `scripts/check-size.mjs` gzip budgets wired into release:check + CI
- [ ] `tests/e2e/perf.spec.ts` budgets (10k/100k points, render + hit-test, 5-trial median) green on this machine's Chromium
- [ ] SKILL.md perf methodology + measured numbers section for charts
- [ ] In-repo docs: README perf section (when auto switches, decimation caveat, streaming example)
- [ ] Gates: full `pnpm run release:check` green including perf spec and size check
