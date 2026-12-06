// @vitest-environment jsdom

// v2 performance — streaming: appendData / prependData / maxPoints ring
// buffer. Appends grow the domain (keyed partial update, no full mark
// rebuild), maxPoints caps the buffer by dropping from the opposite end, and
// focus is preserved across streamed updates.

import { afterEach, describe, expect, it } from 'vitest';

import { BarChart, LineChart } from '../../src/core.js';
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

function rows(from: number, to: number) {
  return Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y: (from + i) % 10 }));
}

describe('streaming data API', () => {
  it('appendData grows the data and the domain, reusing mark nodes (keyed update)', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        data: rows(0, 9),
        x: 'x',
        y: 'y',
        decimation: false,
        width: 640,
        height: 360,
      }),
    );
    const before = Array.from(el.querySelectorAll('circle.vd-chart-point'));
    expect(before).toHaveLength(10);

    chart.appendData(rows(10, 19));
    expect(chart.options.data).toHaveLength(20);
    const after = Array.from(el.querySelectorAll('circle.vd-chart-point'));
    expect(after).toHaveLength(20);
    // the first 10 marks are the SAME nodes (partial update, not a rebuild)
    after.slice(0, 10).forEach((node, i) => expect(node).toBe(before[i]));
    // domain grew: last x is 19
    const domain = chart.interactionScales!.xInfo.scale.domain();
    expect(domain[1]).toBeGreaterThanOrEqual(19);
  });

  it('maxPoints caps appends by dropping from the front (ring buffer)', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        data: rows(0, 99),
        x: 'x',
        y: 'y',
        maxPoints: 5000,
        width: 640,
        height: 360,
      }),
    );
    // append 6000 rows in batches
    for (let start = 100; start < 6100; start += 1000) {
      chart.appendData(rows(start, Math.min(start + 999, 6099)));
    }
    expect(chart.options.data).toHaveLength(5000);
    // shows the LAST 5000: x from 1100..6099
    expect((chart.options.data as Array<{ x: number }>)[0].x).toBe(1100);
    expect((chart.options.data as Array<{ x: number }>)[4999].x).toBe(6099);
    // the x domain spans the kept window (nice-rounded: 1100..6099 → 1000..6100)
    const domain = chart.interactionScales!.xInfo.scale.domain();
    expect(domain[0]).toBeLessThanOrEqual(1100);
    expect(domain[1]).toBeGreaterThanOrEqual(6099);
  });

  it('per-call maxPoints overrides the option', () => {
    const el = target();
    const chart = track(
      LineChart({ target: el, data: rows(0, 9), x: 'x', y: 'y', width: 640, height: 360 }),
    );
    chart.appendData(rows(10, 29), { maxPoints: 15 });
    expect(chart.options.data).toHaveLength(15);
    expect((chart.options.data as Array<{ x: number }>)[0].x).toBe(15);
  });

  it('prependData drops from the opposite (trailing) end under maxPoints', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        data: rows(100, 199),
        x: 'x',
        y: 'y',
        maxPoints: 150,
        width: 640,
        height: 360,
      }),
    );
    chart.prependData(rows(0, 99)); // 200 total → keep first 150 → x 0..149
    expect(chart.options.data).toHaveLength(150);
    expect((chart.options.data as Array<{ x: number }>)[0].x).toBe(0);
    expect((chart.options.data as Array<{ x: number }>)[149].x).toBe(149);
  });

  it('update({ data }) honors the maxPoints option (keeps the tail)', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        data: rows(0, 9),
        x: 'x',
        y: 'y',
        maxPoints: 5,
        width: 640,
        height: 360,
      }),
    );
    chart.update({ data: rows(0, 19) });
    expect(chart.options.data).toHaveLength(5);
    expect((chart.options.data as Array<{ x: number }>)[0].x).toBe(15);
  });

  it('focus is preserved across a streamed append that keeps the focused mark', () => {
    const el = target();
    const chart = track(
      BarChart({
        target: el,
        data: rows(0, 9).map((r) => ({ id: r.x, cat: String(r.x), val: r.y })),
        x: 'cat',
        y: 'val',
        width: 640,
        height: 360,
      }),
    );
    const bars = el.querySelectorAll('rect.vd-chart-bar');
    const focused = bars[3] as HTMLElement; // id 3
    focused.focus();
    const key = focused.getAttribute('data-vd-mark-key');
    chart.appendData(rows(10, 15).map((r) => ({ id: r.x, cat: String(r.x), val: r.y })));
    const active = document.activeElement as Element | null;
    expect(active?.getAttribute('data-vd-mark-key')).toBe(key);
  });

  it('streaming works on bar charts too (marks diffed, domain expanded)', () => {
    const el = target();
    const chart = track(
      BarChart({
        target: el,
        data: [
          { id: 'a', cat: 'A', val: 1 },
          { id: 'b', cat: 'B', val: 2 },
        ],
        x: 'cat',
        y: 'val',
        width: 640,
        height: 360,
      }),
    );
    const before = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    chart.appendData([
      { id: 'c', cat: 'C', val: 3 },
      { id: 'd', cat: 'D', val: 4 },
    ]);
    const after = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    expect(after).toHaveLength(4);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(chart.getMarks()).toHaveLength(4);
  });
});
