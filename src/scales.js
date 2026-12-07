// (split from core.js — see git history for the original single-file layout)
// Continuous/band/point/ordinal scales + tick helpers. Pure (no DOM).

import { isFiniteNumber, toNumber, toTime, unique } from './util.js';
import { DEFAULT_COLORS } from './theme.js';

export function tickStep(min, max, count) {
  const span = Math.abs(max - min);
  if (!span || !Number.isFinite(span)) return 1;
  const raw = span / Math.max(1, count);
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const error = raw / power;
  const factor = error >= 7.5 ? 10 : error >= 3.5 ? 5 : error >= 1.5 ? 2 : 1;
  return factor * power;
}

export function ticks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];
  const reverse = max < min;
  const start = reverse ? max : min;
  const stop = reverse ? min : max;
  const step = tickStep(start, stop, count);
  // Epsilon (not step/2) on both ends: a tick equal to `stop` stays, but a
  // phantom tick strictly beyond the domain (possible when the domain was
  // nice-rounded with a different step than the one recomputed here) is
  // dropped — it would otherwise render outside the plot and clip the SVG.
  const eps = step * 1e-9;
  const first = Math.ceil((start - eps) / step) * step;
  const values = [];
  for (let value = first; value <= stop + eps; value += step) {
    const rounded = Number(value.toFixed(12));
    if (rounded >= start - eps && rounded <= stop + eps) values.push(rounded);
  }
  return reverse ? values.reverse() : values;
}

/**
 * Compute a "nice" [min, max] domain.
 * @param {Array} values
 * @param {boolean | { includeZero?: boolean, min?: number, max?: number, tickCount?: number }} [options]
 *   Pass a boolean for the legacy `includeZero` shorthand, or an options object.
 *   An explicit `min`/`max` pins that bound exactly (no nice-rounding).
 */
export function niceDomain(values, options = false) {
  const opts = typeof options === 'boolean' ? { includeZero: options } : options || {};
  const nums = values.map(toNumber).filter(isFiniteNumber);
  if (!nums.length) {
    return [isFiniteNumber(opts.min) ? opts.min : 0, isFiniteNumber(opts.max) ? opts.max : 1];
  }
  let min = Math.min(...nums);
  let max = Math.max(...nums);

  if (opts.includeZero) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  if (isFiniteNumber(opts.min)) min = opts.min;
  if (isFiniteNumber(opts.max)) max = opts.max;

  if (min === max) {
    const pad = Math.abs(min || 1) * 0.1;
    min -= pad;
    max += pad;
  }

  const step = tickStep(min, max, opts.tickCount || 5);
  return [
    isFiniteNumber(opts.min) ? opts.min : Math.floor(min / step) * step,
    isFiniteNumber(opts.max) ? opts.max : Math.ceil(max / step) * step,
  ];
}

export function scaleLinear(config = {}) {
  const domain = config.domain || [0, 1];
  const range = config.range || [0, 1];
  let d0 = Number(domain[0]);
  let d1 = Number(domain[1]);
  const r0 = Number(range[0]);
  const r1 = Number(range[1]);

  if (!Number.isFinite(d0)) d0 = 0;
  if (!Number.isFinite(d1)) d1 = 1;
  if (d0 === d1) {
    d0 -= 0.5;
    d1 += 0.5;
  }

  const scale = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return r0 + ((n - d0) / (d1 - d0)) * (r1 - r0);
  };
  scale.domain = () => [d0, d1];
  scale.range = () => [r0, r1];
  scale.ticks = (count = 5) => ticks(d0, d1, count);
  scale.invert = (pixel) => {
    const p = Number(pixel);
    if (!Number.isFinite(p)) return null;
    return d0 + ((p - r0) / (r1 - r0)) * (d1 - d0);
  };
  return scale;
}

export function scaleTime(config = {}) {
  const domain = (config.domain || [new Date(0), new Date(1)]).map(toTime);
  const linear = scaleLinear({
    domain: [domain[0] ?? 0, domain[1] ?? 1],
    range: config.range || [0, 1],
  });
  const scale = (value) => linear(toTime(value));
  scale.domain = () => linear.domain().map((value) => new Date(value));
  scale.range = linear.range;
  scale.ticks = (count = 5) => linear.ticks(count).map((value) => new Date(value));
  scale.invert = (pixel) => {
    const inverted = linear.invert(pixel);
    return inverted == null ? null : new Date(inverted);
  };
  return scale;
}

