// Canvas renderer (v2 performance): draws ONLY the marks layer on a
// DPR-aware <canvas> layered over the SVG; axes / legend / annotations /
// tooltip / data table stay SVG+DOM, so a11y and theming are unchanged.
//
// Interface (v2 foundation, src/renderers.js):
//   { name: 'canvas',
//     mount(instance, layer) -> layer | null,
//     render(instance, marks),
//     hitTest(instance, x, y) -> { key, datum, index, ... } | null,
//     destroy(instance) }
//
// Hit testing uses a spatial index (points sorted by x + rect list) built
// from the mark descriptors collected while the chart type drew; the nearest
// mark within CANVAS_HIT_RADIUS px wins and feeds the existing tooltip /
// click / focus model. Keyboard navigation operates on the LOGICAL mark list
// (`instance.getMarks()`) and drives an SVG focus-ring overlay
// (`.vd-chart-focus-ring`), so keyboard a11y is identical across renderers.
//
// This module self-registers on import. It is imported by the root and vue
// entries (NOT by src/core.js, which keeps the minimal `./core` entry
// svg-only); everything DOM-ish happens inside functions, so importing it in
// Node is safe.

import { append, isFiniteNumber, svgEl } from '../util.js';
import { registerRenderer } from '../renderers.js';
import { markKeyOf, resolveTooltipContent } from '../chrome.js';

/** Pointer hit-test radius (px, svg coordinate space) around a mark. */
export const CANVAS_HIT_RADIUS = 12;

function devicePixelRatio() {
  return (
    (typeof window !== 'undefined' && isFiniteNumber(window.devicePixelRatio)
      ? window.devicePixelRatio
      : 1) || 1
  );
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Pixel geometry of a mark descriptor (for the hit index + focus ring). */
function descriptorGeometry(descriptor) {
  const a = descriptor.attrs || {};
  if (descriptor.hit) return descriptor.hit;
  if (
    descriptor.tag === 'circle' &&
    isFiniteNumber(num(a.cx, NaN)) &&
    isFiniteNumber(num(a.cy, NaN))
  ) {
    return { x: num(a.cx), y: num(a.cy), r: Math.max(num(a.r, 4), 4) };
  }
  if (descriptor.tag === 'rect' && isFiniteNumber(num(a.x, NaN)) && isFiniteNumber(num(a.y, NaN))) {
    return {
      x: num(a.x) + num(a.width) / 2,
      y: num(a.y) + num(a.height) / 2,
      r: Math.max(num(a.width), num(a.height)) / 2,
      bounds: { x: num(a.x), y: num(a.y), w: num(a.width), h: num(a.height) },
    };
  }
  return null;
}

/**
 * Spatial hit index: keyed point marks (sorted by x) + bar rects + the
 * original series points (line/area/scatter, so hover maps to the nearest
 * ORIGINAL point even when the drawn path was decimated).
 */
function buildHitIndex(instance) {
  const points = [];
  const rects = [];
  for (const descriptor of instance.__markDescriptors || []) {
    if (!descriptor.key) continue;
    const geometry = descriptorGeometry(descriptor);
    if (!geometry) continue;
    const entry = {
      x: geometry.x,
      y: geometry.y,
      r: geometry.r || 6,
      descriptor,
      context: descriptor.context,
      fallback: descriptor.fallback,
      click: descriptor.click,
      key: descriptor.key,
    };
    if (geometry.bounds) rects.push({ ...geometry.bounds, entry });
    else points.push(entry);
  }
  for (const series of instance.seriesPoints || []) {
    for (const point of series.points) {
      if (!isFiniteNumber(point.x) || !isFiniteNumber(point.y)) continue;
      const context = {
        datum: point.raw,
        x: point.xValue,
        y: point.yValue,
        value: point.yValue,
        index: point.index,
        seriesName: series.name,
      };
      points.push({
        x: point.x,
        y: point.y,
        r: 6,
        descriptor: null,
        context,
        fallback: null,
        click: null,
        key: markKeyOf(context),
      });
    }
  }
  points.sort((a, b) => a.x - b.x);
  return { points, rects };
}

/** Binary search: first index in sorted `points` with x >= px. */
function lowerBound(points, px) {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].x < px) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Nearest indexed mark within CANVAS_HIT_RADIUS of (px, py), or null. */
function nearestHit(index, px, py) {
  // Bars: point-in-rect (inflated slightly) wins outright.
  for (const rect of index.rects) {
    if (
      px >= rect.x - 2 &&
      px <= rect.x + rect.w + 2 &&
      py >= rect.y - 2 &&
      py <= rect.y + rect.h + 2
    ) {
      return hitResult(rect.entry, px, py);
    }
  }
  const { points } = index;
  if (!points.length) return null;
  const radius = CANVAS_HIT_RADIUS;
  const start = lowerBound(points, px - radius);
  let best = null;
  let bestDist = radius * radius;
  for (let i = start; i < points.length && points[i].x - px <= radius; i += 1) {
    const dx = points[i].x - px;
    const dy = points[i].y - py;
    const dist = dx * dx + dy * dy;
    // On a distance tie prefer the entry backed by a drawn mark descriptor
    // (it carries the mark's own key/click), over a raw series point.
    const tiePrefers = dist === bestDist && points[i].descriptor && best && !best.descriptor;
    if (dist <= bestDist && (dist < bestDist || tiePrefers || !best)) {
      bestDist = dist;
      best = points[i];
    }
  }
  return best ? hitResult(best, px, py) : null;
}

