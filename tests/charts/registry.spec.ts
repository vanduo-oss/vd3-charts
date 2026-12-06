// @vitest-environment jsdom

// v2-foundation: chart-type plugin registry (src/registry.js) wired into the
// core factories and <VdChart>, plus the ChartInstance lifecycle hook emitter
// (on/off + beforeRender/afterRender/beforeUpdate/destroy with throw isolation).

import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VdChart } from '../../src/index.js';
import {
  BarChart,
  createChart,
  getChartType,
  listChartTypes,
  registerChartType,
  unregisterChartType,
} from '../../src/core.js';
import type { ChartInstance } from '../../src/core.js';

const instances: ChartInstance[] = [];
const wrappers: VueWrapper[] = [];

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

/** A minimal custom chart type: one labelled circle per row. */
function gaugeDefinition() {
  return {
    render(instance: ChartInstance) {
      const { target: el, options } = instance;
      const data = Array.isArray(options.data) ? options.data : [];
      el.replaceChildren();
      el.classList.add('vd-chart-root', `vd-chart-${instance.kind}`);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'vd-chart-svg');
      const marks = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      marks.setAttribute('class', 'vd-chart-marks vd-chart-gauge');
      data.forEach((row, index) => {
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('class', 'vd-chart-gauge-mark');
        circle.setAttribute('cx', String(20 + index * 30));
        circle.setAttribute('cy', '40');
        circle.setAttribute('r', '8');
        marks.appendChild(circle);
      });
      svg.appendChild(marks);
      el.appendChild(svg);
    },
  };
}

afterEach(() => {
  instances.splice(0).forEach((chart) => chart.destroy());
  while (wrappers.length) wrappers.pop()!.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Leave the registry as found: drop any plugin registrations.
  for (const kind of listChartTypes()) {
    if (!['bar', 'line', 'area', 'scatter', 'donut', 'pie'].includes(kind)) {
      unregisterChartType(kind);
    }
  }
});

describe('chart-type registry — register / get / list / unregister', () => {
  it('lists the six built-ins, which self-registered at module load', () => {
    const kinds = listChartTypes();
    for (const kind of ['bar', 'line', 'area', 'scatter', 'donut', 'pie']) {
      expect(kinds).toContain(kind);
      expect(typeof getChartType(kind)?.render).toBe('function');
    }
  });

  it('getChartType returns undefined for unknown kinds', () => {
    expect(getChartType('nope')).toBeUndefined();
    expect(getChartType('')).toBeUndefined();
  });

  it('registerChartType adds a plugin type; unregisterChartType removes it', () => {
    const definition = gaugeDefinition();
    const dispose = registerChartType('gauge', definition);
    expect(typeof dispose).toBe('function');
    expect(getChartType('gauge')).toBe(definition);
    expect(listChartTypes()).toContain('gauge');

    expect(unregisterChartType('gauge')).toBe(true);
    expect(getChartType('gauge')).toBeUndefined();
    expect(listChartTypes()).not.toContain('gauge');
    expect(unregisterChartType('gauge')).toBe(false);
  });

  it('the disposer returned by registerChartType unregisters the plugin', () => {
    const dispose = registerChartType('gauge', gaugeDefinition());
    expect(dispose()).toBe(true);
    expect(getChartType('gauge')).toBeUndefined();
  });

  it('re-registering the same kind overrides the previous plugin', () => {
    registerChartType('gauge', gaugeDefinition());
    const second = { render: () => {} };
    registerChartType('gauge', second);
    expect(getChartType('gauge')).toBe(second);
    unregisterChartType('gauge');
  });

  it('a plugin may override a built-in; unregistering restores the built-in', () => {
    const builtin = getChartType('bar');
    const override = { render: () => {} };
    registerChartType('bar', override);
    expect(getChartType('bar')).toBe(override);
    unregisterChartType('bar');
    expect(getChartType('bar')).toBe(builtin);
  });

  it('validates kind and definition', () => {
    expect(() => registerChartType('', { render: () => {} })).toThrow(TypeError);
    expect(() => registerChartType('gauge', null as never)).toThrow(TypeError);
    expect(() => registerChartType('gauge', {} as never)).toThrow(/render/);
    expect(() => registerChartType('gauge', { render: 42 } as never)).toThrow(/render/);
  });
});

