/**
 * Type declarations for the vd3-charts core (the framework-agnostic
 * factory API). The Vue wrappers have their own `vue.d.ts`; both surfaces are
 * re-exported by the package `index.d.ts`.
 */

export type Row = Record<string, unknown>;

/** A field name (supports dotted paths) or an extractor function. */
export type Accessor<T = Row, R = unknown> = string | ((row: T) => R);

/**
 * Color option:
 *  - a CSS color string applied to every mark, OR a field name whose distinct
 *    values map to the theme's ordinal palette;
 *  - a function returning a CSS color per datum (e.g. `(row) => '#40c057'`).
 */
export type ColorOption<T = Row> = string | ((row: T) => string);

export interface ChartTheme {
  fontFamily: string;
  textColor: string;
  mutedTextColor: string;
  gridColor: string;
  axisColor: string;
  backgroundColor: string;
  colors: string[];
}

export interface AxisOptions {
  label?: string;
}

/** Secondary right y axis options (`yAxisRight`). */
export interface RightAxisOptions {
  label?: string;
  format?: (value: number) => string;
  tickCount?: number;
}

/** Zoom interaction options. */
export interface ZoomOptions {
  /** Zoom/narrow the x domain. */
  x?: boolean;
  /** Zoom/narrow the y domain. */
  y?: boolean;
  /** Brush-drag on the plot background selects a region. */
  brush?: boolean;
  /** Wheel-zoom around the cursor. */
  wheel?: boolean;
}

/** WAAPI mark animation options (`animation`). */
export interface AnimationOptions {
  duration?: number;
  easing?: string;
  delay?: number;
  /** Per-mark delay increment. */
  stagger?: number;
}

export type YScaleType = 'linear' | 'log' | 'sqrt' | 'symlog';
export type CurveType = 'linear' | 'step' | 'monotone';
export type TimeTicksMode = 'calendar' | 'linear';
export type Direction = 'ltr' | 'rtl';
export type PaletteOption = 'default' | 'colorblind' | string[];
/** `stack: true | 'percent' | group key (field name or function)`. */
export type StackOption =
  boolean | 'percent' | string | ((series: Series, index: number) => string);

/** Marks-layer renderer: `'svg'` (default, always available), `'canvas'`, or `'auto'`. */
export type RendererName = 'svg' | 'canvas' | 'auto';
/** LTTB decimation options for line/area/scatter above the threshold. */
export interface DecimationOptions {
  /** In-view points above this count are LTTB-downsampled for drawing (default 2000). */
  threshold?: number;
}

export type ChartMargin = number | { top?: number; right?: number; bottom?: number; left?: number };

/** Context object passed to a function `tooltip`. */
export interface TooltipContext<T = Row> {
  datum: T;
  x?: unknown;
  y?: number;
  /** Numeric value of the mark (y for cartesian, slice value for pie/donut). */
  value?: number;
  /** Category label (bar x, pie/donut slice label). */
  label?: unknown;
  index?: number;
  /** Present for multi-series charts. */
  seriesIndex?: number;
  seriesName?: string;
}

export type TooltipOption<T = Row> =
  string | false | ((datum: T, context: TooltipContext<T>) => string | false);

/** One series in a multi-series cartesian chart (bar / line / area / combo). */
export interface Series<T = Row> {
  name: string;
  /** y accessor for this series (falls back to the chart-level `y`). */
  y?: Accessor<T, number>;
  /** Per-series data (falls back to the chart-level `data`). */
  data?: T[];
  /** Explicit color; defaults to the next theme palette slot. */
  color?: string;
  /** Bind this series to the secondary right y axis (`'right'`) — needs `yAxisRight`. */
  axis?: 'left' | 'right';
  /** Combo charts: `'bar'` (default) or `'line'` overlay. */
  type?: 'bar' | 'line';
  /** Hidden series are excluded from render and domain (legend toggle persists this). */
  hidden?: boolean;
}

