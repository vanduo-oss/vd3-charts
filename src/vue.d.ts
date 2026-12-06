import type { DefineComponent, Ref } from 'vue';
import type {
  AnimationOptions,
  Annotation,
  AreaChartOptions,
  BarChartOptions,
  CartesianChartOptions,
  ChartInstance,
  ChartMargin,
  ChartRenderer,
  ChartTypeDefinition,
  ClickEvent,
  ColorOption,
  CurveType,
  DataLabelsOption,
  DecimationOptions,
  Direction,
  LegendOptions,
  LineChartOptions,
  PaletteOption,
  PieChartOptions,
  RendererName,
  RightAxisOptions,
  ScatterChartOptions,
  Series,
  StackOption,
  TimeTicksMode,
  TooltipOption,
  YScaleType,
  ZoomOptions,
} from './core';

export type {
  TooltipContext,
  TooltipOption,
  Series,
  ColorOption,
  LegendOptions,
  DataLabelsOption,
  Annotation,
  ChartMargin,
  ClickEvent,
  RightAxisOptions,
  ZoomOptions,
  AnimationOptions,
  YScaleType,
  CurveType,
  TimeTicksMode,
  Direction,
  PaletteOption,
  StackOption,
} from './core';

/** Methods exposed by every chart component through a template ref. */
export interface VdChartExposed {
  /** Re-read CSS theme tokens and redraw; preserves logical mark focus. */
  refresh(): void;
}

/**
 * Chart kind. The six built-ins plus every plugin type registered from
 * `src/types/*` (gauge, heatmap, boxplot, candlestick, histogram, waterfall,
 * funnel, radar, bubble, combo). Custom `registerChartType` kinds are typed as
 * `string`; unknown values fall back to `'bar'` at runtime.
 */
export type VdChartType =
  | 'bar'
  | 'line'
  | 'area'
  | 'scatter'
  | 'donut'
  | 'pie'
  | 'gauge'
  | 'heatmap'
  | 'boxplot'
  | 'candlestick'
  | 'histogram'
  | 'waterfall'
  | 'funnel'
  | 'radar'
  | 'bubble'
  | 'combo';

export type VdChartAccessor = string | ((row: Record<string, unknown>) => unknown);

