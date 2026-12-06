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

export function isDateLike(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime());
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || /^-?\d+(\.\d+)?$/.test(trimmed)) return false;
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
  const width = Number(options.width) || Math.round(target.clientWidth) || DEFAULT_WIDTH;
  const targetHeight = Math.round(Number(target.clientHeight));
  const availableHeight = Math.max(0, targetHeight - dataTableContribution(target));
  const height = Number(options.height) || (targetHeight > 0 ? availableHeight : DEFAULT_HEIGHT);
  return {
    width: Math.max(160, width),
    height: Math.max(140, height),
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
