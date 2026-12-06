// Interaction layer (v2 capabilities): zoom/brush/wheel/keyboard + crosshair
// with a shared nearest-x tooltip. DOM is only touched inside functions, so
// this module is safe to import in Node. All listeners attach per render to
// the freshly created <svg>, so re-renders never double-bind.

import { append, isFiniteNumber, svgEl } from './util.js';
import { createFormatter } from './format.js';

function toSvgCoords(instance, svg, event) {
  const rect = svg.getBoundingClientRect();
  const scaleX = rect.width ? instance.size.width / rect.width : 1;
  const scaleY = rect.height ? instance.size.height / rect.height : 1;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

function domainNumbers(scale) {
  return scale.domain().map((v) => (v instanceof Date ? v.getTime() : Number(v)));
}

function invertNumber(scale, pixel) {
  const inverted = scale.invert ? scale.invert(pixel) : null;
  if (inverted == null) return null;
  return inverted instanceof Date ? inverted.getTime() : Number(inverted);
}

function isContinuous(xInfo) {
  return xInfo && (xInfo.type === 'linear' || xInfo.type === 'time');
}

/**
 * Attach zoom (brush / wheel / keyboard) and crosshair listeners for this
 * render. Called by `ChartInstance.render()` after the marks are drawn.
 */
export function setupInteractions(instance) {
  if (instance.destroyed) return;
  const options = instance.options || {};
  const svg = instance.target.querySelector('svg.vd-chart-svg');
  if (!svg) return;
  const zoom = options.zoom;
  if (zoom && typeof zoom === 'object' && (zoom.brush || zoom.wheel || zoom.x || zoom.y)) {
    setupZoom(instance, svg, zoom);
  }
  if (options.crosshair && instance.crosshairData) {
    setupCrosshair(instance, svg);
  }
}

function setupZoom(instance, svg, zoom) {
  const plot = instance.plot;
  const scales = () => instance.interactionScales;

  function zoomAt(px, py, factor) {
    const s = scales();
    if (!s) return;
    const view = { ...(instance.view || {}) };
    const full = instance.fullDomain;
    if (zoom.x !== false && isContinuous(s.xInfo)) {
      const [d0, d1] = domainNumbers(s.xInfo.scale);
      const anchor = invertNumber(s.xInfo.scale, px);
      if (anchor != null && d1 !== d0) {
        const span = (d1 - d0) * factor;
        const ratio = (anchor - d0) / (d1 - d0);
        let n0 = anchor - ratio * span;
        let n1 = n0 + span;
        if (full) {
          n0 = Math.max(full.x0, Math.min(full.x1, n0));
          n1 = Math.max(full.x0, Math.min(full.x1, n1));
        }
        if (n1 > n0) {
          view.xMin = n0;
          view.xMax = n1;
        }
      }
    }
    if (zoom.y && s.yScales.left) {
      const [d0, d1] = domainNumbers(s.yScales.left.scale);
      const anchor = invertNumber(s.yScales.left.scale, py);
      if (anchor != null && d1 !== d0) {
        const span = (d1 - d0) * factor;
        const ratio = (anchor - d0) / (d1 - d0);
        let n0 = anchor - ratio * span;
        let n1 = n0 + span;
        if (full) {
          n0 = Math.max(full.y0, Math.min(full.y1, n0));
          n1 = Math.max(full.y0, Math.min(full.y1, n1));
        }
        if (n1 > n0) {
          view.yMin = n0;
          view.yMax = n1;
        }
      }
    }
    instance.view = view;
    instance.render();
  }

  // Keyboard: + / - zoom around the plot center, 0 resets (Escape blurs, as in 1.x).
  svg.addEventListener('keydown', (event) => {
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomAt((plot.left + plot.right) / 2, (plot.top + plot.bottom) / 2, 1 / 1.25);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      zoomAt((plot.left + plot.right) / 2, (plot.top + plot.bottom) / 2, 1.25);
    } else if (event.key === '0') {
      event.preventDefault();
      instance.resetZoom();
    }
  });

  // Wheel zoom around the cursor.
  if (zoom.wheel) {
    svg.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const p = toSvgCoords(instance, svg, event);
        zoomAt(p.x, p.y, event.deltaY > 0 ? 1.25 : 1 / 1.25);
      },
      { passive: false },
    );
  }

  // Brush: pointer-drag on the plot background (not on a mark) draws a
  // rubber-band rect; release narrows the view domain to the selection.
  if (zoom.brush) {
    let brushing = null;
    svg.addEventListener('pointerdown', (event) => {
      if (
        event.target &&
        typeof event.target.closest === 'function' &&
        event.target.closest('[data-vd-mark-key]')
      ) {
        return; // drag started on a mark — not a brush
      }
      const p = toSvgCoords(instance, svg, event);
      if (p.x < plot.left || p.x > plot.right || p.y < plot.top || p.y > plot.bottom) return;
      brushing = { x0: p.x, y0: p.y, rect: null };
      brushing.rect = append(
        svg,
        svgEl('rect', {
          class: 'vd-chart-brush-rect',
          'aria-hidden': 'true',
          x: p.x,
          y: p.y,
          width: 0,
          height: 0,
          fill: 'rgba(92, 124, 250, 0.14)',
          stroke: '#5c7cfa',
          'stroke-dasharray': '4 3',
        }),
      );
      event.preventDefault();
    });
    svg.addEventListener('pointermove', (event) => {
      if (!brushing || !brushing.rect) return;
      const p = toSvgCoords(instance, svg, event);
      const x = Math.min(brushing.x0, p.x);
      const y = Math.min(brushing.y0, p.y);
      brushing.rect.setAttribute('x', String(x));
      brushing.rect.setAttribute('y', String(y));
      brushing.rect.setAttribute('width', String(Math.abs(p.x - brushing.x0)));
      brushing.rect.setAttribute('height', String(Math.abs(p.y - brushing.y0)));
    });
    const finish = (event, cancel) => {
      if (!brushing) return;
      const rect = brushing.rect;
      const start = { x0: brushing.x0, y0: brushing.y0 };
      brushing = null;
      if (rect) rect.remove();
      if (cancel) return;
      const p = toSvgCoords(instance, svg, event);
      const s = scales();
      if (!s) return;
      const view = { ...(instance.view || {}) };
      const x0 = Math.min(start.x0, p.x);
      const x1 = Math.max(start.x0, p.x);
      const y0 = Math.min(start.y0, p.y);
      const y1 = Math.max(start.y0, p.y);
      if (zoom.x !== false && isContinuous(s.xInfo)) {
        const a = invertNumber(s.xInfo.scale, x0);
        const b = invertNumber(s.xInfo.scale, x1);
        if (a != null && b != null && b > a) {
          view.xMin = a;
          view.xMax = b;
        }
      }
      if (zoom.y && s.yScales.left) {
        const a = invertNumber(s.yScales.left.scale, y1);
        const b = invertNumber(s.yScales.left.scale, y0);
        if (a != null && b != null && b > a) {
          view.yMin = a;
          view.yMax = b;
        }
      }
      instance.view = view;
      instance.render();
    };
    svg.addEventListener('pointerup', (event) => finish(event, false));
    svg.addEventListener('pointercancel', (event) => finish(event, true));
    svg.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && brushing) finish(event, true);
    });
  }
}

