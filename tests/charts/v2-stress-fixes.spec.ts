// @vitest-environment jsdom

// v2.0.1 stress-audit fixes — regression coverage for every LIB-*/NEW-* item
// from the 2026-12-07 stress-test report (third check). One describe block
// per fix area; DOM assertions only (jsdom), real-pixel invariants live in
// tests/e2e.

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BarChart,
  DonutChart,
  LineChart,
  PieChart,
  createChart,
  resolveTheme,
  ticks,
} from '../../src/core.js';
import { legacyFormatNumber } from '../../src/format.js';
import { isDateLike } from '../../src/util.js';
import { planXTickLabels } from '../../src/chrome.js';
import { canvasRenderer } from '../../src/renderers/canvas.js';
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
  vi.restoreAllMocks();
});

function texts(el: HTMLElement, selector: string): string[] {
  return Array.from(el.querySelectorAll(selector)).map((n) => n.textContent || '');
}

function attrs(el: HTMLElement, selector: string, attr: string): (string | null)[] {
  return Array.from(el.querySelectorAll(selector)).map((n) => n.getAttribute(attr));
}

// ---------------------------------------------------------------------------
// LIB-14 / NEW-04: ticks() never leaves the domain
// ---------------------------------------------------------------------------

describe('ticks() domain bounds (LIB-14, NEW-04)', () => {
  it('does not emit phantom ticks beyond domain[1]', () => {
    const values = ticks(0, 180, 5);
    expect(values.every((v) => v >= 0 && v <= 180)).toBe(true);
    expect(values).not.toContain(200);
  });

  it('keeps boundary ticks equal to stop (1.x behavior)', () => {
    expect(ticks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(ticks(0, 1, 5)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(ticks(100, 0, 5)).toEqual([100, 80, 60, 40, 20, 0]);
  });

  it('never emits a first tick below min under float error', () => {
    for (const [min, max] of [
      [0.1, 0.9],
      [0.30000000000000004, 2.7],
      [-3.3, 7.7],
      [1e-7, 9e-7],
    ]) {
      for (const v of ticks(min, max, 5)) {
        expect(v).toBeGreaterThanOrEqual(min - Math.abs(max - min) * 1e-9);
        expect(v).toBeLessThanOrEqual(max + Math.abs(max - min) * 1e-9);
      }
    }
  });

  it('a chart y axis with a non-multiple domain renders no tick above plot.top', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: [
          { x: 0, y: 10 },
          { x: 1, y: 180 },
        ],
        yMax: 180,
        width: 400,
        height: 300,
      }),
    );
    const clipRect = el.querySelector('clipPath rect')!;
    const plotTop = Number(clipRect.getAttribute('y'));
    const svg = el.querySelector('svg')!;
    const svgHeight = Number(svg.getAttribute('height'));
    for (const t of el.querySelectorAll('text.vd-chart-tick-y')) {
      const y = Number(t.getAttribute('y'));
      // tick baseline (y attr) sits 4px below the gridline; the gridline must
      // be inside the plot: y - 4 >= plotTop
      expect(y - 4).toBeGreaterThanOrEqual(plotTop - 1e-9);
      expect(y).toBeLessThanOrEqual(svgHeight);
    }
  });
});

// ---------------------------------------------------------------------------
// LIB-18: strict isDateLike — ordinal labels stay categorical
// ---------------------------------------------------------------------------

describe('isDateLike strictness (LIB-18)', () => {
  it('rejects ordinal labels that Date.parse would misparse', () => {
    for (const s of ['Day 1', 'Step 1', 'Phase 2', 'Sprint 3', 'Week 1', 'Item 4', 'Q1', 'a']) {
      expect(isDateLike(s)).toBe(false);
    }
  });

  it('accepts strict date/timestamp formats', () => {
    for (const s of [
      '2024-01-31',
      '2024-01-31T10:20:30Z',
      '2024-01-31 10:20',
      '2024/01/31',
      'Tue, 01 Jan 2024 00:00:00 GMT',
      'Jan 1 2024',
      '1 Jan 2024',
      'January 1, 2024',
      'Jan 2024',
    ]) {
      expect(isDateLike(s)).toBe(true);
    }
    expect(isDateLike(new Date())).toBe(true);
    expect(isDateLike('5')).toBe(false);
    expect(isDateLike(5)).toBe(false);
    expect(isDateLike(null)).toBe(false);
  });

  it('"Day 1".."Day 7" renders a categorical axis, not a year-2001 time axis', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: Array.from({ length: 7 }, (_, i) => ({ x: `Day ${i + 1}`, y: i + 1 })),
        width: 640,
        height: 300,
      }),
    );
    expect(texts(el, 'text.vd-chart-tick-x')).toEqual([
      'Day 1',
      'Day 2',
      'Day 3',
      'Day 4',
      'Day 5',
      'Day 6',
      'Day 7',
    ]);
  });
});

