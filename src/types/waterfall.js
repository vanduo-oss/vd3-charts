// `waterfall` chart type — cumulative bridge bars with connectors.
//
//   createChart('waterfall', {
//     target,
//     data: [{ label: 'Start', value: 100 }, { label: 'Δ', value: -30 }, ...],
//   })
//   // a row with `total: true` draws from zero to its absolute value.

import {
  append,
  createAccessor,
  isFiniteNumber,
  svgEl,
  toArray,
  toNumber,
  unique,
} from '../util.js';
import { scaleBand } from '../scales.js';
import {
  buildYScales,
  createSvgShell,
  dataLabelConfig,
  drawAnnotations,
  drawCartesianAxes,
  drawDataLabel,
  renderEmpty,
} from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

function renderWaterfall(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const data = toArray(options.data);
  const labelAccessor = createAccessor(options.label ?? options.x, 'label');
  const valueAccessor = createAccessor(options.value ?? options.y, 'value');

  const rows = data
    .map((datum, index) => ({
      raw: datum,
      index,
      label: labelAccessor(datum),
      value: toNumber(valueAccessor(datum)),
      total: datum?.total === true,
    }))
    .filter((row) => row.label != null && isFiniteNumber(row.value));

  if (!rows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  // Compute cumulative spans.
  let running = 0;
  const spans = rows.map((row) => {
    let from;
    let to;
    if (row.total) {
      from = 0;
      to = row.value;
      running = row.value;
    } else {
      from = running;
      to = running + row.value;
      running = to;
    }
    return { ...row, from, to };
  });
  const categories = shell.rtl
    ? unique(spans.map((r) => String(r.label))).reverse()
    : unique(spans.map((r) => String(r.label)));
  const xScale = scaleBand({ domain: categories, range: [plot.left, plot.right], padding: 0.25 });
  const yScales = buildYScales(
    instance,
    plot,
    [{ axis: 'left', rows: spans.flatMap((s) => [{ y: s.from }, { y: s.to }]) }],
    { includeZero: true },
  );
  const yScale = yScales.left.scale;
  const yTicks = yScales.left.ticks;
  const posColor = options.upColor || theme.colors[2];
  const negColor = options.downColor || theme.colors[4];
  const totalColor = options.totalColor || theme.colors[0];

  drawCartesianAxes(svg, {
    plot,
    xScale,
    yScale,
    xTicks: categories,
    yTicks,
    theme,
    options,
    categoricalX: true,
    size,
    fmt,
    rtl: shell.rtl,
  });
  drawAnnotations(svg, options, plot, xScale, yScale, theme, instance.clipId);

  const group = marksGroup(svg, 'vd-chart-waterfall', 'waterfall bars');
  const barWidth = xScale.bandwidth();
  const dataLabels = dataLabelConfig(options);
  let prevEdge = null;
  let prevX = null;
  spans.forEach((span) => {
    const x = xScale(String(span.label));
    const yFrom = yScale(span.from);
    const yTo = yScale(span.to);
    if (!isFiniteNumber(x) || !isFiniteNumber(yFrom) || !isFiniteNumber(yTo)) return;
    const rectY = Math.min(yFrom, yTo);
    const rectHeight = Math.max(1, Math.abs(yTo - yFrom));
    const color = span.total ? totalColor : span.value >= 0 ? posColor : negColor;

    if (prevEdge != null && prevX != null) {
      append(
        group,
        svgEl('line', {
          class: 'vd-chart-waterfall-connector',
          x1: prevX + barWidth,
          y1: prevEdge,
          x2: x,
          y2: prevEdge,
          stroke: theme.mutedTextColor,
          'stroke-width': 1,
          'stroke-dasharray': '3 3',
          'aria-hidden': 'true',
        }),
      );
    }
    prevEdge = yTo;
    prevX = x;

    const rect = svgEl('rect', {
      class: 'vd-chart-bar vd-chart-waterfall-bar',
      x,
      y: rectY,
      width: barWidth,
      height: rectHeight,
      rx: 2,
      fill: color,
      'aria-roledescription': 'waterfall bar',
      'aria-label': `${String(span.label)}: ${fmt.number(span.value)} (from ${fmt.number(span.from)} to ${fmt.number(span.to)})`,
    });
    addMark(
      instance,
      group,
      rect,
      options,
      { datum: span.raw, label: span.label, value: span.value, index: span.index },
      `${String(span.label)}: ${fmt.number(span.value)}`,
      typeof options.onBarClick === 'function' ? options.onBarClick : null,
    );
    if (dataLabels) {
      drawDataLabel(
        svg,
        x + barWidth / 2,
        span.value < 0 ? rectY + rectHeight + 12 : rectY - 4,
        span.value,
        dataLabels,
        theme,
        'middle',
        fmt,
      );
    }
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'waterfall chart data',
    headers: ['Category', 'Value', 'From', 'To'],
    rows: spans.map((s) => [
      String(s.label),
      fmt.number(s.value),
      fmt.number(s.from),
      fmt.number(s.to),
    ]),
  });
}

export const waterfallChartType = { render: renderWaterfall };
