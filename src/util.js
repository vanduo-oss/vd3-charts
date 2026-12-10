// (split from core.js — see git history for the original single-file layout)
// Pure utilities shared by the core, chrome, and plugin chart types. DOM-free
// at module load (every DOM touch is guarded or inside a function), so this
// module is safe to import in Node.

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFAULT_WIDTH = 640;
const DEFAULT_HEIGHT = 360;
const DEFAULT_MARGIN = { top: 28, right: 24, bottom: 46, left: 56 };
const POLAR_MARGIN = { top: 32, right: 24, bottom: 28, left: 24 };

let chartId = 0;

export function nextId(prefix) {
  chartId += 1;
  return `${prefix}-${chartId}`;
}

export function hasWindow() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

export function isElement(value) {
  return hasWindow() && value instanceof Element;
}

export function resolveTarget(target) {
  if (!hasWindow()) {
    throw new Error('Vanduo Charts requires a browser DOM target.');
  }
  if (typeof target === 'string') {
    const el = document.querySelector(target);
    if (!el) throw new Error(`Chart target not found: ${target}`);
    return el;
  }
  if (isElement(target)) return target;
  throw new Error('Chart target must be an Element or selector string.');
}

export function svgEl(name, attrs = {}) {
  const el = document.createElementNS(SVG_NS, name);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value !== null && typeof value !== 'undefined') {
      el.setAttribute(key, String(value));
    }
  });
  return el;
}

export function append(parent, child) {
  parent.appendChild(child);
  return child;
}

export function setText(parent, text) {
  parent.textContent = text == null ? '' : String(text);
  return parent;
}

export function toArray(value) {
  return Array.isArray(value) ? value : [];
}

