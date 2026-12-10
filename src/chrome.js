import {
  DEFAULT_MARGIN,
  POLAR_MARGIN,
  append,
  createAccessor,
  getPlotBox,
  isDateLike,
  isFiniteNumber,
  measureTarget,
  nextId,
  normalizeMargin,
  relativeLuminance,
  setText,
  svgEl,
  toArray,
  toNumber,
  toTime,
  unique,
} from './util.js';
import { resolveTheme } from './theme.js';
import {
  clampPositiveDomain,
  niceDomain,
  resolveContinuousScale,
  scaleBand,
  scaleLinear,
  scaleOrdinal,
  scalePoint,
  scaleTime,
  timeIntervalTicks,
} from './scales.js';
import { createFormatter, formatCategory } from './format.js';

export function markIdentity(context) {
  if (context.datum?.id != null) return ['id', context.datum.id];
  if (context.label != null) return ['label', context.label];
  if (context.x != null) return ['x', context.x];
  return ['idx', context.index];
}

/** The stable `data-vd-mark-key` for a mark context (series + identity). */
export function markKeyOf(context) {
  // Stable data ids are preferred; category/x and series identify ordinary rows.
  return JSON.stringify([context.seriesName ?? context.seriesIndex ?? '', markIdentity(context)]);
}

/**
 * Resolve the tooltip content for a mark context under the current options.
 * Backward-compatible: a function tooltip receives the raw datum first and the
 * typed context second; `false` return suppresses; a string is literal;
 * otherwise the mark's fallback text is used.
 */
export function resolveTooltipContent(options, context, fallback) {
  const tooltip = options?.tooltip;
  if (tooltip === false) return null;
  if (typeof tooltip === 'function') {
    const result = tooltip(context.datum, context);
    return result === false ? null : result;
  }
  if (typeof tooltip === 'string') return tooltip;
  return fallback;
}

/**
 * Tag a mark with its stable key and stash its tooltip context. Since the
 * v2-performance change, event handling is DELEGATED to the marks group (see
 * `attachDelegatedMarkEvents`) — this function attaches no listeners, so a
 * 100k-mark chart adds zero per-mark listeners.
 */
export function attachTooltip(instance, mark, options, context, fallback) {
  mark.setAttribute('data-vd-mark-key', markKeyOf(context));
  mark.__vdTip = { context, fallback };
}

/** Stash the click handler on the mark for the delegated group listeners. */
export function attachClick(mark, callback, datum, index) {
  if (typeof callback !== 'function') {
    mark.__vdClick = null;
    return;
  }
  mark.__vdClick = { handler: callback, datum, index };
}

export function makeInteractive(mark, hasClick, hasTooltip) {
  if (hasClick || hasTooltip) {
    mark.setAttribute('data-vd-interactive', 'true');
    mark.setAttribute('tabindex', '-1');
    mark.setAttribute('focusable', 'true');
  }
}

// ---------------------------------------------------------------------------
// v2 performance: keyed mark updates + delegated mark events
// ---------------------------------------------------------------------------

/** Plain-object copy of an element's attributes, preserving order. */
function attrsFromEl(el) {
  const attrs = {};
  for (const attr of Array.from(el.attributes)) attrs[attr.name] = attr.value;
  return attrs;
}

/**
 * Copy `fresh`'s attributes onto `old` in place. Returns `false` when the
 * attribute NAME SETS differ (the caller then falls back to the fresh node), so
 * a reused node always serializes byte-identically to a full rebuild.
 */
function syncMarkAttrs(oldEl, freshEl) {
  const freshAttrs = freshEl.attributes;
  const oldAttrs = oldEl.attributes;
  if (freshAttrs.length !== oldAttrs.length) return false;
  for (let i = 0; i < freshAttrs.length; i += 1) {
    if (!oldEl.hasAttribute(freshAttrs[i].name)) return false;
  }
  for (let i = 0; i < freshAttrs.length; i += 1) {
    const attr = freshAttrs[i];
    if (oldEl.getAttribute(attr.name) !== attr.value) oldEl.setAttribute(attr.name, attr.value);
  }
  return true;
}

/**
 * Snapshot the current keyed marks into `instance.__markStash` (key -> element)
 * before a re-render wipes the DOM, so `appendMark` can reuse them.
 */
export function harvestMarkStash(instance) {
  const stash = new Map();
  const target = instance?.target;
  if (target && typeof target.querySelectorAll === 'function') {
    target.querySelectorAll('[data-vd-mark-key]').forEach((el) => {
      const key = el.getAttribute('data-vd-mark-key');
      if (key != null && !stash.has(key)) stash.set(key, el);
    });
  }
  instance.__markStash = stash;
  return stash;
}

/**
 * Create (or reuse) a mark and append it to the marks group.
 *
 * - `tagOrEl`: tag name + `attrs` object (the core's call sites), or an
 *   already-created element (the plugin types' shared `addMark`).
 * - `context`: tooltip/mark context; `null` for decorative marks (line/area
 *   paths) which carry no key.
 * - `click`: `{ handler, datum, index }` or null.
 * - `hit`: optional `{ x, y, r }` pixel geometry used by the canvas renderer's
 *   spatial hit index (slices etc.).
 * - `forceInteractive`: make the mark focusable even without a key (stacked
 *   area points — 1.x behavior).
 *
 * SVG mode reuses the existing node for the same `data-vd-mark-key` when the
 * attribute set matches, updating attributes in place (byte-identical to a
 * full rebuild); otherwise it inserts the fresh node and drops the stale one.
 * Canvas mode (`instance.markMode === 'canvas'`) only records a descriptor —
 * no SVG element is created at all.
 */
export function appendMark(
  instance,
  group,
  tagOrEl,
  attrs,
  context,
  fallback,
  click,
  hit,
  forceInteractive,
) {
  const isEl =
    tagOrEl != null && typeof tagOrEl === 'object' && typeof tagOrEl.tagName === 'string';
  const tag = isEl ? tagOrEl.tagName.toLowerCase() : String(tagOrEl).toLowerCase();
  const attrObj = attrs || (isEl ? attrsFromEl(tagOrEl) : {});
  const hasClick = Boolean(click && typeof click.handler === 'function');
  const hasTooltip = instance?.options?.tooltip !== false;

  if (instance?.markMode === 'canvas') {
    const descriptor = {
      tag,
      attrs: { ...attrObj },
      key: context ? markKeyOf(context) : null,
      context: context || null,
      fallback: fallback ?? null,
      click: hasClick ? click : null,
      hit: hit || null,
      interactive: Boolean(forceInteractive) || hasClick || hasTooltip,
      // Whether the parent group carries a clip-path (cartesian marks groups
      // do): the canvas renderer clips these descriptors to the plot rect.
      clipped: Boolean(
        group && typeof group.getAttribute === 'function' && group.getAttribute('clip-path'),
      ),
    };
    if (!instance.__markDescriptors) instance.__markDescriptors = [];
    instance.__markDescriptors.push(descriptor);
    return descriptor;
  }

  const el = isEl ? tagOrEl : svgEl(tag, attrObj);
  if (context || forceInteractive) {
    makeInteractive(el, hasClick, hasTooltip);
  }
  if (context) {
    attachTooltip(instance, el, instance.options, context, fallback);
    if (hasClick) {
      attachClick(el, click.handler, click.datum ?? context.datum, click.index ?? context.index);
    }
  }
  const key = context ? el.getAttribute('data-vd-mark-key') : null;
  const stash = instance?.__markStash;
  if (key && stash) {
    const old = stash.get(key);
    if (old && old.tagName.toLowerCase() === tag && syncMarkAttrs(old, el)) {
      old.__vdTip = el.__vdTip;
      old.__vdClick = el.__vdClick;
      stash.delete(key);
      append(group, old);
      return old;
    }
  }
  append(group, el);
  return el;
}

const DELEGATED_EVENT_TYPES = [
  'pointerover',
  'pointerenter',
  'pointermove',
  'pointerout',
  'pointerleave',
  'pointerup',
  'focusin',
  'focus',
  'focusout',
  'blur',
  'click',
  'keydown',
];

/**
 * Attach ONE listener set for all mark interactions on the marks group.
 * Marks are resolved from the event target via
 * `closest('[data-vd-mark-key]')`; each mark only carries its key plus the
 * stashed `__vdTip` / `__vdClick` payloads (set by `attachTooltip` /
 * `attachClick`), so N marks cost 12 listeners total instead of 7×N.
 * `focus`/`blur` are captured (they do not bubble) alongside their bubbling
 * `focusin`/`focusout` counterparts; `pointerenter`/`pointerleave` are paired
 * with the bubbling `pointerover`/`pointerout`.
 */
