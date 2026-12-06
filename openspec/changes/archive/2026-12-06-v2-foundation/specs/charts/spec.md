# Delta for charts (v2 foundation)

## ADDED Requirements

### Requirement: core and vue subpath exports

The package SHALL expose `./core` (framework-agnostic core only, zero imports)
and `./vue` (Vue wrappers) subpaths alongside the unchanged root `"."` export.
The `./core` build output MUST NOT import `vue`; `assertIsolation()` SHALL fail
the build otherwise.

#### Scenario: vanilla consumer imports the core without vue

- **GIVEN** a Node process without a DOM and without `vue` installed
- **WHEN** `@vanduo-oss/vd3-charts/core` is imported
- **THEN** the import succeeds and `BarChart`, `scaleLinear`, and
  `VD_CHARTS_VERSION` are available

#### Scenario: pack smoke verifies subpaths

- **GIVEN** the packed tarball
- **WHEN** `pack-smoke.mjs` runs
- **THEN** `require.resolve('@vanduo-oss/vd3-charts/core')` and
  `.../vue` succeed and the ESM/CJS consumers import both

### Requirement: chart type plugin registry

The core SHALL provide `registerChartType(kind, definition)`,
`unregisterChartType(kind)`, `getChartType(kind)`, and `listChartTypes()`.
Factories SHALL resolve `type` through the registry first, then the six
built-ins, then fall back to `BarChart` for unknown types (1.x behavior).

#### Scenario: a registered custom type renders through VdChart

- **GIVEN** `registerChartType('gauge', { render })` has been called
- **WHEN** `<VdChart type="gauge" :data="..." />` mounts
- **THEN** the custom renderer produces the marks and unknown types still
  fall back to bar

### Requirement: chart instance lifecycle hooks

`ChartInstance` SHALL emit `beforeRender`, `afterRender`, `beforeUpdate`, and
`destroy` to listeners registered via `on`/`off`. A throwing hook SHALL be
isolated and reported via `console.warn` without breaking the render.

#### Scenario: hook observes render

- **GIVEN** `instance.on('afterRender', spy)`
- **WHEN** `instance.update({ data })` runs
- **THEN** `spy` was called exactly once after the DOM was rebuilt

### Requirement: renderer interface with svg default

`ChartInstance` SHALL accept `renderer: 'svg'` (default) and expose
`setRenderer(name)`. The render pipeline SHALL delegate mark drawing to the
active renderer implementing the documented interface. Only `'svg'` is required
in this change.

#### Scenario: default renderer is svg

- **GIVEN** a `BarChart` created without a `renderer` option
- **WHEN** it renders
- **THEN** marks are SVG elements inside `.vd-chart-marks` (unchanged from 1.x)

### Requirement: useChart composable

The Vue entry SHALL export `useChart(options)` returning
`{ el, instance, update, refresh, destroy }`, mounting on `onMounted` and
destroying on `onBeforeUnmount`.

#### Scenario: composable lifecycle

- **GIVEN** a component calling `useChart({ type: 'bar', data })` with the
  returned `el` bound to a div
- **WHEN** the component mounts and later unmounts
- **THEN** a chart renders into `el` and `destroy()` runs on unmount with no
  leaked observers
