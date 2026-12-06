// Plugin chart types for 2.x capabilities. Each module exports its chart-type
// definition; `registerPluginChartTypes()` registers every definition via
// `registerChartType` from the v2-foundation registry. The core entry calls it
// at module load, so importing the package (any entry) makes every type
// resolvable through `createChart(type, …)` and `<VdChart :type="…">`
// (registry → built-ins → bar fallback).
//
// Registration is an explicit function call rather than a bare side-effect
// import so bundlers that honor the package `sideEffects: ["**/*.css"]` map
// (which lets them drop import-for-side-effects-only modules) keep it.
//
// All modules are DOM-free at import (render functions touch the DOM only when
// called), so the core entry stays Node-safe.

import { registerChartType } from '../registry.js';
import { gaugeChartType } from './gauge.js';
import { heatmapChartType } from './heatmap.js';
import { boxplotChartType } from './boxplot.js';
import { candlestickChartType } from './candlestick.js';
import { histogramChartType } from './histogram.js';
import { waterfallChartType } from './waterfall.js';
import { funnelChartType } from './funnel.js';
import { radarChartType } from './radar.js';
import { bubbleChartType } from './bubble.js';
import { comboChartType } from './combo.js';

const PLUGIN_CHART_TYPES = [
  ['gauge', gaugeChartType],
  ['heatmap', heatmapChartType],
  ['boxplot', boxplotChartType],
  ['candlestick', candlestickChartType],
  ['histogram', histogramChartType],
  ['waterfall', waterfallChartType],
  ['funnel', funnelChartType],
  ['radar', radarChartType],
  ['bubble', bubbleChartType],
  ['combo', comboChartType],
];

/** Register every plugin chart type. Idempotent (re-registration overwrites). */
export function registerPluginChartTypes() {
  for (const [kind, definition] of PLUGIN_CHART_TYPES) {
    registerChartType(kind, definition);
  }
}
