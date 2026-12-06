/**
 * Vue 3 wrappers for the vd3-charts component — the primary surface of
 * the `@vanduo-oss/vd3-charts` entry.
 *
 *   import { VdChart } from '@vanduo-oss/vd3-charts';
 *   <VdChart type="bar" :data="rows" x="month" y="sales" title="Sales" :height="300" />
 *
 * The sibling `./core.js` stays framework-agnostic. SSR-safe: the chart is
 * created on mount (client) into a plain container the server can pre-render.
 */
import { defineComponent, h, ref, onMounted, onBeforeUnmount, watch } from 'vue';
import {
  BarChart,
  LineChart,
  AreaChart,
  ScatterChart,
  DonutChart,
  PieChart,
  createChart,
  getChartType,
  registerRenderer,
} from './core.js';
import { canvasRenderer } from './renderers/canvas.js';

// Register the canvas marks-layer renderer so the Vue entries also accept
// `renderer: 'canvas'` / `'auto'` (explicit call — survives sideEffects-aware
// bundlers; canvas.js also self-registers on import).
registerRenderer(canvasRenderer);

const FACTORIES = {
  bar: BarChart,
  line: LineChart,
  area: AreaChart,
  scatter: ScatterChart,
  donut: DonutChart,
  pie: PieChart,
};

/**
 * Resolve a `type` prop to a chart factory: the plugin registry first (custom
 * types and plugin overrides of built-ins), then the six built-ins, then the
 * 1.x `BarChart` fallback for unknown types.
 */
function resolveFactory(type) {
  const kind = typeof type === 'string' && type.trim() !== '' ? type.trim() : 'bar';
  if (getChartType(kind)) {
    return (options) => createChart(kind, options);
  }
  return FACTORIES[kind] || BarChart;
}

