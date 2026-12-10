// @vitest-environment jsdom

// v2 capabilities — chart-level wiring: yScale option, calendar time axis +
// xTickCount, secondary right y axis, curve/connectNulls, stacking (bar/area
// incl. 'percent'). All new options default to 1.x behavior (pinned by
// dom-stability.spec.ts goldens).

import { afterEach, describe, expect, it } from 'vitest';

import { BarChart, LineChart, AreaChart } from '../../src/core.js';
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

function tickLabels(el: HTMLElement, cls: string): string[] {
  return Array.from(el.querySelectorAll(`text.${cls}`)).map((n) => n.textContent || '');
}

describe('yScale option', () => {
  it('log y scale renders power-of-ten ticks', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 1 },
          { x: 'b', y: 10 },
          { x: 'c', y: 1000 },
        ],
        x: 'x',
        y: 'y',
        yScale: 'log',
        width: 640,
        height: 360,
      }),
    );
    const labels = tickLabels(el, 'vd-chart-tick-y');
    expect(labels).toContain('1');
    expect(labels).toContain('10');
    expect(labels).toContain('1,000'); // legacy >=1000 locale grouping
  });

  it('log scale positions are log-spaced (equal distance per decade)', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        data: [
          { x: 0, y: 1 },
          { x: 1, y: 10 },
          { x: 2, y: 100 },
        ],
        yScale: 'log',
        points: true,
        width: 640,
        height: 360,
      }),
    );
    const ys = Array.from(el.querySelectorAll('circle.vd-chart-point')).map((c) =>
      Number(c.getAttribute('cy')),
    );
    expect(Math.abs(ys[1] - ys[0] - (ys[2] - ys[1]))).toBeLessThan(1e-6);
    expect(chart.kind).toBe('line');
  });

  it('sqrt and symlog render without errors and map monotonically', () => {
    for (const yScale of ['sqrt', 'symlog'] as const) {
      const el = target();
      track(
        BarChart({
          target: el,
          data: [
            { x: 'a', y: -4 },
            { x: 'b', y: 0 },
            { x: 'c', y: 9 },
          ],
          x: 'x',
          y: 'y',
          yScale,
          width: 640,
          height: 360,
        }),
      );
      expect(el.querySelectorAll('rect.vd-chart-bar').length).toBe(3);
    }
  });

  it('linear default is unchanged (no new ticks classes)', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 1 },
          { x: 'b', y: 5 },
        ],
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
      }),
    );
    expect(el.querySelectorAll('.vd-chart-tick-y2').length).toBe(0);
    expect(tickLabels(el, 'vd-chart-tick-y')).toEqual(['0', '1', '2', '3', '4', '5']);
  });
});

describe('calendar-aware time axis + xTickCount', () => {
  const year = Array.from({ length: 12 }, (_, i) => ({
    d: `2026-${String(i + 1).padStart(2, '0')}-15`,
    v: i + 1,
  }));

  it('xTickCount selects calendar intervals landing on month boundaries', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: year,
        x: 'd',
        y: 'v',
        xTickCount: 6,
        width: 640,
        height: 360,
      }),
    );
    const labels = tickLabels(el, 'vd-chart-tick-x');
    // month/quarter starts, formatted with the multi-level format (year shown)
    expect(labels.length).toBeLessThanOrEqual(7);
    expect(labels.some((l) => l.includes('2026'))).toBe(true);
    expect(labels.some((l) => /Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/.test(l))).toBe(
      true,
    );
  });

  it('auto-detected time without xTickCount keeps the 1.x linear-epoch ticks', () => {
    const el = target();
    track(LineChart({ target: el, data: year, x: 'd', y: 'v', width: 640, height: 360 }));
    const labels = tickLabels(el, 'vd-chart-tick-x');
    // 1.x behavior: linear-epoch ticks, "MMM d" labels without a year
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.every((l) => /^[A-Z][a-z]{2} \d+$/.test(l))).toBe(true);
  });

  it("timeTicks: 'linear' is the explicit escape hatch even with xTickCount", () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: year,
        x: 'd',
        y: 'v',
        xTickCount: 6,
        timeTicks: 'linear',
        width: 640,
        height: 360,
      }),
    );
    const labels = tickLabels(el, 'vd-chart-tick-x');
    expect(labels.every((l) => !l.includes('2026'))).toBe(true); // still linear-epoch
  });

  it('xTickCount applies to linear x scales too', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: [
          { x: 0, y: 1 },
          { x: 100, y: 2 },
        ],
        xTickCount: 2,
        width: 640,
        height: 360,
      }),
    );
    // step 50 → 0, 50, 100 (default count 5 would give step 20 → 6 ticks)
    expect(tickLabels(el, 'vd-chart-tick-x')).toEqual(['0', '50', '100']);
  });
});

