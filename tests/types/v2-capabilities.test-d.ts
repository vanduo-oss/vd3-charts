// Type-level tests for the v2-capabilities surface (run via `pnpm test:types`,
// resolving the BUILT dist/*.d.ts through the package self-reference).

import {
  BarChart,
  createChart,
  listChartTypes,
  scaleLog,
  scaleSqrt,
  scaleSymlog,
  resolveContinuousScale,
  timeIntervalTicks,
  formatTimeTick,
  setNumberFormatter,
  getNumberFormatter,
  linePath,
  areaPath,
  stackedAreaPath,
  type ChartInstance,
  type BarChartOptions,
  type LineChartOptions,
  type PluginChartOptions,
  type Series,
  type ZoomOptions,
  type AnimationOptions,
  type ContinuousScale,
  type YScaleType,
  type CurveType,
  type PaletteOption,
  type StackOption,
} from '@vanduo-oss/vd3-charts/core';
import { VdChart, type VdChartProps, type VdChartType } from '@vanduo-oss/vd3-charts/vue';
import * as Root from '@vanduo-oss/vd3-charts';

interface Sale extends Record<string, unknown> {
  month: string;
  value: number;
  deals: number;
}
const sales: Sale[] = [
  { month: 'Jan', value: 120, deals: 8 },
  { month: 'Feb', value: 180, deals: 12 },
];

// --- new scales -------------------------------------------------------------

const log: ContinuousScale & { transformLabel: string } = scaleLog({
  domain: [1, 1000],
  range: [0, 500],
});
const logTick: number = log(10) as number;
const logInv: number | null | undefined = log.invert?.(250);
const sqrt = scaleSqrt({ domain: [0, 100], range: [0, 10] });
const symlog = scaleSymlog({ domain: [-100, 100], range: [0, 1], linearThreshold: 2 });
const resolved: ContinuousScale = resolveContinuousScale('log', { domain: [1, 10], range: [0, 1] });
const resolvedLinear = resolveContinuousScale(undefined, { domain: [0, 1], range: [0, 1] });
const timeTicks = timeIntervalTicks([new Date('2026-01-01'), new Date('2026-12-31')], 6);
const tickMs: number[] = timeTicks.ticks;
const intervalName: string = timeTicks.interval;
const timeLabel: string = formatTimeTick(new Date(), 'month', 'de-DE');
void logTick;
void logInv;
void sqrt;
void symlog;
void resolved;
void resolvedLinear;
void tickMs;
void intervalName;
void timeLabel;

// --- global number formatter -------------------------------------------------

setNumberFormatter((v: number) => `${v}!`);
const formatter: ((value: number) => string) | null = getNumberFormatter();
setNumberFormatter(null);
void formatter;

// --- curve paths --------------------------------------------------------------

const lp: string = linePath([{ x: 0, y: 1 }], 'monotone', false);
const ap: string = areaPath([{ x: 0, y: null }], 10, 'step', true);
const sp: string = stackedAreaPath([{ x: 0, y: 1 }], [{ x: 0, y: 0 }], 'linear');
void lp;
void ap;
void sp;

// --- v2 options on chart factories ----------------------------------------------

const yScale: YScaleType = 'log';
const curve: CurveType = 'step';
const palette: PaletteOption = 'colorblind';
const stack: StackOption = 'percent';
const zoom: ZoomOptions = { x: true, brush: true, wheel: true };
const animation: AnimationOptions = { duration: 300, easing: 'ease-out', delay: 0, stagger: 40 };

const barOpts: BarChartOptions<Sale> = {
  target: '#b',
  data: sales,
  x: 'month',
  y: 'value',
  yScale,
  yScaleRight: 'sqrt',
  yAxisRight: { label: 'Deals', tickCount: 4, format: (v: number) => `${v}` },
  axis: 'right',
  xTickCount: 6,
  timeTicks: 'calendar',
  curve,
  connectNulls: false,
  stack,
  zoom,
  crosshair: true,
  animation,
  locale: 'de-DE',
  direction: 'rtl',
  palette,
  legendToggle: true,
  series: [
    { name: 'Revenue', y: 'value', axis: 'left', type: 'bar', hidden: false },
    { name: 'Deals', y: 'deals', axis: 'right', type: 'line' },
  ],
};
void barOpts;

const lineOpts: LineChartOptions<Sale> = {
  target: '#l',
  data: sales,
  x: 'month',
  y: 'value',
  curve: 'monotone',
  connectNulls: true,
};
void lineOpts;

