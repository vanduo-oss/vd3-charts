# @vanduo-oss/vd3-charts

<a href="https://snyk.io/?utm_source=open-source&utm_medium=pg-ptr&utm_campaign=ref-2501-osp&utm_content=pg-cta"><img src="https://raw.githubusercontent.com/vanduo-oss/vd3-charts/main/assets/scanned-by-snyk.png" alt="Scanned by Snyk" width="206" height="141"></a>

[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

SVG bar, line, area, scatter, donut, and pie charts for Vue 3, plus a framework-agnostic core. Peer: `vue >=3.3.0`.

**Status: 2.0.0.** `VD_CHARTS_VERSION` matches the package version. Guides: [vd3.vanduo.dev](https://vd3.vanduo.dev/). Agents: [SKILL.md](./SKILL.md).

## Install

```sh
pnpm add @vanduo-oss/vd3-charts
```

## Import

```js
import { VdBarChart, VD_CHARTS_VERSION } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';
```

Named exports only. Vue wrappers are the primary surface. Core factories, scales, and helpers are re-exported and do not import Vue. `vue` stays external. The build fails if anything other than `vue` is externalized.

Subpath exports split the two surfaces for vanilla (non-Vue) consumers:

```js
import { BarChart, scaleLinear } from '@vanduo-oss/vd3-charts/core'; // zero imports: no vue, no DOM needed at import time
import { VdChart, useChart } from '@vanduo-oss/vd3-charts/vue'; // Vue wrappers + composable
```

`./core` is bundled with no imports at all (the build asserts it), so it loads in plain Node.

Charts use Vanduo `--vd-*` tokens, with fallbacks. `@vanduo-oss/vd3` is not a dependency. Import `@vanduo-oss/vd3/css` or `@vanduo-oss/vd3/css/core` once when the app already uses vd3. `/css/core` is not tokens-only; token JSON is `@vanduo-oss/vd3/tokens.json`.

## Extension points

- **Chart-type registry** (core): `registerChartType(kind, { defaults?, render })`, `unregisterChartType(kind)`, `getChartType(kind)`, `listChartTypes()`, plus the generic `createChart(type, options)`. `type` resolves registry → built-ins → `BarChart` fallback, so `<VdChart type="...">` renders registered plugin types too. See [recipes/custom-type.vue](./recipes/custom-type.vue).
- **Built-in chart types**: `bar`, `line`, `area`, `scatter`, `donut`, `pie`, plus the plugin types `gauge`, `heatmap`, `boxplot`, `candlestick`, `histogram`, `waterfall`, `funnel`, `radar`, `bubble`, and `combo` — all registered from the package entry, so `<VdChart type="gauge">` works with no plugin code. See [recipes/gauge.vue](./recipes/gauge.vue).
- **Lifecycle hooks**: every core instance has `on`/`off` for `beforeRender`, `afterRender`, `beforeUpdate`, `destroy`. A throwing hook is reported via `console.warn` and never breaks the render.
- **Renderer interface**: instances accept `renderer: 'svg'` (default) and expose `setRenderer(name)` / `hitTest(x, y)`; custom renderers plug in via `registerRenderer({ name, mount, render, hitTest, destroy })`.
- **`useChart(options)`** (vue entry): composable returning `{ el, instance, update, refresh, destroy }`; bind `el` to a div and the chart mounts/destroys with the component.

## Capabilities (all optional, 1.x defaults unchanged)

Everything below is additive: omit the options and charts render exactly as in
1.x, and an unknown `type` still falls back to a bar chart.

- **Scales & axes**: `yScale` / `yScaleRight` (`'linear'` default, `'log'`, `'sqrt'`, `'symlog'`) with core `scaleLog` / `scaleSqrt` / `scaleSymlog`; `xTickCount` picks calendar-aware time intervals (weeks/months/years, UTC-safe; opt-in, `timeTicks: 'linear'` restores 1.x epoch ticks); `yAxisRight` + `series[].axis: 'right'` adds a secondary right axis.
- **Curves & gaps**: `curve: 'step' | 'monotone'` for line/area, `connectNulls: false` splits paths at null y (default `true` = 1.x).
- **Stacking**: `stack: true | 'percent' | groupKey` on bar/area.
- **Interaction**: `zoom: { x?, y?, brush?, wheel? }` (brush drag, wheel, `+`/`-`/`0` keys) + `instance.resetZoom()`; `crosshair: true` (crosshair + shared nearest-x tooltip, `role="status"`); legend click-toggle (`legend: { toggle: true }`) hiding `series[].hidden`; "+N more" legend paging beyond 8 items; hover emphasis classes.
- **Animation**: `animation: { duration?, easing?, delay?, stagger? }` via WAAPI on mark opacity/transform, skipped under `prefers-reduced-motion: reduce`.
- **Export**: `instance.toSVG()` / `toCSV()` / `toPNG()` — see [recipes/export.vue](./recipes/export.vue).
- **i18n & theming**: `locale` (BCP-47) threads through all `Intl` output including aria and the data table (`setNumberFormatter` to override); `direction: 'rtl'`; `palette: 'colorblind'` or `string[]`; dark-chrome fallbacks in the stylesheet.
- **Zoom recipe**: [recipes/zoom.vue](./recipes/zoom.vue). Plugin-type recipes: [gauge](./recipes/gauge.vue), [heatmap](./recipes/heatmap.vue), [boxplot](./recipes/boxplot.vue), [candlestick](./recipes/candlestick.vue), [histogram](./recipes/histogram.vue), [waterfall](./recipes/waterfall.vue), [funnel](./recipes/funnel.vue), [radar](./recipes/radar.vue), [bubble](./recipes/bubble.vue), [combo](./recipes/combo.vue).

## Performance (large datasets)

Internally, mark events are delegated to the marks group (one listener set, not 7×N) and re-renders are keyed partial updates (existing `data-vd-mark-key` nodes are reused and updated in place), so `update()` on a large chart never rebuilds every mark. On top of that:

- **Decimation**: line/area/scatter with more than `decimation.threshold` (default **2000**) in-view points draw an LTTB-downsampled path/marks (first/last and the global peak are always kept). Tooltips and clicks still map to the **nearest original point**, and `options.data` is untouched. `decimation: false` opts out. Caveat: decimation is visual — the drawn path is the decimated one, not every raw point.
- **Renderers**: `renderer: 'svg'` (default, unchanged 1.x output) | `'canvas'` | `'auto'`. Canvas draws only the marks layer on a DPR-aware `<canvas>`; axes, legend, tooltip, and the data table stay SVG/DOM, and keyboard focus uses an SVG focus ring over the logical mark list, so a11y is identical. Hit-testing uses a spatial index (nearest mark within 12 px). `'auto'` switches to canvas when the mark count exceeds `autoThreshold` (default **2000**) and re-evaluates on every `update()`. `instance.setRenderer(name)` switches at runtime. The canvas renderer ships in the root and `./vue` entries; the minimal `./core` entry is svg-only.
- **Streaming**: `instance.appendData(rows, { maxPoints? })` / `instance.prependData(rows)` append/prepend with a keyed partial update; `maxPoints` (option or per call) caps the buffer by dropping from the opposite end (ring buffer).
- **Data table cap**: the sr-only table renders at most `dataTableMaxRows` rows (default **1000**) — beyond that it stops being useful to assistive tech and dominates render time; `toCSV()` serializes the visible table and the full data stays in `options.data`.

```js
const chart = LineChart({
  target: el,
  data: rows, // e.g. 100k points
  x: 't',
  y: 'v',
  renderer: 'auto', // canvas above 2000 marks, svg below
  maxPoints: 50_000, // ring buffer for streaming
});
chart.appendData(newRows); // keyed partial update, domain expands
```

Budgets are gated in CI: `scripts/check-size.mjs` enforces per-entry gzip budgets inside `pnpm run release:check`, and `tests/e2e/perf.spec.ts` asserts render/hit-test budgets at 10k/100k points (5-trial median, Chromium) against the built dist.

## Security

This repo is monitored with [Snyk](https://snyk.io/?utm_source=open-source&utm_medium=pg-ptr&utm_campaign=ref-2501-osp&utm_content=pg-cta).

- Nothing is bundled beyond the `vue` peer.
- Hardened `.npmrc`: `ignore-scripts`, `minimum-release-age`, `save-exact`, `strict-peer-dependencies`, `trust-policy=no-downgrade`, `block-exotic-subdeps`, and an explicit `registry`.
- [MIT](./LICENSE). No vendored third-party runtime code.

## Exports

| Export                        | Contents                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `@vanduo-oss/vd3-charts`      | Vue wrappers, core factories, scales, helpers, registry, `useChart`, `VD_CHARTS_VERSION` |
| `@vanduo-oss/vd3-charts/core` | Framework-agnostic core only — zero imports (no `vue`, Node-safe)                        |
| `@vanduo-oss/vd3-charts/vue`  | Vue wrappers (`VdChart` family) + `useChart`                                             |
| `@vanduo-oss/vd3-charts/css`  | Stylesheet (`dist/vd3-charts.css`)                                                       |

## Development

Node 26 LTS (`nvm use` from `.nvmrc`) and pnpm >= 10. `engines.node` `>=20.19.0` is the consumer floor. `pnpm release:check` is the pre-publish gate. `pnpm test:types` and `pnpm test:e2e` need `pnpm build` first. See [CONTRIBUTING.md](./CONTRIBUTING.md).

## Documentation

- [vd3.vanduo.dev](https://vd3.vanduo.dev/)
- [SKILL.md](./SKILL.md)
- [CHANGELOG.md](./CHANGELOG.md)
- [CONTRIBUTING.md](./CONTRIBUTING.md)

## License

[MIT](./LICENSE) © Vanduo
