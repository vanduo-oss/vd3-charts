# Design: v2 foundation

## Compatibility invariants (test-pinned)

- Every export of 1.2.1 keeps its name, signature, and behavior.
- `VdChart` props/emits/exposed (`refresh`) unchanged; invalid `type` still
  falls back to `BarChart`.
- dist layout keeps `index.js`, `index.cjs`, `index.d.ts`, `core.d.ts`,
  `vue.d.ts`, `vd3-charts.css`, `meta.json`; new files are additive only.
- DOM structure and `vd-chart-*` classes unchanged (vd3-docs relies on them).
- `window.VanduoCharts` stays undefined; import stays side-effect-free and
  Node-safe.

## Subpath exports

`package.json` gains:

```json
"./core": { "types": "./dist/core.d.ts", "import": "./dist/core.js", "require": "./dist/core.cjs" },
"./vue":  { "types": "./dist/vue.d.ts",  "import": "./dist/vue.js",  "require": "./dist/vue.cjs" }
```

`scripts/build.js` switches to esbuild multi-entry:
`{ index: src/index.js, core: src/core.js, vue: src/vue.js }`, same options
(es2020, sourcemaps, no minify, `external: ['vue']`). `assertIsolation()`
verifies each output's only external is `vue` (and that `core.*` outputs import
nothing at all). `meta.json` records all entries. `pack-smoke.mjs` gains
`require.resolve('@vanduo-oss/vd3-charts/core')` and `/vue` assertions plus a
Node (no-DOM) import smoke of `./core` proving it never touches `window`.

## Plugin registry

New module `src/registry.js` (no DOM, no vue import):

```js
export function registerChartType(kind, definition) // definition: { defaults?, render(instance, ctx) }
export function unregisterChartType(kind)
export function getChartType(kind)   // registry hit -> builtin -> undefined
export function listChartTypes()
```

`createChartFactory` consults `getChartType(kind)` before its builtin switch;
the six built-ins register themselves at module load so `type` resolution is
uniform. `ChartInstance` gains an event emitter:
`on/off/emit` for `beforeRender`, `afterRender`, `beforeUpdate`, `destroy`.
Hooks receive the instance; throwing inside a hook is caught and reported via
`console.warn` in dev (never breaks render). Registry is module-global; Vue
components and core factories share it.

## Renderer interface

`ChartInstance` gains `renderer` option (`'svg'`, default) and
`setRenderer(name)`. The render pipeline becomes:

```
resolveData -> computeScales -> layout (margins/plot/legend) -> renderChrome (axes/legend/annotations, SVG always)
             -> renderMarks (delegated to active renderer) -> renderDataTable
```

In this change only the `'svg'` renderer exists; the interface
(`{ name, mount(instance, layerGroup), render(instance, marks), hitTest(instance, x, y), destroy() }`)
is defined and unit-tested with a fake renderer. The canvas renderer plugs
into the same interface later without touching chrome or a11y layers.

## useChart composable

In `src/vue.js`:

```ts
export function useChart(options) {
  const el = ref(null); let instance = null;
  onMounted(() => { instance = createChart(options.type, { ...options, target: el.value }); });
  onBeforeUnmount(() => instance?.destroy());
  return { el, instance: () => instance, update: (o) => instance?.update(o), refresh: () => instance?.render(), destroy: () => instance?.destroy() };
}
```

Thin wrapper over the core; no new reactivity model.

## Version mechanics

One release task updates together: `package.json` version,
`VD_CHARTS_VERSION`, `tests/charts/factories.spec.ts` pin, e2e assertion,
OpenSpec pins (`charts/spec.md`, `repo-scaffold/spec.md`), CHANGELOG `## 2.0.0`
entry with an explicit "Backwards compatibility" section stating the additive
guarantee.
