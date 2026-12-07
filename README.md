<p align="center">
  <img src="https://raw.githubusercontent.com/vanduo-oss/vd3/main/assets/vd3-ui-lockup-dark.svg" alt="VD3 UI" width="360">
</p>

# @vanduo-oss/vd3-charts

<a href="https://snyk.io/?utm_source=open-source&utm_medium=pg-ptr&utm_campaign=ref-2501-osp&utm_content=pg-cta"><img src="https://raw.githubusercontent.com/vanduo-oss/vd3-charts/main/assets/scanned-by-snyk.png" alt="Scanned by Snyk" width="206" height="141"></a>

[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Vanduo Charts for Vue 3: SVG & Canvas charts, plus a framework-agnostic core. Sole peer: `vue >=3.3.0`. Zero runtime dependencies.

**Status: 2.0.0.** `VD_CHARTS_VERSION` matches the package version. Long guides live at [vd3.vanduo.dev](https://vd3.vanduo.dev/). Agents use [SKILL.md](./SKILL.md). Release notes are in [CHANGELOG.md](./CHANGELOG.md).

## Install

```sh
pnpm add @vanduo-oss/vd3-charts
```

## Usage

Named exports only. Vue wrappers are the primary surface; `@vanduo-oss/vd3-charts/core` has zero imports (no `vue`, Node-safe), and `@vanduo-oss/vd3-charts/vue` exposes the `VdChart` family plus `useChart`.

```vue
<script setup lang="ts">
import { VdBarChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

const rows = [{ month: 'Jan', sales: 120 }, { month: 'Feb', sales: 180 }];
</script>

<template>
  <VdBarChart :data="rows" x="month" y="sales" title="Monthly sales" />
</template>
```

Vanilla / framework-agnostic consumers can import `BarChart` or `scaleLinear` from `@vanduo-oss/vd3-charts/core`. Charts read Vanduo `--vd-*` CSS custom properties with built-in light/dark fallbacks (`@vanduo-oss/vd3` is not required; when already installed, import `@vanduo-oss/vd3/css` or `@vanduo-oss/vd3/css/core` once).

## Charts & Capabilities

All 2.0 additions are opt-in; omitting them preserves 1.x defaults and unknown `type` fallback to `BarChart`.

- **16 chart types**: `bar`, `line`, `area`, `scatter`, `donut`, `pie`, plus registered plugin types `gauge`, `heatmap`, `boxplot`, `candlestick`, `histogram`, `waterfall`, `funnel`, `radar`, `bubble`, and `combo`.
- **Extension points**: `registerChartType` / `createChart`, `registerRenderer` / `setRenderer`, lifecycle hooks (`beforeRender`, `afterRender`, `beforeUpdate`, `destroy`), and `useChart(options)`.
- **Scales, layout & interaction**: `linear` / `log` / `sqrt` / `symlog` scales, calendar-aware time ticks, secondary right y-axis, `step` / `monotone` curves, `stack` (`true | 'percent' | groupKey`), brush/wheel/keyboard `zoom` + `resetZoom()`, `crosshair`, legend toggle & `+N more` paging, WAAPI `animation` (respects `prefers-reduced-motion`), `locale` / `direction: 'rtl'` / `palette`, and `toSVG()` / `toCSV()` / `toPNG()` export.

An explicit `palette` prop (`'colorblind'` or a custom array of any length) takes precedence over the `--vd-chart-N` CSS slots; without it, `--vd-*` tokens theme charts as usual.

Option schemas, props, and runnable examples live in [SKILL.md](./SKILL.md) and [recipes/](./recipes/).

## Performance

Events delegate to the marks group and updates reuse keyed `data-vd-mark-key` nodes in place. Large datasets add LTTB `decimation` (threshold `2000`, tooltips/clicks still resolve to the nearest original point), a DPR-aware Canvas marks layer (`renderer: 'svg' | 'canvas' | 'auto'` with SVG focus ring, spatial-index `hitTest`, and DOM a11y table preserved), streaming `appendData` / `prependData` with `maxPoints` ring buffering, and `dataTableMaxRows` (`1000` default). Per-entry gzip and 10k/100k Chromium render budgets are enforced in CI; see [SKILL.md](./SKILL.md) and [recipes/](./recipes/).

## Security

This repo is monitored with [Snyk](https://snyk.io/?utm_source=open-source&utm_medium=pg-ptr&utm_campaign=ref-2501-osp&utm_content=pg-cta).

- Zero runtime dependencies beyond the `vue >=3.3.0` peer.
- Hardened `.npmrc`: `ignore-scripts`, `minimum-release-age`, `save-exact`, `strict-peer-dependencies`, `trust-policy=no-downgrade`, `block-exotic-subdeps`, and an explicit `registry`.
- [MIT](./LICENSE) — 100% first-party code and assets (no vendored third-party runtime code).

## Exports

| Export | Contents |
| --- | --- |
| `@vanduo-oss/vd3-charts` | Vue wrappers, core factories, scales, helpers, registry, `useChart`, `VD_CHARTS_VERSION` |
| `@vanduo-oss/vd3-charts/core` | Framework-agnostic core only — zero imports (no `vue`, Node-safe) |
| `@vanduo-oss/vd3-charts/vue` | Vue wrappers (`VdChart` family) + `useChart` |
| `@vanduo-oss/vd3-charts/css` | Stylesheet (`dist/vd3-charts.css`) |

## Development

Node 26 LTS (`nvm use` from `.nvmrc`) and pnpm 10.28.2 (`engines.node >=20.19.0` is the consumer floor). Run `pnpm release:check` as the pre-publish gate (`pnpm test:types` and `pnpm test:e2e` require `pnpm build` first). Specs live in [openspec/](./openspec/) and workflow notes in [CONTRIBUTING.md](./CONTRIBUTING.md).

## Documentation

- [vd3.vanduo.dev](https://vd3.vanduo.dev/)
- [SKILL.md](./SKILL.md) — agent reference
- [recipes/](./recipes/) — runnable `.vue` examples
- [openspec/](./openspec/) — specifications
- [CHANGELOG.md](./CHANGELOG.md)
- [CONTRIBUTING.md](./CONTRIBUTING.md)

## License

[MIT](./LICENSE) © Vanduo
