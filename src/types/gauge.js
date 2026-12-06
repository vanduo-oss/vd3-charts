// `gauge` chart type — radial arc + needle + thresholds.
//
//   createChart('gauge', { target, data: [{ value: 72, max: 100 }] })
//   options: min (0), max (100), thresholds: [{ value, color }], label
//
// Registered via the v2-foundation chart-type registry; renders through
// `<VdChart type="gauge" />` with the standard a11y surface.

import { registerChartType } from '../registry.js';
import { append, isFiniteNumber, setText, svgEl, toArray, toNumber } from '../util.js';
import { arcPath, polarPoint } from '../curves.js';
import { createSvgShell, renderEmpty } from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

function renderGauge(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const data = toArray(options.data);
  const first = data[0] || {};
  const value = toNumber(options.value ?? first.value);
  const min = toNumber(options.min) ?? 0;
  const max = toNumber(options.max ?? first.max) ?? 100;
  const span = max - min;
  if (value == null || !isFiniteNumber(value) || span <= 0) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const ratio = Math.max(0, Math.min(1, (value - min) / span));
  const cx = (plot.left + plot.right) / 2;
  const cy = plot.bottom - 6;
  const radius = Math.max(24, Math.min(plot.right - plot.left, plot.bottom - plot.top) / 2 - 8);
  const innerRadius = radius * 0.68;
  const startAngle = Math.PI;
  const endAngle = Math.PI * 2;
  const valueEnd = startAngle + ratio * Math.PI;

  const group = marksGroup(svg, 'vd-chart-gauge', 'gauge');

  // Track (background arc).
  append(
    group,
    svgEl('path', {
      class: 'vd-chart-gauge-track',
      d: arcPath(cx, cy, radius, innerRadius, startAngle, endAngle),
      fill: 'none',
      stroke: theme.gridColor,
      'stroke-width': radius - innerRadius,
      'stroke-linecap': 'round',
      'aria-hidden': 'true',
    }),
  );

  // Threshold markers (small ticks on the arc).
  const thresholds = Array.isArray(options.thresholds) ? options.thresholds : [];
  thresholds.forEach((threshold) => {
    const tValue = toNumber(threshold.value);
    if (tValue == null || !isFiniteNumber(tValue)) return;
    const tRatio = Math.max(0, Math.min(1, (tValue - min) / span));
    const angle = startAngle + tRatio * Math.PI;
    const outer = polarPoint(cx, cy, radius + 4, angle);
    const inner = polarPoint(cx, cy, innerRadius - 4, angle);
    append(
      group,
      svgEl('line', {
        class: 'vd-chart-gauge-threshold',
        x1: inner.x,
        y1: inner.y,
        x2: outer.x,
        y2: outer.y,
        stroke: threshold.color || theme.mutedTextColor,
        'stroke-width': 2,
        'aria-hidden': 'true',
      }),
    );
  });

  // Value arc — the interactive mark.
  const arc = svgEl('path', {
    class: 'vd-chart-gauge-arc',
    d: arcPath(cx, cy, radius, innerRadius, startAngle, valueEnd),
    fill: 'none',
    stroke: options.color || theme.colors[0],
    'stroke-width': radius - innerRadius,
    'stroke-linecap': 'round',
    'aria-roledescription': 'gauge value',
    'aria-label': `${options.label || 'Value'}: ${fmt.number(value)} / ${fmt.number(max)}`,
  });
  addMark(
    instance,
    group,
    arc,
    options,
    { datum: first, value, label: options.label || 'Value', index: 0 },
    `${options.label || 'Value'}: ${fmt.number(value)} / ${fmt.number(max)}`,
    typeof options.onSliceClick === 'function' ? options.onSliceClick : null,
  );

  // Needle.
  const needleAngle = valueEnd;
  const needleTip = polarPoint(cx, cy, innerRadius - 10, needleAngle);
  append(
    group,
    svgEl('line', {
      class: 'vd-chart-gauge-needle',
      x1: cx,
      y1: cy,
      x2: needleTip.x,
      y2: needleTip.y,
      stroke: theme.textColor,
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'aria-hidden': 'true',
    }),
  );
  append(
    group,
    svgEl('circle', {
      class: 'vd-chart-gauge-hub',
      cx,
      cy,
      r: 4,
      fill: theme.textColor,
      'aria-hidden': 'true',
    }),
  );

  // Center value label.
  append(
    svg,
    setText(
      svgEl('text', {
        class: 'vd-chart-gauge-value',
        x: cx,
        y: cy - 14,
        fill: theme.textColor,
        'font-size': 20,
        'font-weight': 700,
        'text-anchor': 'middle',
        'aria-hidden': 'true',
      }),
      fmt.number(value),
    ),
  );
  if (options.label) {
    append(
      svg,
      setText(
        svgEl('text', {
          class: 'vd-chart-gauge-label',
          x: cx,
          y: cy + 12,
          fill: theme.mutedTextColor,
          'font-size': 11,
          'text-anchor': 'middle',
          'aria-hidden': 'true',
        }),
        String(options.label),
      ),
    );
  }

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'gauge chart data',
    headers: [options.label || 'Gauge', 'Value', 'Min', 'Max'],
    rows: [[options.label || 'Value', fmt.number(value), fmt.number(min), fmt.number(max)]],
  });
}

registerChartType('gauge', {
  defaults: { min: 0, max: 100 },
  render: renderGauge,
});
