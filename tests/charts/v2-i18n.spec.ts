// @vitest-environment jsdom

// v2 capabilities — i18n / RTL / palettes: `locale` threaded into all Intl
// output (ticks, labels, tooltips, aria-labels, data table) + setNumberFormatter
// global override; direction: 'rtl' mirrors the axis side; palette
// 'colorblind' | string[] overrides categorical colors.

import { afterEach, describe, expect, it } from 'vitest';

import { BarChart, LineChart, DonutChart, setNumberFormatter } from '../../src/core.js';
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

describe('locale option', () => {
  it('formats tick labels, data labels, aria-labels and the data table with the locale', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [{ x: 'a', y: 1234.5 }],
        x: 'x',
        y: 'y',
        yMin: 0,
        yMax: 1000,
        yTickCount: 2,
        dataLabels: true,
        locale: 'de-DE',
        width: 640,
        height: 360,
      }),
    );
    const yTicks = Array.from(el.querySelectorAll('text.vd-chart-tick-y')).map(
      (n) => n.textContent,
    );
    expect(yTicks).toContain('1.000'); // German thousands separator
    const label = el.querySelector('text.vd-chart-data-label');
    expect(label?.textContent).toBe('1.234,5');
    const bar = el.querySelector('rect.vd-chart-bar');
    expect(bar?.getAttribute('aria-label')).toContain('1.234,5');
    const table = el.querySelector('table.vd-chart-data-table');
    expect(table?.textContent).toContain('1.234,5');
  });

  it('default (no locale) keeps the 1.x formatting', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [{ x: 'a', y: 1234.5 }],
        x: 'x',
        y: 'y',
        dataLabels: true,
        width: 640,
        height: 360,
      }),
    );
    expect(el.querySelector('text.vd-chart-data-label')?.textContent).toBe('1,234.5'); // 1.x legacy locale grouping
  });

  it('setNumberFormatter overrides number output globally until cleared', () => {
    setNumberFormatter((v: number) => `${v} units`);
    const el = target();
    track(
      BarChart({
        target: el,
        data: [{ x: 'a', y: 5 }],
        x: 'x',
        y: 'y',
        dataLabels: true,
        locale: 'de-DE', // global override wins over locale
        width: 640,
        height: 360,
      }),
    );
    expect(el.querySelector('text.vd-chart-data-label')?.textContent).toBe('5 units');
    setNumberFormatter(null);
    const el2 = target();
    track(
      BarChart({
        target: el2,
        data: [{ x: 'a', y: 1234.5 }],
        x: 'x',
        y: 'y',
        dataLabels: true,
        locale: 'de-DE',
        width: 640,
        height: 360,
      }),
    );
    expect(el2.querySelector('text.vd-chart-data-label')?.textContent).toBe('1.234,5');
  });

  it('locale formats date ticks on time axes', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: [
          { d: '2026-01-15', v: 1 },
          { d: '2026-03-15', v: 2 },
          { d: '2026-05-15', v: 3 },
        ],
        x: 'd',
        y: 'v',
        xTickCount: 4,
        locale: 'de-DE',
        width: 640,
        height: 360,
      }),
    );
    const labels = Array.from(el.querySelectorAll('text.vd-chart-tick-x')).map(
      (n) => n.textContent || '',
    );
    // German month abbreviations include the year in the calendar multi-level format
    expect(labels.some((l) => l.includes('2026'))).toBe(true);
    expect(labels.some((l) => /\d{1,2}/.test(l))).toBe(true);
  });

  it('donut center label and table honor the locale', () => {
    const el = target();
    track(
      DonutChart({
        target: el,
        data: [
          { label: 'a', value: 1234.5 },
          { label: 'b', value: 1 },
        ],
        label: 'label',
        value: 'value',
        locale: 'de-DE',
        width: 640,
        height: 360,
      }),
    );
    expect(el.querySelector('table.vd-chart-data-table')?.textContent).toContain('1.234,5');
  });
});

describe('direction: rtl', () => {
  it('mirrors the y axis to the right and marks the svg .vd-chart-rtl', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 1 },
          { x: 'b', y: 2 },
        ],
        x: 'x',
        y: 'y',
        direction: 'rtl',
        yAxis: { label: 'Val' },
        width: 640,
        height: 360,
      }),
    );
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('class')).toContain('vd-chart-rtl');
    const yTick = el.querySelector('text.vd-chart-tick-y')!;
    expect(yTick.getAttribute('text-anchor')).toBe('start');
    expect(Number(yTick.getAttribute('x'))).toBeGreaterThan(320); // right side
  });

  it('ltr default keeps the y axis on the left', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 1 },
          { x: 'b', y: 2 },
        ],
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
      }),
    );
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('class')).not.toContain('vd-chart-rtl');
    expect(el.querySelector('text.vd-chart-tick-y')?.getAttribute('text-anchor')).toBe('end');
  });
});

describe('palette option', () => {
  const data = [
    { x: 'a', y: 1 },
    { x: 'b', y: 2 },
    { x: 'c', y: 3 },
  ];

  it("palette: 'colorblind' uses the Okabe–Ito set", () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data,
        x: 'x',
        y: 'y',
        palette: 'colorblind',
        width: 640,
        height: 360,
      }),
    );
    const fills = Array.from(el.querySelectorAll('rect.vd-chart-bar')).map((r) =>
      r.getAttribute('fill'),
    );
    expect(fills[0]).toBe('#E69F00');
    expect(fills[1]).toBe('#56B4E9');
    expect(fills[2]).toBe('#009E73');
  });

  it('palette: string[] overrides per index', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data,
        x: 'x',
        y: 'y',
        palette: ['#111111', '#222222'],
        width: 640,
        height: 360,
      }),
    );
    const fills = Array.from(el.querySelectorAll('rect.vd-chart-bar')).map((r) =>
      r.getAttribute('fill'),
    );
    expect(fills).toEqual(['#111111', '#222222', '#111111']); // wraps
  });

  it('default palette unchanged (1.x colors)', () => {
    const el = target();
    track(BarChart({ target: el, data, x: 'x', y: 'y', width: 640, height: 360 }));
    expect(el.querySelector('rect.vd-chart-bar')?.getAttribute('fill')).toBe('#5c7cfa');
  });
});