const CHART_PROPS = {
  type: { type: String, default: 'bar' },
  data: { type: Array, default: () => [] },
  x: { type: [String, Function], default: undefined },
  y: { type: [String, Function], default: undefined },
  label: { type: [String, Function], default: undefined },
  value: { type: [String, Function], default: undefined },
  // CSS color, category-field name, or per-datum function `(row) => color`.
  color: { type: [String, Function], default: undefined },
  title: { type: String, default: undefined },
  description: { type: String, default: undefined },
  ariaLabel: { type: String, default: undefined },
  width: { type: Number, default: undefined },
  height: { type: Number, default: 300 },
  margin: { type: [Number, Object], default: undefined },
  innerRadiusRatio: { type: Number, default: undefined },
  theme: { type: Object, default: undefined },
  tooltip: { type: [Function, String, Boolean], default: undefined },
  responsive: { type: Boolean, default: true },
  // Multi-series (bar → grouped, line/area → one path each).
  series: { type: Array, default: undefined },
  // `true` / `false` / `{ position }`.
  legend: { type: [Boolean, Object], default: undefined },
  // Value labels on marks: `true` / `false` / `{ format, color }`.
  dataLabels: { type: [Boolean, Object], default: undefined },
  // Reference lines: `[{ y?, x?, label?, color?, dash? }]`.
  annotations: { type: Array, default: undefined },
  // Axis range + ticks.
  xScale: { type: String, default: undefined },
  xMin: { type: Number, default: undefined },
  xMax: { type: Number, default: undefined },
  yMin: { type: Number, default: undefined },
  yMax: { type: Number, default: undefined },
  yTickCount: { type: Number, default: undefined },
  yIncludeZero: { type: Boolean, default: undefined },
  xFormat: { type: Function, default: undefined },
  yFormat: { type: Function, default: undefined },
  xAxis: { type: Object, default: undefined },
  yAxis: { type: Object, default: undefined },
  // Mark geometry & styling.
  barPadding: { type: Number, default: undefined },
  stroke: { type: String, default: undefined },
  strokeWidth: { type: Number, default: undefined },
  points: { type: Boolean, default: undefined },
  pointRadius: { type: Number, default: undefined },
  pointFill: { type: String, default: undefined },
  pointOpacity: { type: Number, default: undefined },
  fill: { type: [Boolean, String], default: undefined },
  fillOpacity: { type: Number, default: undefined },
  centerLabel: { type: [Boolean, String], default: undefined },
  centerSubLabel: { type: String, default: undefined },
  // Accessible data table: `true` (sr-only, default) / `false` / `'visible'`.
  dataTable: { type: [Boolean, String], default: undefined },
  // Override the SVG `aria-roledescription` (defaults to `${kind} chart`).
  ariaRoleDescription: { type: String, default: undefined },
  // Avoid colliding with the standard root `role` fallthrough attribute.
  svgRole: { type: String, default: undefined },
  // --- v2 capabilities (all default to 1.x behavior) ---
  // Vertical scale type for cartesian charts.
  yScale: { type: String, default: undefined },
  // Secondary right y axis config; series bind with `series[].axis = 'right'`.
  yScaleRight: { type: String, default: undefined },
  yAxisRight: { type: Object, default: undefined },
  // Implicit single series' axis side (`'right'` requires `yAxisRight`).
  axis: { type: String, default: undefined },
  // Target number of x ticks; on time axes selects calendar intervals.
  xTickCount: { type: Number, default: undefined },
  // 'calendar' | 'linear' time tick mode (escape hatch: 'linear' = 1.x epochs).
  timeTicks: { type: String, default: undefined },
  // Line/area smoothing: 'linear' (default) | 'step' | 'monotone'.
  curve: { type: String, default: undefined },
  // Bridge null y gaps (default true = 1.x); false splits the path.
  connectNulls: { type: Boolean, default: undefined },
  // Stack bar/area series: true | 'percent' | group key (string|function).
  stack: { type: [Boolean, String, Function], default: undefined },
  // Zoom: { x?, y?, brush?, wheel? } + instance.resetZoom().
  zoom: { type: Object, default: undefined },
  // Crosshair + shared nearest-x tooltip on line/area/scatter.
  crosshair: { type: Boolean, default: undefined },
  // WAAPI mark animation: false (default) | { duration?, easing?, delay?, stagger? }.
  animation: { type: [Boolean, Object], default: undefined },
  // BCP-47 locale for all Intl output (ticks, labels, tooltip, aria, table).
  locale: { type: String, default: undefined },
  // Layout direction: 'ltr' (default) | 'rtl'.
  direction: { type: String, default: undefined },
  // Categorical palette: 'default' | 'colorblind' | string[].
  palette: { type: [String, Array], default: undefined },
  // Legend overflow toggle: legend: { toggle: true } or legendToggle: true.
  legendToggle: { type: Boolean, default: undefined },
  // Bubble radius accessor.
  r: { type: [String, Function], default: undefined },
  // Histogram bins: number | number[].
  bins: { type: [Number, Array], default: undefined },
  // Gauge thresholds: [{ value, color }].
  thresholds: { type: Array, default: undefined },
  // Candlestick OHLC accessors.
  open: { type: [String, Function], default: undefined },
  high: { type: [String, Function], default: undefined },
  low: { type: [String, Function], default: undefined },
  close: { type: [String, Function], default: undefined },
  // Boxplot raw values accessor.
  values: { type: [String, Function], default: undefined },
  // Heatmap sequential color scale [low, high].
  colorScale: { type: Array, default: undefined },
  // Gauge min/max overrides (value uses the existing `value` accessor prop).
  min: { type: Number, default: undefined },
  max: { type: Number, default: undefined },
  // --- v2 performance (all default to 1.x behavior) ---
  // Marks-layer renderer: 'svg' (default) | 'canvas' | 'auto'.
  renderer: { type: String, default: undefined },
  // LTTB decimation for line/area/scatter above the threshold: false | { threshold? }.
  decimation: { type: [Boolean, Object], default: undefined },
  // `renderer: 'auto'` switches to canvas above this mark count (default 2000).
  autoThreshold: { type: Number, default: undefined },
  // Streaming ring buffer cap for `data` (appendData/prependData drop from the opposite end).
  maxPoints: { type: Number, default: undefined },
  // Cap on rendered data-table rows (default 1000; full data stays in toCSV()).
  dataTableMaxRows: { type: Number, default: undefined },
};