export function attachDelegatedMarkEvents(instance, markGroup) {
  if (!markGroup || markGroup.__vdDelegated) return;
  markGroup.__vdDelegated = true;

  const resolveMark = (event) => {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return null;
    const mark = target.closest('[data-vd-mark-key]');
    return mark && markGroup.contains(mark) ? mark : null;
  };
  const contentFor = (mark) =>
    resolveTooltipContent(instance.options, mark.__vdTip.context, mark.__vdTip.fallback);
  const showFor = (event) => {
    const mark = resolveMark(event);
    if (!mark || !mark.__vdTip) return;
    const content = contentFor(mark);
    if (content == null || content === '') return;
    instance.showTooltip(content, event);
  };
  const hideFor = (event) => {
    const mark = resolveMark(event);
    if (!mark) return;
    if (
      (event.type === 'pointerout' || event.type === 'pointerleave') &&
      event.pointerType === 'touch'
    ) {
      return;
    }
    if (event.relatedTarget && mark.contains(event.relatedTarget)) return;
    instance.hideTooltip();
  };

  markGroup.addEventListener('pointerover', showFor);
  markGroup.addEventListener('pointerenter', showFor);
  markGroup.addEventListener('pointermove', showFor);
  markGroup.addEventListener('pointerout', hideFor);
  markGroup.addEventListener('pointerleave', hideFor);
  markGroup.addEventListener('pointerup', (event) => {
    const mark = resolveMark(event);
    if (!mark || !mark.__vdTip || event.pointerType !== 'touch') return;
    const content = contentFor(mark);
    if (content == null || content === '') return;
    instance.toggleTouchTooltip(mark, content, event);
  });
  markGroup.addEventListener('focusin', showFor);
  markGroup.addEventListener('focus', showFor, true);
  markGroup.addEventListener('focusout', hideFor);
  markGroup.addEventListener('blur', hideFor, true);
  markGroup.addEventListener('click', (event) => {
    const mark = resolveMark(event);
    const click = mark && mark.__vdClick;
    if (!mark || !click) return;
    click.handler({ event, datum: click.datum, index: click.index });
  });
  markGroup.addEventListener('keydown', (event) => {
    const mark = resolveMark(event);
    if (!mark) return;
    if (event.key === 'Escape') {
      instance.hideTooltip();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      const click = mark.__vdClick;
      if (click) {
        event.preventDefault();
        click.handler({ event, datum: click.datum, index: click.index });
      }
    }
  });
}

/** Event types the delegated marks-group listeners use (exposed for tests). */
export { DELEGATED_EVENT_TYPES };

export function setupKeyboardNavigation(svg, markGroup) {
  const getMarks = () =>
    Array.from(markGroup.querySelectorAll('[data-vd-interactive="true"], [tabindex="0"]'));

  const initialMarks = getMarks();
  if (initialMarks.length) {
    initialMarks.forEach((mark, index) => {
      mark.setAttribute('tabindex', index === 0 ? '0' : '-1');
    });
  }

  const setRovingActive = (marks, targetIndex) => {
    marks.forEach((mark, idx) => {
      mark.setAttribute('tabindex', idx === targetIndex ? '0' : '-1');
    });
  };

  markGroup.addEventListener('focusin', (event) => {
    const marks = getMarks();
    const idx = marks.indexOf(event.target);
    if (idx !== -1) setRovingActive(marks, idx);
  });

  svg.addEventListener('keydown', (event) => {
    const active = document.activeElement;
    if (!active || !markGroup.contains(active)) return;

    const marks = getMarks();
    if (!marks.length) return;
    const currentIndex = marks.indexOf(active);
    if (currentIndex === -1) return;

    let targetIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      targetIndex = (currentIndex + 1) % marks.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      targetIndex = (currentIndex - 1 + marks.length) % marks.length;
    } else if (event.key === 'Home') {
      event.preventDefault();
      targetIndex = 0;
    } else if (event.key === 'End') {
      event.preventDefault();
      targetIndex = marks.length - 1;
    } else if (event.key === 'Escape') {
      event.preventDefault();
      active.blur();
    }

    if (targetIndex !== -1 && marks[targetIndex]) {
      setRovingActive(marks, targetIndex);
      marks[targetIndex].focus();
    }
  });
}

/**
 * Max rendered table rows (default 1000). The sr-only data table is an
 * accessibility fallback — beyond this many rows it stops being useful to
 * assistive tech and dominates render time on huge datasets, so the DOM table
 * is capped (the full data stays available via `instance.toCSV()` /
 * `lastTable`). `dataTableMaxRows: false`/0 disables the cap.
 */
export const DEFAULT_DATA_TABLE_MAX_ROWS = 1000;

/** Resolved table row cap (`dataTableMaxRows`, default 1000; 0/false = unlimited). */
export function tableRowCap(options) {
  const max = options?.dataTableMaxRows;
  if (max === 0 || max === false) return Infinity;
  return isFiniteNumber(max) && max > 0 ? Math.floor(max) : DEFAULT_DATA_TABLE_MAX_ROWS;
}

/**
 * Cap a row list BEFORE any per-cell formatting — building/formatting 100k
 * table rows dominates render time even when only the first `cap` rows are
 * rendered (the sr-only table is an a11y fallback, not a data dump; the full
 * data stays available via `options.data` and tooltips).
 */
export function capTableRows(options, rows) {
  const cap = tableRowCap(options);
  return rows.length > cap ? rows.slice(0, cap) : rows;
}