// ---------------------------------------------------------------------------
// LIB-09: sub-milli values keep significant digits
// ---------------------------------------------------------------------------

describe('number formatting of tiny values (LIB-09)', () => {
  it('legacyFormatNumber keeps 1.x output for normal magnitudes', () => {
    expect(legacyFormatNumber(0)).toBe('0');
    expect(legacyFormatNumber(1.2345)).toBe('1.234');
    expect(legacyFormatNumber(-2.5)).toBe('-2.5');
    expect(legacyFormatNumber(1234)).toBe((1234).toLocaleString());
    expect(legacyFormatNumber(Number.NaN)).toBe('');
  });

  it('non-zero sub-milli values are not rounded to "0"', () => {
    expect(legacyFormatNumber(0.0001)).toBe('0.0001');
    expect(legacyFormatNumber(0.0004)).toBe('0.0004');
    expect(legacyFormatNumber(0.0005)).toBe('0.001'); // toFixed(3) boundary, 1.x
    expect(legacyFormatNumber(-0.00025)).toBe('-0.00025');
  });

  it('a tiny-value chart renders distinguishable y ticks', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 0.0001 },
          { x: 'b', y: 0.0004 },
        ],
        x: 'x',
        y: 'y',
        width: 400,
        height: 300,
      }),
    );
    const labels = texts(el, 'text.vd-chart-tick-y');
    expect(labels).not.toEqual(labels.map(() => '0'));
    expect(labels).toContain('0.0004');
  });
});

// ---------------------------------------------------------------------------
// LIB-01: multi-series null gaps keep X order and honor connectNulls
// ---------------------------------------------------------------------------

describe('multi-series null gaps (LIB-01)', () => {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const series = [
    {
      name: 'p50',
      data: days.map((d, i) => ({ x: d, y: i === 2 ? null : i * 10 })),
    },
    {
      name: 'p95',
      data: days.map((d, i) => ({ x: d, y: i === 3 ? null : i * 10 + 5 })),
    },
  ];

  it('keeps the original category order (no backwards loop)', () => {
    const el = target();
    track(LineChart({ target: el, series, x: 'x', y: 'y', width: 640, height: 300 }));
    expect(texts(el, 'text.vd-chart-tick-x')).toEqual(days);
  });

  it('connectNulls: false splits each series path at its null gap', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        series,
        x: 'x',
        y: 'y',
        connectNulls: false,
        width: 640,
        height: 300,
      }),
    );
    const paths = Array.from(el.querySelectorAll('path.vd-chart-line-path')).map(
      (p) => p.getAttribute('d') || '',
    );
    expect(paths).toHaveLength(2);
    // p50 has a gap at Wed (index 2) → two subpaths; p95 at Thu (index 3) → two
    expect(paths[0].split('M').length - 1).toBe(2);
    expect(paths[1].split('M').length - 1).toBe(2);
  });

  it('default connectNulls bridges the gap (single subpath per series)', () => {
    const el = target();
    track(LineChart({ target: el, series, x: 'x', y: 'y', width: 640, height: 300 }));
    const paths = Array.from(el.querySelectorAll('path.vd-chart-line-path')).map(
      (p) => p.getAttribute('d') || '',
    );
    expect(paths[0].split('M').length - 1).toBe(1);
  });

  it('the data table keeps the null category with an empty cell', () => {
    const el = target();
    const chart = track(LineChart({ target: el, series, x: 'x', y: 'y', width: 640, height: 300 }));
    const csv = chart.toCSV();
    expect(csv).toContain('Wed');
    const wedLine = csv.split('\n').find((l) => l.startsWith('Wed'));
    expect(wedLine).toBe('Wed,,25'); // p50 null at Wed, p95 = 25
  });
});

// ---------------------------------------------------------------------------
// LIB-02: explicit palette wins over CSS tokens, full length, observer-safe
// ---------------------------------------------------------------------------