export interface LegendOptions {
  position?: 'top' | 'right';
  /** Render legend items as toggle buttons (click/Enter hides the series). */
  toggle?: boolean;
}

export interface DataLabelsOption {
  /** Format the value shown (defaults to the chart's number formatting). */
  format?: (value: number) => string;
  color?: string;
}

export interface Annotation {
  /** Horizontal reference line at this y value. */
  y?: number;
  /** Vertical reference line at this x value (numeric or category). */
  x?: number | string;
  label?: string;
  color?: string;
  /** Dashed by default; set `false` for a solid line. */
  dash?: boolean;
}

export interface ClickEvent<T = Row> {
  event: Event;
  datum: T;
  index: number;
}

export interface BaseChartOptions<T = Row> {
  /** Element or CSS selector to render into. */
  target: string | Element;
  /** Chart type resolved through the registry (used by `createChart` / `useChart`). */
  type?: string;
  /**
   * Marks-layer renderer: `'svg'` (default), `'canvas'` (marks on a DPR-aware
   * canvas, chrome stays SVG/DOM), or `'auto'` (canvas when the mark count
   * exceeds `autoThreshold`). Unknown names fall back to `'svg'` with a warning.
   * The `'canvas'` renderer ships in the root and `./vue` entries; the minimal
   * `./core` entry is svg-only.
   */
  renderer?: RendererName | (string & {});
  data?: T[];
  title?: string;
  description?: string;
  ariaLabel?: string;
  width?: number;
  height?: number;
  margin?: ChartMargin;
  theme?: Partial<ChartTheme>;
  tooltip?: TooltipOption<T>;
  /** Re-render on container resize (default true). */
  responsive?: boolean;
  /** Show a legend. Multi-series charts show one by default; pass `false` to hide. */
  legend?: boolean | LegendOptions;
  /** Draw value labels on each mark. */
  dataLabels?: boolean | DataLabelsOption;
  /** Accessible data table fallback for screen readers (WCAG 1.1.1). Set `false` to disable or `'visible'` to display visually. Default is `true` (visually hidden). */
  dataTable?: boolean | 'visible';
  /**
   * Cap on rendered data-table rows (default 1000) — the sr-only table stops
   * being useful beyond that and dominates render time on huge datasets; the
   * full data stays available via `instance.toCSV()`. `0` disables the cap.
   */
  dataTableMaxRows?: number;
  /**
   * LTTB decimation for line/area/scatter: above `decimation.threshold`
   * (default 2000) in-view points, the drawn path/marks are downsampled while
   * tooltip/click map back to the nearest original point and the data table
   * keeps all rows. `false` disables. Below the threshold nothing changes.
   */
  decimation?: false | DecimationOptions;
  /** `renderer: 'auto'` switches to canvas above this mark count (default 2000). */
  autoThreshold?: number;
  /** Streaming ring-buffer cap for `data` (appendData/prependData drop from the opposite end). */
  maxPoints?: number;
  /** Custom ARIA role description override for the chart root (defaults to `${kind} chart`). */
  ariaRoleDescription?: string;
  /** Override the SVG WAI-ARIA graphics role (defaults to `graphics-document document`). */
  role?: string;
}