export function renderDataTable(instance, tableData) {
  const { target, options } = instance;
  // Stash for `instance.toCSV()` even when the table is not rendered.
  instance.lastTable = tableData;
  if (options.dataTable === false) return;
  if (!tableData || !tableData.rows || (!tableData.rows.length && !tableData.allowEmpty)) return;

  let rows = tableData.rows;
  const maxRows = options.dataTableMaxRows;
  if (isFiniteNumber(maxRows) && maxRows > 0 && rows.length > maxRows) {
    rows = rows.slice(0, Math.floor(maxRows));
  }

  const table = document.createElement('table');
  table.className = 'vd-chart-data-table';
  if (options.dataTable !== 'visible') {
    table.classList.add('vd-chart-sr-only');
  }

  const caption = document.createElement('caption');
  caption.textContent =
    tableData.caption || options.title || options.ariaLabel || `${instance.kind} chart data`;
  table.appendChild(caption);

  if (tableData.headers && tableData.headers.length) {
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    tableData.headers.forEach((h) => {
      const th = document.createElement('th');
      th.setAttribute('scope', 'col');
      th.textContent = String(h);
      headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);
  }

  const tbody = document.createElement('tbody');
  rows.forEach((row) => {
    const tr = document.createElement('tr');
    row.forEach((cell, idx) => {
      const el = idx === 0 ? document.createElement('th') : document.createElement('td');
      if (idx === 0) el.setAttribute('scope', 'row');
      el.textContent = cell == null ? '' : String(cell);
      tr.appendChild(el);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);

  target.appendChild(table);
}

/**
 * True when this chart draws its legend down the right edge of the plot, in
 * which case the plot must give up that width or the marks slide underneath it.
 */
export function usesRightLegend(options) {
  return Boolean(
    options.legend && typeof options.legend === 'object' && options.legend.position === 'right',
  );
}

/** Width reserved for a right-edge legend, matching the donut's reservation. */
export const RIGHT_LEGEND_WIDTH = 128;

/** Below this plot width a right legend is moved to the top instead of squeezing the marks. */
export const RIGHT_LEGEND_MIN_WIDTH = 520;

/** Extra right gutter reserved when a secondary (right) y axis is active. */
export const RIGHT_AXIS_GUTTER = 48;

// ---------------------------------------------------------------------------
// Adaptive chrome layout: deterministic text-width estimation (no DOM
// measurement, so jsdom and browsers agree) + a bounded post-draw margin pass
// in ChartInstance.render() that grows margins when rendered chrome overflows.
// ---------------------------------------------------------------------------

/** Estimated px width per char of an 11 px axis/legend label. */
export const CHAR_W_TICK = 6.8;
/** Estimated px width per char of the 14 px semibold title. */
export const CHAR_W_TITLE = 8;
/** Estimated px width per char of a 10 px data label. */
export const CHAR_W_LABEL = 6.2;
/**
 * Rotation applied to X-tick labels when they can't fit horizontally.
 * -90° (vertical, anchor 'end', reading bottom-to-top) is used deliberately:
 * an angled label's axis-aligned bounding box is ~0.82·width wide, so any
 * non-vertical angle overlaps its neighbours' boxes at any dense thinning;
 * at -90° the box is only ~13 px wide (the line height), so the >= 22 px
 * thinning grid never overlaps and the maximum number of labels survives.
 */
export const XTICK_ROTATE_DEG = -90;
/** Estimated line-box height of an 11 px tick label (AABB height when vertical). */
export const TICK_LINE_H = 13.5;

/**
 * Compute the margin extras needed so the just-rendered chrome fits inside the
 * SVG. Reads only element attributes/text (deterministic), compares against
 * `instance.baseMargin` (the configured margin WITHOUT any previous
 * `layoutExtra` — so re-renders converge to the same extras instead of
 * oscillating), and returns zeroed deltas when nothing overflows — so charts
 * that already fit render byte-identical to before.
 */
export function computeLayoutExtra(instance) {
  const target = instance?.target;
  const plot = instance?.plot;
  const size = instance?.size;
  const margin = instance?.baseMargin || instance?.layoutMargin;
  const options = instance?.options || {};
  const empty = { left: 0, right: 0, top: 0, bottom: 0 };
  if (!target || !plot || !size || !margin || typeof target.querySelectorAll !== 'function') {
    return empty;
  }
  const extra = { left: 0, right: 0, top: 0, bottom: 0 };
  const rtl = Boolean(plot.rtl);

  // Y tick labels (primary side) — left, or right under RTL.
  let maxYW = 0;
  target.querySelectorAll('.vd-chart-tick-y').forEach((el) => {
    maxYW = Math.max(maxYW, String(el.textContent ?? '').length * CHAR_W_TICK);
  });
  if (maxYW > 0) {
    const req = (options.yAxis?.label ? 30 : 10) + maxYW + 2;
    if (rtl) extra.right = Math.max(extra.right, req - margin.right);
    else extra.left = Math.max(extra.left, req - margin.left);
  }

  // Secondary (right) y axis ticks + right-edge legend share the right side.
  // The shell already reserves RIGHT_AXIS_GUTTER (right axis) and
  // legendGutter (right legend) ON TOP of margin.right, so compare against
  // that total available space.
  const axisGutter = plot.rightAxis ? RIGHT_AXIS_GUTTER : 0;
  const legendGutter = plot.legendGutter || 0;
  let needRight = 0;
  let maxY2W = 0;
  target.querySelectorAll('.vd-chart-tick-y2').forEach((el) => {
    maxY2W = Math.max(maxY2W, String(el.textContent ?? '').length * CHAR_W_TICK);
  });
  if (maxY2W > 0) {
    needRight = Math.max(needRight, axisGutter + (options.yAxisRight?.label ? 32 : 12) + maxY2W);
  }
  let maxLW = 0;
  target.querySelectorAll('.vd-chart-legend-right text').forEach((el) => {
    maxLW = Math.max(maxLW, String(el.textContent ?? '').length * CHAR_W_TICK);
  });
  if (legendGutter && maxLW > 0) {
    needRight = Math.max(needRight, axisGutter + 12 + 16 + maxLW + 4);
  }
  // The donut/pie right legend is drawn inside the plot's right edge (it
  // reserves space via its own legendSpace, not legendGutter) — its width
  // still needs right-side room when it extends past plot.right.
  if (!legendGutter && maxLW > 0) {
    const maxLX = Math.max(
      ...Array.from(target.querySelectorAll('.vd-chart-legend-right text')).map(
        (el) => Number(el.getAttribute('x')) || 0,
      ),
    );
    needRight = Math.max(needRight, axisGutter + maxLX + 16 + maxLW + 4 - plot.right);
  }
  extra.right = Math.max(extra.right, needRight - (margin.right + axisGutter + legendGutter));

  // X tick labels — horizontal need 24 px below the plot; rotated labels need
  // 20 + |sin|·width + |cos|·lineHeight + 4 (at -90° that's 20 + width + 4).
  // The x-axis label sits 40 px below the plot. Rotated labels are anchored
  // 'end', so the FIRST tick's text also projects LEFT of its anchor by
  // |cos|·width + |sin|·lineHeight — that projection must fit inside the left
  // margin too (it used to shoot up into the plot / clip off the SVG).
  let reqBottom = options.xAxis?.label ? 44 : 24;
  let maxRotW = 0;
  target.querySelectorAll('.vd-chart-tick-x').forEach((el) => {
    const y = Number(el.getAttribute('y')) || 0;
    const x = Number(el.getAttribute('x')) || 0;
    const dy = y - plot.bottom;
    // 1.15 safety factor: real glyph widths can exceed the 6.8 px/char
    // estimate (caps-heavy strings), and an underestimated rotated extent
    // clips the bottom of the SVG.
    const w = String(el.textContent ?? '').length * CHAR_W_TICK * 1.15;
    const rotMatch = /rotate\((-?\d+(?:\.\d+)?)/.exec(el.getAttribute('transform') || '');
    const rotated = Boolean(rotMatch);
    const need = rotated
      ? dy + Math.abs(Math.sin((Number(rotMatch[1]) * Math.PI) / 180)) * w + 4
      : dy + 4;
    reqBottom = Math.max(reqBottom, need);
    if (rotated) {
      maxRotW = Math.max(maxRotW, w);
      const rad = (Number(rotMatch[1]) * Math.PI) / 180;
      const leftExtent = Math.abs(Math.cos(rad)) * w + Math.abs(Math.sin(rad)) * TICK_LINE_H;
      // absolute left edge of the rotated text = x - leftExtent; the offset of
      // x inside the plot is margin-independent, so the required base left
      // margin is leftExtent - (x - plot.left).
      extra.left = Math.max(extra.left, leftExtent - (x - plot.left) - margin.left);
    }
  });
  // An x-axis label below rotated ticks sits under them: 20 + rotated extent
  // + 14 gap + ~12 text height.
  if (options.xAxis?.label && maxRotW > 0) reqBottom = Math.max(reqBottom, 20 + maxRotW + 30);
  // Cap the bottom growth so extreme label counts can't collapse the plot.
  reqBottom = Math.min(reqBottom, size.height * 0.6);
  extra.bottom = Math.max(extra.bottom, reqBottom - margin.bottom);

  // Top chrome: title band (24) + top-legend rows (max baseline + descent).
  let reqTop = options.title ? 24 : 0;
  let maxLegendY = 0;
  target.querySelectorAll('.vd-chart-legend-top text').forEach((el) => {
    const y = Number(el.getAttribute('y')) || 0;
    reqTop = Math.max(reqTop, y + 5);
    maxLegendY = Math.max(maxLegendY, y);
  });
  // Data labels whose BOX pokes above the plot top (tall bars at plot.top - 4,
  // peak points at plot.top - 8 — a 10 px label's box reaches ~10 px above its
  // baseline even when the baseline itself is below plot.top) must clear the
  // top chrome band and legend rows — but only when they actually overlap a
  // chrome element horizontally, so a peak label in the middle of a wide chart
  // doesn't grow the top margin.
  // Pokes are measured against the BASE plot top (margin.top), not the current
  // plot.top: growing the top margin shifts labels down together with the plot,
  // so a current-plot measurement would flip the clash decision on every pass
  // and oscillate. Base-relative values are invariant, so the extra converges
  // in one pass and stays stable across re-renders and theme toggles.
  const topDelta = Math.max(0, (plot.top || 0) - (margin.top || 0));
  const labelSpans = [];
  let maxPoke = 0;
  target.querySelectorAll('.vd-chart-data-label').forEach((el) => {
    const y = (Number(el.getAttribute('y')) || 0) - topDelta;
    const boxTop = y - 10;
    if (boxTop < margin.top) maxPoke = Math.max(maxPoke, margin.top - boxTop);
    const x = Number(el.getAttribute('x')) || 0;
    const w = String(el.textContent ?? '').length * CHAR_W_LABEL;
    const anchor = el.getAttribute('text-anchor') || 'middle';
    const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    labelSpans.push([left, left + w, boxTop]);
  });
  if (maxPoke > 0 && labelSpans.length) {
    const chromeBottom = Math.max(options.title ? 24 : 0, maxLegendY + 5);
    const chromeSpans = [];
    const titleText = instance.displayTitle || options.title;
    if (titleText) {
      // 1.25 safety factor: real glyph widths can exceed the 8 px/char
      // estimate (wide fallbacks such as DejaVu Sans run ~9.2 px/char at
      // 14 px semibold), and an underestimated title span let data labels
      // overlap the title on Linux runners while passing on macOS.
      chromeSpans.push([margin.left, margin.left + String(titleText).length * CHAR_W_TITLE * 1.25]);
    }
    target.querySelectorAll('.vd-chart-legend-top text').forEach((el) => {
      const tx = Number(el.getAttribute('x')) || 0;
      chromeSpans.push([tx - 14, tx + String(el.textContent ?? '').length * 6.5]);
    });
    const collides = labelSpans.some(
      ([l, r, boxTop]) => boxTop < chromeBottom && chromeSpans.some(([cl, cr]) => l < cr && r > cl),
    );
    if (collides) reqTop = Math.max(reqTop, chromeBottom + maxPoke + 2);
  }
  extra.top = Math.max(extra.top, reqTop - margin.top);

  return {
    left: Math.max(0, extra.left),
    right: Math.max(0, extra.right),
    top: Math.max(0, extra.top),
    bottom: Math.max(0, extra.bottom),
  };
}

/**
 * True when a secondary right y axis is requested: `yAxisRight` option set AND
 * at least one series (or the implicit single series via `axis: 'right'`) binds
 * to it via `series[].axis === 'right'`.
 */
export function wantsRightAxis(options) {
  if (!options || options.polar || !options.yAxisRight) return false;
  if (options.axis === 'right') return true;
  return Array.isArray(options.series) && options.series.some((s) => s && s.axis === 'right');
}

export function createSvgShell(instance) {
  const { target, options } = instance;
  const size = measureTarget(target, options);
  const theme = resolveTheme(target, options.theme, options.palette);
  const rtl = options.direction === 'rtl';
  let margin = normalizeMargin(options.margin, options.polar ? POLAR_MARGIN : DEFAULT_MARGIN);
  if (rtl && !options.polar) {
    // Mirror horizontal margins for RTL: the y axis moves to the right.
    margin = { ...margin, left: margin.right, right: margin.left };
  }
  // Adaptive chrome layout: margins grown by the post-draw pass (see
  // computeLayoutExtra) are merged on top of the configured margin. The
  // UNADJUSTED margin is stashed separately as `baseMargin` — computeLayoutExtra
  // measures requirements against it, so every render() recomputes the same
  // extras from the same base instead of subtracting an already-grown margin
  // (which made the extras collapse to 0 on every even re-render).
  instance.baseMargin = margin;
  const extra = instance.layoutExtra;
  if (extra) {
    margin = {
      top: margin.top + (extra.top || 0),
      right: margin.right + (extra.right || 0),
      bottom: margin.bottom + (extra.bottom || 0),
      left: margin.left + (extra.left || 0),
    };
  }
  instance.layoutMargin = margin;
  const rightAxis = !options.polar && wantsRightAxis(options);
  const extraRight = rightAxis ? RIGHT_AXIS_GUTTER : 0;
  const reserveRight =
    !options.polar && usesRightLegend(options) && size.width >= RIGHT_LEGEND_MIN_WIDTH;
  const effectiveMargin = extraRight ? { ...margin, right: margin.right + extraRight } : margin;
  const plot = reserveRight
    ? getPlotBox(size.width, size.height, {
        ...effectiveMargin,
        right: effectiveMargin.right + RIGHT_LEGEND_WIDTH,
      })
    : getPlotBox(size.width, size.height, effectiveMargin);
  plot.legendGutter = reserveRight ? RIGHT_LEGEND_WIDTH : 0;
  plot.rtl = rtl;
  plot.rightAxis = rightAxis;

  target.innerHTML = '';
  target.classList.add('vd-chart-root', `vd-chart-${instance.kind}`);
  if (getComputedStyle(target).position === 'static') {
    target.style.position = 'relative';
    instance.addedRelativePosition = true;
  }
  if (Number(options.height) > 0 && !target.style.minHeight) {
    // Beat the stylesheet's `min-height: 220px` floor so an explicit height
    // isn't inflated by the container CSS (mirrors the Vue wrapper's inline
    // min-height); restored on destroy().
    target.style.minHeight = `${Math.round(size.height)}px`;
    instance.addedMinHeight = true;
  }

  const svg = svgEl('svg', {
    class: rtl ? 'vd-chart-svg vd-chart-rtl' : 'vd-chart-svg',
    width: size.width,
    height: size.height,
    viewBox: `0 0 ${size.width} ${size.height}`,
    role: options.role || 'graphics-document document',
    'aria-roledescription': options.ariaRoleDescription || `${instance.kind} chart`,
  });

  const clipId = nextId('vd-chart-clip');
  const defs = append(svg, svgEl('defs'));
  const clipPath = append(defs, svgEl('clipPath', { id: clipId }));
  append(
    clipPath,
    svgEl('rect', {
      x: plot.left,
      y: plot.top,
      width: Math.max(0, plot.right - plot.left),
      height: Math.max(0, plot.bottom - plot.top),
    }),
  );

  const titleId = nextId('vd-chart-title');
  const descId = nextId('vd-chart-desc');
  const labelledBy = [];

  if (options.title) {
    labelledBy.push(titleId);
    append(svg, setText(svgEl('title', { id: titleId }), options.title));
  }
  if (options.description) {
    labelledBy.push(descId);
    append(svg, setText(svgEl('desc', { id: descId }), options.description));
  }
  if (labelledBy.length) {
    svg.setAttribute('aria-labelledby', labelledBy.join(' '));
  } else {
    svg.setAttribute('aria-label', options.ariaLabel || `${instance.kind} chart`);
  }

  if (options.title) {
    // Truncate the visible title with an ellipsis so it can never clip off the
    // right edge of the SVG when the left margin grew for wide Y labels (the
    // full title stays available via the <title> element / aria). The legend
    // planner reads `instance.displayTitle` so its side-by-side fit check uses
    // the same truncated width that is actually drawn.
    const maxTitleChars = Math.max(1, Math.floor((size.width - margin.left - 6) / CHAR_W_TITLE));
    const rawTitle = String(options.title);
    const displayTitle =
      rawTitle.length > maxTitleChars
        ? `${rawTitle.slice(0, Math.max(1, maxTitleChars - 1))}…`
        : rawTitle;
    instance.displayTitle = displayTitle;
    append(
      svg,
      setText(
        svgEl('text', {
          class: 'vd-chart-title-text',
          x: margin.left,
          y: 18,
          fill: theme.textColor,
          'font-size': 14,
          'font-weight': 600,
          'aria-hidden': 'true',
        }),
        displayTitle,
      ),
    );
  } else {
    instance.displayTitle = null;
  }

  target.appendChild(svg);
  instance.theme = theme;
  instance.size = size;
  instance.plot = plot;
  instance.clipId = clipId;
  instance.tooltipEl = null;
  return { svg, size, theme, plot, margin, clipId, rtl, rightAxis };
}

export function renderEmpty(svg, size, theme, message = 'No data', instance = null) {
  append(
    svg,
    setText(
      svgEl('text', {
        class: 'vd-chart-empty',
        x: size.width / 2,
        y: size.height / 2,
        fill: theme.mutedTextColor,
        'text-anchor': 'middle',
      }),
      message,
    ),
  );
  if (instance) {
    renderDataTable(instance, {
      headers: [
        instance.options.xAxis?.label || 'Category',
        instance.options.yAxis?.label || 'Value',
      ],
      rows: [],
      allowEmpty: true,
    });
  }
}

export function drawAxisLine(svg, x1, y1, x2, y2, theme) {
  append(
    svg,
    svgEl('line', {
      x1,
      y1,
      x2,
      y2,
      stroke: theme.axisColor,
      'stroke-width': 1,
      'shape-rendering': 'crispEdges',
    }),
  );
}

/**
 * Plan X-tick label rendering so adjacent labels never overlap and edge labels
 * stay inside the SVG. Given formatted `labels` at pixel `positions`:
 * - when labels fit their slot, render as-is (1.x geometry, goldens safe);
 * - when the slot is >= 34 px, truncate long labels with an ellipsis;
 * - otherwise rotate XTICK_ROTATE_DEG (-90°, vertical), thin ticks to >= 22 px
 *   spacing, and truncate to a capped bottom growth so the plot can't collapse.
 * Returns `[{ index, label, x, anchor, rotate }]`. Edge labels switch to
 * start/end anchors when centered text would leave the SVG. Rotated labels are
 * ALL anchored 'end': under the rotation an 'end' anchor extends away from the
 * plot (downward), while 'start' on the first tick would shoot up INTO the
 * plot area (up to ~54 px across bars/boxplots/heatmap cells).
 */
export function planXTickLabels(labels, positions, plot, size) {
  const n = labels.length;
  if (!n) return [];
  const widths = labels.map((label) => String(label).length * CHAR_W_TICK);
  const maxW = Math.max(...widths);
  let slot = Infinity;
  for (let i = 0; i < n - 1; i += 1) {
    slot = Math.min(slot, Math.abs(positions[i + 1] - positions[i]));
  }
  if (!Number.isFinite(slot)) slot = Math.max(1, plot.right - plot.left);
  const plotW = Math.max(1, plot.right - plot.left);
  const truncate = (text, maxChars) => {
    const s = String(text);
    return s.length <= maxChars ? s : `${s.slice(0, Math.max(1, maxChars - 1))}…`;
  };
  const anchorFor = (i, w) => {
    if (i === 0 && positions[0] - w / 2 < 0) return 'start';
    if (i === n - 1 && positions[n - 1] + w / 2 > size.width) return 'end';
    return 'middle';
  };

  if (maxW <= 0.95 * slot || slot >= 34) {
    const truncateChars = slot >= 34 ? Math.max(4, Math.floor(slot / CHAR_W_TICK) - 1) : Infinity;
    const planned = [];
    labels.forEach((label, i) => {
      const text = truncate(label, truncateChars);
      planned.push({
        index: i,
        label: text,
        x: positions[i],
        anchor: anchorFor(i, text.length * CHAR_W_TICK),
        rotate: false,
      });
    });
    return planned;
  }

  // Rotated layout: cap the bottom growth, thin to >= 22 px per shown label
  // (at -90° the label's AABB is only ~13.5 px wide, so 22 px never overlaps).
  const rad = (XTICK_ROTATE_DEG * Math.PI) / 180;
  const sinA = Math.abs(Math.sin(rad));
  const maxBottom = Math.min(size.height * 0.6, 46 + 60);
  const maxRotChars = Math.max(
    4,
    Math.floor(Math.max(20, (maxBottom - 28) / Math.max(0.2, sinA)) / CHAR_W_TICK),
  );
  const shownCount = Math.max(1, Math.floor(plotW / 22));
  const k = Math.max(1, Math.ceil(n / shownCount));
  const planned = [];
  for (let i = 0; i < n; i += 1) {
    if (i % k !== 0) continue;
    const text = truncate(labels[i], maxRotChars);
    planned.push({
      index: i,
      label: text,
      x: positions[i],
      // 'end' for every rotated tick: the text runs away from the plot,
      // including tick 0 (a 'start' anchor shoots up into the plot area).
      anchor: 'end',
      rotate: true,
    });
  }
  return planned;
}

export function drawCartesianAxes(svg, config) {
  const { plot, xScale, yScale, xTicks, yTicks, theme, options, categoricalX } = config;
  const rtl = config.rtl ?? plot.rtl ?? false;
  const fmt = config.fmt || createFormatter(options);
  const size = config.size || { width: plot.right + 24, height: plot.bottom + 46 };
  const axisGroup = append(svg, svgEl('g', { class: 'vd-chart-axes', 'aria-hidden': 'true' }));

  // Primary y axis: left by default, right under `direction: 'rtl'`.
  const primarySide = rtl ? 'right' : 'left';
  const yTickX = primarySide === 'left' ? plot.left - 10 : plot.right + 10;
  const yAnchor = primarySide === 'left' ? 'end' : 'start';

  yTicks.forEach((tick) => {
    const y = yScale(tick);
    if (!isFiniteNumber(y)) return;
    append(
      axisGroup,
      svgEl('line', {
        x1: plot.left,
        y1: y,
        x2: plot.right,
        y2: y,
        stroke: theme.gridColor,
        'stroke-width': 1,
        'shape-rendering': 'crispEdges',
      }),
    );
    append(
      axisGroup,
      setText(
        svgEl('text', {
          class: 'vd-chart-tick-y',
          x: yTickX,
          y: y + 4,
          fill: theme.mutedTextColor,
          'font-size': 11,
          'text-anchor': yAnchor,
        }),
        fmt.tick(tick, config.yTickFormat ?? options.yFormat),
      ),
    );
  });

  drawAxisLine(axisGroup, plot.left, plot.bottom, plot.right, plot.bottom, theme);
  drawAxisLine(
    axisGroup,
    primarySide === 'left' ? plot.left : plot.right,
    plot.top,
    primarySide === 'left' ? plot.left : plot.right,
    plot.bottom,
    theme,
  );

  // Secondary (right/left in RTL) y axis with its own scale, domain and ticks.
  const rightAxis = config.rightAxis || null;
  if (rightAxis && rightAxis.scale) {
    const side = rtl ? 'left' : 'right';
    const rx = side === 'right' ? plot.right + 10 : plot.left - 10;
    const anchor = side === 'right' ? 'start' : 'end';
    drawAxisLine(
      axisGroup,
      side === 'right' ? plot.right : plot.left,
      plot.top,
      side === 'right' ? plot.right : plot.left,
      plot.bottom,
      theme,
    );
    (rightAxis.ticks || []).forEach((tick) => {
      const y = rightAxis.scale(tick);
      if (!isFiniteNumber(y)) return;
      append(
        axisGroup,
        svgEl('line', {
          class: 'vd-chart-tick-mark-y2',
          x1: side === 'right' ? plot.right : plot.left - 5,
          y1: y,
          x2: side === 'right' ? plot.right + 5 : plot.left,
          y2: y,
          stroke: theme.axisColor,
          'stroke-width': 1,
        }),
      );
      append(
        axisGroup,
        setText(
          svgEl('text', {
            class: 'vd-chart-tick-y2',
            x: rx,
            y: y + 4,
            fill: theme.mutedTextColor,
            'font-size': 11,
            'text-anchor': anchor,
          }),
          fmt.tick(tick, rightAxis.format || options.yAxisRight?.format),
        ),
      );
    });
    if (options.yAxisRight?.label) {
      const labelX =
        side === 'right' ? (plot.top + plot.bottom) / 2 : -((plot.top + plot.bottom) / 2);
      append(
        axisGroup,
        setText(
          svgEl('text', {
            class: 'vd-chart-axis-label-y2',
            x: labelX,
            y: side === 'right' ? -(size.width - 14) : 15,
            fill: theme.mutedTextColor,
            'font-size': 12,
            'text-anchor': 'middle',
            transform: side === 'right' ? 'rotate(90)' : 'rotate(-90)',
          }),
          options.yAxisRight.label,
        ),
      );
    }
  }

  const tickInfos = [];
  xTicks.forEach((tick) => {
    let x = xScale(tick);
    if (categoricalX && typeof xScale.bandwidth === 'function') {
      x += xScale.bandwidth() / 2;
    }
    if (!isFiniteNumber(x)) return;
    const label = categoricalX
      ? formatCategory(tick)
      : config.xTickInterval && tick instanceof Date
        ? fmt.timeTick(tick, config.xTickInterval)
        : fmt.tick(tick, options.xFormat);
    tickInfos.push({ x, label });
  });
  const planned = planXTickLabels(
    tickInfos.map((t) => t.label),
    tickInfos.map((t) => t.x),
    plot,
    size,
  );
  const rotRad = (XTICK_ROTATE_DEG * Math.PI) / 180;
  const rotSin = Math.abs(Math.sin(rotRad));
  let maxRotExt = 0;
  planned.forEach((p) => {
    const info = tickInfos[p.index];
    append(
      axisGroup,
      svgEl('line', {
        x1: info.x,
        y1: plot.bottom,
        x2: info.x,
        y2: plot.bottom + 5,
        stroke: theme.axisColor,
        'stroke-width': 1,
      }),
    );
    const attrs = {
      class: 'vd-chart-tick-x',
      x: info.x,
      y: plot.bottom + 20,
      fill: theme.mutedTextColor,
      'font-size': 11,
      'text-anchor': p.anchor,
    };
    if (p.rotate) {
      attrs.transform = `rotate(${XTICK_ROTATE_DEG} ${info.x} ${plot.bottom + 20})`;
      maxRotExt = Math.max(maxRotExt, rotSin * p.label.length * CHAR_W_TICK);
    }
    append(axisGroup, setText(svgEl('text', attrs), p.label));
  });

  if (options.xAxis?.label) {
    // With rotated tick labels, drop the axis label below them.
    const labelY = maxRotExt > 0 ? plot.bottom + 20 + maxRotExt + 14 : plot.bottom + 40;
    append(
      axisGroup,
      setText(
        svgEl('text', {
          class: 'vd-chart-axis-label-x',
          x: (plot.left + plot.right) / 2,
          y: labelY,
          fill: theme.mutedTextColor,
          'font-size': 12,
          'text-anchor': 'middle',
        }),
        options.xAxis.label,
      ),
    );
  }

  if (options.yAxis?.label) {
    const labelX = rtl ? (plot.top + plot.bottom) / 2 : -((plot.top + plot.bottom) / 2);
    append(
      axisGroup,
      setText(
        svgEl('text', {
          x: labelX,
          y: rtl ? -(size.width - 14) : 15,
          fill: theme.mutedTextColor,
          'font-size': 12,
          'text-anchor': 'middle',
          transform: rtl ? 'rotate(90)' : 'rotate(-90)',
        }),
        options.yAxis.label,
      ),
    );
  }
}

export function inferXScale(rows, plot, options, view) {
  const values = rows.map((row) => row.x);
  const explicitType = options.xScale;
  const allNumeric = values.every((value) => toNumber(value) !== null);
  const allDates = values.every(isDateLike);
  const xMin = view?.xMin ?? options.xMin;
  const xMax = view?.xMax ?? options.xMax;

  if (explicitType === 'time' || (!explicitType && allDates)) {
    const times = values.map(toTime).filter(isFiniteNumber);
    const minTime = xMin != null ? toTime(xMin) : null;
    const maxTime = xMax != null ? toTime(xMax) : null;
    const domain = niceDomain(times, {
      min: isFiniteNumber(minTime) ? minTime : undefined,
      max: isFiniteNumber(maxTime) ? maxTime : undefined,
    });
    // Calendar-aware interval ticks when requested (`timeTicks: 'calendar'`,
    // or implicitly when `xTickCount` is set); otherwise the 1.x linear-epoch
    // ticks (the `timeTicks: 'linear'` escape hatch keeps them explicitly).
    const tickCount = options.xTickCount ?? 5;
    const timeMode = options.timeTicks ?? (options.xTickCount != null ? 'calendar' : 'linear');
    let ticks;
    let tickInterval = null;
    if (timeMode === 'calendar') {
      const selection = timeIntervalTicks(domain, options.xTickCount ?? 8);
      ticks = selection.ticks.map((value) => new Date(value));
      tickInterval = selection.interval;
    } else {
      ticks = scaleLinear({ domain, range: [plot.left, plot.right] })
        .ticks(tickCount)
        .map((value) => new Date(value));
    }
    return {
      scale: scaleTime({ domain, range: [plot.left, plot.right] }),
      values: times,
      ticks,
      tickInterval,
      type: 'time',
      mapValue: toTime,
    };
  }

  if (explicitType === 'linear' || (!explicitType && allNumeric)) {
    const nums = values.map(toNumber).filter(isFiniteNumber);
    const domain = niceDomain(nums, { min: xMin, max: xMax });
    const scale = scaleLinear({ domain, range: [plot.left, plot.right] });
    return {
      scale,
      values: nums,
      ticks: scale.ticks(options.xTickCount ?? 5),
      tickInterval: null,
      type: 'linear',
      mapValue: toNumber,
    };
  }

  // Under `direction: 'rtl'` categorical axes run right-to-left (matching the
  // band-based bar/waterfall/combo/heatmap renderers) — numeric/time axes keep
  // their ascending orientation.
  const categoricalRtl = options.direction === 'rtl';
  const domain = unique(values).map(String);
  if (categoricalRtl) domain.reverse();
  if (explicitType === 'band') {
    const scale = scaleBand({ domain, range: [plot.left, plot.right], padding: 0.5 });
    const bandwidth = scale.bandwidth();
    return {
      scale,
      values: domain,
      ticks: domain,
      tickInterval: null,
      type: 'band',
      mapValue: (value) => String(value),
      bandwidth,
      // Band scales anchor at the left edge; center marks and ticks so a band
      // chart looks like the categorical point chart it replaces.
      offset: bandwidth / 2,
    };
  }
  return {
    scale: scalePoint({ domain, range: [plot.left, plot.right], padding: 0.5 }),
    values: domain,
    ticks: domain,
    tickInterval: null,
    type: 'point',
    mapValue: (value) => String(value),
  };
}

/** Resolves an x value to a pixel position, centering it when the scale uses bands. */
export function mapX(xInfo, value) {
  const raw = xInfo.scale(xInfo.mapValue(value));
  if (!isFiniteNumber(raw)) return raw;
  return xInfo.offset ? raw + xInfo.offset : raw;
}

/** CSS named colors, used only when `CSS.supports` is unavailable (older SSR/jsdom). */
export const NAMED_COLORS = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue ' +
    'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk ' +
    'crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki ' +
    'darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue ' +
    'dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite ' +
    'gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
    'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen ' +
    'lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen ' +
    'magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
    'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream ' +
    'mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum ' +
    'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown ' +
    'seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen ' +
    'steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow ' +
    'yellowgreen transparent currentcolor'
  ).split(' '),
);

export function hasOwnPathValue(row, path) {
  if (row == null || typeof row !== 'object') return false;
  let cursor = row;
  for (const part of String(path).split('.')) {
    if (cursor == null || typeof cursor !== 'object') return false;
    if (!Object.prototype.hasOwnProperty.call(cursor, part)) return false;
    cursor = cursor[part];
  }
  return true;
}

export function isCssColorString(value, rows = []) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('#') ||
    /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|var)\s*\(/i.test(trimmed)
  ) {
    return true;
  }
  if (rows.length && rows.some((row) => hasOwnPathValue(row.raw ?? row, trimmed))) {
    return false;
  }
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('color', trimmed);
  }
  // Without CSS.supports there is no way to tell a bare color keyword (`red`,
  // `rebeccapurple`) from a field name. Prefer the documented keyword list so a
  // misspelled field never silently becomes an invalid fill.
  return NAMED_COLORS.has(trimmed.toLowerCase());
}