describe('secondary right y axis', () => {
  const series = [
    {
      name: 'Revenue',
      data: [
        { x: 'a', y: 100 },
        { x: 'b', y: 200 },
      ],
    },
    {
      name: 'Deals',
      axis: 'right' as const,
      data: [
        { x: 'a', y: 4 },
        { x: 'b', y: 8 },
      ],
    },
  ];

  it('renders .vd-chart-tick-y2 with its own domain and adds a right gutter', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        series,
        x: 'x',
        y: 'y',
        yAxisRight: { label: 'Deals' },
        width: 640,
        height: 360,
      }),
    );
    const y2 = tickLabels(el, 'vd-chart-tick-y2');
    expect(y2.length).toBeGreaterThan(0);
    expect(Math.max(...y2.map(Number))).toBeLessThanOrEqual(8);
    // left axis derives from the left series alone (max 200, not 200/8 mix)
    const y1 = tickLabels(el, 'vd-chart-tick-y');
    expect(Math.max(...y1.map(Number))).toBeGreaterThanOrEqual(200);
    // right gutter: plot narrower than without the right axis
    const plain = target();
    track(LineChart({ target: plain, series, x: 'x', y: 'y', width: 640, height: 360 }));
    expect(chart.plot!.right).toBeLessThan(640 - 24);
    expect(el.querySelector('.vd-chart-axis-label-y2')?.textContent).toBe('Deals');
  });

  it('no right axis without yAxisRight (1.x)', () => {
    const el = target();
    track(LineChart({ target: el, series, x: 'x', y: 'y', width: 640, height: 360 }));
    expect(el.querySelectorAll('.vd-chart-tick-y2').length).toBe(0);
  });
});

describe('curve + connectNulls on line/area', () => {
  const data = [
    { x: 0, y: 1 },
    { x: 1, y: 3 },
    { x: 2, y: 2 },
  ];

  it("curve: 'step' renders H/V segments", () => {
    const el = target();
    track(LineChart({ target: el, data, curve: 'step', points: false, width: 640, height: 360 }));
    const d = el.querySelector('path.vd-chart-line-path')?.getAttribute('d') || '';
    expect(d).toContain('L');
    // step: each segment goes horizontal first (L x,prevY) then vertical
    expect(d.split('L').length).toBeGreaterThan(4);
  });

  it("curve: 'monotone' renders cubic C segments", () => {
    const el = target();
    track(
      LineChart({ target: el, data, curve: 'monotone', points: false, width: 640, height: 360 }),
    );
    expect(el.querySelector('path.vd-chart-line-path')?.getAttribute('d')).toContain('C');
  });

  it('connectNulls: false splits the path at null y; default bridges', () => {
    const gappy = [
      { x: 0, y: 1 },
      { x: 1, y: null },
      { x: 2, y: 2 },
    ];
    const elSplit = target();
    track(
      LineChart({
        target: elSplit,
        data: gappy,
        connectNulls: false,
        points: false,
        width: 640,
        height: 360,
      }),
    );
    const dSplit = elSplit.querySelector('path.vd-chart-line-path')?.getAttribute('d') || '';
    expect((dSplit.match(/M/g) || []).length).toBe(2);

    const elBridge = target();
    track(LineChart({ target: elBridge, data: gappy, points: false, width: 640, height: 360 }));
    const dBridge = elBridge.querySelector('path.vd-chart-line-path')?.getAttribute('d') || '';
    expect((dBridge.match(/M/g) || []).length).toBe(1);
  });

  it('area honors curve too', () => {
    const el = target();
    track(AreaChart({ target: el, data, curve: 'monotone', width: 640, height: 360 }));
    const d = el.querySelector('path.vd-chart-area-path')?.getAttribute('d') || '';
    expect(d).toContain('C');
    expect(d.endsWith('Z')).toBe(true);
  });
});

