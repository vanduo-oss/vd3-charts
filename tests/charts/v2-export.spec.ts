// @vitest-environment jsdom

// v2 capabilities — export APIs: toSVG() (standalone SVG string with inlined
// theme), toCSV() (locale-formatted data table as CSV). toPNG() needs a real
// browser rasterizer and is covered by the Playwright e2e spec.

import { afterEach, describe, expect, it } from 'vitest';

import { BarChart, LineChart, setNumberFormatter } from '../../src/core.js';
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
  setNumberFormatter(null);
  instances.splice(0).forEach((chart) => chart.destroy());
  document.body.replaceChildren();
});

const data = [
  { cat: 'a', val: 3 },
  { cat: 'b', val: 7 },
];

describe('toSVG', () => {
  it('returns a standalone SVG string with the theme inlined and interactive attrs stripped', () => {
    const chart = track(
      BarChart({
        target: target(),
        data,
        x: 'cat',
        y: 'val',
        title: 'Sales',
        width: 640,
        height: 360,
      }),
    );
    const svg = chart.toSVG();
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('<style>');
    expect(svg).toContain('--vd-chart-1:');
    expect(svg).toContain('vd-chart-bar');
    // interactive-only attributes stripped from the export
    expect(svg).not.toContain('data-vd-mark-key');
    expect(svg).not.toContain('tabindex');
    // title preserved
    expect(svg).toContain('Sales');
  });

  it('returns "" when nothing is rendered', () => {
    const chart = track(BarChart({ target: target(), data: [], x: 'cat', y: 'val' }));
    // empty chart still has an svg shell; a destroyed chart has none
    chart.destroy();
    expect(chart.toSVG()).toBe('');
  });
});

describe('toCSV', () => {
  it('serializes the data table as CSV', () => {
    const chart = track(
      BarChart({ target: target(), data, x: 'cat', y: 'val', width: 640, height: 360 }),
    );
    expect(chart.toCSV()).toBe('Category,Value\na,3\nb,7');
  });

  it('escapes commas/quotes/newlines and honors the active locale formatting', () => {
    const chart = track(
      BarChart({
        target: target(),
        data: [
          { cat: 'a, "x"', val: 1234.5 },
          { cat: 'line\nbreak', val: 2 },
        ],
        x: 'cat',
        y: 'val',
        locale: 'de-DE',
        width: 640,
        height: 360,
      }),
    );
    const csv = chart.toCSV();
    expect(csv).toContain('"a, ""x"""');
    expect(csv).toContain('"line\nbreak"');
    expect(csv).toContain('1.234,5'); // de-DE number formatting in table cells
  });

  it('uses the global number formatter override when installed', () => {
    setNumberFormatter((v: number) => `~${v}~`);
    const chart = track(
      BarChart({ target: target(), data, x: 'cat', y: 'val', width: 640, height: 360 }),
    );
    expect(chart.toCSV()).toBe('Category,Value\na,~3~\nb,~7~');
  });

  it('multi-series charts export one column per series', () => {
    const chart = track(
      LineChart({
        target: target(),
        series: [
          { name: 'A', data: [{ x: 1, y: 2 }] },
          { name: 'B', data: [{ x: 1, y: 5 }] },
        ],
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
      }),
    );
    expect(chart.toCSV()).toBe('X,A,B\n1,2,5');
  });
});

describe('toPNG', () => {
  it('exposes an async toPNG({ scale, background }) (rasterization covered by e2e)', () => {
    const chart = track(
      BarChart({ target: target(), data, x: 'cat', y: 'val', width: 640, height: 360 }),
    );
    expect(typeof chart.toPNG).toBe('function');
    // jsdom cannot rasterize blob URLs; the real rasterization (non-blank PNG)
    // is asserted in the Playwright e2e. Here we only assert a promise is
    // returned and never throws synchronously.
    const pending = chart.toPNG({ scale: 2 });
    expect(pending).toBeInstanceOf(Promise);
    pending.catch(() => {}); // jsdom may never settle; ignore
  });
});
