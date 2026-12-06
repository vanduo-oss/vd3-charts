// LTTB decimation unit tests (pure — node environment, no DOM).
// src/decimate.js is a clean-room implementation of the published
// Largest-Triangle-Three-Buckets algorithm plus first/last + global-extrema
// pinning.

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_DECIMATION_THRESHOLD,
  decimatePoints,
  lttb,
  lttbIndices,
  resolveDecimationThreshold,
} from '../../src/decimate.js';

function series(n: number, fn: (i: number) => number = (i) => Math.sin(i / 10) * 50 + (i % 7)) {
  return Array.from({ length: n }, (_, i) => ({ x: i, y: fn(i) }));
}

describe('resolveDecimationThreshold', () => {
  it('defaults to 2000, false disables, { threshold } overrides', () => {
    expect(resolveDecimationThreshold(undefined)).toBe(DEFAULT_DECIMATION_THRESHOLD);
    expect(DEFAULT_DECIMATION_THRESHOLD).toBe(2000);
    expect(resolveDecimationThreshold(false)).toBeNull();
    expect(resolveDecimationThreshold({})).toBe(2000);
    expect(resolveDecimationThreshold({ threshold: 500 })).toBe(500);
    expect(resolveDecimationThreshold({ threshold: 1 })).toBeNull();
    expect(resolveDecimationThreshold({ threshold: 'x' as never })).toBeNull();
  });
});

describe('lttb', () => {
  it('returns all points when count <= threshold (same reference order)', () => {
    const pts = series(100);
    expect(lttb(pts, 2000)).toEqual(pts);
    expect(lttb(pts, 100)).toEqual(pts);
  });

  it('decimates to at most threshold points and always keeps first/last', () => {
    const pts = series(10_000);
    const out = lttb(pts, 2000);
    expect(out.length).toBeLessThanOrEqual(2000);
    expect(out.length).toBeGreaterThan(1000); // not degenerate
    expect(out[0]).toBe(pts[0]);
    expect(out[out.length - 1]).toBe(pts[pts.length - 1]);
  });

  it('preserves the global maximum and minimum pixel', () => {
    const n = 10_000;
    const spike = Math.floor(n / 2);
    const pts = series(n, (i) => (i === spike ? 1000 : i % 13 === 0 ? -500 : (i % 11) - 5));
    const out = lttb(pts, 500);
    expect(out.length).toBeLessThanOrEqual(500);
    expect(out).toContain(pts[spike]); // global max y preserved
    const minIndex = pts.reduce((min, p, i) => (p.y < pts[min].y ? i : min), 0);
    expect(out).toContain(pts[minIndex]); // global min y preserved
  });

  it('keeps original (data) order, not x-sorted order, when input is unsorted', () => {
    const pts = [
      { x: 5, y: 1 },
      { x: 1, y: 2 },
      { x: 9, y: 3 },
      { x: 3, y: 4 },
      { x: 7, y: 5 },
      { x: 0, y: 6 },
      { x: 2, y: 7 },
      { x: 8, y: 8 },
      { x: 4, y: 9 },
      { x: 6, y: 10 },
    ];
    const indices = lttbIndices(pts, 4);
    expect(indices.length).toBeLessThanOrEqual(4);
    // output indices ascending = original (data) order preserved
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
    // first/last by X are kept: min-x point is original index 5 (x=0), max-x is index 2 (x=9)
    expect(indices).toContain(5);
    expect(indices).toContain(2);
  });

  it('handles tiny thresholds', () => {
    const pts = series(10);
    expect(lttb(pts, 1)).toEqual([pts[0]]);
    expect(lttb(pts, 2)).toEqual([pts[0], pts[9]]);
    expect(lttb(pts, 3).length).toBe(3);
  });

  it('is deterministic', () => {
    const pts = series(5000);
    expect(lttb(pts, 300)).toEqual(lttb(pts, 300));
  });
});

describe('decimatePoints', () => {
  it('returns the input unchanged at/below the threshold or when off', () => {
    const pts = series(1500);
    expect(decimatePoints(pts, undefined)).toBe(pts);
    expect(decimatePoints(pts, false)).toBe(pts);
    expect(decimatePoints(pts, { threshold: 2000 })).toBe(pts);
  });

  it('decimates above the threshold and leaves gap-y points alone', () => {
    const pts = series(5000);
    expect(decimatePoints(pts, undefined).length).toBeLessThanOrEqual(2000);
    expect(decimatePoints(pts, false)).toBe(pts);
    const withGap = series(5000).map((p, i) => (i === 100 ? { ...p, y: null as never } : p));
    expect(decimatePoints(withGap, undefined)).toBe(withGap);
  });
});