export function scaleBand(config = {}) {
  const domain = unique(config.domain || []).map(String);
  const range = config.range || [0, 1];
  const paddingInner = Number(config.paddingInner ?? config.padding ?? 0.16);
  const paddingOuter = Number(config.paddingOuter ?? config.padding ?? 0.16);
  const r0 = Number(range[0]);
  const r1 = Number(range[1]);
  const span = r1 - r0;
  const denominator = Math.max(1, domain.length - paddingInner + paddingOuter * 2);
  const step = span / denominator;
  const bandwidth = Math.abs(step * Math.max(0, 1 - paddingInner));

  const scale = (value) => {
    const index = domain.indexOf(String(value));
    if (index < 0) return null;
    return r0 + (paddingOuter + index) * step;
  };
  scale.domain = () => domain.slice();
  scale.range = () => [r0, r1];
  scale.bandwidth = () => bandwidth;
  scale.step = () => Math.abs(step);
  return scale;
}

export function scalePoint(config = {}) {
  const domain = unique(config.domain || []).map(String);
  const range = config.range || [0, 1];
  const padding = Number(config.padding ?? 0.5);
  const r0 = Number(range[0]);
  const r1 = Number(range[1]);
  const span = r1 - r0;
  const step = domain.length <= 1 ? 0 : span / Math.max(1, domain.length - 1 + padding * 2);
  const start = domain.length <= 1 ? r0 + span / 2 : r0 + padding * step;

  const scale = (value) => {
    const index = domain.indexOf(String(value));
    if (index < 0) return null;
    return start + index * step;
  };
  scale.domain = () => domain.slice();
  scale.range = () => [r0, r1];
  scale.step = () => Math.abs(step);
  scale.bandwidth = () => 0;
  return scale;
}

export function scaleOrdinal(config = {}) {
  const domain = unique(config.domain || []).map(String);
  const range = config.range || DEFAULT_COLORS;
  const scale = (value) => {
    const key = String(value);
    let index = domain.indexOf(key);
    if (index < 0) {
      domain.push(key);
      index = domain.length - 1;
    }
    return range[index % range.length];
  };
  scale.domain = () => domain.slice();
  scale.range = () => range.slice();
  return scale;
}

// Linear scales gain an `invert` (used by zoom); additive, 1.x callers unaffected.

// ---------------------------------------------------------------------------
// v2 capabilities: log/sqrt/symlog scales + calendar-aware time ticks
// ---------------------------------------------------------------------------

function makeContinuous(transform, untransform, label) {
  return function (config = {}) {
    const domain = config.domain || [0, 1];
    const range = config.range || [0, 1];
    let d0 = Number(domain[0]);
    let d1 = Number(domain[1]);
    const r0 = Number(range[0]);
    const r1 = Number(range[1]);
    if (!Number.isFinite(d0)) d0 = 0;
    if (!Number.isFinite(d1)) d1 = 1;
    if (d0 === d1) {
      d0 -= 0.5;
      d1 += 0.5;
    }
    const t0 = transform(d0);
    const t1 = transform(d1);
    const scale = (value) => {
      const n = Number(value);
      if (!Number.isFinite(n)) return null;
      const t = transform(n);
      if (!Number.isFinite(t)) return null;
      return r0 + ((t - t0) / (t1 - t0)) * (r1 - r0);
    };
    scale.domain = () => [d0, d1];
    scale.range = () => [r0, r1];
    scale.ticks = (count = 5) => {
      if (config.ticks) return config.ticks(d0, d1, count);
      const t0 = transform(d0);
      const t1 = transform(d1);
      if (!Number.isFinite(t0) || !Number.isFinite(t1)) return [];
      return ticks(t0, t1, count).map((v) => {
        const back = untransform(v);
        return Number.isFinite(back) ? Number(back.toPrecision(12)) : back;
      });
    };
    scale.invert = (pixel) => {
      const p = Number(pixel);
      if (!Number.isFinite(p)) return null;
      const t = t0 + ((p - r0) / (r1 - r0)) * (t1 - t0);
      const v = untransform(t);
      return Number.isFinite(v) ? v : null;
    };
    scale.transformLabel = label;
    return scale;
  };
}

