// @vitest-environment jsdom

// v2.0.1 regression coverage for adaptive margin stability, null-y guards,
// vertical -90° rotated ticks, two-way donut/pie legend toggle, and residual
// stress-audit fixes. DOM assertions only (jsdom); pixel-level invariants are
// covered by the Playwright stress-audit QA gates.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BarChart, DonutChart, LineChart, PieChart, createChart } from '../../src/core.js';
import { isDateLike } from '../../src/util.js';
import { planXTickLabels } from '../../src/chrome.js';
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

function plotBox(el: HTMLElement) {
  const rect = el.querySelector('clipPath rect')!;
  return {
    left: Number(rect.getAttribute('x')),
    top: Number(rect.getAttribute('y')),
    right: Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')),
    bottom: Number(rect.getAttribute('y')) + Number(rect.getAttribute('height')),
  };
}

function click(el: Element) {
  el.dispatchEvent(new el.ownerDocument.defaultView!.MouseEvent('click', { bubbles: true }));
}

// ---------------------------------------------------------------------------
// REG-01: adaptive margins must NOT oscillate across re-renders
// ---------------------------------------------------------------------------

describe('REG-01 layoutExtra stability across re-renders', () => {
  it('keeps the grown top margin on render #2 and #3 (theme toggle / update)', () => {
    const el = target();
    const chart = track(
      DonutChart({
        target: el,
        data: Array.from({ length: 6 }, (_, i) => ({
          label: `Platform Engineering Team ${i + 1}`,
          value: 60 - i * 8,
        })),
        legend: { position: 'top' },
        title: 'Department Budget Allocation Across Engineering Orgs',
        width: 360,
        height: 300,
      }),
    );
    const top1 = plotBox(el).top;
    expect(top1).toBeGreaterThan(28); // legend wrapped below the title → margin grew
    chart.render();
    const top2 = plotBox(el).top;
    chart.render();
    const top3 = plotBox(el).top;
    expect(top2).toBe(top1);
    expect(top3).toBe(top1);
    chart.update({ title: 'Department Budget Allocation Across Engineering Orgs' });
    expect(plotBox(el).top).toBe(top1);
  });

  it('keeps the grown left margin for billion-scale ticks across re-renders', () => {
    const el = target();
    const chart = track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 500_000_000 },
          { x: 'b', y: 3_000_000_000 },
        ],
        x: 'x',
        y: 'y',
        width: 375,
        height: 300,
      }),
    );
    const left1 = plotBox(el).left;
    expect(left1).toBeGreaterThan(56);
    chart.render();
    chart.render();
    expect(plotBox(el).left).toBe(left1);
    // every y tick still inside the svg
    for (const t of el.querySelectorAll('text.vd-chart-tick-y')) {
      const x = Number(t.getAttribute('x'));
      const w = (t.textContent || '').length * 6.8;
      expect(x - w).toBeGreaterThanOrEqual(0);
    }
  });
});

// ---------------------------------------------------------------------------
// REG-02: y: null must never coerce to 0 (yScale(null) === yScale(0))
// ---------------------------------------------------------------------------