function optionsFrom(target, props, emit) {
  return {
    target,
    type: props.type,
    data: props.data,
    x: props.x,
    y: props.y,
    label: props.label,
    value: props.value,
    color: props.color,
    title: props.title,
    description: props.description,
    ariaLabel: props.ariaLabel,
    width: props.width,
    height: props.height,
    margin: props.margin,
    innerRadiusRatio: props.innerRadiusRatio,
    theme: props.theme,
    tooltip: props.tooltip,
    responsive: props.responsive,
    series: props.series,
    legend: props.legend,
    dataLabels: props.dataLabels,
    annotations: props.annotations,
    xScale: props.xScale,
    xMin: props.xMin,
    xMax: props.xMax,
    yMin: props.yMin,
    yMax: props.yMax,
    yTickCount: props.yTickCount,
    yIncludeZero: props.yIncludeZero,
    xFormat: props.xFormat,
    yFormat: props.yFormat,
    xAxis: props.xAxis,
    yAxis: props.yAxis,
    barPadding: props.barPadding,
    stroke: props.stroke,
    strokeWidth: props.strokeWidth,
    points: props.points,
    pointRadius: props.pointRadius,
    pointFill: props.pointFill,
    pointOpacity: props.pointOpacity,
    fill: props.fill,
    fillOpacity: props.fillOpacity,
    centerLabel: props.centerLabel,
    centerSubLabel: props.centerSubLabel,
    dataTable: props.dataTable,
    ariaRoleDescription: props.ariaRoleDescription,
    role: props.svgRole,
    yScale: props.yScale,
    yScaleRight: props.yScaleRight,
    yAxisRight: props.yAxisRight,
    axis: props.axis,
    xTickCount: props.xTickCount,
    timeTicks: props.timeTicks,
    curve: props.curve,
    connectNulls: props.connectNulls,
    stack: props.stack,
    zoom: props.zoom,
    crosshair: props.crosshair,
    animation: props.animation,
    locale: props.locale,
    direction: props.direction,
    palette: props.palette,
    legendToggle: props.legendToggle,
    r: props.r,
    bins: props.bins,
    thresholds: props.thresholds,
    open: props.open,
    high: props.high,
    low: props.low,
    close: props.close,
    values: props.values,
    colorScale: props.colorScale,
    min: props.min,
    max: props.max,
    renderer: props.renderer,
    decimation: props.decimation,
    autoThreshold: props.autoThreshold,
    maxPoints: props.maxPoints,
    dataTableMaxRows: props.dataTableMaxRows,
    // Forward the core's mark-click callbacks as the Vue emit family. Passing
    // all three unconditionally is safe: the core only fires the callback
    // relevant to the rendered chart type (bars → onBarClick, points →
    // onPointClick, slices → onSliceClick).
    onBarClick: (e) => emit('bar-click', e),
    onPointClick: (e) => emit('point-click', e),
    onSliceClick: (e) => emit('slice-click', e),
  };
}