// --- plugin chart type options ---------------------------------------------------

const pluginOpts: PluginChartOptions<Sale> = {
  target: '#p',
  data: sales,
  r: 'value',
  bins: 8,
  thresholds: [{ value: 80, color: '#fa5252' }],
  open: 'value',
  high: 'value',
  low: 'value',
  close: 'value',
  values: 'value',
  colorScale: ['#fff', '#000'],
  min: 0,
  max: 100,
  upColor: '#40c057',
  downColor: '#fa5252',
};
void pluginOpts;

// --- plugin types resolve through createChart + registry --------------------------

const kinds: string[] = listChartTypes();
for (const kind of [
  'gauge',
  'heatmap',
  'boxplot',
  'candlestick',
  'histogram',
  'waterfall',
  'funnel',
  'radar',
  'bubble',
  'combo',
]) {
  const present: boolean = kinds.includes(kind);
  void present;
}
const gauge: ChartInstance = createChart('gauge', {
  target: '#g',
  data: [{ value: 72, max: 100 }],
});
const combo: ChartInstance = createChart('combo', {
  target: '#c',
  data: sales,
  series: [
    { name: 'Revenue', y: 'value', type: 'bar' },
    { name: 'Deals', y: 'deals', type: 'line', axis: 'right' },
  ],
  yAxisRight: { label: 'Deals' },
});
void gauge;
void combo;

// --- instance export/zoom API -------------------------------------------------------

const bar = BarChart<Sale>({ target: '#b2', data: sales, x: 'month', y: 'value' });
const afterReset: ChartInstance = bar.resetZoom();
const svgString: string = bar.toSVG();
const csvString: string = bar.toCSV();
const pngPromise: Promise<string> = bar.toPNG({ scale: 2, background: '#ffffff' });
void afterReset;
void svgString;
void csvString;
void pngPromise;

// --- VdChart props ---------------------------------------------------------------------

const type: VdChartType = 'gauge';
const props: VdChartProps = {
  type,
  data: sales,
  yScale: 'symlog',
  yAxisRight: { label: 'Deals' },
  axis: 'right',
  xTickCount: 6,
  timeTicks: 'linear',
  curve: 'monotone',
  connectNulls: false,
  stack: true,
  zoom: { brush: true },
  crosshair: true,
  animation: { duration: 200, stagger: 20 },
  locale: 'fr-FR',
  direction: 'rtl',
  palette: ['#111', '#222'],
  legendToggle: true,
  r: 'deals',
  bins: [0, 50, 100],
  thresholds: [{ value: 50 }],
  open: 'value',
  high: 'value',
  low: 'value',
  close: 'value',
  values: 'value',
  colorScale: ['#fff', '#364fc7'],
  min: 0,
  max: 200,
};
void props;
void VdChart;

// --- root entry re-exports ----------------------------------------------------------------

const rootScaleLog: typeof scaleLog = Root.scaleLog;
const rootSetFormatter: typeof setNumberFormatter = Root.setNumberFormatter;
const rootTimeTicks: typeof timeIntervalTicks = Root.timeIntervalTicks;
const rootVersion: string = Root.VD_CHARTS_VERSION;
const seriesType: Series<Sale> = { name: 'S', axis: 'right', type: 'line', hidden: true };
// 2.0.1 plugin parity: bubble accepts series; histogram/waterfall/combo accept
// dataLabels (VdChartProps is shared across types).
const bubbleProps: VdChartProps = {
  type: 'bubble',
  series: [{ name: 'S1', data: [{ x: 1, y: 2, r: 5 }] }],
  x: 'x',
  y: 'y',
  r: 'r',
  dataLabels: true,
};
const histogramProps: VdChartProps = {
  type: 'histogram',
  data: [{ value: 1 }],
  bins: 8,
  dataLabels: true,
};
const waterfallProps: VdChartProps = {
  type: 'waterfall',
  data: [{ label: 'a', value: 1 }],
  dataLabels: { color: '#333' },
};
const comboProps: VdChartProps = {
  type: 'combo',
  data: [{ x: 'Jan', revenue: 1, deals: 2 }],
  series: [{ name: 'R', y: 'revenue', type: 'bar' }],
  dataLabels: true,
};
void bubbleProps;
void histogramProps;
void waterfallProps;
void comboProps;
void rootScaleLog;
void rootSetFormatter;
void rootTimeTicks;
void rootVersion;
void seriesType;
