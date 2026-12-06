// @vitest-environment jsdom

// v2 capabilities — interaction layer: zoom.brush + resetZoom + wheel +
// keyboard, crosshair with shared nearest-x tooltip (role=status), legend
// click-toggle (series.hidden persisted, domain recomputed) and paged
// "+N more" beyond 8 entries.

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

function fire(el: Element, type: string, init: MouseEventInit & { key?: string } = {}) {
  const { key, ...rest } = init;
  const event =
    key != null
      ? new KeyboardEvent(type, { bubbles: true, cancelable: true, key, ...rest })
      : new MouseEvent(type, { bubbles: true, cancelable: true, ...rest });
  el.dispatchEvent(event);
  return event;
}

function lineData() {
  return Array.from({ length: 12 }, (_, i) => ({ x: i, y: i % 4 }));
}

function brush(chart: ChartInstance, from: number, to: number) {
  const svg = chart.target.querySelector('svg')!;
  const plot = chart.plot!;
  const y = (plot.top + plot.bottom) / 2;
  fire(svg, 'pointerdown', { clientX: from, clientY: y });
  fire(svg, 'pointermove', { clientX: (from + to) / 2, clientY: y });
  expect(svg.querySelector('rect.vd-chart-brush-rect')).toBeTruthy();
  fire(svg, 'pointerup', { clientX: to, clientY: y });
}

describe('zoom.brush + resetZoom + wheel + keyboard', () => {
  it('brush narrows the x domain and resetZoom() restores it', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        data: lineData(),
        zoom: { x: true, brush: true },
        width: 640,
        height: 360,
      }),
    );
    const plot = chart.plot!;
    const fullLabels = Array.from(el.querySelectorAll('text.vd-chart-tick-x')).map(
      (n) => n.textContent,
    );
    // brush from 25% to 50% of the plot width
    brush(
      chart,
      plot.left + (plot.right - plot.left) * 0.25,
      plot.left + (plot.right - plot.left) * 0.5,
    );
    expect(chart.view).toBeTruthy();
    expect(chart.view!.xMin).toBeGreaterThan(0);
    expect(chart.view!.xMax).toBeLessThan(11);
    const zoomedLabels = Array.from(el.querySelectorAll('text.vd-chart-tick-x')).map(
      (n) => n.textContent,
    );
    expect(zoomedLabels.join(',')).not.toBe(fullLabels.join(','));
    chart.resetZoom();
    expect(chart.view).toBeNull();
    const restored = Array.from(el.querySelectorAll('text.vd-chart-tick-x')).map(
      (n) => n.textContent,
    );
    expect(restored.join(',')).toBe(fullLabels.join(','));
  });

  it('ignores brush drags that start on a mark', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        data: lineData(),
        zoom: { x: true, brush: true },
        width: 640,
        height: 360,
      }),
    );
    const svg = el.querySelector('svg')!;
    const mark = el.querySelector('[data-vd-mark-key]')!;
    fire(mark, 'pointerdown', { clientX: 100, clientY: 100 });
    fire(svg, 'pointermove', { clientX: 300, clientY: 100 });
    fire(svg, 'pointerup', { clientX: 300, clientY: 100 });
    expect(chart.view).toBeNull();
    expect(svg.querySelector('rect.vd-chart-brush-rect')).toBeNull();
  });

  it('wheel zoom (zoom.wheel) narrows around the cursor; keyboard +/- and 0 work', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        data: lineData(),
        zoom: { x: true, wheel: true },
        width: 640,
        height: 360,
      }),
    );
    const svg = el.querySelector('svg')!;
    const plot = chart.plot!;
    const wheel = new MouseEvent('wheel', { bubbles: true, cancelable: true });
    Object.defineProperty(wheel, 'deltaY', { value: -120 });
    svg.dispatchEvent(wheel);
    expect(chart.view?.xMin).toBeDefined();
    const zoomedMax = chart.view!.xMax!;
    // keyboard: '-' zooms out again, '0' resets
    fire(svg, 'keydown', { key: '-' });
    expect(chart.view!.xMax).toBeGreaterThan(zoomedMax);
    fire(svg, 'keydown', { key: '0' });
    expect(chart.view).toBeNull();
    // '+' zooms in from the full domain
    fire(svg, 'keydown', { key: '+' });
    expect(chart.view?.xMin).toBeGreaterThan(0);
    void plot;
  });

  it('no zoom listeners/behavior without the zoom option (1.x)', () => {
    const el = target();
    const chart = track(LineChart({ target: el, data: lineData(), width: 640, height: 360 }));
    const svg = el.querySelector('svg')!;
    const plot = chart.plot!;
    fire(svg, 'pointerdown', { clientX: 100, clientY: (plot.top + plot.bottom) / 2 });
    fire(svg, 'pointermove', { clientX: 300, clientY: (plot.top + plot.bottom) / 2 });
    fire(svg, 'pointerup', { clientX: 300, clientY: (plot.top + plot.bottom) / 2 });
    expect(chart.view).toBeNull();
    expect(svg.querySelector('rect.vd-chart-brush-rect')).toBeNull();
    fire(svg, 'keydown', { key: '+' });
    expect(chart.view).toBeNull();
  });
});

