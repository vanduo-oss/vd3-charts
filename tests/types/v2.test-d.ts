// Type-level tests for the v2-foundation surface (run via `pnpm test:types`,
// which resolves the PUBLISHED subpath exports → built dist/*.d.ts):
//   @vanduo-oss/vd3-charts       — root re-exports of registry + useChart
//   @vanduo-oss/vd3-charts/core  — registry, createChart, renderer registry
//   @vanduo-oss/vd3-charts/vue   — useChart composable

import {
  createChart,
  getChartType,
  listChartTypes,
  registerChartType,
  unregisterChartType,
  registerRenderer,
  unregisterRenderer,
  getRenderer,
  listRenderers,
  svgRenderer,
  BarChart,
  VD_CHARTS_VERSION,
  type ChartInstance,
  type ChartRenderer,
  type ChartTypeDefinition,
  type ChartLifecycleHook,
  type RendererHitTest,
  type BarChartOptions,
} from '@vanduo-oss/vd3-charts/core';
import {
  useChart,
  VdChart,
  type UseChartOptions,
  type UseChartHandle,
} from '@vanduo-oss/vd3-charts/vue';
import * as Root from '@vanduo-oss/vd3-charts';

interface Sale {
  month: string;
  value: number;
}
const sales: Sale[] = [
  { month: 'Jan', value: 120 },
  { month: 'Feb', value: 180 },
];

// --- chart-type registry -------------------------------------------------

const gaugeDef: ChartTypeDefinition = {
  defaults: { max: 100 },
  render(instance: ChartInstance) {
    void instance.kind;
    void instance.target;
  },
};
const dispose: () => boolean = registerChartType('gauge', gaugeDef);
const lookedUp: ChartTypeDefinition | undefined = getChartType('gauge');
const kinds: string[] = listChartTypes();
const removed: boolean = unregisterChartType('gauge');
const stillDispose: boolean = dispose();
void lookedUp;
void kinds;
void removed;
void stillDispose;

// --- generic factory ------------------------------------------------------

const viaCreate: ChartInstance = createChart('bar', {
  target: '#c',
  data: sales,
  x: 'month',
  y: 'value',
});
const viaCreateCustom: ChartInstance = createChart<Sale>('gauge', {
  target: '#g',
  data: sales,
  type: 'gauge',
});
const viaCreateUnknown: ChartInstance = createChart('nope', { target: '#n', data: sales });
const withRendererOpt: ChartInstance = createChart('bar', {
  target: '#r',
  data: sales,
  renderer: 'svg',
});
void viaCreate;
void viaCreateCustom;
void viaCreateUnknown;
void withRendererOpt;

// --- instance hooks + renderer API ----------------------------------------

const bar = BarChart<Sale>({ target: '#b', data: sales, x: 'month', y: 'value' });
const hook: ChartLifecycleHook = 'afterRender';
const offFn: () => void = bar.on(hook, (instance) => {
  const k: string = instance.kind;
  const r: string = instance.renderer;
  void k;
  void r;
});
const offResult: boolean = bar.off('destroy', () => {});
const afterSet: ChartInstance = bar.setRenderer('svg');
const hit: RendererHitTest | null = bar.hitTest(10, 10);
void offFn;
void offResult;
void afterSet;
void hit;

// --- renderer registry ----------------------------------------------------

const customRenderer: ChartRenderer = {
  name: 'fake',
  mount: (instance, layer) => layer,
  render: (instance, marks) => {
    void instance;
    return marks.length;
  },
  hitTest: () => null,
  destroy: () => {},
};
const rendererDispose = registerRenderer(customRenderer);
const foundRenderer: ChartRenderer | undefined = getRenderer('fake');
const rendererNames: string[] = listRenderers();
const svg: ChartRenderer = svgRenderer;
const rendererRemoved: boolean = unregisterRenderer('fake');
void rendererDispose;
void foundRenderer;
void rendererNames;
void svg;
void rendererRemoved;

// --- useChart composable --------------------------------------------------

const options: UseChartOptions<Sale> = {
  type: 'bar',
  data: sales,
  x: 'month',
  y: 'value',
  renderer: 'svg',
  title: 'Sales',
  barPadding: 0.2,
};
const handle: UseChartHandle = useChart<Sale>(options);
const elRef = handle.el;
const inst: ChartInstance | null = handle.instance();
handle.update({ title: 'New' });
handle.refresh();
handle.destroy();
void elRef;
void inst;

// @ts-expect-error — useChart options must not require `target` (el supplies it).
const badOptions: UseChartOptions = { target: '#x' };
void badOptions;

// --- root entry re-exports the new surface --------------------------------

const rootUseChart: typeof useChart = Root.useChart;
const rootRegister: typeof registerChartType = Root.registerChartType;
const rootCreateChart: typeof createChart = Root.createChart;
const rootRegisterRenderer: typeof registerRenderer = Root.registerRenderer;
const rootListChartTypes: string[] = Root.listChartTypes();
const rootVersion: string = VD_CHARTS_VERSION;
const rootVdChart = VdChart;
void rootUseChart;
void rootRegister;
void rootCreateChart;
void rootRegisterRenderer;
void rootListChartTypes;
void rootVersion;
void rootVdChart;

// BarChartOptions gained the additive `renderer`/`type` options.
const barOpts: BarChartOptions<Sale> = {
  target: '#o',
  data: sales,
  type: 'bar',
  renderer: 'svg',
};
void barOpts;