describe('REG-02 null-y gaps in grouped bar / combo / bubble', () => {
  it('grouped multi-bar skips the null sample instead of drawing a phantom bar to zero', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'Jan', a: 150, b: 190 },
          { x: 'Feb', a: null, b: 170 },
        ],
        x: 'x',
        series: [
          { name: 'A', y: 'a' },
          { name: 'B', y: 'b' },
        ],
        yIncludeZero: false,
        width: 400,
        height: 300,
      }),
    );
    const bars = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    expect(bars).toHaveLength(3); // Feb/A is a gap, not a bar
    // no bar label with an empty value ("A — Feb: ")
    for (const b of bars) {
      expect(b.getAttribute('aria-label')).not.toMatch(/:\s*$/);
    }
  });

  it('combo draws no phantom bar and does not plunge the line to y=0 at a null', () => {
    const el = target();
    track(
      createChart('combo', {
        target: el,
        data: [
          { m: 'Jan', rev: 10, rate: 10 },
          { m: 'Feb', rev: null, rate: null },
          { m: 'Mar', rev: 20, rate: 20 },
        ],
        x: 'm',
        series: [
          { name: 'Revenue', y: 'rev', type: 'bar' },
          { name: 'Margin', y: 'rate', type: 'line' },
        ],
        width: 400,
        height: 300,
      }),
    );
    expect(el.querySelectorAll('rect.vd-chart-combo-bar')).toHaveLength(2);
    expect(el.querySelectorAll('circle.vd-chart-combo-point')).toHaveLength(2);
    const d = el.querySelector('path.vd-chart-combo-line')!.getAttribute('d')!;
    const plot = plotBox(el);
    const svgHeight = Number(el.querySelector('svg')!.getAttribute('height'));
    // the line must never reach the bottom of the plot (y=0 plunge)
    for (const seg of d.split(' ')) {
      const m = /[ML]\d+(?:\.\d+)?,\s*(\d+(?:\.\d+)?)/.exec(seg);
      if (m) expect(Number(m[1])).toBeLessThan(plot.bottom - 10);
    }
    expect(svgHeight).toBeGreaterThan(0);
  });

  it('combo line splits at the null when connectNulls is false', () => {
    const el = target();
    track(
      createChart('combo', {
        target: el,
        data: [
          { m: 'Jan', rate: 10 },
          { m: 'Feb', rate: null },
          { m: 'Mar', rate: 20 },
        ],
        x: 'm',
        connectNulls: false,
        series: [{ name: 'Margin', y: 'rate', type: 'line' }],
        width: 400,
        height: 300,
      }),
    );
    const d = el.querySelector('path.vd-chart-combo-line')!.getAttribute('d')!;
    expect(d.split('M').length - 1).toBe(2); // two subpaths around the gap
  });

  it('multi-series bubble skips the null point (no phantom circle outside the plot)', () => {
    const el = target();
    track(
      createChart('bubble', {
        target: el,
        series: [
          {
            name: 'S1',
            data: [
              { q: 'Q1', y: 20, size: 15 },
              { q: 'Q2', y: null, size: 25 },
              { q: 'Q3', y: 30, size: 10 },
            ],
            y: 'y',
            r: 'size',
          },
        ],
        x: 'q',
        width: 400,
        height: 300,
      }),
    );
    const circles = Array.from(el.querySelectorAll('circle.vd-chart-bubble-point'));
    expect(circles).toHaveLength(2);
    for (const c of circles) {
      expect(c.getAttribute('aria-label')).not.toContain('Q2');
    }
  });
});

// ---------------------------------------------------------------------------
// REG-03: rotated X ticks are all anchored 'end' (tick 0 must not shoot into
// the plot) and the left margin absorbs the first tick's leftward projection
// ---------------------------------------------------------------------------

describe('REG-03 rotated first tick', () => {
  it('planXTickLabels anchors every rotated tick "end"', () => {
    const plot = { left: 56, right: 300 };
    const size = { width: 324, height: 200 };
    const labels = Array.from({ length: 20 }, (_, i) => `long-label-${i}`);
    const positions = labels.map((_, i) => 60 + i * 12);
    const planned = planXTickLabels(labels, positions, plot, size);
    const rotated = planned.filter((p) => p.rotate);
    expect(rotated.length).toBeGreaterThan(0);
    expect(rotated.every((p) => p.anchor === 'end')).toBe(true);
    // thinning keeps >= 22px between shown ticks
    const xs = rotated.map((p) => p.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 1) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(21.9);
  });

  it('a rotated first tick keeps its text inside the left edge of the svg', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: Array.from({ length: 30 }, (_, i) => ({ x: `torture-long-category-${i}`, y: i })),
        x: 'x',
        y: 'y',
        width: 300,
        height: 260,
      }),
    );
    const rotated = Array.from(el.querySelectorAll('text.vd-chart-tick-x')).filter((t) =>
      (t.getAttribute('transform') || '').includes('rotate(-90'),
    );
    expect(rotated.length).toBeGreaterThan(0);
    for (const t of rotated) {
      expect(t.getAttribute('text-anchor')).toBe('end');
      const x = Number(t.getAttribute('x'));
      // anchor 'end' at -90° projects only the line height (~13.5px) to the left
      expect(x - 13.5).toBeGreaterThanOrEqual(-0.5);
    }
  });
});

// ---------------------------------------------------------------------------
// REG-04: donut/pie legend.toggle is two-way, keeps colors, never deletes items
// ---------------------------------------------------------------------------

