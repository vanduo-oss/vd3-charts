// @vitest-environment jsdom

// v2 capabilities — plugin chart types registered from src/types/*: each type
// renders through createChart with the standard a11y surface (graphics roles,
// data table, roving keyboard marks).

import { afterEach, describe, expect, it } from 'vitest';

import { createChart, listChartTypes } from '../../src/core.js';
import type { ChartInstance } from '../../src/core.js';

const instances: ChartInstance[] = [];

function target(): HTMLDivElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

function track(chart: ChartInstance): ChartInstance {
  instances.push(chart);
  return chart;
}

afterEach(() => {
  instances.splice(0).forEach((chart) => chart.destroy());
  document.body.replaceChildren();
});

function render(type: string, options: Record<string, unknown>) {
  return track(createChart(type, { target: target(), width: 640, height: 360, ...options }));
}

const KINDS = [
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
];

describe('v2 plugin chart types — registry', () => {
  it('registers all ten new types alongside the six built-ins', () => {
    const kinds = listChartTypes();
    for (const kind of KINDS) expect(kinds).toContain(kind);
    for (const kind of ['bar', 'line', 'area', 'scatter', 'donut', 'pie']) {
      expect(kinds).toContain(kind);
    }
  });

  it('unknown types still fall back to BarChart', () => {
    const chart = render('nope-not-a-type', { data: [{ x: 'a', y: 1 }] });
    expect(chart.kind).toBe('bar');
    expect(chart.target.querySelectorAll('rect.vd-chart-bar').length).toBe(1);
  });
});

