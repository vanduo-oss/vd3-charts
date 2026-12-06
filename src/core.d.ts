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

/** One series in a multi-series cartesian chart (bar / line / area). */
export interface Series<T = Row> {
  name: string;
  /** y accessor for this series (falls back to the chart-level `y`). */
  y?: Accessor<T, number>;
  /** Per-series data (falls back to the chart-level `data`). */
  data?: T[];
  /** Explicit color; defaults to the next theme palette slot. */
  color?: string;
}

export interface LegendOptions {
  position?: 'top' | 'right';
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
  /** Active renderer name (default `'svg'`). Unknown names fall back to `'svg'`. */
  renderer?: string;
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
  /** Switch the active renderer by name and re-render. Unknown names warn and are ignored. */
  setRenderer(name: string): ChartInstance;
  /** Pointer hit test delegated to the active renderer. */
  hitTest(x: number, y: number): RendererHitTest | null;
}

export interface RendererHitTest {
  element: Element;
  key: string | null;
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

/** Any chart's options (cartesian family or pie/donut). */
export type AnyChartOptions<T = Row> = CartesianChartOptions<T> | PieChartOptions<T>;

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

export function linePath(points: Array<{ x: number; y: number }>): string;
export function areaPath(points: Array<{ x: number; y: number }>, baselineY: number): string;
export function arcPath(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number,
): string;

export const VD_CHARTS_VERSION: string;