export function getColorScale(rows, colorOption, theme) {
  if (colorOption == null) return null;
  // A function returns a CSS color per datum directly (e.g. (row) => '#40c057').
  if (typeof colorOption === 'function') {
    return { direct: colorOption };
  }
  if (typeof colorOption === 'string' && isCssColorString(colorOption, rows)) {
    const trimmed = colorOption.trim();
    return { direct: () => trimmed };
  }
  // A string names a category field → ordinal palette (legacy behavior).
  const colorAccessor = createAccessor(colorOption);
  const domain = unique(rows.map((row) => colorAccessor(row.raw))).map(String);
  return {
    accessor: colorAccessor,
    scale: scaleOrdinal({ domain, range: theme.colors }),
  };
}

export function colorForRow(color, row, theme) {
  if (color) {
    if (typeof color.direct === 'function') return color.direct(row.raw);
    if (color.scale) return color.scale(color.accessor(row.raw));
  }
  return theme.colors[row.index % theme.colors.length];
}

/**
 * Normalize `options.series` (or the implicit single series) into a list of
 * `{ name, color, seriesIndex, rows }`. Series may share `options.data` with
 * their own `y` accessor, or carry their own `data`.
 *
 * Rows with a null/non-finite `y` are KEPT (only `x == null` rows are dropped):
 * the union of all series' x values must preserve the original data order so
 * the categorical X domain isn't rebuilt from filtered rows (which pushed
 * null-gap categories to the end and drew backwards-looping lines). Consumers
 * that need finite y already guard with `isFiniteNumber` (scales via
 * `niceDomain`, stacking, tables, mark geometry); line/area renderers map
 * them to `y: null` points so `connectNulls: false` can split the path.
 */
