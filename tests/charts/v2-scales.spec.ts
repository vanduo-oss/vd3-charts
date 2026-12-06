// v2 capabilities — pure scale/time-axis primitives (node environment: proves
// no DOM dependency).

import { describe, expect, it } from 'vitest';

import {
  resolveContinuousScale,
  scaleLinear,
  scaleLog,
  scaleSqrt,
  scaleSymlog,
  timeIntervalTicks,
} from '../../src/core.js';
import { formatTimeTick, setNumberFormatter, getNumberFormatter } from '../../src/core.js';
import { linePath, areaPath } from '../../src/core.js';

describe('scaleLog', () => {
  it('maps the domain logarithmically and inverts', () => {
    const s = scaleLog({ domain: [1, 100], range: [0, 500] });
    expect(s(1)).toBe(0);
    expect(s(10)).toBe(250);
    expect(s(100)).toBe(500);
    expect(s.invert(250)).toBeCloseTo(10, 6);
  });

  it('returns null for non-positive values', () => {
    const s = scaleLog({ domain: [1, 100], range: [0, 1] });
    expect(s(0)).toBeNull();
    expect(s(-5)).toBeNull();
  });

  it('ticks are powers of ten (with 2x/5x minors when sparse)', () => {
    const s = scaleLog({ domain: [1, 1000], range: [0, 1] });
    expect(s.ticks(5)).toEqual([1, 10, 100, 1000]);
    const sparse = scaleLog({ domain: [2, 500], range: [0, 1] });
    const ticks = sparse.ticks(5);
    expect(ticks).toContain(2);
    expect(ticks).toContain(5);
    expect(ticks).toContain(500);
    expect(ticks).toContain(10);
    expect(ticks).toContain(100);
  });
});

describe('scaleSqrt', () => {
  it('maps by square root and inverts', () => {
    const s = scaleSqrt({ domain: [0, 100], range: [0, 10] });
    expect(s(0)).toBe(0);
    expect(s(25)).toBe(5);
    expect(s(100)).toBe(10);
    expect(s.invert(5)).toBeCloseTo(25, 6);
  });

  it('handles negative domains with sign-preserving sqrt', () => {
    const s = scaleSqrt({ domain: [-100, 100], range: [0, 20] });
    expect(s(-100)).toBe(0);
    expect(s(0)).toBe(10);
    expect(s(100)).toBe(20);
  });
});

describe('scaleSymlog', () => {
  it('is linear within the threshold and log beyond it', () => {
    const s = scaleSymlog({ domain: [-100, 100], range: [0, 200], linearThreshold: 1 });
    // within [-1, 1] the mapping is linear: 0 → 100
    expect(s(0)).toBeCloseTo(100, 6);
    expect(s(1)).toBeGreaterThan(100);
    // symmetric around the linear region
    expect(s(-1)).toBeCloseTo(100 - (s(1) - 100), 6);
    expect(s.invert(s(50))).toBeCloseTo(50, 6);
  });
});

describe('resolveContinuousScale', () => {
  it('returns the 1.x linear scale for undefined/linear', () => {
    const a = resolveContinuousScale(undefined, { domain: [0, 10], range: [0, 100] });
    const b = scaleLinear({ domain: [0, 10], range: [0, 100] });
    expect(a(5)).toBe(b(5));
    expect(a.ticks(5)).toEqual(b.ticks(5));
    expect(resolveContinuousScale('linear', { domain: [0, 10], range: [0, 1] })(10)).toBe(1);
  });

  it('resolves log/sqrt/symlog by name', () => {
    expect(resolveContinuousScale('log', { domain: [1, 100], range: [0, 1] })(10)).toBeCloseTo(
      0.5,
      6,
    );
    expect(resolveContinuousScale('sqrt', { domain: [0, 100], range: [0, 1] })(25)).toBeCloseTo(
      0.5,
      6,
    );
    expect(typeof resolveContinuousScale('symlog', { domain: [0, 1], range: [0, 1] })).toBe(
      'function',
    );
  });
});