export interface VdChartProps {
  /** Chart kind. Default `'bar'`. */
  type?: VdChartType;
  /** Row data; plain objects. */
  data?: Array<Record<string, unknown>>;
  /** Cartesian x accessor (key or function). */
  x?: VdChartAccessor;
  /** Cartesian y accessor (key or function). */
  y?: VdChartAccessor;
  /** Pie/donut label accessor. */
  label?: VdChartAccessor;
  /** Pie/donut value accessor. */
  value?: VdChartAccessor;
  /**
   * A CSS color, a category-field name (distinct values → palette), or a
   * per-datum function `(row) => color`.
   */
  color?: ColorOption;
  /** Rendered into SVG accessibility metadata. */
  title?: string;
  description?: string;
  ariaLabel?: string;
  width?: number;
  /** Container min-height in px. Default `300`. */
  height?: number;
  /** Custom plot margins `{ top, right, bottom, left }`. */
  margin?: ChartMargin;
  /** Donut/pie inner radius ratio. */
  innerRadiusRatio?: number;
  theme?: Record<string, unknown>;
  /** String, `false`, or a function receiving a typed `TooltipContext`. */
  tooltip?: TooltipOption;
  responsive?: boolean;
  /** Multiple series (bar → grouped, line/area → one path each). */
  series?: Series[];
  /** Show a legend; multi-series charts show one by default. */
  legend?: boolean | LegendOptions;
  /** Draw value labels on each mark. */
  dataLabels?: boolean | DataLabelsOption;
  /** Reference lines drawn across the plot. */
  annotations?: Annotation[];
  /** Horizontal scale type. */
  xScale?: 'linear' | 'time' | 'point' | 'band';
  /** Pin axis bounds (otherwise auto-scaled to the data). */
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  /** Target number of y ticks (default 5). */
  yTickCount?: number;
  /** Force 0 into the y domain. */
  yIncludeZero?: boolean;
  /** Tick formatters. */
  xFormat?: (value: unknown) => string;
  yFormat?: (value: number) => string;
  /** Axis titles. */
  xAxis?: { label?: string };
  yAxis?: { label?: string };
  /** Bar band padding (0 to 0.8). */
  barPadding?: number;
  /** Line/area stroke color override. */
  stroke?: string;
  /** Line/area stroke width override. */
  strokeWidth?: number;
  /** Render points on line/area charts (`false` hides points). */
  points?: boolean;
  /** Point radius in px. */
  pointRadius?: number;
  /** Scatter point fill override. */
  pointFill?: string;
  /** Scatter point opacity override. */
  pointOpacity?: number;
  /** Area fill (`true`, `false`, or CSS color). */
  fill?: boolean | string;
  /** Area fill opacity. */
  fillOpacity?: number;
  /** Donut center label: `false` to hide, or a custom string. `true` shows the computed total. */
  centerLabel?: boolean | string;
  /** Donut center subtitle label. */
  centerSubLabel?: string;
  /** Accessible data table: `true` (sr-only, default) / `false` / `'visible'`. */
  dataTable?: boolean | 'visible';
  /** Override the SVG `aria-roledescription` (defaults to `${kind} chart`). */
  ariaRoleDescription?: string;
  /** Override the inner SVG graphics role without consuming the root `role` attribute. */
  svgRole?: string;
  // --- v2 capabilities (all default to 1.x behavior) ---
  /** Vertical scale type (default `'linear'`). */
  yScale?: YScaleType;
  /** Scale type for the secondary right axis. */
  yScaleRight?: YScaleType;
  /** Secondary right y axis config; series bind with `series[].axis = 'right'`. */
  yAxisRight?: RightAxisOptions;
  /** Implicit single series' axis side. */
  axis?: 'left' | 'right';
  /** Target number of x ticks; on time axes selects calendar intervals. */
  xTickCount?: number;
  /** Time tick mode: `'calendar'` or `'linear'` (1.x epoch ticks). */
  timeTicks?: TimeTicksMode;
  /** Line/area curve smoothing (default `'linear'`). */
  curve?: CurveType;
  /** Bridge null y gaps (default `true` = 1.x). */
  connectNulls?: boolean;
  /** Stack bar/area series: `true`, `'percent'`, or a group key. */
  stack?: StackOption;
  /** Zoom interaction (brush/wheel/keyboard) + `instance.resetZoom()`. */
  zoom?: ZoomOptions;
  /** Crosshair + shared nearest-x tooltip. */
  crosshair?: boolean;
  /** WAAPI mark animation; `false` (default) renders instantly. */
  animation?: boolean | AnimationOptions;
  /** BCP-47 locale for all Intl output. */
  locale?: string;
  /** Layout direction. */
  direction?: Direction;
  /** Categorical palette: `'default'`, `'colorblind'`, or per-index colors. */
  palette?: PaletteOption;
  /** Legend click-toggle (alias for `legend: { toggle: true }`). */
  legendToggle?: boolean;
  /** Bubble radius accessor. */
  r?: VdChartAccessor;
  /** Histogram bins: count or thresholds. */
  bins?: number | number[];
  /** Gauge thresholds. */
  thresholds?: Array<{ value: number; color?: string }>;
  /** Candlestick OHLC accessors. */
  open?: VdChartAccessor;
  high?: VdChartAccessor;
  low?: VdChartAccessor;
  close?: VdChartAccessor;
  /** Boxplot raw values accessor. */
  values?: VdChartAccessor;
  /** Heatmap sequential color scale `[low, high]`. */
  colorScale?: [string, string];
  /** Gauge min/max overrides. */
  min?: number;
  max?: number;
  // --- v2 performance (all default to 1.x behavior) ---
  /** Marks-layer renderer: `'svg'` (default) | `'canvas'` | `'auto'`. */
  renderer?: RendererName | (string & {});
  /** LTTB decimation for line/area/scatter above the threshold; `false` disables. */
  decimation?: false | DecimationOptions;
  /** `renderer: 'auto'` switches to canvas above this mark count (default 2000). */
  autoThreshold?: number;
  /** Streaming ring-buffer cap for `data` (appendData/prependData). */
  maxPoints?: number;
  /** Cap on rendered data-table rows (default 1000; full data stays in toCSV()). */
  dataTableMaxRows?: number;
}