export function unique(values) {
  const seen = new Set();
  const result = [];
  values.forEach((value) => {
    const key = String(value);
    if (seen.has(key)) return;
    seen.add(key);
    result.push(value);
  });
  return result;
}

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function toNumber(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function toTime(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

// Strict date/timestamp shapes accepted by auto-detection. Raw `Date.parse()`
// is NOT used alone: in V8 it greedily parses ordinal labels like "Day 1",
// "Sprint 3" — and even arbitrary words followed by a year ("Cohort 2024",
// "Plan 2024") — into year-2001/2024 dates, silently turning categorical
// axes into time axes. Explicit `xScale: 'time'` still accepts anything
// Date.parse does (via toTime) — this gate only guards auto-detection.
// Word positions are restricted to REAL month names (a bare [A-Za-z]{3,9}
// matched "Cohort"/"Wave"/"Plan"), and the pattern match is additionally
// gated on a finite Date.parse so impossible shapes like "2024-99-99" (which
// match the ISO regex but parse to NaN) stay categorical.
const MONTH_NAME =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_LIKE_PATTERNS = [
  // ISO 8601: 2024-01-31, 2024-01-31T10:20:30[.123][Z|+02:00], 2024-01-31 10:20
  /^\d{4}-\d{1,2}-\d{1,2}([T ]\d{1,2}:\d{2}(:\d{2}(\.\d{1,9})?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/,
  // 2024/01/31 (optionally with time)
  /^\d{4}\/\d{1,2}\/\d{1,2}([T ]\d{1,2}:\d{2}(:\d{2})?)?$/,
  // RFC 2822: Tue, 01 Jan 2024 00:00:00 GMT
  new RegExp(
    `^[A-Za-z]{3,9},?\\s+\\d{1,2}\\s+${MONTH_NAME}\\s+\\d{4}(\\s+\\d{1,2}:\\d{2}(:\\d{2})?\\s*(GMT|UTC|[+-]\\d{4})?)?$`,
    'i',
  ),
  // Month-name forms: Jan 1 2024, 1 Jan 2024, January 1, 2024, Jan 2024
  new RegExp(
    `^(?:${MONTH_NAME}\\s+\\d{1,2},?\\s+\\d{4}|\\d{1,2}\\s+${MONTH_NAME},?\\s+\\d{4}|${MONTH_NAME}\\s+\\d{4})$`,
    'i',
  ),
];

/**
 * Parse a CSS color string to `{ r, g, b }` (0-255) or null. Supports
 * `#rgb`, `#rrggbb`, `rgb()/rgba()` (percent or 0-255 components).
 */
export function parseColor(color) {
  if (typeof color !== 'string') return null;
  const s = color.trim();
  let m = /^#([0-9a-fA-F]{3})$/.exec(s);
  if (m) {
    const h = m[1];
    return {
      r: parseInt(h[0] + h[0], 16),
      g: parseInt(h[1] + h[1], 16),
      b: parseInt(h[2] + h[2], 16),
    };
  }
  m = /^#([0-9a-fA-F]{6})$/.exec(s);
  if (m) {
    const h = m[1];
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }
  m =
    /^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i.exec(
      s,
    );
  if (m) {
    const part = (v) => (v.endsWith('%') ? (parseFloat(v) / 100) * 255 : parseFloat(v));
    return { r: part(m[1]), g: part(m[2]), b: part(m[3]) };
  }
  return null;
}

/** WCAG relative luminance (0..1) of a CSS color; null → null. */
export function relativeLuminance(color) {
  const rgb = parseColor(color);
  if (!rgb) return null;
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

export function isDateLike(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime());
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || /^-?\d+(\.\d+)?$/.test(trimmed)) return false;
  if (!DATE_LIKE_PATTERNS.some((pattern) => pattern.test(trimmed))) return false;
  // The shape matched, but V8's Date.parse is greedy and lenient: require a
  // real parse so impossible shapes ("2024-99-99") that merely match the ISO
  // regex stay categorical instead of collapsing points onto one time tick.
  return Number.isFinite(Date.parse(trimmed));
}

export function readPathValue(source, path) {
  if (source == null) return undefined;
  if (!String(path).includes('.')) return source[path];
  return String(path)
    .split('.')
    .reduce((value, key) => {
      if (value == null) return undefined;
      return value[key];
    }, source);
}

export function createAccessor(accessor, fallback) {
  const resolved = accessor == null ? fallback : accessor;
  if (typeof resolved === 'function') return resolved;
  if (typeof resolved === 'string' && resolved.length) {
    return (datum) => readPathValue(datum, resolved);
  }
  return (datum) => datum;
}

export function normalizeMargin(value, fallback = DEFAULT_MARGIN) {
  if (typeof value === 'number') {
    return { top: value, right: value, bottom: value, left: value };
  }
  return {
    top: Number(value?.top ?? fallback.top),
    right: Number(value?.right ?? fallback.right),
    bottom: Number(value?.bottom ?? fallback.bottom),
    left: Number(value?.left ?? fallback.left),
  };
}

export function dataTableContribution(target) {
  if (!isElement(target) || typeof target.querySelectorAll !== 'function') return 0;
  let total = 0;
  target.querySelectorAll('.vd-chart-data-table:not(.vd-chart-sr-only)').forEach((table) => {
    const style = typeof getComputedStyle === 'function' ? getComputedStyle(table) : null;
    const marginTop = style ? parseFloat(style.marginTop) || 0 : 0;
    const marginBottom = style ? parseFloat(style.marginBottom) || 0 : 0;
    total += (table.offsetHeight || 0) + marginTop + marginBottom;
  });
  return total;
}

export function measureTarget(target, options) {
  const explicitWidth = Number(options.width) > 0 ? Number(options.width) : 0;
  const explicitHeight = Number(options.height) > 0 ? Number(options.height) : 0;
  const width = explicitWidth || Math.round(target.clientWidth) || DEFAULT_WIDTH;
  const targetHeight = Math.round(Number(target.clientHeight));
  const availableHeight = Math.max(0, targetHeight - dataTableContribution(target));
  const height = explicitHeight || (targetHeight > 0 ? availableHeight : DEFAULT_HEIGHT);
  return {
    // The 160/140 floors apply only to measured/default sizes — an explicit
    // width/height is used as-is so short banners and narrow cards render at
    // the requested size instead of overflowing their container.
    width: explicitWidth ? width : Math.max(160, width),
    height: explicitHeight ? height : Math.max(140, height),
  };
}

export function getPlotBox(width, height, margin) {
  return {
    left: margin.left,
    top: margin.top,
    right: Math.max(margin.left + 1, width - margin.right),
    bottom: Math.max(margin.top + 1, height - margin.bottom),
  };
}

export { SVG_NS, DEFAULT_WIDTH, DEFAULT_HEIGHT, DEFAULT_MARGIN, POLAR_MARGIN };
