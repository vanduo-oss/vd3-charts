// @vitest-environment jsdom

// v2 performance — event delegation: one listener set on the marks group
// resolves marks via data-vd-mark-key; individual marks carry NO listeners.
// Behavior (tooltip / click / keyboard / touch) is unchanged.

import { afterEach, describe, expect, it, vi } from 'vitest';

import { BarChart, ScatterChart } from '../../src/core.js';
import { DELEGATED_EVENT_TYPES } from '../../src/chrome.js';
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

const ROWS = [
  { cat: 'a', val: 3 },
  { cat: 'b', val: 7 },
  { cat: 'c', val: 5 },
];

function scatterData(n: number) {
  return Array.from({ length: n }, (_, i) => ({ x: i, y: (i * 37) % 100 }));
}

describe('delegated mark events', () => {
  it('marks carry zero listeners; the marks group carries the delegated set (1000 marks)', () => {
    const spy = vi.spyOn(Element.prototype, 'addEventListener');
    const el = target();
    track(
      ScatterChart({
        target: el,
        data: scatterData(1000),
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
      }),
    );
    const marks = new Set(el.querySelectorAll('[data-vd-mark-key]'));
    expect(marks.size).toBe(1000);
    const markListenerCalls = spy.mock.contexts.filter((ctx) => marks.has(ctx as Element));
    expect(markListenerCalls).toHaveLength(0);

    const group = el.querySelector('g.vd-chart-marks')!;
    const groupTypes = spy.mock.contexts
      .map((ctx, i) => (ctx === group ? spy.mock.calls[i][0] : null))
      .filter(Boolean) as string[];
    for (const type of DELEGATED_EVENT_TYPES) {
      expect(groupTypes).toContain(type);
    }
    // one listener per delegated event type (focusin is shared with roving tabindex)
    expect(groupTypes.length).toBeLessThanOrEqual(DELEGATED_EVENT_TYPES.length + 1);
  });

  it('hovering any of 1000 marks still shows its tooltip (delegation resolves the mark)', () => {
    const el = target();
    track(
      ScatterChart({
        target: el,
        data: scatterData(1000),
        x: 'x',
        y: 'y',
        width: 640,
        height: 360,
      }),
    );
    const marks = el.querySelectorAll('[data-vd-mark-key]');
    const mark = marks[500];
    mark.dispatchEvent(new Event('pointerenter', { bubbles: true }));
    const tooltip = el.querySelector('.vd-chart-tooltip')!;
    expect(tooltip.classList.contains('is-visible')).toBe(true);
    expect(tooltip.textContent).toContain('500');
    mark.dispatchEvent(new Event('pointerleave', { bubbles: true }));
    expect(tooltip.classList.contains('is-visible')).toBe(false);
  });

  it('tooltip function/string/false behavior is unchanged through delegation', () => {
    const el = target();
    track(
      BarChart({
        target: el,
        data: ROWS,
        x: 'cat',
        y: 'val',
        tooltip: (d: Record<string, unknown>) => `T:${d.cat}`,
      }),
    );
    const bar = el.querySelector('rect.vd-chart-bar')!;
    bar.dispatchEvent(new Event('pointerenter', { bubbles: true }));
    expect(el.querySelector('.vd-chart-tooltip')!.textContent).toBe('T:a');

    const el2 = target();
    track(BarChart({ target: el2, data: ROWS, x: 'cat', y: 'val', tooltip: false }));
    const bar2 = el2.querySelector('rect.vd-chart-bar')!;
    bar2.dispatchEvent(new Event('pointerenter', { bubbles: true }));
    expect(el2.querySelector('.vd-chart-tooltip')).toBeNull();
  });

  it('click and Enter/Space fire the mark click callback; Escape hides the tooltip', () => {
    const el = target();
    const clicks: unknown[] = [];
    track(
      BarChart({
        target: el,
        data: ROWS,
        x: 'cat',
        y: 'val',
        onBarClick: (e) => clicks.push(e.datum),
      }),
    );
    const bar = el.querySelectorAll('rect.vd-chart-bar')[1];
    bar.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(clicks).toEqual([
      { cat: 'b', val: 7 },
      { cat: 'b', val: 7 },
      { cat: 'b', val: 7 },
    ]);

    bar.dispatchEvent(new Event('pointerenter', { bubbles: true }));
    expect(el.querySelector('.vd-chart-tooltip')!.classList.contains('is-visible')).toBe(true);
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(el.querySelector('.vd-chart-tooltip')!.classList.contains('is-visible')).toBe(false);
  });

  it('touch pointerup toggles the touch tooltip; outside pointerdown dismisses', () => {
    const el = target();
    track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val', width: 400, height: 240 }));
    const bar = el.querySelector('rect.vd-chart-bar')!;
    const up = new Event('pointerup', { bubbles: true });
    Object.defineProperty(up, 'pointerType', { value: 'touch' });
    bar.dispatchEvent(up);
    const tip = el.querySelector('.vd-chart-tooltip')!;
    expect(tip.classList.contains('is-visible')).toBe(true);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(tip.classList.contains('is-visible')).toBe(false);
  });

  it('focus/blur on a mark show/hide the tooltip through the delegated capture listeners', () => {
    const el = target();
    track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    const bar = el.querySelector('rect.vd-chart-bar') as HTMLElement;
    bar.focus();
    const tooltip = el.querySelector('.vd-chart-tooltip')!;
    expect(tooltip.classList.contains('is-visible')).toBe(true);
    expect(tooltip.textContent).toContain('a');
    bar.blur();
    expect(tooltip.classList.contains('is-visible')).toBe(false);
  });

  it('pointermove on a mark updates the tooltip', () => {
    const el = target();
    track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    const bars = el.querySelectorAll('rect.vd-chart-bar');
    bars[2].dispatchEvent(new Event('pointerenter', { bubbles: true }));
    expect(el.querySelector('.vd-chart-tooltip')!.textContent).toContain('c');
    bars[2].dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
    expect(el.querySelector('.vd-chart-tooltip')!.classList.contains('is-visible')).toBe(true);
  });
});