export interface CartesianChartOptions<T = Row> extends BaseChartOptions<T> {
  x?: Accessor<T>;
  y?: Accessor<T, number>;
  color?: ColorOption<T>;
  /** Only meaningful for line/area/scatter; bar charts always use a band scale. */
  xScale?: 'linear' | 'time' | 'point' | 'band';
  xFormat?: (value: unknown) => string;
  yFormat?: (value: number) => string;
  xAxis?: AxisOptions;
  yAxis?: AxisOptions;
  /** Pin axis bounds (otherwise auto-scaled to the data). */
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  /** Target number of y ticks (default 5). */
  yTickCount?: number;
  /** Force 0 into the y domain. */
  yIncludeZero?: boolean;
  /** Multiple series (bar → grouped, line/area → one path each). */
  series?: Series<T>[];
  /** Reference lines drawn across the plot. */
  annotations?: Annotation[];
  onPointClick?: (e: ClickEvent<T>) => void;
  // --- v2 capabilities (defaults = 1.x behavior) ---
  /** Vertical scale type (default `'linear'`). */
  yScale?: YScaleType;
  /** Scale type for the secondary right axis (defaults to `yScale`). */
  yScaleRight?: YScaleType;
  /** Secondary right y axis; series bind via `series[].axis = 'right'`. */
  yAxisRight?: RightAxisOptions;
  /** Implicit single series' axis side. */
  axis?: 'left' | 'right';
  /** Target number of x ticks; on time axes selects calendar intervals. */
  xTickCount?: number;
  /** Time tick mode: `'calendar'` (default when `xTickCount` set) or `'linear'` (1.x epochs). */
  timeTicks?: TimeTicksMode;
  /** Line/area curve smoothing (default `'linear'`). */
  curve?: CurveType;
  /** Bridge null y gaps (default `true` = 1.x); `false` splits the path. */
  connectNulls?: boolean;
  /** Stack bar/area series. */
  stack?: StackOption;
  /** Zoom interaction (brush/wheel/keyboard) + `instance.resetZoom()`. */
  zoom?: ZoomOptions;
  /** Crosshair + shared nearest-x tooltip on line/area/scatter. */
  crosshair?: boolean;
  /** WAAPI mark animation; `false` (default) renders instantly. */
  animation?: boolean | AnimationOptions;
  /** BCP-47 locale for all Intl output (ticks, labels, tooltip, aria, table). */
  locale?: string;
  /** Layout direction. */
  direction?: Direction;
  /** Categorical palette preset or per-index colors. */
  palette?: PaletteOption;
  /** Legend click-toggle (alias for `legend: { toggle: true }`). */
  legendToggle?: boolean;
}

export interface BarChartOptions<T = Row> extends CartesianChartOptions<T> {
  /** Band padding between bars/groups (default 0.18). */
  barPadding?: number;
  onBarClick?: (e: ClickEvent<T>) => void;
}

export interface LineChartOptions<T = Row> extends CartesianChartOptions<T> {
  stroke?: string;
  strokeWidth?: number;
  points?: boolean;
  pointRadius?: number;
  pointFill?: string;
}

export interface AreaChartOptions<T = Row> extends LineChartOptions<T> {
  /** Fill color (`false` to hide the fill) — honored by both single- and multi-series area. */
  fill?: boolean | string;
  fillOpacity?: number;
}

export interface ScatterChartOptions<T = Row> extends CartesianChartOptions<T> {
  pointRadius?: number;
  pointFill?: string;
  pointOpacity?: number;
}

export interface PieChartOptions<T = Row> extends BaseChartOptions<T> {
  label?: Accessor<T>;
  value?: Accessor<T, number>;
  color?: ColorOption<T>;
  innerRadiusRatio?: number;
  centerLabel?: string | true | false;
  centerSubLabel?: string;
  onSliceClick?: (e: ClickEvent<T>) => void;
}

/** Options for plugin chart types (gauge, heatmap, boxplot, candlestick, histogram, waterfall, funnel, radar, bubble, combo). */
export interface PluginChartOptions<T = Row> extends CartesianChartOptions<T> {
  /** Bubble radius accessor. */
  r?: Accessor<T, number>;
  /** Histogram bins: count or explicit thresholds. */
  bins?: number | number[];
  /** Gauge thresholds. */
  thresholds?: Array<{ value: number; color?: string }>;
  /** Candlestick OHLC accessors. */
  open?: Accessor<T, number>;
  high?: Accessor<T, number>;
  low?: Accessor<T, number>;
  close?: Accessor<T, number>;
  /** Boxplot raw values accessor. */
  values?: Accessor<T, number[]>;
  /** Heatmap sequential color scale `[low, high]`. */
  colorScale?: [string, string];
  /** Gauge min/max overrides. */
  min?: number;
  max?: number;
  /** Up/down colors for candlestick/waterfall. */
  upColor?: string;
  downColor?: string;
  totalColor?: string;
  /** Bubble radius pixel range. */
  minRadius?: number;
  maxRadius?: number;
}