describe('REG-04 donut/pie legend toggle', () => {
  const data = [
    { label: 'Platform Engineering & Infra', value: 420 },
    { label: 'Product Design & Research', value: 260 },
    { label: 'Data Platform Team', value: 180 },
    { label: 'Security & Compliance', value: 120 },
    { label: 'Developer Experience', value: 115 },
  ];

  function makeDonut(el: HTMLElement) {
    return track(
      DonutChart({ target: el, data, legend: { toggle: true }, width: 480, height: 320 }),
    );
  }

  it('keeps all legend items and stable slice colors after a toggle', () => {
    const el = target();
    makeDonut(el);
    const items = () =>
      Array.from(el.querySelectorAll('.vd-chart-legend-top .vd-chart-legend-item'));
    expect(items()).toHaveLength(5);
    const colorsBefore = Array.from(el.querySelectorAll('path.vd-chart-slice')).map((s) =>
      s.getAttribute('fill'),
    );
    click(items()[0]);
    expect(el.querySelectorAll('path.vd-chart-slice')).toHaveLength(4);
    expect(items()).toHaveLength(5); // the clicked item is still there (dimmed)
    expect(items()[0].classList.contains('vd-chart-legend-item-hidden')).toBe(true);
    const colorsAfter = Array.from(el.querySelectorAll('path.vd-chart-slice')).map((s) =>
      s.getAttribute('fill'),
    );
    expect(colorsAfter).toEqual(colorsBefore.slice(1)); // no color shift
    // toggle back on
    click(items()[0]);
    expect(el.querySelectorAll('path.vd-chart-slice')).toHaveLength(5);
    expect(
      Array.from(el.querySelectorAll('path.vd-chart-slice')).map((s) => s.getAttribute('fill')),
    ).toEqual(colorsBefore);
  });

  it('hiding every slice shows "No data" but keeps the full legend', () => {
    const el = target();
    makeDonut(el);
    for (let i = 0; i < 5; i += 1) {
      click(Array.from(el.querySelectorAll('.vd-chart-legend-top .vd-chart-legend-item'))[i]);
    }
    expect(el.querySelectorAll('path.vd-chart-slice')).toHaveLength(0);
    expect(el.querySelector('.vd-chart-empty')?.textContent).toBe('No data');
    expect(el.querySelectorAll('.vd-chart-legend-top .vd-chart-legend-item')).toHaveLength(5);
    // and one click brings the chart back
    click(el.querySelectorAll('.vd-chart-legend-top .vd-chart-legend-item')[0]);
    expect(el.querySelectorAll('path.vd-chart-slice')).toHaveLength(1);
    expect(el.querySelector('.vd-chart-empty')).toBeNull();
  });

  it('pie shares the same two-way toggle', () => {
    const el = target();
    track(PieChart({ target: el, data, legend: { toggle: true }, width: 480, height: 320 }));
    const item = el.querySelector('.vd-chart-legend-top .vd-chart-legend-item')!;
    click(item);
    expect(el.querySelectorAll('path.vd-chart-slice')).toHaveLength(4);
    expect(el.querySelectorAll('.vd-chart-legend-top .vd-chart-legend-item')).toHaveLength(5);
  });
});

// ---------------------------------------------------------------------------
// Residuals: LIB-05 title ellipsis, LIB-18 isDateLike, LIB-15 RTL, LIB-12
// short-chart tick count, LIB-06 funnel, LIB-08 gauge, LIB-07 center label
// ---------------------------------------------------------------------------

