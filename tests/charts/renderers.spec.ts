// @vitest-environment jsdom

// v2-foundation: the renderer interface (src/renderers.js) on ChartInstance —
// `renderer` option (default 'svg'), `setRenderer(name)`, delegation of mark
// drawing to the active renderer, hitTest delegation, and renderer destroy on
// instance destroy. The svg renderer's output is pinned byte-for-byte by
// dom-stability.spec.ts; here a fake renderer proves the interface contract.

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BarChart,
  getRenderer,
  listRenderers,
  registerRenderer,
  svgRenderer,
  unregisterRenderer,
} from '../../src/core.js';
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

const ROWS = [
  { cat: 'a', val: 3 },
  { cat: 'b', val: 7 },
  { cat: 'c', val: 5 },
];

function fakeRenderer(name = 'fake') {
  return {
    name,
    mount: vi.fn((_instance: unknown, layer: unknown) => layer ?? null),
    render: vi.fn(),
    hitTest: vi.fn(() => ({ element: null, key: 'fake-key' })),
    destroy: vi.fn(),
  };
}

afterEach(() => {
  instances.splice(0).forEach((chart) => chart.destroy());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  for (const name of listRenderers()) {
    if (name !== 'svg') unregisterRenderer(name);
  }
});

describe('renderer registry', () => {
  it('ships the svg renderer by default', () => {
    expect(listRenderers()).toEqual(['svg']);
    expect(getRenderer('svg')).toBe(svgRenderer);
    expect(getRenderer('nope')).toBeUndefined();
  });

  it('registerRenderer adds a renderer; unregisterRenderer removes it (svg is protected)', () => {
    const fake = fakeRenderer();
    const dispose = registerRenderer(fake as never);
    expect(listRenderers()).toEqual(['svg', 'fake']);
    expect(getRenderer('fake')).toBe(fake);
    expect(unregisterRenderer('svg')).toBe(false);
    expect(dispose()).toBe(true);
    expect(listRenderers()).toEqual(['svg']);
    expect(unregisterRenderer('fake')).toBe(false);
  });

  it('validates renderer shape', () => {
    expect(() => registerRenderer(null as never)).toThrow(TypeError);
    expect(() => registerRenderer({ name: '', render: () => {} } as never)).toThrow(/name/);
    expect(() => registerRenderer({ name: 'x' } as never)).toThrow(/render/);
  });
});

describe('ChartInstance renderer option + setRenderer', () => {
  it('defaults to the svg renderer and draws SVG marks inside .vd-chart-marks', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    expect(chart.renderer).toBe('svg');
    const marks = el.querySelector('g.vd-chart-marks');
    expect(marks).not.toBeNull();
    expect(marks!.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
    expect(marks!.querySelector('rect')!.namespaceURI).toBe('http://www.w3.org/2000/svg');
  });

  it('honors the renderer option at construction and delegates rendering to it', () => {
    const fake = fakeRenderer();
    registerRenderer(fake as never);
    const el = target();
    const chart = track(
      BarChart({ target: el, data: ROWS, x: 'cat', y: 'val', renderer: 'fake' } as never),
    );
    expect(chart.renderer).toBe('fake');
    expect(fake.render).toHaveBeenCalledTimes(1);
    expect(fake.render.mock.calls[0][0]).toBe(chart);
    expect(fake.mount).toHaveBeenCalledTimes(1);
  });

  it('setRenderer switches the active renderer and re-renders through it', () => {
    const fake = fakeRenderer();
    registerRenderer(fake as never);
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);

    const returned = chart.setRenderer('fake');
    expect(returned).toBe(chart);
    expect(chart.renderer).toBe('fake');
    expect(fake.render).toHaveBeenCalledTimes(1);
    expect(fake.mount).toHaveBeenCalled();

    // back to svg — the 1.x DOM returns
    chart.setRenderer('svg');
    expect(chart.renderer).toBe('svg');
    expect(el.querySelectorAll('g.vd-chart-marks rect.vd-chart-bar')).toHaveLength(3);
  });

  it('setRenderer with an unknown name warns and keeps the current renderer', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    const returned = chart.setRenderer('canvas');
    expect(returned).toBe(chart);
    expect(chart.renderer).toBe('svg');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('canvas');
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
  });

  it('an unknown renderer option at construction falls back to svg with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = target();
    const chart = track(
      BarChart({ target: el, data: ROWS, x: 'cat', y: 'val', renderer: 'webgl' } as never),
    );
    expect(chart.renderer).toBe('svg');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
  });

  it('update({ renderer }) switches renderers in place', () => {
    const fake = fakeRenderer();
    registerRenderer(fake as never);
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));

    chart.update({ renderer: 'fake' } as never);
    expect(chart.renderer).toBe('fake');
    expect(fake.render).toHaveBeenCalled();

    chart.update({ renderer: 'svg' } as never);
    expect(chart.renderer).toBe('svg');
    expect(el.querySelectorAll('g.vd-chart-marks rect.vd-chart-bar')).toHaveLength(3);
  });

  it('hitTest delegates to the active renderer', () => {
    const fake = fakeRenderer();
    registerRenderer(fake as never);
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));

    // svg in jsdom has no elementFromPoint — the guard returns null
    expect(chart.hitTest(1, 1)).toBeNull();

    chart.setRenderer('fake');
    expect(chart.hitTest(1, 1)).toEqual({ element: null, key: 'fake-key' });
    expect(fake.hitTest).toHaveBeenCalledWith(chart, 1, 1);
  });

  it('destroy() runs the active renderer destroy hook together with the destroy lifecycle event', () => {
    const fake = fakeRenderer();
    registerRenderer(fake as never);
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    chart.setRenderer('fake');
    const hook = vi.fn();
    chart.on('destroy', hook);

    chart.destroy();
    expect(fake.destroy).toHaveBeenCalledTimes(1);
    expect(fake.destroy).toHaveBeenCalledWith(chart);
    expect(hook).toHaveBeenCalledTimes(1);
  });

  it('the svg renderer implements the documented interface', () => {
    expect(svgRenderer.name).toBe('svg');
    expect(typeof svgRenderer.mount).toBe('function');
    expect(typeof svgRenderer.render).toBe('function');
    expect(typeof svgRenderer.hitTest).toBe('function');
    expect(typeof svgRenderer.destroy).toBe('function');
  });
});
