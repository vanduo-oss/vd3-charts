// Export APIs (v2 capabilities): `instance.toSVG()` / `toCSV()` / `toPNG()`.
// No dependencies — XMLSerializer → (Blob URL → Image → canvas) for PNG.
// DOM is only touched inside functions (Node-safe at import).

import { SVG_NS } from './util.js';

/**
 * Serialize the chart's SVG to a standalone string: the live <svg> is cloned,
 * interactive-only attributes are stripped, and the resolved theme is inlined
 * as a <style> block of CSS custom properties so the export renders identically
 * outside the app.
 */
export function chartToSVG(instance) {
  if (typeof XMLSerializer === 'undefined' || typeof document === 'undefined') return '';
  const svg = instance.target?.querySelector?.('svg.vd-chart-svg');
  if (!svg) return '';
  const clone = svg.cloneNode(true);
  clone.querySelectorAll('[data-vd-mark-key]').forEach((el) => {
    el.removeAttribute('data-vd-mark-key');
    el.removeAttribute('data-vd-interactive');
    el.removeAttribute('tabindex');
    el.removeAttribute('focusable');
  });
  // The canvas focus ring is a transient interaction overlay, not chart data.
  clone.querySelectorAll('.vd-chart-focus-ring').forEach((el) => el.remove());
  // Canvas renderer: the marks live on a sibling <canvas> layer, not in the
  // SVG — embed it as a data-URL <image> so exports contain the marks (and
  // toPNG(), which rasterizes this SVG, includes them too).
  const canvasLayer = instance.target?.querySelector?.('canvas.vd-chart-canvas');
  if (canvasLayer && typeof canvasLayer.toDataURL === 'function') {
    const href = (() => {
      try {
        return canvasLayer.toDataURL('image/png');
      } catch {
        return null;
      }
    })();
    if (href && href.startsWith('data:image/png;base64,') && href.length > 100) {
      const size = instance.size || { width: 640, height: 360 };
      const image = document.createElementNS(SVG_NS, 'image');
      image.setAttribute('href', href);
      image.setAttribute('x', '0');
      image.setAttribute('y', '0');
      image.setAttribute('width', String(size.width));
      image.setAttribute('height', String(size.height));
      image.setAttribute('class', 'vd-chart-canvas-export');
      image.setAttribute('aria-hidden', 'true');
      clone.appendChild(image);
    }
  }
  clone.setAttribute('xmlns', SVG_NS);
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  const theme = instance.theme || {};
  const vars = [];
  (theme.colors || []).forEach((color, index) => {
    vars.push(`--vd-chart-${index + 1}:${color}`);
  });
  if (theme.textColor) vars.push(`--vd-text-primary:${theme.textColor}`);
  if (theme.mutedTextColor) vars.push(`--vd-text-muted:${theme.mutedTextColor}`);
  if (theme.gridColor) vars.push(`--vd-border-color-light:${theme.gridColor}`);
  if (theme.axisColor) vars.push(`--vd-border-color:${theme.axisColor}`);
  if (theme.backgroundColor) vars.push(`--vd-bg-primary:${theme.backgroundColor}`);
  const style = document.createElementNS(SVG_NS, 'style');
  style.textContent = `:root{${vars.join(';')}}`;
  clone.insertBefore(style, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

function csvEscape(value) {
  const s = value == null ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Serialize the visible data table (headers + rows, already formatted with the
 * active locale/formatters) as CSV.
 */
export function chartToCSV(instance) {
  const table = instance.lastTable;
  if (!table) return '';
  const lines = [];
  if (table.headers && table.headers.length) {
    lines.push(table.headers.map(csvEscape).join(','));
  }
  (table.rows || []).forEach((row) => {
    lines.push(row.map(csvEscape).join(','));
  });
  return lines.join('\n');
}

/**
 * Rasterize the chart to a PNG data URL via `toSVG()` → Blob URL → Image →
 * canvas. `scale` (default 2) multiplies the pixel size; `background` fills
 * behind the SVG (defaults to the theme background). Caveat: external fonts
 * referenced only by CSS may not embed in the rasterized image.
 */
export async function chartToPNG(instance, opts = {}) {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof Blob === 'undefined'
  ) {
    throw new Error('toPNG() requires a browser environment (document/Image/URL/Blob).');
  }
  const scale = Number(opts.scale ?? 2) || 2;
  const background = opts.background ?? instance.theme?.backgroundColor ?? '#ffffff';
  const svgString = chartToSVG(instance);
  if (!svgString) throw new Error('toPNG(): nothing to export (no rendered SVG).');
  const url = URL.createObjectURL(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('toPNG(): failed to rasterize the SVG image.'));
      img.src = url;
    });
    const width = Math.max(1, Math.round((instance.size?.width || 640) * scale));
    const height = Math.max(1, Math.round((instance.size?.height || 360) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
