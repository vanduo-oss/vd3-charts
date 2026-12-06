// @vitest-environment jsdom

// v2-foundation: the useChart composable (src/vue.js) — mounts a chart into the
// returned `el` ref on mount, exposes instance/update/refresh/destroy, and
// destroys the instance on unmount with no leaked DOM.

import { mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { afterEach, describe, expect, it } from 'vitest';

import { registerChartType, unregisterChartType } from '../../src/core.js';
import { useChart } from '../../src/vue.js';

type UseChartHandleShim = ReturnType<typeof useChart>;

const wrappers: VueWrapper[] = [];

const ROWS = [
  { cat: 'a', val: 3 },
  { cat: 'b', val: 7 },
  { cat: 'c', val: 5 },
];

function mountWith(options: Record<string, unknown>) {
  let handle: UseChartHandleShim | null = null;
  const Comp = defineComponent({
    setup() {
      handle = useChart(options as never) as UseChartHandleShim;
      return () => h('div', { ref: handle!.el, class: 'host' });
    },
  });
  const wrapper = mount(Comp);
  wrappers.push(wrapper);
  return { wrapper, handle: handle! };
}

afterEach(() => {
  while (wrappers.length) wrappers.pop()!.unmount();
  document.body.replaceChildren();
  unregisterChartType('gauge');
});

describe('useChart — lifecycle', () => {
  it('renders the chart into the bound el on mount', () => {
    const { wrapper, handle } = mountWith({ type: 'bar', data: ROWS, x: 'cat', y: 'val' });
    const host = wrapper.find('div.host').element;
    expect(host.querySelector('svg.vd-chart-svg')).not.toBeNull();
    expect(host.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
    expect(host.classList.contains('vd-chart-root')).toBe(true);
    expect(handle.instance()?.kind).toBe('bar');
  });

  it('update() merges options and re-renders in place', () => {
    const { wrapper, handle } = mountWith({ type: 'bar', data: ROWS, x: 'cat', y: 'val' });
    const host = wrapper.find('div.host').element;
    handle.update({ data: [{ cat: 'z', val: 9 }] });
    expect(host.querySelectorAll('rect.vd-chart-bar')).toHaveLength(1);
    expect(handle.instance()?.options.data).toEqual([{ cat: 'z', val: 9 }]);
  });

  it('refresh() re-renders without changing options', () => {
    const { wrapper, handle } = mountWith({ type: 'bar', data: ROWS, x: 'cat', y: 'val' });
    const host = wrapper.find('div.host').element;
    const before = host.innerHTML;
    handle.refresh();
    expect(host.querySelectorAll('rect.vd-chart-bar')).toHaveLength(3);
    expect(host.innerHTML).not.toBe(before); // rebuilt (clip ids advance)
  });

  it('destroy() empties the container and nulls the instance', () => {
    const { wrapper, handle } = mountWith({ type: 'bar', data: ROWS, x: 'cat', y: 'val' });
    const host = wrapper.find('div.host').element;
    handle.destroy();
    expect(host.innerHTML).toBe('');
    expect(handle.instance()).toBeNull();
  });

  it('destroys the instance on unmount with no leaked DOM', () => {
    const { wrapper, handle } = mountWith({ type: 'bar', data: ROWS, x: 'cat', y: 'val' });
    const host = wrapper.find('div.host').element;
    expect(host.querySelector('svg')).not.toBeNull();
    const instance = handle.instance();
    let destroyHook = 0;
    instance!.on('destroy', () => {
      destroyHook += 1;
    });

    wrapper.unmount();

    expect(host.innerHTML).toBe('');
    expect(handle.instance()).toBeNull();
    expect(destroyHook).toBe(1);
  });

  it('resolves custom registry types like VdChart (and falls back to bar)', () => {
    registerChartType('gauge', {
      render(instance) {
        const el = instance.target;
        el.replaceChildren();
        el.classList.add('vd-chart-root', `vd-chart-${instance.kind}`);
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'vd-chart-svg');
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'vd-chart-marks vd-chart-gauge');
        (Array.isArray(instance.options.data) ? instance.options.data : []).forEach((row, i) => {
          const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          c.setAttribute('class', 'vd-chart-gauge-mark');
          c.setAttribute('cx', String(10 + i * 10));
          g.appendChild(c);
        });
        svg.appendChild(g);
        el.appendChild(svg);
      },
    });
    const { wrapper } = mountWith({ type: 'gauge', data: ROWS });
    expect(wrapper.find('div.host').element.classList.contains('vd-chart-gauge')).toBe(true);
    expect(wrapper.findAll('circle.vd-chart-gauge-mark')).toHaveLength(3);

    const fallback = mountWith({ type: 'nope', data: ROWS, x: 'cat', y: 'val' });
    expect(fallback.wrapper.find('div.host').element.classList.contains('vd-chart-bar')).toBe(true);
    expect(fallback.wrapper.findAll('rect.vd-chart-bar')).toHaveLength(3);
  });
});