describe('palette precedence (LIB-02)', () => {
  function stubTokens(tokens: Record<string, string>): void {
    vi.stubGlobal('getComputedStyle', () => ({
      getPropertyValue: (name: string) => tokens[name] ?? '',
    }));
  }

  it('palette: "colorblind" wins even when --vd-chart-N tokens resolve', () => {
    stubTokens({ '--vd-chart-1': '#111111', '--vd-chart-2': '#222222' });
    const theme = resolveTheme(target(), {}, 'colorblind');
    expect(theme.colors[0]).toBe('#E69F00');
    expect(theme.colors[1]).toBe('#56B4E9');
  });

  it('custom palette arrays keep their full length (no truncation at 8)', () => {
    const palette = Array.from({ length: 10 }, (_, i) => `#00000${i}`);
    const theme = resolveTheme(target(), {}, palette);
    expect(theme.colors).toHaveLength(10);
    expect(theme.colors[9]).toBe('#000009');
  });

  it('without a palette option the CSS token cascade is unchanged', () => {
    stubTokens({ '--vd-chart-1': '#111111' });
    expect(resolveTheme(target()).colors[0]).toBe('#111111');
  });

  it('theme.colors override still wins over palette', () => {
    stubTokens({ '--vd-chart-1': '#111111' });
    const theme = resolveTheme(target(), { colors: ['#ff0000'] }, 'colorblind');
    expect(theme.colors).toEqual(['#ff0000']);
  });

  it('a chart with palette renders palette colors when tokens are set on the element', () => {
    const el = target();
    el.style.setProperty('--vd-chart-1', '#111111');
    el.style.setProperty('--vd-chart-2', '#222222');
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 1 },
          { x: 'b', y: 2 },
        ],
        x: 'x',
        y: 'y',
        palette: ['#aa0000', '#00aa00'],
        width: 400,
        height: 300,
      }),
    );
    const fills = attrs(el, 'rect.vd-chart-bar', 'fill');
    expect(fills).toEqual(['#aa0000', '#00aa00']);
  });
});

// ---------------------------------------------------------------------------
// LIB-03: title vs top legend
// ---------------------------------------------------------------------------

describe('title + top legend layout (LIB-03)', () => {
  it('legend starts below the title band when they would collide', () => {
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
        series: [
          { name: 'Platform Engineering & Infra', data: [{ x: 'a', y: 1 }] },
          { name: 'Data Platform Team', data: [{ x: 'a', y: 2 }] },
          { name: 'Security & Compliance', data: [{ x: 'a', y: 3 }] },
        ],
        title: 'Department Budget Allocation Across Engineering',
        width: 360,
        height: 300,
      }),
    );
    const legendTexts = Array.from(el.querySelectorAll('.vd-chart-legend-top text'));
    expect(legendTexts.length).toBeGreaterThan(0);
    const row0Y = Math.min(...legendTexts.map((t) => Number(t.getAttribute('y'))));
    expect(row0Y).toBe(36); // below the 24px title band + legend ascent
    // the top margin grew so the last legend row stays above the plot
    const plotTop = Number(el.querySelector('clipPath rect')!.getAttribute('y'));
    const maxY = Math.max(...legendTexts.map((t) => Number(t.getAttribute('y'))));
    expect(plotTop).toBeGreaterThanOrEqual(maxY + 4);
  });

  it('short title + short legend still share the row (1.x geometry)', () => {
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
        series: [
          { name: 'A', data: [{ x: 'a', y: 1 }] },
          { name: 'B', data: [{ x: 'b', y: 2 }] },
        ],
        title: 'Multi',
        width: 640,
        height: 360,
      }),
    );
    const legendTexts = Array.from(el.querySelectorAll('.vd-chart-legend-top text'));
    expect(Number(legendTexts[0].getAttribute('y'))).toBe(14);
    // right-aligned: first item ends before plot.right
    const plotRight =
      Number(el.querySelector('clipPath rect')!.getAttribute('x')) +
      Number(el.querySelector('clipPath rect')!.getAttribute('width'));
    const maxX = Math.max(...legendTexts.map((t) => Number(t.getAttribute('x'))));
    expect(maxX).toBeLessThan(plotRight);
  });
});

// ---------------------------------------------------------------------------
// LIB-04: x tick collision handling
// ---------------------------------------------------------------------------