/**
 * Mark-click events. The wrapper forwards the core's click callbacks as
 * kebab-case Vue emits; each carries the core `ClickEvent` (`{ event, datum,
 * index }`). The core fires only the event relevant to the rendered chart
 * type — `bar-click` for bars, `point-click` for line/area/scatter points,
 * `slice-click` for pie/donut slices.
 */
export interface VdChartEmits {
  (event: 'point-click', payload: ClickEvent): void;
  (event: 'bar-click', payload: ClickEvent): void;
  (event: 'slice-click', payload: ClickEvent): void;
}

/* eslint-disable @typescript-eslint/no-empty-object-type -- DefineComponent filler params */
export declare const VdChart: DefineComponent<
  VdChartProps,
  VdChartExposed,
  {},
  {},
  {},
  {},
  {},
  VdChartEmits
>;
export declare const VdBarChart: DefineComponent<
  VdChartProps,
  VdChartExposed,
  {},
  {},
  {},
  {},
  {},
  VdChartEmits
>;
export declare const VdLineChart: DefineComponent<
  VdChartProps,
  VdChartExposed,
  {},
  {},
  {},
  {},
  {},
  VdChartEmits
>;
export declare const VdAreaChart: DefineComponent<
  VdChartProps,
  VdChartExposed,
  {},
  {},
  {},
  {},
  {},
  VdChartEmits
>;
export declare const VdScatterChart: DefineComponent<
  VdChartProps,
  VdChartExposed,
  {},
  {},
  {},
  {},
  {},
  VdChartEmits
>;
export declare const VdDonutChart: DefineComponent<
  VdChartProps,
  VdChartExposed,
  {},
  {},
  {},
  {},
  {},
  VdChartEmits
>;
export declare const VdPieChart: DefineComponent<
  VdChartProps,
  VdChartExposed,
  {},
  {},
  {},
  {},
  {},
  VdChartEmits
>;
/* eslint-enable @typescript-eslint/no-empty-object-type */

/** `target` is supplied by the composable's `el`; everything else is a core option. */
type WithoutTarget<T> = T extends unknown ? Omit<T, 'target'> : never;

/** Options accepted by `useChart` — any chart's options plus `type` and `renderer`. */
export type UseChartOptions<T = Record<string, unknown>> = (
  | WithoutTarget<CartesianChartOptions<T>>
  | WithoutTarget<BarChartOptions<T>>
  | WithoutTarget<LineChartOptions<T>>
  | WithoutTarget<AreaChartOptions<T>>
  | WithoutTarget<ScatterChartOptions<T>>
  | WithoutTarget<PieChartOptions<T>>
) & {
  /** Chart type: built-in or registered via `registerChartType`; unknown types fall back to bar. */
  type?: string;
  /** Marks-layer renderer name (default `'svg'`; `'canvas'` / `'auto'` need the root or vue entry). */
  renderer?: RendererName | (string & {});
};

/** Handle returned by `useChart`. */
export interface UseChartHandle {
  /** Bind to a `<div ref="el">`; the chart renders into it on mount. */
  el: Ref<HTMLElement | null>;
  /** The live core instance (null before mount / after destroy). */
  instance(): ChartInstance | null;
  /** Merge new options into the instance and re-render. */
  update(options?: Record<string, unknown>): void;
  /** Re-render in place. */
  refresh(): void;
  /** Destroy the instance (also runs automatically on unmount). */
  destroy(): void;
}

/**
 * Composable wrapper over the core factories. Bind `el` to a div; the chart
 * is created on mount (`createChart(options.type, …)`) and destroyed on
 * unmount.
 */
export function useChart<T = Record<string, unknown>>(options: UseChartOptions<T>): UseChartHandle;

// Re-exported for convenience from the vue entry.
export type { ChartInstance, ChartRenderer, ChartTypeDefinition };