function hitResult(entry, px, py) {
  return {
    element: null, // canvas mode has no per-mark DOM element
    key: entry.key,
    datum: entry.context?.datum,
    index: entry.context?.index,
    context: entry.context,
    fallback: entry.fallback,
    click: entry.click,
    x: entry.x,
    y: entry.y,
    r: entry.r,
    px,
    py,
  };
}

// ---------------------------------------------------------------------------
// Canvas drawing
// ---------------------------------------------------------------------------

function drawDescriptor(ctx, descriptor) {
  const a = descriptor.attrs || {};
  const opacity = a.opacity != null ? num(a.opacity, 1) : 1;
  const fill = a.fill && a.fill !== 'none' ? a.fill : null;
  const stroke = a.stroke && a.stroke !== 'none' ? a.stroke : null;
  ctx.globalAlpha = opacity;
  if (descriptor.tag === 'rect') {
    const x = num(a.x);
    const y = num(a.y);
    const w = num(a.width);
    const h = num(a.height);
    const rx = num(a.rx);
    ctx.beginPath();
    if (rx > 0 && typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, rx);
    else ctx.rect(x, y, w, h);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = num(a['stroke-width'], 1);
      ctx.stroke();
    }
  } else if (descriptor.tag === 'circle' || descriptor.tag === 'ellipse') {
    ctx.beginPath();
    ctx.arc(num(a.cx), num(a.cy), Math.max(num(a.r), 0.1), 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = num(a['stroke-width'], 1);
      ctx.stroke();
    }
  } else if (descriptor.tag === 'path' || descriptor.tag === 'polygon') {
    const Path2DImpl = globalThis.Path2D;
    if (!a.d || typeof Path2DImpl !== 'function') return;
    const path = new Path2DImpl(a.d);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = num(a['stroke-width'], 1);
      if (a['stroke-linecap']) ctx.lineCap = a['stroke-linecap'];
      if (a['stroke-linejoin']) ctx.lineJoin = a['stroke-linejoin'];
      ctx.stroke(path);
    }
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Focus ring (SVG overlay) + canvas-mode interactions
// ---------------------------------------------------------------------------

function ringShape(hit) {
  const geometry = descriptorGeometry(hit.descriptor || hit) ||
    hit.hit || { x: hit.x, y: hit.y, r: hit.r || 6 };
  if (geometry.bounds) {
    return {
      tag: 'rect',
      attrs: {
        x: geometry.bounds.x - 2,
        y: geometry.bounds.y - 2,
        width: geometry.bounds.w + 4,
        height: geometry.bounds.h + 4,
        rx: 4,
      },
    };
  }
  return { tag: 'circle', attrs: { cx: geometry.x, cy: geometry.y, r: (geometry.r || 6) + 3 } };
}

function focusRingSvg(instance) {
  const svg = instance.target?.querySelector('svg.vd-chart-svg');
  return svg || null;
}

function showFocusRing(instance, hit) {
  const svg = focusRingSvg(instance);
  if (!svg) return null;
  let ring = svg.querySelector(':scope > g.vd-chart-focus-ring');
  if (!ring) {
    ring = svgEl('g', { class: 'vd-chart-focus-ring', 'aria-hidden': 'true' });
    svg.appendChild(ring);
  }
  ring.replaceChildren();
  const shape = ringShape(hit);
  const el = svgEl(shape.tag, shape.attrs);
  append(ring, el);
  return el;
}

function removeFocusRing(instance) {
  const svg = focusRingSvg(instance);
  svg?.querySelector(':scope > g.vd-chart-focus-ring')?.remove();
}

function withinPlot(instance, hit) {
  const plot = instance.plot;
  if (!plot) return true;
  return (
    hit.px >= plot.left - CANVAS_HIT_RADIUS &&
    hit.px <= plot.right + CANVAS_HIT_RADIUS &&
    hit.py >= plot.top - CANVAS_HIT_RADIUS &&
    hit.py <= plot.bottom + CANVAS_HIT_RADIUS
  );
}