export function buildSeriesList(options) {
  const xAccessor = createAccessor(options.x, 'x');
  const sharedData = toArray(options.data);
  const buildRows = (data, yAccessor) =>
    data
      .map((datum, index) => ({
        raw: datum,
        index,
        x: xAccessor(datum),
        y: toNumber(yAccessor(datum)),
      }))
      .filter((row) => row.x != null);

  if (Array.isArray(options.series) && options.series.length) {
    return options.series
      .map((series, seriesIndex) => {
        const data = Array.isArray(series.data) && series.data.length ? series.data : sharedData;
        const yAccessor = createAccessor(series.y ?? options.y, 'y');
        return {
          name: series.name ?? `Series ${seriesIndex + 1}`,
          color: series.color,
          axis: series.axis === 'right' ? 'right' : 'left',
          type: series.type,
          hidden: series.hidden === true,
          seriesIndex,
          rows: buildRows(data, yAccessor),
        };
      })
      .filter((series) => !series.hidden);
  }

  const singleRows = buildRows(sharedData, createAccessor(options.y, 'y'));
  const fallbackColor =
    typeof options.color === 'string' && isCssColorString(options.color, singleRows)
      ? options.color.trim()
      : undefined;

  return [
    {
      name: options.name ?? null,
      color: options.stroke || fallbackColor,
      seriesIndex: 0,
      rows: singleRows,
    },
  ];
}

