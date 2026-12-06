// Type-level tests for the v2-performance surface (run via `pnpm test:types`,
// which resolves the PUBLISHED subpath exports → built dist/*.d.ts):
//   renderer: 'svg' | 'canvas' | 'auto' + autoThreshold, decimation, maxPoints,
//   dataTableMaxRows options; appendData/prependData/getMarks on ChartInstance;
//   lttb/decimatePoints helpers; canvasRenderer on the root entry only.

import {
  LineChart,
  BarChart,
  createChart,
  lttb,
  lttbIndices,
  decimatePoints,
  resolveDecimationThreshold,
  DEFAULT_AUTO_THRESHOLD,
  DEFAULT_DECIMATION_THRESHOLD,
  type ChartInstance,
  type LineChartOptions,
  type RendererName,
  type DecimationOptions,
  type MarkDescriptor,
} from '@vanduo-oss/vd3-charts/core';
import { canvasRenderer, type ChartRenderer } from '@vanduo-oss/vd3-charts';

interface Tick {
  x: number;
  y: number;
}

const ticks: Tick[] = [
  { x: 0, y: 1 },
  { x: 1, y: 3 },
];

// --- options accept the new performance knobs ---
const lineOptions: LineChartOptions<Tick> = {
  target: '#c',
  data: ticks,
  x: 'x',
  y: 'y',
  renderer: 'auto',
  autoThreshold: 500,
  decimation: { threshold: 1000 },
  maxPoints: 5000,
  dataTableMaxRows: 200,
};
const chart: ChartInstance = LineChart(lineOptions);
const barChart: ChartInstance = BarChart({
  target: '#b',
  data: ticks,
  x: 'x',
  y: 'y',
  renderer: 'canvas',
  decimation: false,
});
createChart('line', { target: '#g', data: ticks, renderer: 'svg' });

const rendererName: RendererName = 'canvas';
const decimation: false | DecimationOptions = { threshold: 42 };
void rendererName;
void decimation;

// --- streaming + logical marks on ChartInstance ---
const appended: ChartInstance = chart.appendData([{ x: 2, y: 2 }]);
const prepended: ChartInstance = chart.prependData([{ x: -1, y: 0 }], { maxPoints: 100 });
const marks: Array<Element | MarkDescriptor> = chart.getMarks();
const count: number = chart.estimateMarkCount();
const switched: ChartInstance = chart.setRenderer('auto');
const hit = chart.hitTest(10, 10);
void appended;
void prepended;
void marks;
void count;
void switched;
void hit?.key;

// --- decimation helpers ---
const kept: Tick[] = lttb(ticks, 1000);
const indices: number[] = lttbIndices(ticks, 1000);
const decimated: Tick[] = decimatePoints(ticks, { threshold: 10 });
const threshold: number | null = resolveDecimationThreshold(false);
const defaults: [number, number] = [DEFAULT_AUTO_THRESHOLD, DEFAULT_DECIMATION_THRESHOLD];
void kept;
void indices;
void decimated;
void threshold;
void defaults;

// --- canvas renderer is exported from the root entry and satisfies the interface ---
const canvas: ChartRenderer = canvasRenderer;
void canvas;
void barChart;