/** Binary search: index of the entry in `sorted` (ascending by `xPix`) nearest to `px`. */
function nearestIndex(sorted, px) {
  if (!sorted.length) return -1;
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].xPix < px) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(sorted[lo - 1].xPix - px) < Math.abs(sorted[lo].xPix - px)) return lo - 1;
  return lo;
}

function setupCrosshair(instance, svg) {
  const data = instance.crosshairData;
  const { plot, xInfo, series } = data;
  const fmt = createFormatter(instance.options);
  const allPoints = series.flatMap((s) => s.points);
  const sorted = allPoints
    .filter((p) => isFiniteNumber(p.x) && isFiniteNumber(p.y))
    .map((p) => ({ xPix: p.x, point: p }))
    .sort((a, b) => a.xPix - b.xPix);
  let overlay = null;

  function hide() {
    if (overlay) {
      overlay.remove();
      overlay = null;
    }
    instance.hideTooltip();
  }

  function show(px, py, event) {
    const idx = nearestIndex(sorted, px);
    if (idx < 0) return;
    const xPix = sorted[idx].xPix;
    if (!overlay) {
      overlay = append(svg, svgEl('g', { class: 'vd-chart-crosshair', 'aria-hidden': 'true' }));
    }
    overlay.replaceChildren();
    append(
      overlay,
      svgEl('line', {
        class: 'vd-chart-crosshair-line',
        x1: xPix,
        y1: plot.top,
        x2: xPix,
        y2: plot.bottom,
        stroke: instance.theme?.axisColor || '#ced4da',
        'stroke-dasharray': '3 3',
        'stroke-width': 1,
      }),
    );
    const rows = [];
    series.forEach((s) => {
      if (!s.points.length) return;
      // nearest point of THIS series to the hovered x
      const sSorted = s.points
        .filter((p) => isFiniteNumber(p.x) && isFiniteNumber(p.y))
        .map((p) => ({ xPix: p.x, point: p }))
        .sort((a, b) => a.xPix - b.xPix);
      const si = nearestIndex(sSorted, xPix);
      if (si < 0) return;
      const p = sSorted[si].point;
      append(
        overlay,
        svgEl('circle', {
          class: 'vd-chart-crosshair-dot',
          cx: p.x,
          cy: p.y,
          r: 4.5,
          fill: s.color,
          stroke: instance.theme?.backgroundColor || '#ffffff',
          'stroke-width': 1.5,
        }),
      );
      rows.push({ name: s.name, color: s.color, xValue: p.xValue, yValue: p.yValue });
    });

    // Shared tooltip: one row per series (swatch, label, formatted value),
    // announced through the existing role="status" live region.
    const box = document.createElement('div');
    box.className = 'vd-chart-crosshair-tooltip';
    const header = document.createElement('div');
    header.className = 'vd-chart-tooltip-header';
    header.textContent =
      sorted[idx].point.xValue instanceof Date
        ? fmt.date(sorted[idx].point.xValue, { month: 'short', day: 'numeric', year: 'numeric' })
        : formatCategoryLabel(sorted[idx].point.xValue, fmt);
    box.appendChild(header);
    rows.forEach((row) => {
      const line = document.createElement('div');
      line.className = 'vd-chart-tooltip-row';
      const swatch = document.createElement('span');
      swatch.className = 'vd-chart-tooltip-swatch';
      swatch.style.background = row.color;
      const label = document.createElement('span');
      label.className = 'vd-chart-tooltip-label';
      label.textContent = String(row.name);
      const value = document.createElement('span');
      value.className = 'vd-chart-tooltip-value';
      value.textContent = fmt.number(row.yValue);
      line.append(swatch, label, value);
      box.appendChild(line);
    });
    instance.showTooltip(box, event);
  }

  svg.addEventListener('pointermove', (event) => {
    const p = toSvgCoords(instance, svg, event);
    if (p.x < plot.left || p.x > plot.right || p.y < plot.top || p.y > plot.bottom) {
      hide();
      return;
    }
    show(p.x, p.y, event);
  });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('pointerdown', (event) => {
    const p = toSvgCoords(instance, svg, event);
    if (p.x < plot.left || p.x > plot.right || p.y < plot.top || p.y > plot.bottom) hide();
  });
}

function formatCategoryLabel(value, fmt) {
  if (value == null) return '';
  if (typeof value === 'number') return fmt.number(value);
  return String(value);
}
