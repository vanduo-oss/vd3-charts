// `gauge` chart type — radial arc + needle + thresholds.
//
//   createChart('gauge', { target, data: [{ value: 72, max: 100 }] })
//   options: min (0), max (100), thresholds: [{ value, color }], label
//
// Registered via the v2-foundation chart-type registry; renders through
// `<VdChart type="gauge" />` with the standard a11y surface.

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

  // Track (background arc) — a FILLED annular sector. Stroking the closed
  // ring path by the full ring thickness double-stroked both edges and
  // bloated the arc; filling it renders a clean ring segment.
  append(
    group,
    svgEl('path', {
      class: 'vd-chart-gauge-track',
      d: arcPath(cx, cy, radius, innerRadius, startAngle, endAngle),
      fill: theme.gridColor,
      stroke: 'none',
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

  // Value arc — the interactive mark (filled annular sector, same as track).
  const arc = svgEl('path', {
    class: 'vd-chart-gauge-arc',
    d: arcPath(cx, cy, radius, innerRadius, startAngle, valueEnd),
    fill: options.color || theme.colors[0],
    stroke: 'none',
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

  // Center value label — font size and offsets scale with the radius so
  // compact gauges don't overlap the arc/hub.
  const valueFs = Math.max(11, Math.min(20, radius * 0.3));
  const valueY = cy - Math.max(6, radius * 0.22);
  append(
    svg,
    setText(
      svgEl('text', {
        class: 'vd-chart-gauge-value',
        x: cx,
        y: valueY,
        fill: theme.textColor,
        'font-size': valueFs,
        'font-weight': 700,
        'text-anchor': 'middle',
        'aria-hidden': 'true',
      }),
      fmt.number(value),
    ),
  );
  if (options.label) {
    // Keep the label baseline clear of the hub circle (r = 4 at cy): an 11 px
    // label's ascender reaches ~8 px above its baseline, so the baseline must
    // sit at least cy + 4 + 8 + 2 = cy + 14 below the hub center.
    append(
      svg,
      setText(
        svgEl('text', {
          class: 'vd-chart-gauge-label',
          x: cx,
          y: cy + Math.min(18, Math.max(14, radius * 0.2 + 6)),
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

export const gaugeChartType = {
  defaults: { min: 0, max: 100 },
  render: renderGauge,
};