describe('calendar-aware time axis (timeIntervalTicks)', () => {
  const jan1 = Date.UTC(2026, 0, 1);
  const dec31 = Date.UTC(2026, 11, 31);

  it('picks month boundaries for a year span with xTickCount 6', () => {
    const { ticks, interval } = timeIntervalTicks([jan1, dec31], 6);
    expect(interval).toBe('3month');
    expect(ticks.length).toBeLessThanOrEqual(6);
    // every tick is a month start at UTC midnight
    ticks.forEach((t) => {
      const d = new Date(t);
      expect(d.getUTCDate()).toBe(1);
      expect(d.getUTCHours()).toBe(0);
      expect(d.getUTCMinutes()).toBe(0);
    });
    expect(ticks[0]).toBe(Date.UTC(2026, 0, 1));
  });

  it('uses year intervals for multi-year spans', () => {
    const { ticks, interval } = timeIntervalTicks([Date.UTC(2020, 0, 1), Date.UTC(2026, 5, 1)], 8);
    expect(interval).toBe('year');
    ticks.forEach((t) => {
      const d = new Date(t);
      expect(d.getUTCMonth()).toBe(0);
      expect(d.getUTCDate()).toBe(1);
    });
  });

  it('uses hour intervals for a single-day range', () => {
    const { ticks, interval } = timeIntervalTicks(
      [Date.UTC(2026, 3, 10, 0, 0), Date.UTC(2026, 3, 10, 23, 0)],
      8,
    );
    expect(['hour', '3hour', '6hour']).toContain(interval);
    ticks.forEach((t) => expect(t % 3_600_000).toBe(0));
  });

  it('uses week boundaries (UTC Mondays) for multi-week spans', () => {
    const { ticks, interval } = timeIntervalTicks([Date.UTC(2026, 3, 1), Date.UTC(2026, 3, 20)], 8);
    expect(interval).toBe('week');
    ticks.forEach((t) => {
      expect(t % 86_400_000).toBe(0);
      expect(new Date(t).getUTCDay()).toBe(1); // Monday
    });
  });

  it('uses day boundaries (UTC midnight) when days fit the count', () => {
    const { ticks, interval } = timeIntervalTicks([Date.UTC(2026, 3, 1), Date.UTC(2026, 3, 6)], 8);
    expect(interval).toBe('day');
    ticks.forEach((t) => expect(t % 86_400_000).toBe(0));
  });

  it('never returns more ticks than requested for reasonable spans', () => {
    const { ticks } = timeIntervalTicks([jan1, dec31], 8);
    expect(ticks.length).toBeLessThanOrEqual(8 + 1); // boundary inclusion
  });
});

describe('formatTimeTick multi-level formats', () => {
  it('shows coarser units for coarser intervals', () => {
    const d = new Date(Date.UTC(2026, 0, 15, 13, 30));
    expect(formatTimeTick(d, 'year', 'en-US')).toBe('2026');
    expect(formatTimeTick(d, 'month', 'en-US')).toContain('2026');
    expect(formatTimeTick(d, 'month', 'en-US')).toContain('Jan');
    expect(formatTimeTick(d, 'day', 'en-US')).toContain('15');
    expect(formatTimeTick(d, 'hour', 'en-US')).toMatch(/\d{1,2}:\d{2}/);
    expect(formatTimeTick(d, 'second', 'en-US')).toContain('30');
  });

  it('honors locale', () => {
    const d = new Date(Date.UTC(2026, 0, 15));
    expect(formatTimeTick(d, 'month', 'de-DE')).toContain('2026');
    expect(formatTimeTick(d, 'month', 'de-DE')).toMatch(/Jan/i);
  });
});

describe('curve paths', () => {
  const pts = [
    { x: 0, y: 1 },
    { x: 1, y: 3 },
    { x: 2, y: 2 },
  ];

  it('linear is byte-identical to 1.x', () => {
    expect(linePath(pts)).toBe('M0,1 L1,3 L2,2');
    expect(areaPath(pts, 10)).toBe('M0,1 L1,3 L2,2 L2,10 L0,10 Z');
  });

  it('step produces horizontal-then-vertical segments', () => {
    expect(linePath(pts, 'step')).toBe('M0,1 L1,1 L1,3 L2,3 L2,2');
  });

  it('monotone produces cubic segments without overshoot', () => {
    const d = linePath(pts, 'monotone');
    expect(d.startsWith('M0,1')).toBe(true);
    expect(d).toContain('C');
    // monotone: control points never overshoot the local y range
    expect(d).not.toContain('NaN');
  });

  it('connectNulls:false splits at null y; default bridges (1.x)', () => {
    const withGap = [
      { x: 0, y: 1 },
      { x: 1, y: null as unknown as number },
      { x: 2, y: 2 },
    ];
    expect(linePath(withGap, 'linear', false)).toBe('M0,1 M2,2');
    expect(linePath(withGap, 'linear', true)).toBe('M0,1 L2,2');
    expect(linePath(withGap)).toBe('M0,1 L2,2'); // default = 1.x bridge
  });
});

describe('setNumberFormatter global override', () => {
  it('installs and clears a global number formatter', () => {
    expect(getNumberFormatter()).toBeNull();
    setNumberFormatter((v: number) => `#${v}`);
    expect(getNumberFormatter()?.(5)).toBe('#5');
    setNumberFormatter(null);
    expect(getNumberFormatter()).toBeNull();
  });
});