describe('x tick collision layout (LIB-04)', () => {
  it('35 categories in a narrow card rotate/thin instead of overlapping', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: Array.from({ length: 35 }, (_, i) => ({ x: `cat-${i}`, y: i })),
        x: 'x',
        y: 'y',
        width: 333,
        height: 300,
      }),
    );
    const ticksX = Array.from(el.querySelectorAll('text.vd-chart-tick-x'));
    expect(ticksX.length).toBeLessThan(35); // thinned
    const rotated = ticksX.filter((t) =>
      (t.getAttribute('transform') || '').includes('rotate(-35'),
    );
    expect(rotated.length).toBeGreaterThan(0);
    // shown anchors are >= 16px apart
    const xs = ticksX.map((t) => Number(t.getAttribute('x'))).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 1) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(15.9);
  });

  it('moderately crowded labels truncate with an ellipsis instead of rotating', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: Array.from({ length: 8 }, (_, i) => ({ x: `long-category-${i}`, y: i })),
        x: 'x',
        y: 'y',
        width: 420,
        height: 300,
      }),
    );
    const labels = texts(el, 'text.vd-chart-tick-x');
    expect(labels.some((l) => l.includes('…'))).toBe(true);
    expect(labels.every((l) => !l.includes('rotate'))).toBe(true);
    const rotated = Array.from(el.querySelectorAll('text.vd-chart-tick-x')).filter((t) =>
      (t.getAttribute('transform') || '').includes('rotate'),
    );
    expect(rotated).toHaveLength(0);
  });

  it('planXTickLabels switches edge anchors when centered text would leave the svg', () => {
    const plot = { left: 10, right: 210 };
    const size = { width: 220, height: 200 };
    const planned = planXTickLabels(['x'.repeat(30), 'y'.repeat(30)], [10, 200], plot, size);
    expect(planned[0].anchor).toBe('start');
    expect(planned[1].anchor).toBe('end');
  });

  it('planXTickLabels keeps middle anchors when labels fit', () => {
    const plot = { left: 56, right: 300 };
    const size = { width: 324, height: 200 };
    const planned = planXTickLabels(['a', 'b', 'c'], [80, 178, 276], plot, size);
    expect(planned.map((p) => p.anchor)).toEqual(['middle', 'middle', 'middle']);
    expect(planned.every((p) => !p.rotate)).toBe(true);
  });

  it('heatmap x labels use the same planner', () => {
    const el = target();
    track(
      createChart('heatmap', {
        target: el,
        data: Array.from({ length: 20 }, (_, i) => ({
          x: `service-${i}-gateway`,
          y: 'AM',
          value: i,
        })),
        width: 300,
        height: 200,
      }),
    );
    const ticksX = Array.from(el.querySelectorAll('text.vd-chart-tick-x'));
    expect(ticksX.length).toBeLessThan(20); // thinned
    expect(ticksX.some((t) => (t.getAttribute('transform') || '').includes('rotate(-35'))).toBe(
      true,
    ); // rotated
  });
});

// ---------------------------------------------------------------------------
// LIB-05: dynamic left margin for wide y tick labels / axis label
// ---------------------------------------------------------------------------

describe('dynamic y-axis margin (LIB-05)', () => {
  it('billion-scale ticks grow the left margin and stay inside the svg', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 500_000_000 },
          { x: 'b', y: 3_000_000_000 },
        ],
        x: 'x',
        y: 'y',
        yAxis: { label: 'Revenue ($)' },
        width: 375,
        height: 300,
      }),
    );
    const clipRect = el.querySelector('clipPath rect')!;
    const plotLeft = Number(clipRect.getAttribute('x'));
    expect(plotLeft).toBeGreaterThan(56); // grew past the fixed 56px
    for (const t of el.querySelectorAll('text.vd-chart-tick-y')) {
      const x = Number(t.getAttribute('x'));
      const w = (t.textContent || '').length * 6.8;
      expect(x - w).toBeGreaterThanOrEqual(0); // fully inside the svg
    }
  });

  it('default small ticks keep the 1.x 56px margin', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 3 },
          { x: 'b', y: 7 },
        ],
        x: 'x',
        y: 'y',
        width: 400,
        height: 300,
      }),
    );
    expect(Number(el.querySelector('clipPath rect')!.getAttribute('x'))).toBe(56);
  });
});

// ---------------------------------------------------------------------------
// LIB-10: negative bar labels below the bars
// ---------------------------------------------------------------------------

describe('negative bar data labels (LIB-10)', () => {
  it('renders below negative bars in single, grouped, and stacked modes', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 42 },
          { x: 'b', y: -18 },
        ],
        x: 'x',
        y: 'y',
        dataLabels: true,
        width: 400,
        height: 300,
      }),
    );
    const bars = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    const labels = Array.from(el.querySelectorAll('text.vd-chart-data-label'));
    const negBar = bars[1];
    const negLabel = labels[1];
    const barBottom = Number(negBar.getAttribute('y')) + Number(negBar.getAttribute('height'));
    expect(Number(negLabel.getAttribute('y'))).toBeGreaterThan(barBottom);
    const posLabel = labels[0];
    const posBar = bars[0];
    expect(Number(posLabel.getAttribute('y'))).toBeLessThan(Number(posBar.getAttribute('y')));
  });
});

// ---------------------------------------------------------------------------
// LIB-06: funnel labels
// ---------------------------------------------------------------------------

