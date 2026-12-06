// Shared helpers for the plugin chart types in src/types/*.
// They reuse the same chrome as the built-ins: SVG shell, marks group with
// graphics roles, roving keyboard navigation, tooltip/click wiring, and the
// accessible data table.

import {
  append,
  setText,
  svgEl,
  toNumber,
  createAccessor,
  isFiniteNumber,
  toArray,
} from '../util.js';
import { appendMark, renderDataTable, setupKeyboardNavigation } from '../chrome.js';
import { createFormatter } from '../format.js';

/** The standard `.vd-chart-marks` group with WAI-ARIA graphics roles. */
export function marksGroup(svg, className, roleDescription) {
  return append(
    svg,
    svgEl('g', {
      class: `vd-chart-marks ${className}`,
      role: 'graphics-object',
      'aria-roledescription': roleDescription,
    }),
  );
}

/**
 * Make a mark interactive + accessible and append it to the group: tooltip
 * (unless `tooltip: false`), optional click callback, graphics-symbol role.
 * Routes through `appendMark`, so plugin marks get the same keyed partial
 * updates, delegated events, and canvas-descriptor behavior as the built-ins.
 */
export function addMark(instance, group, el, options, context, fallbackText, clickCallback) {
  el.setAttribute('role', 'graphics-symbol');
  return appendMark(
    instance,
    group,
    el,
    null,
    context,
    fallbackText,
    typeof clickCallback === 'function'
      ? { handler: clickCallback, datum: context.datum, index: context.index }
      : null,
  );
}

/** Keyboard navigation + accessible data table — the standard a11y surface. */
export function finishChart(instance, svg, markGroup, tableData) {
  setupKeyboardNavigation(svg, markGroup);
  renderDataTable(instance, tableData);
}

/** Per-chart formatter bound to `locale` / global override. */
export function fmtOf(instance) {
  return createFormatter(instance.options || {});
}

/** Read rows from `options.data` with arbitrary accessors. */
export function readRows(options, accessors) {
  const data = toArray(options.data);
  return data.map((datum, index) => {
    const row = { raw: datum, index };
    Object.entries(accessors).forEach(([key, accessor]) => {
      row[key] = createAccessor(accessor, key)(datum);
    });
    return row;
  });
}

/** Normalize a value to a finite number or null. */
export function num(value) {
  return toNumber(value);
}

export { isFiniteNumber, setText, svgEl, append };