describe('crosshair with shared tooltip', () => {
  it('draws a guide + per-series dots and one tooltip row per series (role=status)', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        crosshair: true,
        series: [
          { name: 'A', data: lineData().map((d) => ({ x: d.x, y: d.y })) },
          { name: 'B', data: lineData().map((d) => ({ x: d.x, y: d.y * 2 })) },
        ],
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
      }),
    );
    const svg = el.querySelector('svg')!;
    const plot = chart.plot!;
    fire(svg, 'pointermove', { clientX: plot.left + 50, clientY: (plot.top + plot.bottom) / 2 });
    expect(svg.querySelector('g.vd-chart-crosshair')).toBeTruthy();
    expect(svg.querySelectorAll('circle.vd-chart-crosshair-dot').length).toBe(2);
    const tooltip = el.querySelector('.vd-chart-tooltip.is-visible')!;
    expect(tooltip.getAttribute('role')).toBe('status');
    expect(tooltip.textContent).toContain('A');
    expect(tooltip.textContent).toContain('B');
    expect(tooltip.querySelectorAll('.vd-chart-tooltip-row').length).toBe(2);
    // dismiss on leave
    fire(svg, 'pointerleave');
    expect(svg.querySelector('g.vd-chart-crosshair')).toBeNull();
    expect(el.querySelector('.vd-chart-tooltip.is-visible')).toBeNull();
  });

  it('finds the nearest x by binary search (hover between points snaps)', () => {
    const el = target();
    const chart = track(
      LineChart({
        target: el,
        crosshair: true,
        data: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
        width: 640,
        height: 360,
      }),
    );
    const svg = el.querySelector('svg')!;
    const plot = chart.plot!;
    // hover at 90% of the plot → snaps to x=10
    fire(svg, 'pointermove', {
      clientX: plot.left + (plot.right - plot.left) * 0.9,
      clientY: (plot.top + plot.bottom) / 2,
    });
    const line = svg.querySelector('line.vd-chart-crosshair-line')!;
    const xPix = Number(line.getAttribute('x1'));
    const expected = chart.interactionScales!.xInfo.scale(10);
    expect(xPix).toBeCloseTo(expected as number, 4);
    // hover at 5% → snaps to x=0
    fire(svg, 'pointermove', {
      clientX: plot.left + (plot.right - plot.left) * 0.05,
      clientY: (plot.top + plot.bottom) / 2,
    });
    const line2 = svg.querySelector('line.vd-chart-crosshair-line')!;
    expect(Number(line2.getAttribute('x1'))).toBeCloseTo(
      chart.interactionScales!.xInfo.scale(0) as number,
      4,
    );
  });
});

