// @vitest-environment jsdom

// v2 capabilities — `animation` option via WAAPI on opacity/transform only,
// honoring prefers-reduced-motion. jsdom has no Element.animate, so tests stub
// it and assert call/skip behavior.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BarChart } from '../../src/core.js';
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

let animateSpy: ReturnType<typeof vi.fn>;
let originalAnimate: unknown;
let originalMatchMedia: unknown;

beforeEach(() => {
  animateSpy = vi.fn(() => ({ cancel() {}, finished: Promise.resolve() }));
  originalAnimate = (Element.prototype as unknown as { animate?: unknown }).animate;
  (Element.prototype as unknown as { animate: unknown }).animate = animateSpy;
  originalMatchMedia = window.matchMedia;
});

afterEach(() => {
  if (originalAnimate === undefined) {
    delete (Element.prototype as unknown as { animate?: unknown }).animate;
  } else {
    (Element.prototype as unknown as { animate: unknown }).animate = originalAnimate;
  }
  window.matchMedia = originalMatchMedia as typeof window.matchMedia;
  instances.splice(0).forEach((chart) => chart.destroy());
  document.body.replaceChildren();
});

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

const data = [
  { x: 'a', y: 3 },
  { x: 'b', y: 7 },
];

describe('animation option (WAAPI)', () => {
  it('animates mark enter on initial render when enabled', () => {
    mockReducedMotion(false);
    track(
      BarChart({
        target: target(),
        data,
        x: 'x',
        y: 'y',
        animation: { duration: 300, stagger: 40 },
        width: 640,
        height: 360,
      }),
    );
    expect(animateSpy).toHaveBeenCalled();
    const calls = animateSpy.mock.calls;
    expect(calls.length).toBe(2); // two bars enter
    // opacity + transform only
    const keyframes = calls[0][0] as Array<Record<string, string>>;
    keyframes.forEach((frame) => {
      Object.keys(frame).forEach((k) => expect(['opacity', 'transform']).toContain(k));
    });
    const opts = calls[0][1] as { duration: number; delay: number; fill: string };
    expect(opts.duration).toBe(300);
    expect(opts.fill).toBe('both');
    // stagger: second mark delayed by 40ms
    expect((calls[1][1] as { delay: number }).delay).toBe(40);
  });

  it('does NOT call animate() under prefers-reduced-motion: reduce', () => {
    mockReducedMotion(true);
    track(
      BarChart({
        target: target(),
        data,
        x: 'x',
        y: 'y',
        animation: { duration: 300 },
        width: 640,
        height: 360,
      }),
    );
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('animation: false (default) never calls animate()', () => {
    mockReducedMotion(false);
    track(BarChart({ target: target(), data, x: 'x', y: 'y', width: 640, height: 360 }));
    track(
      BarChart({
        target: target(),
        data,
        x: 'x',
        y: 'y',
        animation: false,
        width: 640,
        height: 360,
      }),
    );
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('update re-render animates persisted marks (FLIP) instead of enter', () => {
    mockReducedMotion(false);
    const chart = track(
      BarChart({
        target: target(),
        data,
        x: 'x',
        y: 'y',
        animation: { duration: 200 },
        width: 640,
        height: 360,
      }),
    );
    animateSpy.mockClear();
    chart.update({
      data: [
        { x: 'a', y: 9 },
        { x: 'b', y: 2 },
      ],
    });
    expect(animateSpy).toHaveBeenCalled();
    // persisted keys → FLIP tween or opacity tween, not the enter keyframes
    const keyframes = animateSpy.mock.calls[0][0] as Array<Record<string, string>>;
    expect(keyframes[0].transform === undefined || keyframes[0].opacity !== 0).toBe(true);
  });
});