describe('createChart — registry resolution and BarChart fallback', () => {
  it('creates a registered custom type through the registry', () => {
    registerChartType('gauge', gaugeDefinition());
    const el = target();
    const chart = track(createChart('gauge', { target: el, data: ROWS }));
    expect(chart.kind).toBe('gauge');
    expect(el.classList.contains('vd-chart-gauge')).toBe(true);
    expect(el.querySelectorAll('circle.vd-chart-gauge-mark')).toHaveLength(3);
  });

  it('resolves built-ins through the registry uniformly', () => {
    const el = target();
    const chart = track(createChart('bar', { target: el, data: ROWS, x: 'cat', y: 'val' }));
    expect(chart.kind).toBe('bar');
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
  });

  it('falls back to BarChart for unknown types (1.x behavior)', () => {
    const el = target();
    const chart = track(createChart('histogram', { target: el, data: ROWS, x: 'cat', y: 'val' }));
    expect(chart.kind).toBe('bar');
    expect(el.classList.contains('vd-chart-bar')).toBe(true);
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
  });

  it('falls back to BarChart for null/empty type', () => {
    const el = target();
    const chart = track(createChart(null, { target: el, data: ROWS, x: 'cat', y: 'val' }));
    expect(chart.kind).toBe('bar');
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
  });

  it('a plugin overriding a built-in wins in createChart (registry first)', () => {
    registerChartType('bar', gaugeDefinition());
    const el = target();
    const chart = track(createChart('bar', { target: el, data: ROWS }));
    expect(chart.kind).toBe('bar');
    expect(el.querySelectorAll('circle.vd-chart-gauge-mark')).toHaveLength(3);
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(0);
    unregisterChartType('bar');
  });
});

describe('VdChart resolves type through the registry', () => {
  it('renders a registered custom type via <VdChart type="gauge">', () => {
    registerChartType('gauge', gaugeDefinition());
    const wrapper = mount(VdChart, { props: { type: 'gauge', data: ROWS } });
    wrappers.push(wrapper);
    expect(wrapper.classes()).toContain('vd-chart-gauge');
    expect(wrapper.findAll('circle.vd-chart-gauge-mark')).toHaveLength(3);
  });

  it('still falls back to BarChart for an invalid type', () => {
    const wrapper = mount(VdChart, {
      props: { type: 'not-a-chart', data: ROWS, x: 'cat', y: 'val' },
    });
    wrappers.push(wrapper);
    expect(wrapper.classes()).toContain('vd-chart-bar');
    expect(wrapper.findAll('rect.vd-chart-bar')).toHaveLength(3);
  });
});

describe('ChartInstance lifecycle hooks', () => {
  it('emits beforeRender/afterRender around render() and beforeUpdate on update()', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    const order: string[] = [];
    chart.on('beforeRender', () => order.push('beforeRender'));
    chart.on('afterRender', () => order.push('afterRender'));
    chart.on('beforeUpdate', () => order.push('beforeUpdate'));

    chart.update({ data: [{ cat: 'z', val: 9 }] });
    expect(order).toEqual(['beforeUpdate', 'beforeRender', 'afterRender']);

    order.length = 0;
    chart.render();
    expect(order).toEqual(['beforeRender', 'afterRender']);
  });

  it('afterRender fires exactly once after the DOM was rebuilt', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    const observed: number[] = [];
    const spy = vi.fn(() => {
      observed.push(el.querySelectorAll('rect.vd-chart-bar').length);
    });
    chart.on('afterRender', spy);

    chart.update({ data: [{ cat: 'z', val: 9 }] });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(observed).toEqual([1]); // DOM already rebuilt when the hook ran
  });

  it('hooks receive the chart instance', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    const spy = vi.fn();
    chart.on('afterRender', spy);
    chart.render();
    expect(spy).toHaveBeenCalledWith(chart);
  });

  it('emits destroy exactly once on destroy()', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    const spy = vi.fn();
    chart.on('destroy', spy);
    chart.update({ data: ROWS });
    expect(spy).not.toHaveBeenCalled();
    chart.destroy();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(chart);
    chart.destroy(); // idempotent — no second emit
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('off() and the returned unsubscribe stop delivery', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    const a = vi.fn();
    const b = vi.fn();
    const offA = chart.on('afterRender', a);
    chart.on('afterRender', b);
    chart.render();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    expect(chart.off('afterRender', b)).toBe(true);
    expect(chart.off('afterRender', b)).toBe(false);
    offA();
    chart.render();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('a throwing hook is isolated via console.warn and never breaks the render', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const after = vi.fn();
    chart.on('afterRender', () => {
      throw new Error('boom');
    });
    chart.on('afterRender', after);

    expect(() => chart.update({ data: [{ cat: 'z', val: 9 }] })).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('afterRender');
    // the render completed and the remaining listener still ran
    expect(el.querySelectorAll('rect.vd-chart-bar')).toHaveLength(1);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('rejects unknown hook names and non-function listeners', () => {
    const el = target();
    const chart = track(BarChart({ target: el, data: ROWS, x: 'cat', y: 'val' }));
    expect(() => chart.on('wheel' as never, () => {})).toThrow(/Unknown chart lifecycle hook/);
    expect(() => chart.on('afterRender', null as never)).toThrow(TypeError);
  });
});