export function seriesColor(series, theme) {
  return series.color || theme.colors[series.seriesIndex % theme.colors.length];
}

/**
 * Horizontal legend along the top-right of the plot. Items: `{ label, color }`.
 * Widths are estimated (no DOM text measurement available), which is fine for
 * the short series/category labels legends carry.
 */
/**
 * Legend paging: with more than 8 entries, show the first page of 7 plus a
 * "+N more" button that cycles pages of 8 (1.x silently truncated at 8).
 */
export const LEGEND_PAGE_SIZE = 8;

function legendToggleEnabled(options) {
  return Boolean(
    options &&
    (options.legendToggle === true ||
      (typeof options.legend === 'object' && options.legend?.toggle === true)),
  );
}

function legendPageSlice(items, instance) {
  if (items.length <= LEGEND_PAGE_SIZE) {
    return { shown: items.slice(), moreCount: 0, page: 0, pageCount: 1 };
  }
  // Page 0 shows 7 items + "+N more"; later pages show 8 each, continuing
  // right after the first page so no entry is ever skipped.
  const pageCount = 1 + Math.ceil((items.length - (LEGEND_PAGE_SIZE - 1)) / LEGEND_PAGE_SIZE);
  const page = Math.max(0, Math.min((instance?.legendPage ?? 0) | 0, pageCount - 1));
  const startIndex = page === 0 ? 0 : LEGEND_PAGE_SIZE - 1 + (page - 1) * LEGEND_PAGE_SIZE;
  const count = page === 0 ? LEGEND_PAGE_SIZE - 1 : LEGEND_PAGE_SIZE;
  const shown = items.slice(startIndex, startIndex + count);
  const moreCount = items.length - (startIndex + shown.length);
  return { shown, moreCount, page, pageCount };
}