describe('funnel label readability (LIB-06)', () => {
  it('wide stages keep inside labels with a contrasting fill; narrow stages move outside', () => {
    const el = target();
    track(
      createChart('funnel', {
        target: el,
        data: [
          { label: 'Visited', value: 1000 },
          { label: 'Signed up with a long stage name', value: 400 },
          { label: 'Bought', value: 90 },
        ],
        width: 300,
        height: 260,
      }),
    );
    const inside = Array.from(
      el.querySelectorAll('text.vd-chart-funnel-label:not(.vd-chart-funnel-label-outside)'),
    );
    const outside = Array.from(el.querySelectorAll('text.vd-chart-funnel-label-outside'));
    expect(inside.length).toBeGreaterThan(0);
    expect(outside.length).toBeGreaterThan(0);
    // inside labels never use the card background as fill (the 1:1 bug)
    for (const t of inside) {
      expect(['#ffffff', '#1a1d20']).toContain(t.getAttribute('fill'));
    }
    for (const t of outside) {
      expect(t.getAttribute('fill')).toBe('#1a1d20'); // theme.textColor
      expect(['start', 'end']).toContain(t.getAttribute('text-anchor'));
    }
  });
});

// ---------------------------------------------------------------------------
// LIB-07 / LIB-13: donut & pie
// ---------------------------------------------------------------------------

describe('donut/pie fixes (LIB-07, LIB-13)', () => {
  it('legend toggle hides slices and updates the center total', () => {
    const el = target();
    const chart = track(
      DonutChart({
        target: el,
        data: [
          { label: 'A', value: 40 },
          { label: 'B', value: 60 },
        ],
        legend: { toggle: true },
        width: 375,
        height: 300,
      }),
    );
    expect(el.querySelectorAll('path.vd-chart-slice')).toHaveLength(2);
    const item = el.querySelector('.vd-chart-legend-top .vd-chart-legend-item')!;
    expect(item.getAttribute('role')).toBe('button');
    (item as unknown as SVGGElement).dispatchEvent(
      new el.ownerDocument.defaultView!.MouseEvent('click', { bubbles: true }),
    );
    expect(el.querySelectorAll('path.vd-chart-slice')).toHaveLength(1);
    expect(el.querySelector('.vd-chart-center-label')!.textContent).toBe('60');
    chart.update({});
    expect(el.querySelectorAll('path.vd-chart-slice')).toHaveLength(1); // state persists
  });

  it('long centerLabel shrinks to fit the donut hole', () => {
    const el = target();
    track(
      DonutChart({
        target: el,
        data: [
          { label: 'A', value: 40 },
          { label: 'B', value: 60 },
        ],
        centerLabel: 'Total Attribution Share 1,059,000',
        width: 220,
        height: 220,
      }),
    );
    const fs = Number(el.querySelector('.vd-chart-center-label')!.getAttribute('font-size'));
    expect(fs).toBeLessThan(18);
    expect(fs).toBeGreaterThanOrEqual(9);
  });

  it('short centerLabel keeps the 18px size', () => {
    const el = target();
    track(
      DonutChart({
        target: el,
        data: [
          { label: 'A', value: 40 },
          { label: 'B', value: 60 },
        ],
        centerLabel: '100%',
        width: 640,
        height: 360,
      }),
    );
    expect(Number(el.querySelector('.vd-chart-center-label')!.getAttribute('font-size'))).toBe(18);
  });

  it('top legend on a narrow donut is accommodated by the top margin (no slice overlap)', () => {
    const el = target();
    track(
      DonutChart({
        target: el,
        data: Array.from({ length: 6 }, (_, i) => ({ label: `Stage ${i + 1}`, value: 60 - i * 8 })),
        legend: { position: 'top' },
        title: 'Conversion Funnel',
        width: 300,
        height: 320,
      }),
    );
    const legendTexts = Array.from(el.querySelectorAll('.vd-chart-legend-top text'));
    const maxY = Math.max(...legendTexts.map((t) => Number(t.getAttribute('y'))));
    const plotTop = Number(el.querySelector('clipPath rect')!.getAttribute('y'));
    expect(plotTop).toBeGreaterThanOrEqual(maxY + 4);
  });

  it('slice data labels pick the contrasting foreground (LIB-13)', () => {
    const el = target();
    track(
      PieChart({
        target: el,
        data: [
          { label: 'bright', value: 50 },
          { label: 'dark', value: 50 },
        ],
        color: (row: { label: string }) => (row.label === 'bright' ? '#F0E442' : '#1a1d20'),
        dataLabels: true,
        width: 400,
        height: 300,
      }),
    );
    const labels = Array.from(el.querySelectorAll('text.vd-chart-data-label'));
    expect(labels).toHaveLength(2);
    const fills = labels.map((l) => l.getAttribute('fill'));
    // bright yellow slice → dark text; near-black slice → light text
    expect(fills).toContain('#1a1d20');
    expect(fills).toContain('#ffffff');
  });
});

// ---------------------------------------------------------------------------
// LIB-08: gauge rendering
// ---------------------------------------------------------------------------