describe('v2 plugin chart types — rendering + a11y surface', () => {
  it('gauge renders an arc + needle with graphics roles and a data table', () => {
    const chart = render('gauge', { data: [{ value: 72, max: 100 }] });
    const svg = chart.target.querySelector('svg');
    expect(svg?.getAttribute('role')).toBe('graphics-document document');
    expect(svg?.getAttribute('aria-roledescription')).toBe('gauge chart');
    expect(chart.target.querySelector('path.vd-chart-gauge-arc')).toBeTruthy();
    expect(chart.target.querySelector('path.vd-chart-gauge-track')).toBeTruthy();
    expect(chart.target.querySelector('line.vd-chart-gauge-needle')).toBeTruthy();
    const arc = chart.target.querySelector('path.vd-chart-gauge-arc')!;
    expect(arc.getAttribute('role')).toBe('graphics-symbol');
    expect(arc.getAttribute('aria-label')).toContain('72');
    expect(chart.target.querySelector('text.vd-chart-gauge-value')?.textContent).toBe('72');
    // data table
    const table = chart.target.querySelector('table.vd-chart-data-table');
    expect(table?.textContent).toContain('72');
    // keyboard: the arc mark is focusable
    expect(arc.getAttribute('tabindex')).toBe('0');
  });

  it('gauge honors thresholds', () => {
    const chart = render('gauge', {
      data: [{ value: 40 }],
      thresholds: [{ value: 50, color: '#fa5252' }, { value: 80 }],
    });
    const marks = chart.target.querySelectorAll('line.vd-chart-gauge-threshold');
    expect(marks.length).toBe(2);
    expect(marks[0].getAttribute('stroke')).toBe('#fa5252');
  });

  it('heatmap renders one rect per datum with interpolated fills', () => {
    const chart = render('heatmap', {
      data: [
        { x: 'Mon', y: 'AM', value: 1 },
        { x: 'Mon', y: 'PM', value: 9 },
        { x: 'Tue', y: 'AM', value: 5 },
        { x: 'Tue', y: 'PM', value: 3 },
      ],
    });
    const cells = chart.target.querySelectorAll('rect.vd-chart-heat-cell');
    expect(cells.length).toBe(4);
    expect(cells[0].getAttribute('role')).toBe('graphics-symbol');
    expect(cells[0].getAttribute('aria-label')).toContain('Mon');
    // low value → near the low color, high value → high color (rgb mix)
    expect(cells[1].getAttribute('fill')).toMatch(/^rgb\(/);
    expect(chart.target.querySelector('table.vd-chart-data-table')?.textContent).toContain('Mon');
  });

  it('boxplot summarizes raw values into box + median + whiskers', () => {
    const chart = render('boxplot', {
      data: [
        { label: 'A', values: [1, 2, 3, 4, 100] },
        { label: 'B', values: [10, 20, 30] },
      ],
    });
    expect(chart.target.querySelectorAll('rect.vd-chart-boxplot-box').length).toBe(2);
    expect(chart.target.querySelectorAll('line.vd-chart-boxplot-median').length).toBe(2);
    expect(chart.target.querySelectorAll('line.vd-chart-boxplot-whisker').length).toBe(4);
    const box = chart.target.querySelector('rect.vd-chart-boxplot-box')!;
    expect(box.getAttribute('aria-label')).toContain('median');
    const table = chart.target.querySelector('table.vd-chart-data-table')!;
    expect(table.textContent).toContain('Q1');
  });

  it('boxplot accepts precomputed stats', () => {
    const chart = render('boxplot', {
      data: [{ label: 'A', min: 0, q1: 2, median: 4, q3: 6, max: 9 }],
    });
    expect(chart.target.querySelectorAll('rect.vd-chart-boxplot-box').length).toBe(1);
  });

  it('candlestick renders wick + body per row, green up / red down', () => {
    const chart = render('candlestick', {
      data: [
        { x: 'd1', open: 10, high: 15, low: 8, close: 12 },
        { x: 'd2', open: 12, high: 14, low: 9, close: 10 },
      ],
    });
    expect(chart.target.querySelectorAll('line.vd-chart-candle-wick').length).toBe(2);
    const bodies = chart.target.querySelectorAll('rect.vd-chart-candle-body');
    expect(bodies.length).toBe(2);
    expect(bodies[0].getAttribute('fill')).not.toBe(bodies[1].getAttribute('fill'));
    expect(bodies[0].getAttribute('aria-label')).toContain('O 10');
  });

  it('histogram bins numeric values into bars', () => {
    const chart = render('histogram', {
      data: [{ value: 1 }, { value: 2 }, { value: 2 }, { value: 9 }, { value: 10 }],
      bins: 2,
    });
    const bars = chart.target.querySelectorAll('rect.vd-chart-hist-bar');
    expect(bars.length).toBe(2);
    const table = chart.target.querySelector('table.vd-chart-data-table')!;
    expect(table.textContent).toContain('3'); // bin [1, 5.5) holds 1,2,2
  });

  it('histogram accepts explicit thresholds', () => {
    const chart = render('histogram', {
      data: [{ value: 1 }, { value: 5 }, { value: 9 }],
      bins: [0, 4, 8, 12],
    });
    expect(chart.target.querySelectorAll('rect.vd-chart-hist-bar').length).toBe(3);
  });

  it('waterfall stacks cumulative spans with connectors', () => {
    const chart = render('waterfall', {
      data: [
        { label: 'Start', value: 100 },
        { label: 'Cost', value: -30 },
        { label: 'End', value: 70, total: true },
      ],
    });
    const bars = chart.target.querySelectorAll('rect.vd-chart-waterfall-bar');
    expect(bars.length).toBe(3);
    expect(chart.target.querySelectorAll('line.vd-chart-waterfall-connector').length).toBe(2);
    // the total bar starts at zero: its y is the axis floor for value 70 vs domain including 100
    expect(bars[2].getAttribute('aria-label')).toContain('from 0 to 70');
  });

  it('funnel renders one trapezoid per stage, widest first', () => {
    const chart = render('funnel', {
      data: [
        { label: 'Visited', value: 1000 },
        { label: 'Bought', value: 250 },
      ],
    });
    const segments = chart.target.querySelectorAll('path.vd-chart-funnel-segment');
    expect(segments.length).toBe(2);
    expect(segments[0].getAttribute('aria-label')).toContain('100%');
    expect(segments[1].getAttribute('aria-label')).toContain('25%');
    expect(chart.target.querySelector('table.vd-chart-data-table')?.textContent).toContain(
      'Visited',
    );
  });

  it('radar renders one polygon per series over the axes', () => {
    const chart = render('radar', {
      data: [
        { axis: 'Speed', A: 80, B: 60 },
        { axis: 'Power', A: 50, B: 90 },
        { axis: 'Range', A: 70, B: 40 },
      ],
      series: [{ name: 'A' }, { name: 'B' }],
    });
    expect(chart.target.querySelectorAll('path.vd-chart-radar-polygon').length).toBe(2);
    expect(chart.target.querySelectorAll('path.vd-chart-radar-grid').length).toBe(4);
    expect(chart.target.querySelectorAll('line.vd-chart-radar-spoke').length).toBe(3);
    const table = chart.target.querySelector('table.vd-chart-data-table')!;
    expect(table.textContent).toContain('Speed');
    expect(table.textContent).toContain('80');
  });

  it('bubble sizes circles from the r accessor (area-proportional)', () => {
    const chart = render('bubble', {
      data: [
        { x: 1, y: 1, r: 1 },
        { x: 2, y: 2, r: 100 },
      ],
    });
    const points = chart.target.querySelectorAll('circle.vd-chart-bubble-point');
    expect(points.length).toBe(2);
    const r0 = Number(points[0].getAttribute('r'));
    const r1 = Number(points[1].getAttribute('r'));
    expect(r0).toBeLessThan(r1);
    expect(r1).toBeCloseTo(18, 5); // maxRadius default
    expect(points[0].getAttribute('aria-label')).toContain('r 1');
  });

  it('combo renders bars + a line with a secondary right axis', () => {
    const chart = render('combo', {
      data: [
        { x: 'Jan', revenue: 120, deals: 8 },
        { x: 'Feb', revenue: 180, deals: 12 },
      ],
      series: [
        { name: 'Revenue', y: 'revenue', type: 'bar' },
        { name: 'Deals', y: 'deals', type: 'line', axis: 'right' },
      ],
      yAxisRight: { label: 'Deals' },
    });
    expect(chart.target.querySelectorAll('rect.vd-chart-combo-bar').length).toBe(2);
    expect(chart.target.querySelectorAll('path.vd-chart-combo-line').length).toBe(1);
    expect(chart.target.querySelectorAll('circle.vd-chart-combo-point').length).toBe(2);
    // secondary axis rendered on the right with its own ticks
    expect(chart.target.querySelectorAll('.vd-chart-tick-y2').length).toBeGreaterThan(0);
    expect(chart.target.querySelector('.vd-chart-axis-label-y2')?.textContent).toBe('Deals');
    // legend lists both series
    expect(chart.target.querySelector('.vd-chart-legend')?.textContent).toContain('Revenue');
    expect(chart.target.querySelector('.vd-chart-legend')?.textContent).toContain('Deals');
  });

  it('every plugin type exposes the standard a11y surface', () => {
    const payloads: Record<string, Record<string, unknown>> = {
      gauge: { data: [{ value: 10 }] },
      heatmap: { data: [{ x: 'a', y: 'b', value: 1 }] },
      boxplot: { data: [{ label: 'A', values: [1, 2, 3] }] },
      candlestick: { data: [{ x: 'd', open: 1, high: 2, low: 0, close: 1.5 }] },
      histogram: { data: [{ value: 1 }, { value: 2 }] },
      waterfall: { data: [{ label: 'a', value: 5 }] },
      funnel: { data: [{ label: 'a', value: 5 }] },
      radar: { data: [{ axis: 'a', value: 1 }], x: 'axis', y: 'value' },
      bubble: { data: [{ x: 1, y: 2, r: 3 }] },
      combo: { data: [{ x: 'a', v: 1 }], series: [{ name: 'S', y: 'v', type: 'bar' }] },
    };
    for (const kind of KINDS) {
      const chart = render(kind, payloads[kind]);
      const svg = chart.target.querySelector('svg');
      expect(svg?.getAttribute('role'), kind).toBe('graphics-document document');
      expect(chart.target.querySelector('g.vd-chart-marks')?.getAttribute('role'), kind).toBe(
        'graphics-object',
      );
      expect(chart.target.querySelector('table.vd-chart-data-table'), kind).toBeTruthy();
      // at least one focusable mark (roving keyboard)
      expect(chart.target.querySelector('[data-vd-mark-key][tabindex="0"]'), kind).toBeTruthy();
    }
  });
});
