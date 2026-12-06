// @vitest-environment jsdom

// v2 performance — keyed partial mark updates: re-renders reuse existing mark
// nodes by data-vd-mark-key, update attributes in place, and insert/remove
// only the diff. With 1.x options the resulting DOM is structurally identical
// to a full rebuild (byte-identical innerHTML vs a fresh chart), and a focused
// mark keeps focus.

import { afterEach, describe, expect, it } from 'vitest';

import { BarChart, LineChart, ScatterChart } from '../../src/core.js';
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

function normalize(html: string): string {
  return html
    .replace(/vd-chart-(clip|title|desc)-\d+/g, 'vd-chart-$1-N')
    .replace(/url\(#vd-chart-clip-\d+\)/g, 'url(#vd-chart-clip-N)');
}

const ROWS_A = [
  { id: 'a', cat: 'A', val: 3 },
  { id: 'b', cat: 'B', val: 7 },
  { id: 'c', cat: 'C', val: 5 },
];
const ROWS_B = [
  { id: 'b', cat: 'B2', val: 9 }, // kept key, changed value/label
  { id: 'd', cat: 'D', val: 2 }, // inserted
  { id: 'a', cat: 'A', val: 4 }, // kept key, moved order
];

describe('keyed partial mark updates', () => {
  it('reuses nodes for kept keys, updates attrs in place, inserts/removes only the diff', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS_A, x: 'cat', y: 'val' }));
    const before = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    const nodeA = before[0];
    const nodeB = before[1];
    const nodeC = before[2];

    chart.update({ data: ROWS_B });

    const after = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    expect(after).toHaveLength(3);
    // kept keys reuse the very same node objects; order normalized to the new data order [b, d, a]
    expect(after[0]).toBe(nodeB);
    expect(after[2]).toBe(nodeA);
    expect(after[1]).not.toBe(nodeC); // 'c' removed, 'd' inserted fresh
    expect(after[1].getAttribute('aria-label')).toBe('D: 2');
    // attributes updated in place
    expect(nodeB.getAttribute('aria-label')).toBe('B2: 9');
    expect(Number(nodeB.getAttribute('height'))).toBeGreaterThan(0);
    expect(nodeA.getAttribute('aria-label')).toBe('A: 4');
  });

  it('produces byte-identical DOM to a fresh full render with the same options', () => {
    const el1 = target();
    const chart = track(BarChart({ target: el1, data: ROWS_A, x: 'cat', y: 'val', title: 'T' }));
    chart.update({ data: ROWS_B, title: 'T2' });

    const el2 = target();
    track(BarChart({ target: el2, data: ROWS_B, x: 'cat', y: 'val', title: 'T2' }));

    expect(normalize(el1.innerHTML)).toBe(normalize(el2.innerHTML));
  });

  it('byte-identical DOM also holds for line points and scatter across updates', () => {
    const lineData1 = Array.from({ length: 50 }, (_, i) => ({ x: i, y: i % 7 }));
    const lineData2 = Array.from({ length: 40 }, (_, i) => ({ x: i + 10, y: (i * 3) % 11 }));
    const el1 = target();
    const chart = track(LineChart({ target: el1, data: lineData1, x: 'x', y: 'y' }));
    chart.update({ data: lineData2 });
    const el2 = target();
    track(LineChart({ target: el2, data: lineData2, x: 'x', y: 'y' }));
    expect(normalize(el1.innerHTML)).toBe(normalize(el2.innerHTML));

    const el3 = target();
    const sc = track(ScatterChart({ target: el3, data: lineData1, x: 'x', y: 'y' }));
    sc.update({ data: lineData2 });
    const el4 = target();
    track(ScatterChart({ target: el4, data: lineData2, x: 'x', y: 'y' }));
    expect(normalize(el3.innerHTML)).toBe(normalize(el4.innerHTML));
  });

  it('focus survives a data update that keeps the focused mark key', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS_A, x: 'cat', y: 'val' }));
    const bars = el.querySelectorAll('rect.vd-chart-bar');
    const focused = bars[1] as HTMLElement; // id 'b'
    focused.focus();
    expect(document.activeElement).toBe(focused);

    chart.update({ data: ROWS_B }); // keeps id 'b'
    const keyB = focused.getAttribute('data-vd-mark-key');
    const active = document.activeElement as Element | null;
    expect(active?.getAttribute('data-vd-mark-key')).toBe(keyB);
    expect(active?.getAttribute('aria-label')).toBe('B2: 9');
  });

  it('focus moves to a remaining neighbor when the focused mark is removed', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS_A, x: 'cat', y: 'val' }));
    const bars = el.querySelectorAll('rect.vd-chart-bar');
    (bars[2] as HTMLElement).focus(); // id 'c'
    chart.update({ data: [{ id: 'a', cat: 'A', val: 1 }] }); // 'c' removed
    const active = document.activeElement as Element | null;
    expect(active?.getAttribute('aria-label')).toBe('A: 1');
  });

  it('a theme-only update reuses every mark node (no rebuild)', () => {
    const el = target();
    const chart = track(
      BarChart({ target: el, data: ROWS_A, x: 'cat', y: 'val', color: '#111111' }),
    );
    const before = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    chart.update({ color: '#222222' });
    const after = Array.from(el.querySelectorAll('rect.vd-chart-bar'));
    expect(after).toHaveLength(before.length);
    after.forEach((node, i) => {
      expect(node).toBe(before[i]);
      expect(node.getAttribute('fill')).toBe('#222222');
    });
  });
});