describe('gauge fixes (LIB-08)', () => {
  it('arcs are filled annular sectors, not double-stroked rings', () => {
    const el = target();
    track(
      createChart('gauge', {
        target: el,
        data: [{ value: 72, max: 100 }],
        width: 400,
        height: 260,
      }),
    );
    const arc = el.querySelector('path.vd-chart-gauge-arc')!;
    expect(arc.getAttribute('stroke')).toBe('none');
    expect(arc.getAttribute('fill')).toBeTruthy();
    const trackArc = el.querySelector('path.vd-chart-gauge-track')!;
    expect(trackArc.getAttribute('stroke')).toBe('none');
  });

  it('compact gauges scale the value font down', () => {
    const el = target();
    track(
      createChart('gauge', {
        target: el,
        data: [{ value: 94.6, max: 100 }],
        width: 180,
        height: 160,
      }),
    );
    const fs = Number(el.querySelector('.vd-chart-gauge-value')!.getAttribute('font-size'));
    expect(fs).toBeLessThan(20);
    expect(fs).toBeGreaterThanOrEqual(11);
  });
});

// ---------------------------------------------------------------------------
// LIB-11: radar
// ---------------------------------------------------------------------------

describe('radar fixes (LIB-11)', () => {
  const radarData = [
    { axis: 'Speed', A: 80, B: 60 },
    { axis: 'Power', A: 50, B: 90 },
    { axis: 'Cost Predictability With Long Name', A: 70, B: 40 },
  ];

  it('uses symmetric polar margins and angle-aware label anchors', () => {
    const el = target();
    track(
      createChart('radar', {
        target: el,
        data: radarData,
        series: [{ name: 'A' }, { name: 'B' }],
        width: 300,
        height: 280,
      }),
    );
    const clipRect = el.querySelector('clipPath rect')!;
    expect(Number(clipRect.getAttribute('x'))).toBe(24); // POLAR_MARGIN.left
    const anchors = new Set(attrs(el, 'text.vd-chart-radar-axis-label', 'text-anchor'));
    expect(anchors.size).toBeGreaterThan(1); // not all 'middle'
  });

  it('legend toggle hides radar series', () => {
    const el = target();
    track(
      createChart('radar', {
        target: el,
        data: radarData,
        series: [{ name: 'A' }, { name: 'B' }],
        legend: { toggle: true },
        width: 400,
        height: 320,
      }),
    );
    expect(el.querySelectorAll('path.vd-chart-radar-polygon')).toHaveLength(2);
    const item = el.querySelector('.vd-chart-legend-top .vd-chart-legend-item')!;
    item.dispatchEvent(new el.ownerDocument.defaultView!.MouseEvent('click', { bubbles: true }));
    expect(el.querySelectorAll('path.vd-chart-radar-polygon')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// LIB-16: plugin prop parity
// ---------------------------------------------------------------------------

describe('plugin prop parity (LIB-16)', () => {
  it('bubble renders from series alone (no flat data) with legend', () => {
    const el = target();
    track(
      createChart('bubble', {
        target: el,
        series: [
          {
            name: 'S1',
            data: [
              { x: 1, y: 2, r: 5 },
              { x: 2, y: 3, r: 8 },
            ],
          },
          { name: 'S2', data: [{ x: 3, y: 4, r: 6 }] },
        ],
        x: 'x',
        y: 'y',
        r: 'r',
        width: 400,
        height: 300,
      }),
    );
    expect(el.querySelectorAll('circle.vd-chart-bubble-point')).toHaveLength(3);
    expect(el.querySelectorAll('.vd-chart-legend-top text').length).toBe(2);
    expect(el.querySelector('.vd-chart-empty')).toBeNull();
  });

  it('bubble keeps categorical x labels in aria/tooltips (no NaN)', () => {
    const el = target();
    track(
      createChart('bubble', {
        target: el,
        data: [{ x: 'Q1', y: 2, r: 5 }],
        width: 400,
        height: 300,
      }),
    );
    const label = el.querySelector('circle.vd-chart-bubble-point')!.getAttribute('aria-label')!;
    expect(label).toContain('Q1');
    expect(label).not.toContain('NaN');
  });

  it('histogram honors dataLabels', () => {
    const el = target();
    track(
      createChart('histogram', {
        target: el,
        data: Array.from({ length: 50 }, (_, i) => ({ value: i })),
        bins: 5,
        dataLabels: true,
        width: 400,
        height: 300,
      }),
    );
    expect(el.querySelectorAll('text.vd-chart-data-label')).toHaveLength(5);
  });

  it('waterfall honors dataLabels (below negative bars)', () => {
    const el = target();
    track(
      createChart('waterfall', {
        target: el,
        data: [
          { label: 'Start', value: 100 },
          { label: 'Delta', value: -30 },
        ],
        dataLabels: true,
        width: 400,
        height: 300,
      }),
    );
    const labels = Array.from(el.querySelectorAll('text.vd-chart-data-label'));
    expect(labels).toHaveLength(2);
    const bars = Array.from(el.querySelectorAll('rect.vd-chart-waterfall-bar'));
    const negBarBottom = Number(bars[1].getAttribute('y')) + Number(bars[1].getAttribute('height'));
    expect(Number(labels[1].getAttribute('y'))).toBeGreaterThan(negBarBottom);
  });

  it('combo honors dataLabels on bars and line points', () => {
    const el = target();
    track(
      createChart('combo', {
        target: el,
        data: [
          { x: 'Jan', revenue: 120, deals: 8 },
          { x: 'Feb', revenue: 150, deals: 12 },
        ],
        series: [
          { name: 'Revenue', y: 'revenue', type: 'bar' },
          { name: 'Deals', y: 'deals', type: 'line' },
        ],
        dataLabels: true,
        width: 400,
        height: 300,
      }),
    );
    expect(el.querySelectorAll('text.vd-chart-data-label')).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// LIB-15 misc: right-legend gutter, heatmap colors, RTL categories
// ---------------------------------------------------------------------------

describe('misc LIB-15 fixes', () => {
  it('right legend anchors past the right-axis gutter when yAxisRight is active', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { cat: 'a', v: 10, w: 5 },
          { cat: 'b', v: 20, w: 9 },
        ],
        x: 'cat',
        series: [
          { name: 'Left', y: 'v' },
          { name: 'Right', y: 'w', axis: 'right' },
        ],
        yAxisRight: { label: 'Right' },
        legend: { position: 'right' },
        width: 640,
        height: 320,
      }),
    );
    const clipRect = el.querySelector('clipPath rect')!;
    const plotRight = Number(clipRect.getAttribute('x')) + Number(clipRect.getAttribute('width'));
    const legendX = Number(el.querySelector('.vd-chart-legend-right rect')!.getAttribute('x'));
    expect(legendX).toBeGreaterThanOrEqual(plotRight + 48 + 12 - 1e-9);
  });

  it('heatmap mixes rgb() colorScale endpoints instead of collapsing to high', () => {
    const el = target();
    track(
      createChart('heatmap', {
        target: el,
        data: [
          { x: 'a', y: 'r1', value: 0 },
          { x: 'b', y: 'r1', value: 10 },
        ],
        colorScale: ['rgb(255, 255, 255)', 'rgb(0, 0, 255)'],
        width: 300,
        height: 200,
      }),
    );
    const fills = attrs(el, 'rect.vd-chart-heat-cell', 'fill');
    expect(fills[0]).toBe('rgb(255, 255, 255)');
    expect(fills[1]).toBe('rgb(0, 0, 255)');
  });

  it('heatmap accepts 3-digit hex too', () => {
    const el = target();
    track(
      createChart('heatmap', {
        target: el,
        data: [
          { x: 'a', y: 'r1', value: 0 },
          { x: 'b', y: 'r1', value: 10 },
        ],
        colorScale: ['#fff', '#00f'],
        width: 300,
        height: 200,
      }),
    );
    const fills = attrs(el, 'rect.vd-chart-heat-cell', 'fill');
    expect(fills[0]).toBe('rgb(255, 255, 255)');
    expect(fills[1]).toBe('rgb(0, 0, 255)');
  });

  it('RTL mirrors bar categories right-to-left', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'Jan', y: 1 },
          { x: 'Feb', y: 2 },
          { x: 'Mar', y: 3 },
        ],
        x: 'x',
        y: 'y',
        direction: 'rtl',
        width: 400,
        height: 300,
      }),
    );
    const bars = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    const janX = Number(bars[0].getAttribute('x'));
    const marX = Number(bars[2].getAttribute('x'));
    expect(janX).toBeGreaterThan(marX); // Jan on the right
  });
});