export const VdChart = defineComponent({
  name: 'VdChart',
  props: CHART_PROPS,
  // Mark clicks the core reports through its callbacks are re-emitted here as
  // idiomatic kebab-case Vue events carrying the core `ClickEvent` payload.
  emits: ['point-click', 'bar-click', 'slice-click'],
  setup(props, { emit, expose }) {
    const el = ref(null);
    let instance = null;
    let currentType = props.type;
    // Call after ancestor theme/CSS changes that do not alter a chart prop.
    expose({ refresh: () => instance?.render() });

    const create = () => {
      const factory = resolveFactory(props.type);
      currentType = props.type;
      instance = factory(optionsFrom(el.value, props, emit));
    };

    onMounted(() => {
      if (typeof window === 'undefined' || !el.value) return;
      create();
    });

    watch(
      () => [
        props.type,
        props.data,
        props.x,
        props.y,
        props.label,
        props.value,
        props.color,
        props.title,
        props.description,
        props.ariaLabel,
        props.width,
        props.height,
        props.margin,
        props.innerRadiusRatio,
        props.theme,
        props.tooltip,
        props.responsive,
        props.series,
        props.legend,
        props.dataLabels,
        props.annotations,
        props.xScale,
        props.xMin,
        props.xMax,
        props.yMin,
        props.yMax,
        props.yTickCount,
        props.yIncludeZero,
        props.xFormat,
        props.yFormat,
        props.xAxis,
        props.yAxis,
        props.barPadding,
        props.stroke,
        props.strokeWidth,
        props.points,
        props.pointRadius,
        props.pointFill,
        props.pointOpacity,
        props.fill,
        props.fillOpacity,
        props.centerLabel,
        props.centerSubLabel,
        props.dataTable,
        props.ariaRoleDescription,
        props.svgRole,
        props.yScale,
        props.yScaleRight,
        props.yAxisRight,
        props.axis,
        props.xTickCount,
        props.timeTicks,
        props.curve,
        props.connectNulls,
        props.stack,
        props.zoom,
        props.crosshair,
        props.animation,
        props.locale,
        props.direction,
        props.palette,
        props.legendToggle,
        props.r,
        props.bins,
        props.thresholds,
        props.open,
        props.high,
        props.low,
        props.close,
        props.values,
        props.colorScale,
        props.min,
        props.max,
        props.renderer,
        props.decimation,
        props.autoThreshold,
        props.maxPoints,
        props.dataTableMaxRows,
      ],
      () => {
        if (!instance) return;
        // A different chart type needs a different renderer → recreate;
        // otherwise update options in place.
        if (props.type !== currentType) {
          instance.destroy();
          create();
        } else {
          instance.update(optionsFrom(el.value, props, emit));
        }
      },
      { deep: true },
    );

    onBeforeUnmount(() => {
      if (instance) {
        instance.destroy();
        instance = null;
      }
    });

    return () =>
      h('div', {
        ref: el,
        class: 'vd-chart',
        style: props.height ? { minHeight: `${props.height}px` } : undefined,
      });
  },
});

function typed(name, type) {
  return defineComponent({
    name,
    props: CHART_PROPS,
    emits: ['point-click', 'bar-click', 'slice-click'],
    setup(props, { emit, expose }) {
      const chart = ref(null);
      expose({ refresh: () => chart.value?.refresh() });
      return () =>
        h(VdChart, {
          ...props,
          type,
          ref: chart,
          onPointClick: (e) => emit('point-click', e),
          onBarClick: (e) => emit('bar-click', e),
          onSliceClick: (e) => emit('slice-click', e),
        });
    },
  });
}

export const VdBarChart = typed('VdBarChart', 'bar');
export const VdLineChart = typed('VdLineChart', 'line');
export const VdAreaChart = typed('VdAreaChart', 'area');
export const VdScatterChart = typed('VdScatterChart', 'scatter');
export const VdDonutChart = typed('VdDonutChart', 'donut');
export const VdPieChart = typed('VdPieChart', 'pie');

/**
 * Composable wrapper over the core factories: bind the returned `el` to a
 * `<div>` and the chart is created on mount and destroyed on unmount.
 *
 *   const { el, instance, update, refresh, destroy } = useChart({ type: 'bar', data });
 *   // template: <div ref="el"></div>
 *
 * Thin wrapper over the core — no new reactivity model. `type` resolves
 * through the chart-type registry (built-ins + `registerChartType` plugins),
 * falling back to `BarChart` for unknown types, exactly like `<VdChart>`.
 */
export function useChart(options) {
  const el = ref(null);
  let instance = null;

  onMounted(() => {
    if (typeof window === 'undefined' || !el.value) return;
    instance = createChart(options.type, { ...options, target: el.value });
  });

  onBeforeUnmount(() => {
    if (instance) {
      instance.destroy();
      instance = null;
    }
  });

  return {
    el,
    instance: () => instance,
    update: (nextOptions) => instance?.update(nextOptions),
    refresh: () => instance?.render(),
    destroy: () => {
      if (instance) {
        instance.destroy();
        instance = null;
      }
    },
  };
}