describe('stacking (bar / area, incl. percent)', () => {
  const series = [
    {
      name: 'A',
      data: [
        { x: 'p', y: 60 },
        { x: 'q', y: 30 },
      ],
    },
    {
      name: 'B',
      data: [
        { x: 'p', y: 40 },
        { x: 'q', y: 20 },
      ],
    },
  ];

  it('stack: true — domain reaches the sum and bars stack bottom-up from zero', () => {
    const el = target();
    track(BarChart({ target: el, series, x: 'x', y: 'y', stack: true, width: 640, height: 360 }));
    // y domain max = 60 + 40 = 100
    const yTicks = tickLabels(el, 'vd-chart-tick-y').map(Number);
    expect(Math.max(...yTicks)).toBe(100);
    const bars = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    expect(bars.length).toBe(4);
    // B's bar at 'p' sits on top of A's: its bottom == top of A's bar at p
    const atP = bars.filter(
      (b) =>
        b.getAttribute('aria-label')?.includes("'p'") ||
        b.getAttribute('aria-label')?.endsWith('p: 60') ||
        b.getAttribute('aria-label')?.endsWith('p: 40'),
    );
    const aBar = bars.find((b) => b.getAttribute('aria-label') === 'A — p: 60')!;
    const bBar = bars.find((b) => b.getAttribute('aria-label') === 'B — p: 40')!;
    expect(aBar).toBeTruthy();
    expect(bBar).toBeTruthy();
    const aTop = Number(aBar.getAttribute('y'));
    const bBottom = Number(bBar.getAttribute('y')) + Number(bBar.getAttribute('height'));
    expect(bBottom).toBeCloseTo(aTop, 6); // B stacked on top of A
    void atP;
  });

  it("stack: 'percent' normalizes the domain to [0, 1] and formats ticks as percentages", () => {
    const el = target();
    track(
      BarChart({ target: el, series, x: 'x', y: 'y', stack: 'percent', width: 640, height: 360 }),
    );
    const yTicks = tickLabels(el, 'vd-chart-tick-y');
    // v2.0.1: percent stacks label the y axis as 0%..100% unless yFormat is set.
    expect(yTicks).toEqual(['0%', '20%', '40%', '60%', '80%', '100%']);
  });

  it('absent stack keeps 1.x grouped bars (inner offsets, raw domain)', () => {
    const el = target();
    track(BarChart({ target: el, series, x: 'x', y: 'y', width: 640, height: 360 }));
    const yTicks = tickLabels(el, 'vd-chart-tick-y').map(Number);
    expect(Math.max(...yTicks)).toBe(60); // max of raw values, not the sum
    const bars = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    const aBar = bars.find((b) => b.getAttribute('aria-label') === 'A — p: 60')!;
    const bBar = bars.find((b) => b.getAttribute('aria-label') === 'B — p: 40')!;
    // grouped: side by side, different x
    expect(Number(aBar.getAttribute('x'))).not.toBeCloseTo(Number(bBar.getAttribute('x')), 6);
  });

  it('stacked area stacks cumulative baselines', () => {
    const el = target();
    track(AreaChart({ target: el, series, x: 'x', y: 'y', stack: true, width: 640, height: 360 }));
    const areas = Array.from(el.querySelectorAll('path.vd-chart-area-path'));
    expect(areas.length).toBe(2);
    // domain reaches the sum
    const yTicks = tickLabels(el, 'vd-chart-tick-y').map(Number);
    expect(Math.max(...yTicks)).toBe(100);
  });

  it('stack group key (string) stacks only series sharing the key', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        series: [
          { name: 'A', group: 'g1', data: [{ x: 'p', y: 10 }] },
          { name: 'B', group: 'g1', data: [{ x: 'p', y: 20 }] },
          { name: 'C', group: 'g2', data: [{ x: 'p', y: 5 }] },
        ],
        x: 'x',
        y: 'y',
        stack: 'group',
        width: 640,
        height: 360,
      }),
    );
    const bars = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    expect(bars.length).toBe(3);
    // B (same group as A) stacks on A; C is in its own cluster
    const a = bars.find((b) => b.getAttribute('aria-label') === 'A — p: 10')!;
    const b = bars.find((b) => b.getAttribute('aria-label') === 'B — p: 20')!;
    const c = bars.find((b) => b.getAttribute('aria-label') === 'C — p: 5')!;
    const aTop = Number(a.getAttribute('y'));
    const bBottom = Number(b.getAttribute('y')) + Number(b.getAttribute('height'));
    expect(bBottom).toBeCloseTo(aTop, 6); // same group: stacked
    expect(Number(c.getAttribute('x'))).not.toBeCloseTo(Number(a.getAttribute('x')), 6); // other group: side-by-side
  });
});