function appendLegendMoreButton(legend, x, y, moreCount, instance, theme) {
  const button = svgEl('g', {
    class: 'vd-chart-legend-more',
    role: 'button',
    tabindex: '0',
    'aria-label': `${moreCount} more legend entries`,
  });
  append(
    button,
    setText(
      svgEl('text', {
        x,
        y,
        fill: theme.mutedTextColor,
        'font-size': 11,
      }),
      `+${moreCount} more`,
    ),
  );
  const cycle = () => {
    if (!instance) return;
    const total = instance.lastLegendItems?.length ?? 0;
    const pageCount =
      total <= LEGEND_PAGE_SIZE
        ? 1
        : 1 + Math.ceil((total - (LEGEND_PAGE_SIZE - 1)) / LEGEND_PAGE_SIZE);
    instance.legendPage = ((((instance.legendPage ?? 0) + 1) % pageCount) + pageCount) % pageCount;
    instance.render();
  };
  button.addEventListener('click', cycle);
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      cycle();
    }
  });
  append(legend, button);
  return button;
}

function appendLegendItem(legend, item, x, y, theme, options, instance, style = 'top') {
  // 'top' items: swatch at y-8, label at x+14 (1.x renderTopLegend geometry).
  // 'right' items: swatch at y-9, label at x+16 (1.x renderLegend geometry).
  const rectDy = style === 'right' ? -9 : -8;
  const labelDx = style === 'right' ? 16 : 14;
  const interactive = legendToggleEnabled(options) && typeof item.onToggle === 'function';
  const itemGroup = interactive
    ? svgEl('g', {
        class: `vd-chart-legend-item${item.hidden ? ' vd-chart-legend-item-hidden' : ''}`,
        role: 'button',
        tabindex: '0',
        'aria-pressed': item.hidden ? 'true' : 'false',
        'aria-label': `Toggle series ${formatCategory(item.label)}`,
      })
    : null;
  const parent = itemGroup || legend;
  append(
    parent,
    svgEl('rect', {
      x,
      y: y + rectDy,
      width: 10,
      height: 10,
      rx: 2,
      fill: item.color,
    }),
  );
  append(
    parent,
    setText(
      svgEl('text', {
        x: x + labelDx,
        y,
        fill: theme.mutedTextColor,
        'font-size': 11,
      }),
      formatCategory(item.label),
    ),
  );
  if (itemGroup) {
    const toggle = () => {
      item.onToggle();
      instance?.render();
    };
    itemGroup.addEventListener('click', toggle);
    itemGroup.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggle();
      }
    });
    append(legend, itemGroup);
  }
}

function legendGroupAttrs(items, options, moreCount, position = 'top') {
  const interactive =
    (legendToggleEnabled(options) && items.some((item) => typeof item.onToggle === 'function')) ||
    moreCount > 0;
  const cls = `vd-chart-legend vd-chart-legend-${position}`;
  return interactive
    ? { class: cls, role: 'group', 'aria-label': 'Chart legend' }
    : { class: cls, 'aria-hidden': 'true' };
}

/**
 * Horizontal legend along the top-right of the plot. Items: `{ label, color }`.
 * Widths are estimated (no DOM text measurement available), which is fine for
 * the short series/category labels legends carry.
 */
export function renderTopLegend(svg, items, theme, plot, options, instance) {
  if (!items.length) return;
  const opts = options || {};
  const page = legendPageSlice(items, instance);
  if (instance) instance.lastLegendItems = items;
  const shown = page.shown;
  const widths = shown.map((item) => 14 + String(item.label).length * 6.5 + 14);
  const moreWidth = page.moreCount ? 14 + String(`+${page.moreCount} more`).length * 6.5 + 14 : 0;
  const total = widths.reduce((sum, w) => sum + w, 0) + moreWidth;
  const available = Math.max(0, plot.right - plot.left);
  // Share the title's row only when both fit side by side; otherwise start
  // below the title band (the post-draw layout pass grows margin.top to fit
  // the wrapped rows so they can't bleed into the plot). The fit check uses
  // the TRUNCATED title actually drawn (instance.displayTitle), not the raw
  // option, so a long title can't push the legend off the right edge.
  const titleText = (instance && instance.displayTitle) || opts.title;
  const titleW = titleText ? String(titleText).length * CHAR_W_TITLE : 0;
  const fitsBesideTitle = !opts.title || titleW + 16 + total <= available;
  const wraps = !fitsBesideTitle || total > available;
  // Below the title: 24px title band + 12px for the legend's ascent, so the
  // first legend row can't overlap the title's descent in real text metrics.
  const row0Y = fitsBesideTitle ? 14 : opts.title ? 36 : 14;
  let x = !wraps && fitsBesideTitle ? plot.right - total : plot.left;
  let y = row0Y;
  const legend = append(svg, svgEl('g', legendGroupAttrs(shown, opts, page.moreCount, 'top')));
  shown.forEach((item, index) => {
    let w = widths[index];
    let drawItem = item;
    // A single item wider than the whole plot would clip off the right edge
    // (the wrap check only fires for x > plot.left) — truncate it to fit.
    if (w > available) {
      const maxChars = Math.max(2, Math.floor((available - 28) / 6.5));
      const s = String(item.label);
      const label = s.length <= maxChars ? s : `${s.slice(0, Math.max(1, maxChars - 1))}…`;
      drawItem = { ...item, label };
      w = 14 + label.length * 6.5 + 14;
    }
    if (wraps && x > plot.left && x + w > plot.right) {
      x = plot.left;
      y += 16;
    }
    appendLegendItem(legend, drawItem, x, y, theme, opts, instance);
    x += w;
  });
  if (page.moreCount) {
    if (wraps && x > plot.left && x + moreWidth > plot.right) {
      x = plot.left;
      y += 16;
    }
    appendLegendMoreButton(legend, x, y, page.moreCount, instance, theme);
  }
}

export function renderCartesianLegend(svg, items, options, theme, plot, instance) {
  if (!items.length) return;
  if (plot.legendGutter) {
    renderRightLegend(svg, items, theme, plot, options, instance);
    return;
  }
  renderTopLegend(svg, items, theme, plot, options, instance);
}

/** Draws the legend in the right-hand gutter that `createSvgShell` reserved for it. */
export function renderRightLegend(svg, items, theme, plot, options, instance) {
  const page = legendPageSlice(items, instance);
  if (instance) instance.lastLegendItems = items;
  // Keep clear of a secondary right y axis: its ticks occupy the gutter
  // between plot.right and plot.right + RIGHT_AXIS_GUTTER.
  const gutter = plot.rightAxis ? RIGHT_AXIS_GUTTER : 0;
  renderLegend(
    svg,
    page.shown,
    (_label, item) => item.color,
    theme,
    plot.right + gutter + 12,
    plot.top + 12,
    {
      moreCount: page.moreCount,
      options,
      instance,
      position: 'right',
    },
  );
}

export function dataLabelConfig(options) {
  const dl = options.dataLabels;
  if (!dl) return null;
  return typeof dl === 'object' ? dl : {};
}

/**
 * Pick the higher-contrast of the theme's text/background colors against a
 * fill (WCAG relative luminance); falls back to `theme.textColor` when the
 * fill can't be parsed. Used for labels drawn on top of colored marks
 * (pie/donut slices, funnel stages).
 */
export function contrastFill(fill, theme) {
  const lum = relativeLuminance(fill);
  if (lum == null) return theme.textColor;
  const textLum = relativeLuminance(theme.textColor);
  const bgLum = relativeLuminance(theme.backgroundColor);
  const contrastWith = (l) => (Math.max(lum, l) + 0.05) / (Math.min(lum, l) + 0.05);
  if (textLum == null || bgLum == null) return theme.textColor;
  return contrastWith(textLum) >= contrastWith(bgLum) ? theme.textColor : theme.backgroundColor;
}

