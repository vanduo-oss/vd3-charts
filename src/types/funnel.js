// `funnel` chart type — centered trapezoid segments, width ∝ value.
//
//   createChart('funnel', {
//     target,
//     data: [{ label: 'Visited', value: 1000 }, { label: 'Signed up', value: 400 }],
//   })

import { registerChartType } from '../registry.js';
import {
  append,
  createAccessor,
  isFiniteNumber,
  setText,
  svgEl,
  toArray,
  toNumber,
} from '../util.js';
import { createSvgShell, renderEmpty } from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

function renderFunnel(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const data = toArray(options.data);
  const labelAccessor = createAccessor(options.label, 'label');
  const valueAccessor = createAccessor(options.value, 'value');

  const rows = data
    .map((datum, index) => ({
      raw: datum,
      index,
      label: labelAccessor(datum),
      value: toNumber(valueAccessor(datum)),
    }))
    .filter((row) => row.label != null && isFiniteNumber(row.value) && row.value >= 0)
    .sort((a, b) => b.value - a.value);

  if (!rows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const max = rows[0].value || 1;
  const cx = (plot.left + plot.right) / 2;
  const top = plot.top + 4;
  const bottom = plot.bottom - 4;
  const maxHalfWidth = Math.min((plot.right - plot.left) / 2 - 8, 160);
  const segHeight = (bottom - top) / rows.length;

  const group = marksGroup(svg, 'vd-chart-funnel', 'funnel segments');
  let prevValue = max;
  rows.forEach((row, index) => {
    const y0 = top + index * segHeight;
    const y1 = y0 + segHeight - 2;
    const topHalf = (prevValue / max) * maxHalfWidth;
    const bottomHalf = (row.value / max) * maxHalfWidth;
    const color = theme.colors[index % theme.colors.length];
    const d = [
      `M${cx - topHalf},${y0}`,
      `L${cx + topHalf},${y0}`,
      `L${cx + bottomHalf},${y1}`,
      `L${cx - bottomHalf},${y1}`,
      'Z',
    ].join(' ');
    const path = svgEl('path', {
      class: 'vd-chart-funnel-segment',
      d,
      fill: color,
      'fill-opacity': 0.85,
      stroke: theme.backgroundColor,
      'stroke-width': 1.5,
      'aria-roledescription': 'funnel segment',
      'aria-label': `${String(row.label)}: ${fmt.number(row.value)} (${Math.round((row.value / max) * 100)}%)`,
    });
    addMark(
      instance,
      group,
      path,
      options,
      { datum: row.raw, label: row.label, value: row.value, index: row.index },
      `${String(row.label)}: ${fmt.number(row.value)} (${Math.round((row.value / max) * 100)}%)`,
      typeof options.onSliceClick === 'function' ? options.onSliceClick : null,
    );
    append(
      svg,
      setText(
        svgEl('text', {
          class: 'vd-chart-funnel-label',
          x: cx,
          y: (y0 + y1) / 2 + 4,
          fill: theme.backgroundColor,
          'font-size': 11,
          'font-weight': 600,
          'text-anchor': 'middle',
          'aria-hidden': 'true',
        }),
        `${String(row.label)} ${fmt.number(row.value)}`,
      ),
    );
    prevValue = row.value;
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'funnel chart data',
    headers: ['Stage', 'Value', 'Share'],
    rows: rows.map((r) => [
      String(r.label),
      fmt.number(r.value),
      `${Math.round((r.value / max) * 100)}%`,
    ]),
  });
}

registerChartType('funnel', { render: renderFunnel });
