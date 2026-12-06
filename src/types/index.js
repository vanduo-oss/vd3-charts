// Plugin chart types for 2.x capabilities. Each module self-registers via
// `registerChartType` from the v2-foundation registry, so importing this index
// makes every type resolvable through `createChart(type, …)` and
// `<VdChart :type="…">` (registry → built-ins → bar fallback).
//
// All modules are DOM-free at import (render functions touch the DOM only when
// called), so the core entry stays Node-safe.

import './gauge.js';
import './heatmap.js';
import './boxplot.js';
import './candlestick.js';
import './histogram.js';
import './waterfall.js';
import './funnel.js';
import './radar.js';
import './bubble.js';
import './combo.js';