/** Lifecycle hooks emitted by a chart instance to `on()` listeners. */
export type ChartLifecycleHook = 'beforeRender' | 'afterRender' | 'beforeUpdate' | 'destroy';

export interface ChartInstance {
  kind: string;
  options: Record<string, unknown>;
  target: Element;
  /** Active renderer name (`'svg'` by default). */
  renderer: string;
  render(): ChartInstance;
  update(options?: Record<string, unknown>): ChartInstance;
  resize(): ChartInstance;
  destroy(): void;
  showTooltip(content: string, event?: Event): void;
  hideTooltip(): void;
  /** Register a lifecycle hook listener; receives the instance. Returns an unsubscribe function. */
  on(event: ChartLifecycleHook, fn: (instance: ChartInstance) => void): () => void;
  /** Remove a lifecycle hook listener. Returns `true` when one was removed. */
  off(event: ChartLifecycleHook, fn: (instance: ChartInstance) => void): boolean;
  /** Switch the active renderer by name (`'svg'` | `'canvas'` | `'auto'`) and re-render. Unknown names warn and are ignored. */
  setRenderer(name: string): ChartInstance;
  /** Pointer hit test delegated to the active renderer (client coords). */
  hitTest(x: number, y: number): RendererHitTest | null;
  /**
   * The logical mark list: `[data-vd-mark-key]` elements in svg mode, mark
   * descriptors (or one per original point for path-only series) in canvas
   * mode. Drives the SVG focus ring in canvas mode.
   */
  getMarks(): Array<Element | MarkDescriptor>;
  /** Approximate mark count (total data rows) — drives `renderer: 'auto'`. */
  estimateMarkCount(): number;
  /** Append rows to `data` and re-render (keyed partial update; `maxPoints` drops from the front). */
  appendData(rows: Row[], opts?: { maxPoints?: number }): ChartInstance;
  /** Prepend rows to `data` and re-render (`maxPoints` drops from the trailing end). */
  prependData(rows: Row[], opts?: { maxPoints?: number }): ChartInstance;
  /** Clear the zoom view (brush/wheel/keyboard) and re-render with the full domain. */
  resetZoom(): ChartInstance;
  /** Standalone SVG string of the chart with the resolved theme inlined. */
  toSVG(): string;
  /** The visible data table serialized as CSV (locale-formatted cells). */
  toCSV(): string;
  /** Rasterize the chart to a PNG data URL (`{ scale = 2, background }`). */
  toPNG(options?: { scale?: number; background?: string }): Promise<string>;
}

export interface RendererHitTest {
  element: Element | null;
  key: string | null;
  /** Hit datum / index (canvas renderer: the nearest original point). */
  datum?: unknown;
  index?: number;
  /** Tooltip context of the hit mark (canvas renderer). */
  context?: TooltipContext;
}

/** A canvas-mode logical mark (descriptor collected instead of an SVG node). */
export interface MarkDescriptor {
  tag: string;
  attrs: Record<string, string>;
  key: string | null;
  context: TooltipContext | null;
  fallback: string | null;
  click: { handler: (e: ClickEvent) => void; datum: unknown; index: number } | null;
  hit: { x: number; y: number; r: number } | null;
  interactive: boolean;
}

/**
 * Renderer interface: draws a chart's marks into a layer mounted on the
 * instance. Chrome (axes/legend/annotations/a11y/data table) stays SVG in the
 * core; only mark drawing is delegated to the renderer.
 */
