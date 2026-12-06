// `radar` (spider) chart type — one polygon per series over categorical axes.
//
//   createChart('radar', {
//     target,
//     data: [{ axis: 'Speed', A: 80, B: 60 }, { axis: 'Power', A: 50, B: 90 }],
//     series: [{ name: 'A' }, { name: 'B' }],   // field defaults to name
//   })
//   // single series: data [{ axis, value }] with y accessor (default 'value')

import { registerChartType } from '../registry.js';
import {
  append,
  createAccessor,
  isFiniteNumber,
  setText,
  svgEl,
  toArray,
  toNumber,
  unique,
} from '../util.js';
import { niceDomain, scaleLinear } from '../scales.js';
import { polarPoint } from '../curves.js';
import { createSvgShell, renderEmpty, renderCartesianLegend } from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

function renderRadar(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const data = toArray(options.data);
  const axisAccessor = createAccessor(options.x ?? options.axis, 'axis');

  const seriesDefs =
    Array.isArray(options.series) && options.series.length
      ? options.series.map((s, i) => ({
          name: s.name ?? `Series ${i + 1}`,
          field: s.y ?? s.name ?? `Series ${i + 1}`,
        }))
      : [{ name: options.name || 'Series 1', field: options.y ?? 'value' }];

  const axes = unique(data.map((d) => String(axisAccessor(d) ?? ''))).filter(Boolean);
  if (!axes.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const allValues = [];
  const series = seriesDefs.map((def) => {
    const accessor = createAccessor(def.field, def.field);
    const points = axes.map((axis) => {
      const datum = data.find((d) => String(axisAccessor(d)) === axis);
      const v = toNumber(accessor(datum ?? {}));
      if (isFiniteNumber(v)) allValues.push(v);
      return isFiniteNumber(v) ? v : 0;
    });
    return {
      name: def.name,
      points,
      color: theme.colors[seriesDefs.indexOf(def) % theme.colors.length],
    };
  });

  const max = niceDomain(allValues.length ? allValues : [0, 1], { includeZero: true })[1] || 1;
  const cx = (plot.left + plot.right) / 2;
  const cy = (plot.top + plot.bottom) / 2;
  const radius = Math.max(20, Math.min(plot.right - plot.left, plot.bottom - plot.top) / 2 - 28);
  const angleFor = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / axes.length;
  const rScale = scaleLinear({ domain: [0, max], range: [0, radius] });

  const group = marksGroup(svg, 'vd-chart-radar', 'radar series');

  // Grid rings.
  [0.25, 0.5, 0.75, 1].forEach((level) => {
    const d =
      axes
        .map((_, i) => {
          const p = polarPoint(cx, cy, rScale(max * level), angleFor(i));
          return `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`;
        })
        .join(' ') + ' Z';
    append(
      group,
      svgEl('path', {
        class: 'vd-chart-radar-grid',
        d,
        fill: 'none',
        stroke: theme.gridColor,
        'stroke-width': 1,
        'aria-hidden': 'true',
      }),
    );
  });

  // Spokes + axis labels.
  axes.forEach((axis, i) => {
    const p = polarPoint(cx, cy, radius, angleFor(i));
    append(
      group,
      svgEl('line', {
        class: 'vd-chart-radar-spoke',
        x1: cx,
        y1: cy,
        x2: p.x,
        y2: p.y,
        stroke: theme.gridColor,
        'stroke-width': 1,
        'aria-hidden': 'true',
      }),
    );
    const labelP = polarPoint(cx, cy, radius + 14, angleFor(i));
    append(
      svg,
      setText(
        svgEl('text', {
          class: 'vd-chart-radar-axis-label',
          x: labelP.x,
          y: labelP.y + 4,
          fill: theme.mutedTextColor,
          'font-size': 11,
          'text-anchor': 'middle',
          'aria-hidden': 'true',
        }),
        axis,
      ),
    );
  });

  // Series polygons.
  series.forEach((s) => {
    const points = s.points.map((v, i) => polarPoint(cx, cy, rScale(v), angleFor(i)));
    const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + ' Z';
    const polygon = svgEl('path', {
      class: 'vd-chart-radar-polygon',
      d,
      fill: s.color,
      'fill-opacity': 0.15,
      stroke: s.color,
      'stroke-width': 2,
      'aria-roledescription': 'radar series',
      'aria-label': `${s.name}: ${s.points.map((v, i) => `${axes[i]} ${fmt.number(v)}`).join(', ')}`,
    });
    addMark(
      instance,
      group,
      polygon,
      options,
      {
        datum: { series: s.name },
        seriesName: s.name,
        value: s.points.reduce((a, b) => a + b, 0),
        index: series.indexOf(s),
      },
      `${s.name}: ${s.points.map((v, i) => `${axes[i]} ${fmt.number(v)}`).join(', ')}`,
      typeof options.onPointClick === 'function' ? options.onPointClick : null,
    );
    points.forEach((p, i) => {
      append(
        group,
        svgEl('circle', {
          class: 'vd-chart-radar-point',
          cx: p.x,
          cy: p.y,
          r: 3,
          fill: s.color,
          'aria-hidden': 'true',
        }),
      );
    });
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'radar chart data',
    headers: ['Axis', ...series.map((s) => s.name)],
    rows: axes.map((axis, i) => [axis, ...series.map((s) => fmt.number(s.points[i]))]),
  });

  if (options.legend !== false && series.length > 1) {
    renderCartesianLegend(
      svg,
      series.map((s, i) => ({ label: s.name, color: theme.colors[i % theme.colors.length] })),
      options,
      theme,
      plot,
      instance,
    );
  }
}

registerChartType('radar', { render: renderRadar });