describe('residual fixes', () => {
  it('LIB-18: isDateLike rejects word+year labels and impossible dates, keeps real months', () => {
    for (const s of [
      'Cohort 2024',
      'Cohort 2025',
      'Plan 2024',
      'Wave 1 2024',
      'Wave 2 2024',
      '2024-99-99',
      'Day 1',
      'Sprint 3',
    ]) {
      expect(isDateLike(s)).toBe(false);
    }
    for (const s of [
      '2024-01-31',
      'Jan 2024',
      'Mar 2024',
      'January 1, 2024',
      '1 Jan 2024',
      '2024/01/31',
      'Tue, 01 Jan 2024 00:00:00 GMT',
    ]) {
      expect(isDateLike(s)).toBe(true);
    }
  });

  it('LIB-18: "Cohort 2024" x labels stay categorical on a line chart', () => {
    const el = target();
    track(
      LineChart({
        target: el,
        data: [
          { x: 'Cohort 2024', y: 1 },
          { x: 'Cohort 2025', y: 2 },
          { x: 'Cohort 2026', y: 3 },
        ],
        x: 'x',
        y: 'y',
        width: 400,
        height: 300,
      }),
    );
    const ticksX = Array.from(el.querySelectorAll('text.vd-chart-tick-x')).map(
      (t) => t.textContent,
    );
    expect(ticksX).toEqual(['Cohort 2024', 'Cohort 2025', 'Cohort 2026']);
  });

  it('LIB-05: a long title is ellipsis-truncated and stays inside the svg', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 1_000_000_000 },
          { x: 'b', y: 2_000_000_000 },
        ],
        x: 'x',
        y: 'y',
        title: 'Global Service Utilization Matrix Across All Regions And Environments',
        width: 300,
        height: 260,
      }),
    );
    const title = el.querySelector('text.vd-chart-title-text')!;
    expect(title.textContent).toContain('…');
    const x = Number(title.getAttribute('x'));
    const w = (title.textContent || '').length * 8;
    expect(x + w).toBeLessThanOrEqual(300);
  });

  it('LIB-15: line / histogram / boxplot reverse categories under direction rtl', () => {
    const el = target();
    track(
      LineChart({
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
    const xs = Array.from(el.querySelectorAll('circle.vd-chart-point')).map((c) =>
      Number(c.getAttribute('cx')),
    );
    expect(xs[0]).toBeGreaterThan(xs[2]); // Jan on the right

    const el2 = target();
    track(
      createChart('histogram', {
        target: el2,
        data: Array.from({ length: 40 }, (_, i) => ({ value: i })),
        direction: 'rtl',
        width: 400,
        height: 300,
      }),
    );
    // tick labels run high→low left-to-right (bins reversed), and each bar
    // keeps its own label
    const tickLabels = Array.from(el2.querySelectorAll('text.vd-chart-tick-x')).map(
      (t) => t.textContent || '',
    );
    expect(tickLabels[0]).not.toBe(tickLabels[tickLabels.length - 1]);
    const firstBarLabel = el2.querySelector('rect.vd-chart-hist-bar')!.getAttribute('aria-label')!;
    const firstTick = tickLabels[0];
    expect(
      firstBarLabel.startsWith(firstTick.split('–')[0]) || firstBarLabel.includes(firstTick),
    ).toBe(true);
    const barXs = Array.from(el2.querySelectorAll('rect.vd-chart-hist-bar')).map((b) =>
      Number(b.getAttribute('x')),
    );
    expect(barXs[0]).toBeLessThan(barXs[barXs.length - 1]); // reversed bins: first drawn bin leftmost

    const el3 = target();
    track(
      createChart('boxplot', {
        target: el3,
        data: [
          { label: 'A', values: [1, 2, 3] },
          { label: 'B', values: [2, 3, 4] },
          { label: 'C', values: [3, 4, 5] },
        ],
        direction: 'rtl',
        width: 400,
        height: 300,
      }),
    );
    const boxes = Array.from(el3.querySelectorAll('rect.vd-chart-boxplot-box'));
    expect(Number(boxes[0].getAttribute('x'))).toBeGreaterThan(Number(boxes[2].getAttribute('x'))); // A on the right
  });

  it('LIB-12: very short charts request fewer y ticks (no vertical grazing)', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 1 },
          { x: 'b', y: 7 },
        ],
        x: 'x',
        y: 'y',
        width: 600,
        height: 130,
      }),
    );
    const ys = Array.from(el.querySelectorAll('text.vd-chart-tick-y'))
      .map((t) => Number(t.getAttribute('y')))
      .sort((a, b) => a - b);
    expect(ys.length).toBeLessThanOrEqual(4);
    for (let i = 1; i < ys.length; i += 1) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(14);
  });

  it('LIB-06: a wide funnel stage keeps its label inside (truncated) when outside room is smaller', () => {
    const el = target();
    track(
      createChart('funnel', {
        target: el,
        data: [
          { label: 'Organic & Paid Landing Impressions', value: 48000 },
          { label: 'Interactive Product Tour Started', value: 19400 },
          { label: 'Pricing Page Viewed', value: 9100 },
          { label: 'Signup Completed', value: 3200 },
        ],
        width: 260,
        height: 280,
      }),
    );
    const labels = Array.from(el.querySelectorAll('text.vd-chart-funnel-label'));
    const outside = labels.filter((l) => l.classList.contains('vd-chart-funnel-label-outside'));
    for (const l of outside) {
      expect((l.textContent || '').length).toBeGreaterThan(3); // never "O…"
    }
    // the top stage label stayed inside with a contrasting fill
    const first = labels[0];
    expect(first.classList.contains('vd-chart-funnel-label-outside')).toBe(false);
    expect(first.textContent).toContain('…');
  });

  it('LIB-08: the gauge label baseline clears the hub circle', () => {
    const el = target();
    track(
      createChart('gauge', {
        target: el,
        data: [{ value: 72, max: 100 }],
        label: 'Cluster CPU Saturation',
        width: 260,
        height: 180,
      }),
    );
    const hub = el.querySelector('circle.vd-chart-gauge-hub')!;
    const label = el.querySelector('text.vd-chart-gauge-label')!;
    const cy = Number(hub.getAttribute('cy'));
    const hubR = Number(hub.getAttribute('r'));
    const labelY = Number(label.getAttribute('y'));
    // 11px text ascends ~8px above its baseline: baseline must clear hub bottom + ascent
    expect(labelY - 8).toBeGreaterThanOrEqual(cy + hubR);
  });

  it('data labels that overlap are hidden (hideOverlap), first ones kept', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: Array.from({ length: 24 }, (_, i) => ({ x: `c${i}`, y: i + 1 })),
        x: 'x',
        y: 'y',
        dataLabels: true,
        width: 220,
        height: 200,
      }),
    );
    const labels = Array.from(el.querySelectorAll('.vd-chart-data-label'));
    expect(labels.length).toBeGreaterThan(4);
    const hidden = labels.filter((l) => l.getAttribute('display') === 'none');
    expect(hidden.length).toBeGreaterThan(0);
    // kept labels must not overlap each other (estimated boxes)
    const kept = labels
      .filter((l) => l.getAttribute('display') !== 'none')
      .map((l) => {
        const x = Number(l.getAttribute('x'));
        const w = (l.textContent || '').length * 6.2;
        return {
          l: x - w / 2,
          r: x + w / 2,
          t: Number(l.getAttribute('y')) - 10,
          b: Number(l.getAttribute('y')) + 3,
        };
      });
    for (let i = 0; i < kept.length; i += 1) {
      for (let j = i + 1; j < kept.length; j += 1) {
        const a = kept[i];
        const b = kept[j];
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        expect(ox <= 0 || oy <= 0).toBe(true);
      }
    }
  });

  it('a data label whose box pokes above the plot grows the top margin when it collides with the legend', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: [
          { x: 'a', y: 1 },
          { x: 'b', y: 195 },
        ],
        x: 'x',
        y: 'y',
        series: [
          { name: 'Q1 Actual ($M)', data: [{ x: 'a', y: 1 }] },
          { name: 'Q2 Actual ($M)', data: [{ x: 'b', y: 195 }] },
        ],
        dataLabels: true,
        title: 'Regional Quarterly Sales',
        width: 333,
        height: 320,
      }),
    );
    const plotTop = plotBox(el).top;
    const label = Array.from(el.querySelectorAll('.vd-chart-data-label')).find(
      (l) => l.textContent === '195',
    )!;
    const legendY = Math.max(
      ...Array.from(el.querySelectorAll('.vd-chart-legend-top text')).map((t) =>
        Number(t.getAttribute('y')),
      ),
    );
    // label box top (baseline - ~10) must clear the legend band bottom
    expect(Number(label.getAttribute('y')) - 10).toBeGreaterThanOrEqual(legendY + 3 - 0.5);
    expect(plotTop).toBeGreaterThan(28);
  });

  it('LIB-07: an over-long center label is truncated to the donut hole at the 9px floor', () => {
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
    const center = el.querySelector('.vd-chart-center-label')!;
    const fs = Number(center.getAttribute('font-size'));
    expect(fs).toBeGreaterThanOrEqual(9);
    const text = center.textContent || '';
    expect(text.length * fs * 0.62).toBeLessThanOrEqual(220); // fits the hole estimate
  });

  it('decorative on-mark funnel and data labels do not intercept mark tooltip pointer events', () => {
    const funnelEl = target();
    track(
      createChart('funnel', {
        target: funnelEl,
        data: [
          { label: 'Visited', value: 1000 },
          { label: 'Trial', value: 400 },
        ],
        width: 300,
        height: 220,
      }),
    );
    const funnelLabels = Array.from(funnelEl.querySelectorAll('.vd-chart-funnel-label'));
    expect(funnelLabels.length).toBe(2);
    for (const label of funnelLabels) {
      expect(label.getAttribute('pointer-events')).toBe('none');
    }

    const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');
    expect(css).toContain('.vd-chart-data-label');
    expect(css).toMatch(/\.vd-chart-data-label[\s\S]*pointer-events:\s*none/);
  });
});