export function drawDataLabel(svg, x, y, value, cfg, theme, anchor = 'middle', fmt, onFill = null) {
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return;
  const format = fmt || createFormatter();
  append(
    svg,
    setText(
      svgEl('text', {
        class: 'vd-chart-data-label',
        x,
        y,
        fill: cfg.color || (onFill ? contrastFill(onFill, theme) : theme.textColor),
        'font-size': 10,
        'text-anchor': anchor,
        'aria-hidden': 'true',
      }),
      typeof cfg.format === 'function' ? cfg.format(value) : format.number(value),
    ),
  );
}

/**
 * hideOverlap for data labels (ECharts `labelLayout.hideOverlap` equivalent):
 * after a draw, hide any `.vd-chart-data-label` whose estimated box intersects
 * an already-kept label's box, so dense charts (extreme dashboards) keep the
 * first labels readable instead of printing a solid block of overlapping
 * numbers. Boxes are estimated from attributes (no DOM measurement, so jsdom
 * and browsers agree): 6.2 px/char wide, ~10 px above the baseline, 3 below.
 * Hidden labels use `display="none"` (they are aria-hidden decorations anyway).
 */
export function pruneOverlappingDataLabels(target) {
  if (!target || typeof target.querySelectorAll !== 'function') return;
  const labels = Array.from(target.querySelectorAll('.vd-chart-data-label'));
  const kept = [];
  labels.forEach((el) => {
    if (el.getAttribute('display') === 'none') return;
    const x = Number(el.getAttribute('x')) || 0;
    const y = Number(el.getAttribute('y')) || 0;
    const w = String(el.textContent ?? '').length * CHAR_W_LABEL;
    const anchor = el.getAttribute('text-anchor') || 'middle';
    const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    const box = { l: left, r: left + w, t: y - 10, b: y + 3 };
    const clashes = kept.some((k) => box.l < k.r && box.r > k.l && box.t < k.b && box.b > k.t);
    if (clashes) el.setAttribute('display', 'none');
    else kept.push(box);
  });
}

/**
 * Reference lines. `annotations: Array<{ y?, x?, label?, color?, dash? }>` —
 * `y` draws a horizontal line, `x` (numeric/category) a vertical one.
 */
export function drawAnnotations(svg, options, plot, xScale, yScale, theme, clipId = null) {
  const annotations = toArray(options.annotations);
  if (!annotations.length) return;
  const group = append(
    svg,
    svgEl('g', {
      class: 'vd-chart-annotations',
      role: 'graphics-object',
      'aria-roledescription': 'annotations',
      'clip-path': clipId ? `url(#${clipId})` : null,
    }),
  );
  annotations.forEach((ann) => {
    const color = ann.color || theme.mutedTextColor;
    const dash = ann.dash === false ? null : '4 3';
    if (isFiniteNumber(ann.y) && yScale) {
      const y = yScale(ann.y);
      if (!isFiniteNumber(y)) return;
      append(
        group,
        svgEl('line', {
          class: 'vd-chart-annotation-line',
          x1: plot.left,
          y1: y,
          x2: plot.right,
          y2: y,
          stroke: color,
          'stroke-width': 1,
          'stroke-dasharray': dash,
        }),
      );
      if (ann.label) {
        append(
          group,
          setText(
            svgEl('text', {
              x: plot.right - 4,
              y: y - 4,
              fill: color,
              'font-size': 10,
              'text-anchor': 'end',
            }),
            ann.label,
          ),
        );
      }
    }
    if (ann.x != null && xScale) {
      let x = xScale(ann.x);
      if (typeof xScale.bandwidth === 'function' && isFiniteNumber(x)) {
        x += xScale.bandwidth() / 2;
      }
      if (!isFiniteNumber(x)) return;
      append(
        group,
        svgEl('line', {
          class: 'vd-chart-annotation-line',
          x1: x,
          y1: plot.top,
          x2: x,
          y2: plot.bottom,
          stroke: color,
          'stroke-width': 1,
          'stroke-dasharray': dash,
        }),
      );
      if (ann.label) {
        append(
          group,
          setText(
            svgEl('text', {
              x: x + 4,
              y: plot.top + 10,
              fill: color,
              'font-size': 10,
            }),
            ann.label,
          ),
        );
      }
    }
  });
}

export function renderLegend(svg, rows, colorScale, theme, x, y, extras = {}) {
  const opts = extras.options || {};
  const legend = append(
    svg,
    svgEl('g', legendGroupAttrs(rows, opts, extras.moreCount || 0, extras.position || 'right')),
  );
  rows.forEach((row, index) => {
    const itemY = y + index * 20;
    appendLegendItem(
      legend,
      {
        label: row.label,
        color: colorScale(row.label, row),
        hidden: row.hidden,
        onToggle: row.onToggle,
      },
      x,
      itemY,
      theme,
      opts,
      extras.instance,
      'right',
    );
  });
  if (extras.moreCount) {
    appendLegendMoreButton(
      legend,
      x,
      y + rows.length * 20,
      extras.moreCount,
      extras.instance,
      theme,
    );
  }
}

// ---------------------------------------------------------------------------
// v2 capabilities: zoom view bounds + per-axis y scale construction
// ---------------------------------------------------------------------------

/**
 * Effective axis bounds: the zoom view (`instance.view`) overrides the static
 * `xMin/xMax/yMin/yMax` options until `resetZoom()` clears it.
 */
export function viewBounds(instance) {
  const options = instance.options || {};
  const view = instance.view || {};
  return {
    xMin: view.xMin ?? options.xMin,
    xMax: view.xMax ?? options.xMax,
    yMin: view.yMin ?? options.yMin,
    yMax: view.yMax ?? options.yMax,
  };
}

/**
 * Build the left (and, when used, right) y scales for a cartesian chart.
 * `groups`: `[{ axis: 'left' | 'right', rows: [{ y }], domain? }]` — a group's
 * `domain` may be precomputed (stacked charts) to override niceDomain.
 * Returns `{ left: { scale, domain, ticks }, right: { ... } | null }`.
 * With no `yScale`/`yScaleRight` option and a single left group this produces
 * exactly the 1.x `scaleLinear` + `ticks(yTickCount ?? 5)`.
 */
export function buildYScales(instance, plot, groups, opts = {}) {
  const options = instance.options || {};
  const view = viewBounds(instance);
  // Default tick count shrinks on short plots so ticks never graze vertically
  // (tick spacing must stay >= ~16 px for an 11 px font; ticks(count) can yield
  // up to ~1.75·count + 1 ticks). Plots >= 150 px keep the exact 1.x default of
  // 5 (goldens safe); an explicit `yTickCount` always wins. The count is
  // recomputed on every layout pass, so a plot that shrinks after the margins
  // grow gets fewer ticks on the next pass.
  const plotHeight = Math.max(0, plot.bottom - plot.top);
  const autoTickCount =
    plotHeight >= 150 ? 5 : Math.max(1, Math.min(4, Math.floor(plotHeight / 32)));
  const build = (group) => {
    const right = group.axis === 'right';
    const cfg = right ? options.yAxisRight || {} : {};
    const scaleName = right ? (options.yScaleRight ?? options.yScale) : options.yScale;
    const values = group.rows.map((row) => row.y);
    const tickCount = cfg.tickCount ?? options.yTickCount ?? autoTickCount;
    let domain =
      group.domain != null
        ? group.domain
        : niceDomain(values, {
            includeZero:
              opts.includeZero !== undefined ? opts.includeZero : options.yIncludeZero !== false,
            min: right ? undefined : view.yMin,
            max: right ? undefined : view.yMax,
            tickCount,
          });
    if (scaleName === 'log') {
      domain = clampPositiveDomain(domain, values);
    }
    const scale = resolveContinuousScale(scaleName, {
      domain,
      range: [plot.bottom, plot.top],
    });
    return {
      scale,
      domain,
      ticks: scale.ticks(tickCount),
      axis: group.axis,
    };
  };
  const leftGroup = groups.find((g) => g.axis !== 'right') || { axis: 'left', rows: [] };
  const rightGroup = groups.find((g) => g.axis === 'right');
  const left = build(leftGroup);
  const right =
    rightGroup && options.yAxisRight && rightGroup.rows.length ? build(rightGroup) : null;
  return { left, right };
}

/** Pick the y-scale info for a series (per-series `axis: 'right'` binding). */
export function yInfoForSeries(yScales, axis) {
  return axis === 'right' && yScales.right ? yScales.right : yScales.left;
}

/** Legend items for a multi-series chart, including hidden series (toggle). */
export function seriesLegendItems(instance, theme) {
  const options = instance.options;
  const raw = Array.isArray(options.series) ? options.series : [];
  return raw.map((series, index) => ({
    label: series.name ?? `Series ${index + 1}`,
    color: series.color || theme.colors[index % theme.colors.length],
    hidden: series.hidden === true,
    onToggle: () => {
      const target = options.series[index];
      if (target) target.hidden = target.hidden !== true;
    },
  }));
}