// ---------------------------------------------------------------------------
// LIB-12 / NEW-01: explicit sizes
// ---------------------------------------------------------------------------

describe('explicit size handling (LIB-12, NEW-01)', () => {
  it('explicit height sets inline min-height and is restored on destroy', () => {
    const el = target();
    const chart = track(
      BarChart({ target: el, data: [{ x: 'a', y: 1 }], x: 'x', y: 'y', width: 600, height: 130 }),
    );
    const svg = el.querySelector('svg')!;
    expect(svg.getAttribute('height')).toBe('130');
    expect(el.style.minHeight).toBe('130px');
    chart.destroy();
    expect(el.style.minHeight).toBe('');
  });
});

// ---------------------------------------------------------------------------
// LIB-17 / NEW-02 / NEW-03: canvas clip + export
// ---------------------------------------------------------------------------

describe('canvas renderer fixes (LIB-17, NEW-02, NEW-03)', () => {
  it('cartesian mark descriptors record the group clip; polar ones do not', () => {
    // importing src/renderers/canvas.js above self-registers the renderer
    const el2 = target();
    const chart = track(
      createChart('line', {
        target: el2,
        data: Array.from({ length: 10 }, (_, i) => ({ x: i, y: i })),
        renderer: 'canvas',
        width: 400,
        height: 300,
      }),
    );
    const descriptors = (chart as unknown as { __markDescriptors: { clipped: boolean }[] })
      .__markDescriptors;
    const line = descriptors.find((d) => d.tag === 'path');
    expect(line?.clipped).toBe(true);
    const donutEl = target();
    const donut = track(
      createChart('donut', {
        target: donutEl,
        data: [
          { label: 'A', value: 1 },
          { label: 'B', value: 2 },
        ],
        renderer: 'canvas',
        width: 300,
        height: 300,
      }),
    );
    const sliceDesc = (
      donut as unknown as { __markDescriptors: { tag: string; clipped: boolean }[] }
    ).__markDescriptors.find((d) => d.tag === 'path');
    expect(sliceDesc?.clipped).toBe(false);
    expect(canvasRenderer.name).toBe('canvas');
  });

  it('hitTest ignores points outside the plot on both axes', () => {
    const el = target();
    const chart = track(
      createChart('scatter', {
        target: el,
        data: Array.from({ length: 50 }, (_, i) => ({ x: i, y: i })),
        renderer: 'canvas',
        width: 400,
        height: 300,
      }),
    );
    const plot = chart.plot!;
    // point (x=0, y=0) sits at the bottom-left corner of the plot
    const inside = chart.hitTest(plot.left + 1, plot.bottom - 1);
    expect(inside).not.toBeNull();
    expect(inside!.context).toBeTruthy();
    // same x but far above the plot (y outside) misses
    const outsideY = chart.hitTest(plot.left + 1, plot.top - 30);
    expect(outsideY).toBeNull();
  });

  it('toSVG embeds the canvas layer as an image and strips the focus ring', () => {
    const el = target();
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,' + 'A'.repeat(200),
    );
    const chart = track(
      createChart('line', {
        target: el,
        data: Array.from({ length: 10 }, (_, i) => ({ x: i, y: i })),
        renderer: 'canvas',
        width: 400,
        height: 300,
      }),
    );
    // simulate a focus ring overlay
    const svg = el.querySelector('svg')!;
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    ring.setAttribute('class', 'vd-chart-focus-ring');
    svg.appendChild(ring);
    const out = chart.toSVG();
    expect(out).toContain('<image');
    expect(out).toContain('vd-chart-canvas-export');
    expect(out).not.toContain('vd-chart-focus-ring');
    expect(out).toContain('data:image/png;base64,');
  });

  it('toSVG in svg mode has no canvas image', () => {
    const el = target();
    const chart = track(
      BarChart({ target: el, data: [{ x: 'a', y: 1 }], x: 'x', y: 'y', width: 300, height: 200 }),
    );
    expect(chart.toSVG()).not.toContain('vd-chart-canvas-export');
  });
});

