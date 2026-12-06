// @vitest-environment jsdom

// v2 performance — LTTB decimation wiring on line/area/scatter: above
// `decimation.threshold` the drawn path/point marks are decimated (first/last
// and the global peak kept), while tooltips map back to original points and
// the data table keeps every row. `decimation: false` disables it.

import { afterEach, describe, expect, it } from 'vitest';

import { AreaChart, LineChart, ScatterChart } from '../../src/core.js';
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

/** 10k points with one extreme spike (global max) and one deep min. */
function bigData(n = 10_000) {
  return Array.from({ length: n }, (_, i) => ({
    x: i,
    y: i === 5_000 ? 1_000_000 : i === 2_500 ? -1_000_000 : Math.sin(i / 50) * 100 + (i % 17),
  }));
}

function pathPointCount(d: string): number {
  return d.split(/[ML]/).filter(Boolean).length;
}

describe('LTTB decimation wiring (line/area/scatter)', () => {
  it('10k-point line chart draws at most threshold points in the path and keeps first/last/peak', () => {
    const el = target();
    track(LineChart({ target: el, data: bigData(), x: 'x', y: 'y', width: 640, height: 360 }));
    const d = el.querySelector('path.vd-chart-line-path')!.getAttribute('d')!;
    expect(pathPointCount(d)).toBeLessThanOrEqual(2000);
    const circles = el.querySelectorAll('circle.vd-chart-point');
    expect(circles.length).toBeLessThanOrEqual(2000);
    // the global maximum point is among the drawn circles (peak preserved)
    const labels = Array.from(circles).map((c) => c.getAttribute('aria-label')!);
    expect(labels.some((l) => l.includes('1,000,000') || l.includes('1000000'))).toBe(true);
    // first and last x values are drawn
    expect(labels.some((l) => l.startsWith('0:'))).toBe(true);
    expect(labels.some((l) => l.startsWith('9,999:') || l.startsWith('9999:'))).toBe(true);
  });

  it('tooltip on a decimated mark maps to the original datum', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: bigData(),
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
        tooltip: (d: Record<string, unknown>) => `orig x=${d.x} y=${d.y}`,
      }),
    );
    const circle = el.querySelector('circle.vd-chart-point')!;
    circle.dispatchEvent(new Event('pointerenter', { bubbles: true }));
    const tooltip = el.querySelector('.vd-chart-tooltip')!;
    expect(tooltip.classList.contains('is-visible')).toBe(true);
    expect(tooltip.textContent).toMatch(/^orig x=\d+ y=-?\d/);
  });

  it('decimation: false disables decimation above the default threshold', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: bigData(3000),
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
        decimation: false,
      }),
    );
    expect(el.querySelectorAll('circle.vd-chart-point')).toHaveLength(3000);
    expect(pathPointCount(el.querySelector('path.vd-chart-line-path')!.getAttribute('d')!)).toBe(
      3000,
    );
  });

  it('{ threshold } overrides the default', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: bigData(3000),
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
        decimation: { threshold: 100 },
      }),
    );
    expect(el.querySelectorAll('circle.vd-chart-point').length).toBeLessThanOrEqual(100);
    expect(
      pathPointCount(el.querySelector('path.vd-chart-line-path')!.getAttribute('d')!),
    ).toBeLessThanOrEqual(100);
  });

  it('below the threshold nothing changes (no decimation)', () => {
    const el = target();
    track(LineChart({ target: el, data: bigData(1500), x: 'x', y: 'y', width: 640, height: 360 }));
    expect(el.querySelectorAll('circle.vd-chart-point')).toHaveLength(1500);
  });

  it('area chart decimates both the area and the line path', () => {
    const el = target();
    track(AreaChart({ target: el, data: bigData(), x: 'x', y: 'y', width: 640, height: 360 }));
    // area path adds 2 baseline closing points on top of the decimated points
    expect(
      pathPointCount(el.querySelector('path.vd-chart-area-path')!.getAttribute('d')!),
    ).toBeLessThanOrEqual(2002);
    expect(
      pathPointCount(el.querySelector('path.vd-chart-line-path')!.getAttribute('d')!),
    ).toBeLessThanOrEqual(2000);
  });

  it('scatter decimates the drawn points; the full dataset stays in options.data (table rows are capped)', () => {
    const el = target();
    const chart = track(
      ScatterChart({ target: el, data: bigData(), x: 'x', y: 'y', width: 640, height: 360 }),
    );
    expect(el.querySelectorAll('circle.vd-chart-scatter-point').length).toBeLessThanOrEqual(2000);
    // original data is untouched (tooltip/hit-test map to these); the rendered
    // table is capped at the default 1000 rows for a11y/perf sanity
    expect((chart.options.data as unknown[]).length).toBe(10_000);
    expect(chart.lastTable?.rows.length).toBe(1000);
  });

  it('multi-series line decimates each series path', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        series: [
          { name: 'A', data: bigData() },
          { name: 'B', data: bigData().map((d) => ({ ...d, y: -d.y })) },
        ],
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
      }),
    );
    const paths = el.querySelectorAll('path.vd-chart-line-path');
    expect(paths).toHaveLength(2);
    paths.forEach((p) => {
      expect(pathPointCount(p.getAttribute('d')!)).toBeLessThanOrEqual(2000);
    });
  });
});