/**
 * log10 scale. The domain must be > 0 — non-positive bounds are clamped by the
 * caller (see `clampPositiveDomain`); values ≤ 0 map to `null`.
 */
const scaleLogBase = makeContinuous(
  (v) => (v > 0 ? Math.log10(v) : NaN),
  (t) => Math.pow(10, t),
  'log',
);

/** log10 scale with power-of-ten (± 2×/5× minor) ticks by default. */
export const scaleLog = (config = {}) =>
  scaleLogBase({ ...config, ticks: config.ticks || logTicks });

/** Powers-of-ten (plus 2×/5× minors when room allows) ticks for a log domain. */
export function logTicks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) return [];
  const lo = Math.floor(Math.log10(min));
  const hi = Math.ceil(Math.log10(max));
  const powers = [];
  for (let p = lo; p <= hi; p += 1) {
    const v = Math.pow(10, p);
    if (v >= min / 1.0000001 && v <= max * 1.0000001) powers.push(Number(v.toPrecision(12)));
  }
  // Dense enough on powers alone; only a very sparse domain (≤ 2 powers)
  // gets 1-2-5 minor ticks between decades.
  if (powers.length > 2 || powers.length >= count) return powers;
  const minors = [];
  for (let p = lo; p < hi; p += 1) {
    for (const m of [2, 5]) {
      const v = m * Math.pow(10, p);
      if (v >= min && v <= max) minors.push(Number(v.toPrecision(12)));
    }
  }
  return [...powers, ...minors].sort((a, b) => a - b);
}

/**
 * sqrt scale (domain may include negatives via sign-preserving sqrt).
 */
export const scaleSqrt = makeContinuous(
  (v) => (v >= 0 ? Math.sqrt(v) : -Math.sqrt(-v)),
  (t) => (t >= 0 ? t * t : -t * t),
  'sqrt',
);

/**
 * Symlog scale (log beyond ±`linearThreshold`, linear within). Default
 * threshold 1.
 */
export function scaleSymlog(config = {}) {
  const threshold = Number(config.linearThreshold ?? 1) || 1;
  const transform = (v) =>
    v >= -threshold && v <= threshold
      ? v
      : Math.sign(v) * (threshold + Math.log10(Math.abs(v) / threshold));
  const untransform = (t) =>
    t >= -threshold && t <= threshold
      ? t
      : Math.sign(t) * threshold * Math.pow(10, Math.abs(t) - threshold);
  const scale = makeContinuous(transform, untransform, 'symlog')(config);
  return scale;
}

/**
 * Resolve a continuous y-scale by option name. `undefined`/`'linear'` return
 * the exact 1.x `scaleLinear` (byte-identical rendering).
 */
export function resolveContinuousScale(name, config = {}) {
  switch (name) {
    case 'log':
      return scaleLog(config);
    case 'sqrt':
      return scaleSqrt(config);
    case 'symlog':
      return scaleSymlog(config);
    case 'linear':
    case undefined:
    case null:
    default:
      return scaleLinear(config);
  }
}

/**
 * Clamp a domain to strictly positive bounds for log scales. Returns the
 * clamped domain; emits a dev warning when clamping occurred.
 */
export function clampPositiveDomain(domain, values = []) {
  let [d0, d1] = domain;
  const positives = values.filter((v) => isFiniteNumber(v) && v > 0);
  const smallest = positives.length ? Math.min(...positives) : null;
  if (!(d0 > 0)) {
    d0 = smallest != null ? smallest / 2 : d1 > 0 ? Math.max(d1 * 1e-3, 1e-6) : 1;
    if (typeof console !== 'undefined') {
      console.warn(
        `[vd3-charts] log scale requires a positive domain; clamped ${domain[0]} to ${d0}.`,
      );
    }
  }
  if (!(d1 > 0)) d1 = d0 * 10;
  if (d1 < d0) [d0, d1] = [d1, d0];
  return [d0, d1];
}

// --- calendar-aware time axis -------------------------------------------------

/**
 * Time intervals considered by the calendar-aware axis, smallest first.
 * `calendar: true` marks month/year intervals computed with calendar math
 * (UTC-safe); the rest are fixed millisecond steps aligned to UTC epochs.
 */