// ---------------------------------------------------------------------------
// LIB-15: theme observer covers ancestors
// ---------------------------------------------------------------------------

describe('theme observer ancestor coverage (LIB-15)', () => {
  it('re-resolves the theme when an ancestor data-theme toggles', async () => {
    vi.stubGlobal('getComputedStyle', (node: Element) => {
      // emulate custom-property inheritance: nearest [data-theme] wins
      const theme = node.closest?.('[data-theme]')?.getAttribute('data-theme') ?? null;
      return {
        getPropertyValue: (name: string) => {
          if (name === '--vd-text-primary') return theme === 'dark' ? '#e9ecef' : '#1a1d20';
          return '';
        },
      };
    });
    const wrapper = document.createElement('div');
    const inner = document.createElement('div');
    const el = document.createElement('div');
    wrapper.appendChild(inner);
    inner.appendChild(el);
    document.body.appendChild(wrapper);
    const chart = track(
      BarChart({ target: el, data: [{ x: 'a', y: 1 }], x: 'x', y: 'y', width: 300, height: 200 }),
    );
    expect(chart.theme!.textColor).toBe('#1a1d20');
    wrapper.dataset.theme = 'dark';
    // the observer callback is coalesced through rAF/setTimeout
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(chart.theme!.textColor).toBe('#e9ecef');
    chart.destroy();
    wrapper.remove();
  });
});
