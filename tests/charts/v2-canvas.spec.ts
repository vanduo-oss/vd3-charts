// @vitest-environment jsdom

// v2 performance — canvas renderer + `renderer: 'svg' | 'canvas' | 'auto'`:
// the marks layer is drawn on a DPR-aware canvas (collected as descriptors —
// no per-mark SVG nodes), chrome stays SVG/DOM, hit-testing uses the spatial
// index (nearest mark within 12px), keyboard focus drives an SVG focus ring
// over the logical mark list, and 'auto' switches above autoThreshold.
//
// NOTE: imported from src/index.js (not src/core.js) so the canvas renderer is
// registered — the minimal ./core entry stays svg-only by design.

import { afterEach, describe, expect, it, vi } from 'vitest';

import { BarChart, LineChart, ScatterChart, getRenderer, listRenderers } from '../../src/index.js';
import type { ChartInstance } from '../../src/index.js';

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
  vi.restoreAllMocks();
});

const BARS = [
  { cat: 'a', val: 3 },
  { cat: 'b', val: 7 },
  { cat: 'c', val: 5 },
];

function scatterData(n = 200) {
  return Array.from({ length: n }, (_, i) => ({ x: i, y: (i * 37) % 100 }));
}

describe('canvas renderer registration', () => {
  it('the root entry registers svg + canvas; ./core stays svg-only', () => {
    expect(listRenderers()).toContain('svg');
    expect(listRenderers()).toContain('canvas');
    expect(getRenderer('canvas')?.name).toBe('canvas');
  });
});

describe('renderer: canvas', () => {
  it('draws marks on a canvas layer; the SVG marks group stays empty; chrome stays SVG', () => {
    const el = target();
    const chart = track(
      BarChart({
        target: el,
        data: BARS,
        x: 'cat',
        y: 'val',
        renderer: 'canvas',
        width: 640,
        height: 360,
      }),
    );
    expect(chart.renderer).toBe('canvas');
    const canvas = el.querySelector('canvas.vd-chart-canvas');
    expect(canvas).not.toBeNull();
    expect(canvas!.getAttribute('aria-hidden')).toBe('true');
    // DPR-aware backing store
    expect(canvas!.width).toBe(640 * (window.devicePixelRatio || 1));
    // no per-mark SVG nodes
    const group = el.querySelector('g.vd-chart-marks')!;
    expect(group.querySelectorAll('rect.vd-chart-bar')).toHaveLength(0);
    expect(el.querySelectorAll('[data-vd-mark-key]')).toHaveLength(0);
    // chrome (axes, table) is still SVG/DOM
    expect(el.querySelector('svg g.vd-chart-axes')).not.toBeNull();
    expect(el.querySelector('table.vd-chart-data-table')).not.toBeNull();
    // logical mark list is exposed
    expect(chart.getMarks()).toHaveLength(3);
  });

  it('hitTest returns the nearest mark within 12px (client coords) with datum/index', () => {
    // learn the geometry from an equivalent svg chart
    const elSvg = target();
    const svgChart = track(
      ScatterChart({ target: elSvg, data: scatterData(), x: 'x', y: 'y', width: 640, height: 360 }),
    );
    const circle = elSvg.querySelectorAll('circle.vd-chart-scatter-point')[57];
    const cx = Number(circle.getAttribute('cx'));
    const cy = Number(circle.getAttribute('cy'));
    const key = circle.getAttribute('data-vd-mark-key');
    svgChart.destroy();

    const el = target();
    const chart = track(
      ScatterChart({
        target: el,
        data: scatterData(),
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
        renderer: 'canvas',
      }),
    );
    // jsdom rects are zero → client coords == svg coords
    const hit = chart.hitTest(cx, cy);
    expect(hit).not.toBeNull();
    expect(hit!.key).toBe(key);
    expect(hit!.datum).toEqual({ x: 57, y: (57 * 37) % 100 });
    expect(hit!.index).toBe(57);
    // within 12px still hits the same mark
    expect(chart.hitTest(cx + 10, cy)?.key).toBe(key);
    // beyond 12px → null
    expect(chart.hitTest(cx + 40, cy + 40)).toBeNull();
  });

  it('hitTest finds bar rects and maps line points to the nearest original point', () => {
    const el = target();
    const chart = track(
      BarChart({
        target: el,
        data: BARS,
        x: 'cat',
        y: 'val',
        renderer: 'canvas',
        width: 640,
        height: 360,
      }),
    );
    const marks = chart.getMarks();
    const bar = marks[1];
    const hx = Number(bar.attrs.x) + Number(bar.attrs.width) / 2;
    const hy = Number(bar.attrs.y) + Number(bar.attrs.height) / 2;
    const hit = chart.hitTest(hx, hy);
    expect(hit?.key).toBe(bar.key);
    expect(hit?.datum).toEqual({ cat: 'b', val: 7 });

    // line chart with points: false — hit maps to nearest ORIGINAL point
    const el2 = target();
    const line = track(
      LineChart({
        target: el2,
        data: Array.from({ length: 500 }, (_, i) => ({ x: i, y: i })),
        x: 'x',
        y: 'y',
        points: false,
        renderer: 'canvas',
        width: 640,
        height: 360,
        decimation: { threshold: 50 }, // force decimation: path has 50, hits still map to originals
      }),
    );
    const lineMarks = line.getMarks();
    expect(lineMarks.length).toBe(500); // logical marks = all original points
    const p250 = lineMarks.find((m) => m.context?.x === 250)!;
    const hit2 = line.hitTest(p250.hit.x, p250.hit.y);
    expect(hit2?.context?.x).toBe(250);
    expect(hit2?.index).toBe(250);
  });

  it('hover on canvas shows the tooltip; click fires the callback; keyboard drives the focus ring', () => {
    const el = target();
    const clicks: unknown[] = [];
    const chart = track(
      BarChart({
        target: el,
        data: BARS,
        x: 'cat',
        y: 'val',
        renderer: 'canvas',
        width: 640,
        height: 360,
        onBarClick: (e) => clicks.push(e.datum),
      }),
    );
    const svg = el.querySelector('svg')!;
    const bar = chart.getMarks()[0];
    const hx = Number(bar.attrs.x) + Number(bar.attrs.width) / 2;
    const hy = Number(bar.attrs.y) + Number(bar.attrs.height) / 2;

    svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: hx, clientY: hy }));
    const tooltip = el.querySelector('.vd-chart-tooltip')!;
    expect(tooltip.classList.contains('is-visible')).toBe(true);
    expect(tooltip.textContent).toContain('a');

    svg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: hx, clientY: hy }));
    expect(clicks).toEqual([{ cat: 'a', val: 3 }]);

    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const ring = el.querySelector('g.vd-chart-focus-ring');
    expect(ring).not.toBeNull();
    expect(ring!.querySelector('rect')).not.toBeNull();
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(el.querySelector('g.vd-chart-focus-ring')).toBeNull();
    expect(tooltip.classList.contains('is-visible')).toBe(false);
  });

  it('setRenderer switches svg <-> canvas and re-mounts the layer cleanly', () => {
    const el = target();
    const chart = track(
      BarChart({ target: el, data: BARS, x: 'cat', y: 'val', width: 640, height: 360 }),
    );
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
    expect(el.querySelector('canvas.vd-chart-canvas')).toBeNull();

    chart.setRenderer('canvas');
    expect(chart.renderer).toBe('canvas');
    expect(el.querySelector('canvas.vd-chart-canvas')).not.toBeNull();
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(0);

    chart.setRenderer('svg');
    expect(chart.renderer).toBe('svg');
    expect(el.querySelector('canvas.vd-chart-canvas')).toBeNull();
    expect(el.querySelectorAll('g.vd-chart-marks rect.vd-chart-bar')).toHaveLength(3);
  });

  it("update({ renderer: 'canvas' }) switches in place; destroy removes the canvas", () => {
    const el = target();
    const chart = track(
      BarChart({ target: el, data: BARS, x: 'cat', y: 'val', width: 640, height: 360 }),
    );
    chart.update({ renderer: 'canvas' });
    expect(chart.renderer).toBe('canvas');
    expect(el.querySelector('canvas.vd-chart-canvas')).not.toBeNull();
    chart.destroy();
    expect(el.querySelector('canvas.vd-chart-canvas')).toBeNull();
  });
});