export const TIME_INTERVALS = [
  { name: 'second', ms: 1000, step: 1 },
  { name: '5second', ms: 1000, step: 5 },
  { name: '15second', ms: 1000, step: 15 },
  { name: 'minute', ms: 60_000, step: 1 },
  { name: '5minute', ms: 60_000, step: 5 },
  { name: '15minute', ms: 60_000, step: 15 },
  { name: 'hour', ms: 3_600_000, step: 1 },
  { name: '3hour', ms: 3_600_000, step: 3 },
  { name: '6hour', ms: 3_600_000, step: 6 },
  { name: '12hour', ms: 3_600_000, step: 12 },
  { name: 'day', ms: 86_400_000, step: 1, calendar: true },
  { name: 'week', ms: 86_400_000, step: 7, calendar: true },
  { name: 'month', ms: 0, step: 1, calendar: true, months: 1 },
  { name: '3month', ms: 0, step: 1, calendar: true, months: 3 },
  { name: 'year', ms: 0, step: 1, calendar: true, months: 12 },
];

function floorToInterval(t, interval) {
  const d = new Date(t);
  if (!interval.calendar) {
    return Math.floor(t / (interval.ms * interval.step)) * interval.ms * interval.step;
  }
  if (interval.name === 'week') {
    // UTC Mondays.
    const day = d.getUTCDay(); // 0 Sun..6 Sat
    const diff = (day + 6) % 7;
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff);
  }
  if (interval.name === 'day') {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  // month / 3month / year
  const months = interval.months;
  const totalMonths = d.getUTCFullYear() * 12 + d.getUTCMonth();
  const floored = Math.floor(totalMonths / months) * months;
  return Date.UTC(Math.floor(floored / 12), floored % 12, 1);
}

function nextInterval(t, interval) {
  const d = new Date(t);
  if (!interval.calendar) {
    return t + interval.ms * interval.step;
  }
  if (interval.name === 'week' || interval.name === 'day') {
    const stepDays = interval.name === 'week' ? 7 : 1;
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + stepDays);
  }
  const months = interval.months;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1);
}

function approxTickCount(min, max, interval) {
  if (!interval.calendar) {
    return Math.floor((max - min) / (interval.ms * interval.step)) + 1;
  }
  if (interval.name === 'day') return Math.floor((max - min) / 86_400_000) + 1;
  if (interval.name === 'week') return Math.floor((max - min) / (7 * 86_400_000)) + 1;
  const d0 = new Date(min);
  const d1 = new Date(max);
  const months =
    (d1.getUTCFullYear() - d0.getUTCFullYear()) * 12 + (d1.getUTCMonth() - d0.getUTCMonth()) + 1;
  return Math.ceil(months / interval.months);
}

/**
 * Calendar-aware tick selection: pick the LARGEST interval whose tick count
 * fits within `count` (default 8). Ticks land on interval boundaries (UTC-safe;
 * month/year via calendar math). Returns `{ ticks: number[], interval }` with
 * ticks as epoch-ms numbers.
 */
export function timeIntervalTicks(domain, count = 8) {
  const [minRaw, maxRaw] = domain.map((v) => (v instanceof Date ? v.getTime() : Number(v)));
  const min = Number.isFinite(minRaw) ? minRaw : 0;
  const max = Number.isFinite(maxRaw) ? maxRaw : min + 1;
  const span = Math.max(0, max - min);
  let chosen = TIME_INTERVALS[TIME_INTERVALS.length - 1];
  let bestDiff = Infinity;
  for (const interval of TIME_INTERVALS) {
    const n = approxTickCount(min, max, interval);
    const diff = Math.abs(n - count);
    // Prefer the smaller interval (denser ticks) when equally close, and any
    // fitting interval over an overflowing one.
    if (diff < bestDiff || (diff === bestDiff && n <= count)) {
      chosen = interval;
      bestDiff = diff;
    }
  }
  const ticks = [];
  let t = floorToInterval(min, chosen);
  if (t < min) t = nextInterval(t, chosen);
  const maxIterations = 10000;
  let iterations = 0;
  while (t <= max && iterations < maxIterations) {
    ticks.push(t);
    t = nextInterval(t, chosen);
    iterations += 1;
  }
  return { ticks, interval: chosen.name, span };
}
