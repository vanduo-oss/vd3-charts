# Tasks: v2 foundation

- [x] Add `src/registry.js` (chart-type registry + instance hook emitter) with unit tests (register/override/unregister/fallback order, hook emit order, hook throw isolation)
- [x] Wire registry into `createChartFactory` and the six built-ins; all 191 existing tests stay green unchanged
- [x] Add `on/off` lifecycle hooks to `ChartInstance`; tests for beforeRender/afterRender/beforeUpdate/destroy
- [x] Define renderer interface (`src/renderers.js`, svg impl extracted unchanged); fake-renderer unit test; existing DOM/class assertions stay green
- [x] build.js: multi-entry esbuild (index/core/vue), ESM+CJS per entry, isolation assert per entry, meta.json per entry; `dist/core.*` has zero imports
- [x] package.json exports += `./core`, `./vue`; `pack-smoke.mjs` asserts subpath resolution + Node no-DOM import of `./core`
- [x] Add `useChart` to `src/vue.js` + `vue.d.ts` + type tests; wrapper tests for mount/update/destroy
- [ ] Release task: bump `package.json` + `VD_CHARTS_VERSION` + test/e2e/spec pins to 2.0.0 in one commit; CHANGELOG 2.0.0 with backwards-compat section
- [x] Update in-repo docs: README (subpaths, registry, useChart), SKILL.md (agent tasks), recipes (one plugin-registered custom type example)
- [x] Gates: `pnpm run release:check` fully green (audit, lint, format, stylelint, vitest, build, skills, types, e2e, openspec validate --strict, pack-smoke)
