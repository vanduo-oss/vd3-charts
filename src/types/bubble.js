// `bubble` chart type — scatter with a per-point radius from the `r` accessor.
//
//   createChart('bubble', {
//     target,
//     data: [{ x: 1, y: 2, r: 10 }, ...],
//     r: 'r', minRadius: 3, maxRadius: 18,
//   })

import { registerChartType } from '../registry.js';
import { createAccessor, isFiniteNumber, svgEl, toArray, toNumber } from '../util.js';
import { scaleSqrt } from '../scales.js';
import {
  buildYScales,
  createSvgShell,
  drawAnnotations,
  drawCartesianAxes,
  inferXScale,
  mapX,
  renderEmpty,
  viewBounds,
} from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

function renderBubble(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const data = toArray(options.data);
  const xAccessor = createAccessor(options.x, 'x');
  const yAccessor = createAccessor(options.y, 'y');
  const rAccessor = createAccessor(options.r, 'r');

  const rows = data
    .map((datum, index) => ({
      raw: datum,
      index,
      x: xAccessor(datum),
      y: toNumber(yAccessor(datum)),
      r: toNumber(rAccessor(datum)),
    }))
    .filter((row) => row.x != null && isFiniteNumber(row.y));

  if (!rows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const xInfo = inferXScale(rows, plot, options, viewBounds(instance));
  const yScales = buildYScales(instance, plot, [{ axis: 'left', rows }], {
    includeZero: options.yIncludeZero === true,
  });
  const yScale = yScales.left.scale;
  const yTicks = yScales.left.ticks;

  const rValues = rows.map((r) => r.r).filter((v) => isFiniteNumber(v) && v >= 0);
  const rMin = rValues.length ? Math.min(...rValues) : 0;
  const rMax = rValues.length ? Math.max(...rValues) : 1;
  const minRadius = Number(options.minRadius ?? 3);
  const maxRadius = Number(options.maxRadius ?? 18);
  // Area-proportional radius: sqrt scale from the r domain onto pixel radii.
  const rScale = scaleSqrt({
    domain: [Math.max(0, rMin), Math.max(rMax, rMin + 1)],
    range: [minRadius, maxRadius],
  });

  drawCartesianAxes(svg, {
    plot,
    xScale: xInfo.scale,
    yScale,
    xTicks: xInfo.ticks,
    yTicks,
    theme,
    options,
    categoricalX: xInfo.type === 'point' || xInfo.type === 'band',
    size,
    fmt,
    rtl: shell.rtl,
    xTickInterval: xInfo.tickInterval,
  });
  drawAnnotations(svg, options, plot, xInfo.scale, yScale, theme, instance.clipId);

  const group = marksGroup(svg, 'vd-chart-bubble', 'bubbles');
  rows.forEach((row) => {
    const cx = mapX(xInfo, row.x);
    const cy = yScale(row.y);
    if (!isFiniteNumber(cx) || !isFiniteNumber(cy)) return;
    const radius = isFiniteNumber(row.r) && row.r >= 0 ? rScale(row.r) : minRadius;
    const circle = svgEl('circle', {
      class: 'vd-chart-bubble-point',
      cx,
      cy,
      r: radius,
      fill: options.pointFill || theme.colors[row.index % theme.colors.length],
      'fill-opacity': options.pointOpacity ?? 0.6,
      stroke: theme.colors[row.index % theme.colors.length],
      'stroke-width': 1,
      'aria-roledescription': 'bubble',
      'aria-label': `${fmt.number(Number(xInfo.mapValue(row.x)))}: ${fmt.number(row.y)}, r ${fmt.number(row.r ?? 0)}`,
    });
    addMark(
      instance,
      group,
      circle,
      options,
      { datum: row.raw, x: row.x, y: row.y, value: row.y, r: row.r, index: row.index },
      `${fmt.number(Number(xInfo.mapValue(row.x)))}, ${fmt.number(row.y)} (r ${fmt.number(row.r ?? 0)})`,
      typeof options.onPointClick === 'function' ? options.onPointClick : null,
    );
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'bubble chart data',
    headers: [options.xAxis?.label || 'X', options.yAxis?.label || 'Y', 'R'],
    rows: rows.map((r) => [String(r.x), fmt.number(r.y), fmt.number(r.r ?? 0)]),
  });
}

registerChartType('bubble', { render: renderBubble });
