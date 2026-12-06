// @vitest-environment jsdom

// v2 capabilities — VdChart props for the new options (all default to 1.x
// behavior) and `<VdChart type="...">` resolving plugin types via the registry.

import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref } from 'vue';

import { VdChart } from '../../src/vue.js';

afterEach(() => {
  document.body.replaceChildren();
});

function mountSimple(props: Record<string, unknown>) {
  return mount(VdChart as never, { props: props as never, attachTo: document.body });
}

describe('VdChart v2 props', () => {
  it('renders plugin types via <VdChart type="gauge">', () => {
    const wrapper = mountSimple({ type: 'gauge', data: [{ value: 72, max: 100 }], height: 300 });
    expect(wrapper.element.querySelector('path.vd-chart-gauge-arc')).toBeTruthy();
    expect(wrapper.element.querySelector('svg')?.getAttribute('aria-roledescription')).toBe(
      'gauge chart',
    );
    wrapper.unmount();
  });

  it('forwards stack + series to a stacked bar chart', () => {
    const wrapper = mountSimple({
      type: 'bar',
      stack: true,
      data: [
        { x: 'p', y: 60 },
        { x: 'q', y: 30 },
      ],
      series: [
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
      ],
      x: 'x',
      y: 'y',
      height: 300,
    });
    const bars = wrapper.element.querySelectorAll('rect.vd-chart-bar');
    expect(bars.length).toBe(4);
    const labels = Array.from(wrapper.element.querySelectorAll('text.vd-chart-tick-y')).map(
      (n) => n.textContent,
    );
    expect(Math.max(...labels.map(Number))).toBe(100); // stacked domain = sum
    wrapper.unmount();
  });

  it('forwards yScale, locale, palette and direction', () => {
    const wrapper = mountSimple({
      type: 'bar',
      data: [{ x: 'a', y: 1000 }],
      x: 'x',
      y: 'y',
      yScale: 'log',
      locale: 'de-DE',
      palette: 'colorblind',
      direction: 'rtl',
      height: 300,
    });
    const bar = wrapper.element.querySelector('rect.vd-chart-bar')!;
    expect(bar.getAttribute('fill')).toBe('#E69F00'); // colorblind palette
    expect(wrapper.element.querySelector('svg')?.getAttribute('class')).toContain('vd-chart-rtl');
    const yTicks = Array.from(wrapper.element.querySelectorAll('text.vd-chart-tick-y')).map(
      (n) => n.textContent,
    );
    expect(yTicks).toContain('1.000'); // de-DE
    wrapper.unmount();
  });

  it('forwards zoom/crosshair/animation options and xTickCount', async () => {
    const wrapper = mountSimple({
      type: 'line',
      data: [
        { x: 0, y: 1 },
        { x: 1, y: 3 },
        { x: 2, y: 2 },
      ],
      xTickCount: 2,
      zoom: { x: true, brush: true },
      crosshair: true,
      animation: { duration: 200 },
      curve: 'monotone',
      connectNulls: false,
      height: 300,
    });
    const d = wrapper.element.querySelector('path.vd-chart-line-path')?.getAttribute('d') || '';
    expect(d).toContain('C'); // monotone curve forwarded
    expect(wrapper.element.querySelectorAll('text.vd-chart-tick-x').length).toBeLessThanOrEqual(4);
    wrapper.unmount();
  });

  it('re-renders when a v2 prop changes (watch list)', async () => {
    const curve = ref('linear');
    const wrapper = mount(
      defineComponent({
        setup() {
          return () =>
            h(VdChart as never, {
              type: 'line',
              data: [
                { x: 0, y: 1 },
                { x: 1, y: 3 },
                { x: 2, y: 2 },
              ],
              curve: curve.value,
              height: 300,
            });
        },
      }),
      { attachTo: document.body },
    );
    const before = wrapper.element.querySelector('path.vd-chart-line-path')?.getAttribute('d');
    curve.value = 'step';
    await nextTick();
    const after = wrapper.element.querySelector('path.vd-chart-line-path')?.getAttribute('d');
    expect(after).not.toBe(before);
    // step curve: horizontal-then-vertical segments (more L commands than linear)
    expect((after!.match(/L/g) || []).length).toBeGreaterThan((before!.match(/L/g) || []).length);
    wrapper.unmount();
  });

  it('unknown type still falls back to bar', () => {
    const wrapper = mountSimple({
      type: 'definitely-not-a-type',
      data: [{ x: 'a', y: 1 }],
      x: 'x',
      y: 'y',
      height: 300,
    });
    expect(wrapper.element.querySelectorAll('rect.vd-chart-bar').length).toBe(1);
    wrapper.unmount();
  });
});