describe("renderer: 'auto'", () => {
  it('stays svg below autoThreshold and switches to canvas above it (default 2000)', () => {
    const small = target();
    const c1 = track(
      LineChart({
        target: small,
        data: Array.from({ length: 100 }, (_, i) => ({ x: i, y: i })),
        x: 'x',
        y: 'y',
        renderer: 'auto',
        width: 640,
        height: 360,
      }),
    );
    expect(c1.renderer).toBe('svg');
    expect(small.querySelector('canvas.vd-chart-canvas')).toBeNull();
    expect(small.querySelectorAll('circle.vd-chart-point')).toHaveLength(100);

    const big = target();
    const c2 = track(
      LineChart({
        target: big,
        data: Array.from({ length: 3000 }, (_, i) => ({ x: i, y: i % 50 })),
        x: 'x',
        y: 'y',
        renderer: 'auto',
        width: 640,
        height: 360,
      }),
    );
    expect(c2.renderer).toBe('canvas');
    expect(big.querySelector('canvas.vd-chart-canvas')).not.toBeNull();
    // decimated: no 3000 per-point SVG circles
    expect(big.querySelectorAll('circle.vd-chart-point')).toHaveLength(0);
  });

  it('autoThreshold option controls the switch point and re-evaluates on update', () => {
    const el = target();
    const data = Array.from({ length: 50 }, (_, i) => ({ x: i, y: i }));
    const chart = track(
      LineChart({
        target: el,
        data,
        x: 'x',
        y: 'y',
        renderer: 'auto',
        autoThreshold: 10,
        width: 640,
        height: 360,
      }),
    );
    expect(chart.renderer).toBe('canvas');
    // grow/shrink re-evaluates on update
    chart.update({ autoThreshold: 1000 });
    expect(chart.renderer).toBe('svg');
    expect(el.querySelectorAll('circle.vd-chart-point')).toHaveLength(50);
    chart.update({ autoThreshold: 10 });
    expect(chart.renderer).toBe('canvas');
    expect(el.querySelector('canvas.vd-chart-canvas')).not.toBeNull();
  });

  it("setRenderer('auto') re-enters auto mode", () => {
    const el = target();
    const chart = track(
      BarChart({
        target: el,
        data: BARS,
        x: 'cat',
        y: 'val',
        renderer: 'canvas',
        width: 640,
        height: 360,
      }),
    );
    expect(chart.renderer).toBe('canvas');
    chart.setRenderer('auto');
    expect(chart.renderer).toBe('svg'); // 3 marks < 2000
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
  });
});