describe('legend toggle + paging', () => {
  const twoSeries = [
    {
      name: 'A',
      data: [
        { x: 'p', y: 100 },
        { x: 'q', y: 90 },
      ],
    },
    {
      name: 'B',
      data: [
        { x: 'p', y: 10 },
        { x: 'q', y: 5 },
      ],
    },
  ];

  it('clicking a legend item hides the series (marks gone, domain from B alone)', () => {
    const el = target();
    const chart = track(
      BarChart({
        target: el,
        series: twoSeries,
        x: 'x',
        y: 'y',
        legend: { toggle: true },
        width: 640,
        height: 360,
      }),
    );
    expect(el.querySelectorAll('rect.vd-chart-bar').length).toBe(4);
    const yMaxBefore = Math.max(
      ...Array.from(el.querySelectorAll('text.vd-chart-tick-y')).map((n) => Number(n.textContent)),
    );
    expect(yMaxBefore).toBeGreaterThanOrEqual(100);

    const item = el.querySelector('g.vd-chart-legend-item')!;
    expect(item.getAttribute('role')).toBe('button');
    fire(item, 'click');
    // series A hidden in options and excluded from render + domain
    expect((chart.options.series as Array<{ hidden?: boolean }>)[0].hidden).toBe(true);
    expect(el.querySelectorAll('rect.vd-chart-bar').length).toBe(2);
    const yMaxAfter = Math.max(
      ...Array.from(el.querySelectorAll('text.vd-chart-tick-y')).map((n) => Number(n.textContent)),
    );
    expect(yMaxAfter).toBeLessThan(100);
    expect(yMaxAfter).toBeLessThanOrEqual(10);
    // the hidden item is rendered dimmed with aria-pressed=true so it can be re-enabled
    const hiddenItem = Array.from(el.querySelectorAll('g.vd-chart-legend-item')).find(
      (n) => n.getAttribute('aria-pressed') === 'true',
    );
    expect(hiddenItem).toBeTruthy();
    fire(hiddenItem!, 'click');
    expect(el.querySelectorAll('rect.vd-chart-bar').length).toBe(4);
  });

  it('legend item is keyboard operable (Enter toggles)', () => {
    const el = target();
    const chart = track(
      BarChart({
        target: el,
        series: twoSeries,
        x: 'x',
        y: 'y',
        legend: { toggle: true },
        width: 640,
        height: 360,
      }),
    );
    const item = el.querySelector('g.vd-chart-legend-item')!;
    fire(item, 'keydown', { key: 'Enter' });
    expect((chart.options.series as Array<{ hidden?: boolean }>)[0].hidden).toBe(true);
  });

  it('more than 8 legend entries render 7 + a "+N more" pager that cycles pages', () => {
    const el = target();
    const many = Array.from({ length: 18 }, (_, i) => ({
      name: `S${i}`,
      data: [{ x: 'p', y: i + 1 }],
    }));
    const chart = track(
      BarChart({ target: el, series: many, x: 'x', y: 'y', width: 640, height: 360 }),
    );
    const texts = () =>
      Array.from(el.querySelector('g.vd-chart-legend')!.querySelectorAll('text')).map(
        (n) => n.textContent,
      );
    // first page: 7 items + "+11 more"
    expect(texts().filter((t) => t?.startsWith('S')).length).toBe(7);
    const more = el.querySelector('g.vd-chart-legend-more')!;
    expect(more.textContent).toBe('+11 more');
    fire(more, 'click');
    // page 1: next 8 items (S7..S14), continuing right after the first page
    const page1 = texts();
    expect(page1).toContain('S7');
    expect(page1).toContain('S14');
    expect(page1).not.toContain('S0');
    expect(el.querySelector('g.vd-chart-legend-more')?.textContent).toBe('+3 more');
    fire(el.querySelector('g.vd-chart-legend-more')!, 'click');
    // page 2: the rest (S15..S17), no pager left
    const page2 = texts();
    expect(page2).toContain('S15');
    expect(page2).toContain('S17');
    expect(el.querySelector('g.vd-chart-legend-more')).toBeNull();
    void chart;
  });

  it('8 or fewer entries render without a pager (1.x silent behavior for ≤8)', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        series: twoSeries,
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
      }),
    );
    expect(el.querySelectorAll('g.vd-chart-legend-more').length).toBe(0);
    // non-toggle mode keeps the plain 1.x legend structure (rect+text, no buttons)
    expect(el.querySelectorAll('g.vd-chart-legend-item').length).toBe(0);
  });

  it('wraps top legend onto multiple rows instead of overflowing plot.right on narrow viewports', () => {
    const el = target();
    const eightSeries = Array.from({ length: 8 }, (_, i) => ({
      name: `Series ${i + 1}`,
      data: [{ x: 'p', y: i + 1 }],
    }));
    const chart = track(
      BarChart({
        target: el,
        series: eightSeries,
        x: 'x',
        y: 'y',
        width: 340,
        height: 280,
      }),
    );

    const legend = el.querySelector('g.vd-chart-legend')!;
    const rects = Array.from(legend.querySelectorAll('rect'));
    const texts = Array.from(legend.querySelectorAll('text'));
    const ys = texts.map((n) => Number(n.getAttribute('y')));

    expect(ys[0]).toBe(14);
    expect(ys.some((y) => y > 14)).toBe(true);
    expect(ys.every((y) => (y - 14) % 16 === 0)).toBe(true);
    // Every legend swatch and text anchor stays inside [plot.left, plot.right].
    rects.forEach((r) => {
      const x = Number(r.getAttribute('x'));
      expect(x).toBeGreaterThanOrEqual(chart.plot.left);
      expect(x).toBeLessThan(chart.plot.right);
    });
    texts.forEach((t) => {
      const x = Number(t.getAttribute('x'));
      expect(x).toBeGreaterThanOrEqual(chart.plot.left);
      expect(x).toBeLessThan(chart.plot.right);
    });
  });
});
