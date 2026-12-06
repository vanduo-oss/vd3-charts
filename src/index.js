// Entry for `@vanduo-oss/vd3-charts`.
//
// The Vue wrapper family is the primary surface; the framework-agnostic core
// (factories, scales, helpers) is re-exported alongside. Named exports only.

import { registerRenderer } from './core.js';
import { canvasRenderer } from './renderers/canvas.js';

// Register the canvas marks-layer renderer (`renderer: 'canvas'` / `'auto'`).
// Explicit call (not a bare side-effect import) so bundlers honoring
// `sideEffects: ["**/*.css"]` keep the registration; canvas.js also
// self-registers on import. `src/core.js` deliberately does NOT import it, so
// the minimal `./core` entry stays svg-only.
registerRenderer(canvasRenderer);

export { canvasRenderer };
export {
  VdChart,
  VdBarChart,
  VdLineChart,
  VdAreaChart,
  VdScatterChart,
  VdDonutChart,
  VdPieChart,
  useChart,
} from './vue.js';

export {
  BarChart,
  LineChart,
  AreaChart,
  ScatterChart,
  DonutChart,
  PieChart,
  createChart,
  registerChartType,
  unregisterChartType,
  getChartType,
  listChartTypes,
  registerRenderer,
  unregisterRenderer,
  getRenderer,
  listRenderers,
  svgRenderer,
  scaleLinear,
  scaleTime,
  scaleBand,
  scalePoint,
  scaleOrdinal,
  scaleLog,
  scaleSqrt,
  scaleSymlog,
  resolveContinuousScale,
  timeIntervalTicks,
  createAccessor,
  setNumberFormatter,
  getNumberFormatter,
  formatTimeTick,
  ticks,
  niceDomain,
  linePath,
  areaPath,
  arcPath,
  stackedAreaPath,
  resolveTheme,
  VD_CHARTS_VERSION,
  DEFAULT_AUTO_THRESHOLD,
  DEFAULT_DECIMATION_THRESHOLD,
  decimatePoints,
  lttb,
  lttbIndices,
  resolveDecimationThreshold,
} from './core.js';