/** Attach pointer + keyboard interaction on the svg, routed through hitTest. */
function attachCanvasInteractions(instance) {
  const svg = instance.target.querySelector('svg.vd-chart-svg');
  if (!svg) return;

  svg.addEventListener('pointermove', (event) => {
    const hit = canvasRenderer.hitTest(instance, event.clientX, event.clientY);
    if (hit && withinPlot(instance, hit)) {
      const content = resolveTooltipContent(instance.options, hit.context, hit.fallback);
      if (content != null && content !== '') instance.showTooltip(content, event);
      showFocusRing(instance, hit);
    } else {
      instance.hideTooltip();
      removeFocusRing(instance);
    }
  });
  svg.addEventListener('pointerleave', () => {
    instance.hideTooltip();
    removeFocusRing(instance);
  });
  svg.addEventListener('click', (event) => {
    const hit = canvasRenderer.hitTest(instance, event.clientX, event.clientY);
    if (hit && hit.click && withinPlot(instance, hit)) {
      hit.click.handler({ event, datum: hit.datum, index: hit.index });
    }
  });
  svg.addEventListener('keydown', (event) => {
    const marks = instance.getMarks();
    if (!marks.length) return;
    let index = isFiniteNumber(instance.__focusIndex) ? instance.__focusIndex : 0;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') index = (index + 1) % marks.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
      index = (index - 1 + marks.length) % marks.length;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = marks.length - 1;
    else if (event.key === 'Escape') {
      removeFocusRing(instance);
      instance.hideTooltip();
      return;
    } else if (event.key === 'Enter' || event.key === ' ') {
      const mark = marks[index];
      const click = mark?.click;
      if (click) {
        event.preventDefault();
        click.handler({ event, datum: mark.context?.datum, index: mark.context?.index });
      }
      return;
    } else {
      return;
    }
    event.preventDefault();
    instance.__focusIndex = index;
    const mark = marks[index];
    const ringEl = showFocusRing(instance, mark);
    const content = resolveTooltipContent(instance.options, mark.context, mark.fallback);
    if (content != null && content !== '') {
      instance.showTooltip(content, ringEl ? { target: ringEl } : event);
    }
  });
}

// ---------------------------------------------------------------------------
// The renderer object
// ---------------------------------------------------------------------------

export const canvasRenderer = {
  name: 'canvas',

  mount(instance, layer) {
    // The canvas element is (re)created in render(); just keep the layer ref.
    return layer ?? instance.__canvasLayer ?? null;
  },

  render(instance, marks) {
    // Draw the chart type: builds the SVG shell + chrome + data table and,
    // with instance.markMode === 'canvas', collects mark descriptors instead
    // of creating SVG mark nodes.
    instance.drawChart(instance);

    const target = instance.target;
    if (instance.__canvasLayer) {
      instance.__canvasLayer.remove();
      instance.__canvasLayer = null;
    }
    const size = instance.size || { width: 640, height: 360 };
    const ratio = devicePixelRatio();
    const canvas = document.createElement('canvas');
    canvas.className = 'vd-chart-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = Math.max(1, Math.round(size.width * ratio));
    canvas.height = Math.max(1, Math.round(size.height * ratio));
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    // Layered above the svg (transparent except for marks) so marks paint over
    // gridlines exactly like the SVG marks group does; pointer-events stay on
    // the svg, which routes through hitTest.
    target.appendChild(canvas);
    instance.__canvasLayer = canvas;
    instance.marksLayer = canvas;

    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (ctx) {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, size.width, size.height);
      const plot = instance.plot;
      for (const descriptor of instance.__markDescriptors || []) {
        // Clip to the plot rect for any mark whose SVG group carries a
        // clip-path (cartesian marks) — the group-level attribute never
        // reached the descriptor before, leaving zoomed marks unclipped.
        if ((descriptor.clipped || descriptor.attrs?.['clip-path']) && plot) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(
            plot.left,
            plot.top,
            Math.max(0, plot.right - plot.left),
            Math.max(0, plot.bottom - plot.top),
          );
          ctx.clip();
          drawDescriptor(ctx, descriptor);
          ctx.restore();
        } else {
          drawDescriptor(ctx, descriptor);
        }
      }
    }

    instance.__hitIndex = buildHitIndex(instance);
    instance.__focusIndex = 0;
    attachCanvasInteractions(instance);
    return marks;
  },

  /**
   * Pointer hit test in CLIENT coordinates (same semantics as the svg
   * renderer's elementFromPoint path). Returns the nearest mark within
   * CANVAS_HIT_RADIUS px: `{ element: null, key, datum, index, context, ... }`.
   */
  hitTest(instance, x, y) {
    const index = instance.__hitIndex;
    if (!index || instance.destroyed) return null;
    const target = instance.target;
    let px = x;
    let py = y;
    if (target && typeof target.getBoundingClientRect === 'function') {
      const rect = target.getBoundingClientRect();
      const scaleX = rect.width && instance.size ? instance.size.width / rect.width : 1;
      const scaleY = rect.height && instance.size ? instance.size.height / rect.height : 1;
      px = (x - rect.left) * scaleX;
      py = (y - rect.top) * scaleY;
    }
    const hit = nearestHit(index, px, py);
    // Ignore hits outside the plot on BOTH axes (zoom-safe, y included).
    if (hit && !withinPlot(instance, hit)) return null;
    return hit;
  },

  destroy(instance) {
    if (instance.__canvasLayer) {
      instance.__canvasLayer.remove();
      instance.__canvasLayer = null;
    }
    instance.__hitIndex = null;
    removeFocusRing(instance);
  },
};

// Self-register so `renderer: 'canvas'` / `'auto'` resolve from the entries
// that import this module (root + vue; `./core` stays svg-only).
registerRenderer(canvasRenderer);