export interface ChartRenderer {
  name: string;
  /** Create/return the renderer's layer for the instance. */
  mount?(instance: ChartInstance, layerGroup: Element | null): Element | null;
  /** Draw the marks. Required. */
  render(instance: ChartInstance, marks: Element[]): unknown;
  /** Pointer hit testing. */
  hitTest?(instance: ChartInstance, x: number, y: number): RendererHitTest | null;
  /** Release renderer resources. */
  destroy?(instance: ChartInstance): void;
}

/** Chart-type plugin definition registered via `registerChartType`. */
export interface ChartTypeDefinition {
  /** Factory-level option defaults merged under user options. */
  defaults?: Record<string, unknown>;
  /** Draw the chart (shell + chrome + marks) for the instance. */
  render(instance: ChartInstance, ctx?: unknown): void;
}

export function registerChartType(kind: string, definition: ChartTypeDefinition): () => boolean;
export function unregisterChartType(kind: string): boolean;
/** Registry hit first, then a built-in, then `undefined`. */
export function getChartType(kind: string): ChartTypeDefinition | undefined;
export function listChartTypes(): string[];

/** Any chart's options (cartesian family, pie/donut, or plugin types). */
export type AnyChartOptions<T = Row> =
  CartesianChartOptions<T> | PieChartOptions<T> | PluginChartOptions<T>;

/** Generic factory: registry → built-ins → `BarChart` fallback for unknown types. */
export function createChart<T = Row>(
  type: string | null | undefined,
  options: AnyChartOptions<T>,
): ChartInstance;

export function registerRenderer(renderer: ChartRenderer): () => boolean;
export function unregisterRenderer(name: string): boolean;
export function getRenderer(name: string): ChartRenderer | undefined;
export function listRenderers(): string[];
export const svgRenderer: ChartRenderer;

/** Default mark count above which `renderer: 'auto'` switches to canvas (2000). */
export const DEFAULT_AUTO_THRESHOLD: number;
/** Default LTTB decimation threshold for line/area/scatter (2000 in-view points). */
export const DEFAULT_DECIMATION_THRESHOLD: number;
/** Resolve the `decimation` option to a threshold, or `null` when off. */
export function resolveDecimationThreshold(
  decimation: false | DecimationOptions | undefined,
): number | null;
/** LTTB indices into `points` (at most `threshold`, first/last + global y extrema kept). */
export function lttbIndices(points: Array<{ x: number; y: number }>, threshold: number): number[];
/** LTTB-downsample `{ x, y }[]` to at most `threshold` points (input order preserved). */
export function lttb<T extends { x: number; y: number }>(points: T[], threshold: number): T[];
/** Apply the `decimation` option to a point list (unchanged when off or below threshold). */
export function decimatePoints<T extends { x: number; y: number }>(
  points: T[],
  decimation: false | DecimationOptions | undefined,
): T[];

export function BarChart<T = Row>(options: BarChartOptions<T>): ChartInstance;
export function LineChart<T = Row>(options: LineChartOptions<T>): ChartInstance;
export function AreaChart<T = Row>(options: AreaChartOptions<T>): ChartInstance;
export function ScatterChart<T = Row>(options: ScatterChartOptions<T>): ChartInstance;
export function DonutChart<T = Row>(options: PieChartOptions<T>): ChartInstance;
export function PieChart<T = Row>(options: PieChartOptions<T>): ChartInstance;

// --- scales & helpers ---

export interface LinearScale {
  (value: number): number | null;
  domain(): [number, number];
  range(): [number, number];
  ticks(count?: number): number[];
  invert(pixel: number): number | null;
}

export interface BandScale {
  (value: unknown): number | null;
  domain(): string[];
  range(): [number, number];
  bandwidth(): number;
  step(): number;
}

export interface PointScale {
  (value: unknown): number | null;
  domain(): string[];
  range(): [number, number];
  bandwidth(): number;
  step(): number;
}

export interface TimeScale {
  (value: unknown): number | null;
  domain(): Date[];
  range(): [number, number];
  ticks(count?: number): Date[];
  invert(pixel: number): Date | null;
}

export type OrdinalScale = ((value: unknown) => string) & {
  domain(): string[];
  range(): string[];
};

