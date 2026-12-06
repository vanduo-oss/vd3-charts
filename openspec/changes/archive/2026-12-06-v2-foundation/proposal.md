# Proposal: v2 foundation — subpath exports, plugin registry, renderer interface, 2.0.0 mechanics

## Why

`@vanduo-oss/vd3-charts@1.2.1` is solid (191 unit + 7 e2e + type tests green, zero
runtime deps, WAI-ARIA graphics roles) but has three structural ceilings that block
"best in category" status:

1. **No subpath exports.** Vanilla (non-Vue) consumers must install the `vue` peer
   even though `src/core.js` never imports it — the root entry pulls in `vue.js`.
2. **No extension point.** All six chart types are hardcoded; new types require a
   fork. There are no lifecycle hooks for custom marks/tooltips/legends.
3. **No renderer abstraction.** Rendering is hardwired to one full-rebuild SVG
   pass, which caps large-data performance (see `2026-12-06-v2-performance`).

## What changes

- Add `./core` and `./vue` subpath exports (pure addition to `exports`; root `"."`
  unchanged). Build gains two extra esbuild entries; `assertIsolation()` still
  fails the build if anything but `vue` is external.
- Add a chart-type plugin registry: `registerChartType(kind, definition)`,
  `unregisterChartType(kind)`, `listChartTypes()`, and instance hooks
  `on('beforeRender' | 'afterRender' | 'beforeUpdate' | 'destroy', fn)`.
  `VdChart` resolves `type` through the registry first, then the six built-ins,
  then the existing `BarChart` fallback (unchanged behavior for bad types).
- Add a renderer interface on `ChartInstance` (`setRenderer('svg')` only in this
  change; `'canvas' | 'auto'` land in the performance change). Default stays
  `'svg'`.
- Add `useChart(options)` Vue composable returning
  `{ el, instance, update, refresh, destroy }` — additive; `VdChart` untouched.
- Version bump mechanics for the 2.0.0 release: `package.json`,
  `VD_CHARTS_VERSION`, version-pinning tests, e2e fixture assertion, and the
  OpenSpec version pins move together in one release task.

## Semver impact

**Major: 1.2.1 → 2.0.0** (aligned with the `@vanduo-oss/vd3` 2.0.0 wave), but
**purely additive**: no existing export, prop, event, option key, dist filename,
or CSS class is removed or changed. `sideEffects`, `./css`, and the root entry
behave exactly as in 1.2.1. Consumers on 1.x upgrade by changing the version
number only.

## Non-goals

- No new runtime dependencies; `vue >=3.3.0` stays the only peer.
- No breaking change to any 1.2.1 API, DOM structure, or CSS class names.
- No canvas/WebGL renderer yet (that is `2026-12-06-v2-performance`).
- No new chart types yet (that is `2026-12-06-v2-capabilities`).
- vd3-docs site updates are out of scope (separate docs phase); in-repo
  README/SKILL/CHANGELOG/recipes are updated in the release task.