export function scaleLinear(config?: {
  domain?: [number, number];
  range?: [number, number];
}): LinearScale;
export function scaleTime(config?: { domain?: unknown[]; range?: [number, number] }): TimeScale;
export function scaleBand(config?: {
  domain?: unknown[];
  range?: [number, number];
  padding?: number;
  paddingInner?: number;
  paddingOuter?: number;
}): BandScale;
export function scalePoint(config?: {
  domain?: unknown[];
  range?: [number, number];
  padding?: number;
}): PointScale;
export function scaleOrdinal(config?: { domain?: unknown[]; range?: string[] }): OrdinalScale;

export interface ContinuousScale {
  (value: number): number | null;
  domain(): [number, number];
  range(): [number, number];
  ticks(count?: number): number[];
  invert?(pixel: number): number | null;
}

/** log10 scale (domain must be > 0; non-positive values map to `null`). */
export function scaleLog(config?: {
  domain?: [number, number];
  range?: [number, number];
  ticks?: (min: number, max: number, count?: number) => number[];
}): ContinuousScale & { transformLabel: string };
/** Square-root scale (sign-preserving for negative domains). */
export function scaleSqrt(config?: {
  domain?: [number, number];
  range?: [number, number];
}): ContinuousScale & { transformLabel: string };
/** Symlog scale: linear within ±`linearThreshold` (default 1), log beyond. */
export function scaleSymlog(config?: {
  domain?: [number, number];
  range?: [number, number];
  linearThreshold?: number;
}): ContinuousScale & { transformLabel: string };
/** Resolve a continuous scale by option name; `undefined`/`'linear'` → `scaleLinear`. */
export function resolveContinuousScale(
  name: 'linear' | 'log' | 'sqrt' | 'symlog' | undefined | null,
  config?: { domain?: [number, number]; range?: [number, number] },
): ContinuousScale;
/** Calendar-aware time ticks: `{ ticks: number[] (epoch ms), interval }`. */
export function timeIntervalTicks(
  domain: [number | Date, number | Date],
  count?: number,
): { ticks: number[]; interval: string; span: number };

/** Multi-level calendar-aware time tick label for an interval name. */
export function formatTimeTick(value: Date | number, interval: string, locale?: string): string;

/**
 * Install a global number-formatter override for all number output (ticks, data
 * labels, tooltips, aria-labels, data table). Pass `null` to restore default.
 */
export function setNumberFormatter(fn: ((value: number) => string) | null): void;
/** The installed global number formatter, or `null`. */
export function getNumberFormatter(): ((value: number) => string) | null;

export function createAccessor<T = Row, R = unknown>(
  accessor: Accessor<T, R> | undefined,
  fallback?: Accessor<T, R>,
): (row: T) => R;

export function resolveTheme(target: Element | null, overrides?: Partial<ChartTheme>): ChartTheme;

export function ticks(min: number, max: number, count?: number): number[];

/**
 * Compute a "nice" [min, max] domain. Pass a boolean for the legacy
 * `includeZero` shorthand, or an options object; an explicit `min`/`max`
 * pins that bound exactly.
 */
export function niceDomain(
  values: unknown[],
  options?: boolean | { includeZero?: boolean; min?: number; max?: number; tickCount?: number },
): [number, number];

export function linePath(
  points: Array<{ x: number; y: number | null }>,
  curve?: CurveType,
  connectNulls?: boolean,
): string;
export function areaPath(
  points: Array<{ x: number; y: number | null }>,
  baselineY: number,
  curve?: CurveType,
  connectNulls?: boolean,
): string;
/** Stacked area path between upper and lower (cumulative) point lists. */
export function stackedAreaPath(
  upperPoints: Array<{ x: number; y: number }>,
  lowerPoints: Array<{ x: number; y: number }>,
  curve?: CurveType,
): string;
export function arcPath(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number,
): string;

export const VD_CHARTS_VERSION: string;
