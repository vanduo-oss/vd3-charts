// `bubble` chart type — scatter with a per-point radius from the `r` accessor.
//
//   createChart('bubble', {
//     target,
//     data: [{ x: 1, y: 2, r: 10 }, ...],
//     r: 'r', minRadius: 3, maxRadius: 18,
//   })
//   // or multi-series: series: [{ name, data, y? }] — per-series colors +
//   // legend, same prop surface as the scatter built-in.

import { createAccessor, isFiniteNumber, svgEl, toArray, toNumber } from '../util.js';
import { scaleSqrt } from '../scales.js';
import { formatCategory } from '../format.js';
import {
  buildSeriesList,
  buildYScales,
  colorForRow,
  createSvgShell,
  dataLabelConfig,
  drawAnnotations,
  drawCartesianAxes,
  drawDataLabel,
  getColorScale,
  inferXScale,
  mapX,
  renderCartesianLegend,
  renderEmpty,
  seriesLegendItems,
  viewBounds,
} from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

function renderBubble(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const xAccessor = createAccessor(options.x, 'x');
  const yAccessor = createAccessor(options.y, 'y');
  const rAccessor = createAccessor(options.r, 'r');

  const withR = (row) => ({ ...row, r: toNumber(rAccessor(row.raw)) });
  const multi = Array.isArray(options.series) && options.series.length > 0;
  const seriesList = multi ? buildSeriesList(options) : null;
  const allRows = multi
    ? seriesList.flatMap((series) =>
        series.rows.map((row) => ({
          ...withR(row),
          seriesIndex: series.seriesIndex,
          seriesName: series.name,
          seriesColorValue: series.color,
        })),
      )
    : toArray(options.data)
        .map((datum, index) => ({
          raw: datum,
          index,
          x: xAccessor(datum),
          y: toNumber(yAccessor(datum)),
        }))
        .filter((row) => row.x != null && isFiniteNumber(row.y))
        .map(withR);

  if (!allRows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const xInfo = inferXScale(allRows, plot, options, viewBounds(instance));
  const yScales = buildYScales(instance, plot, [{ axis: 'left', rows: allRows }], {
    includeZero: options.yIncludeZero === true,
  });
  const yScale = yScales.left.scale;
  const yTicks = yScales.left.ticks;

  const rValues = allRows.map((r) => r.r).filter((v) => isFiniteNumber(v) && v >= 0);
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
  const colorScale = getColorScale(allRows, options.color, theme);
  const labels = dataLabelConfig(options);
  // Categorical/time x labels keep their original text; only linear x is
  // formatted as a number (Number("Q1") would be NaN and drop the value).
  const xText = (row) =>
    xInfo.type === 'linear' ? fmt.number(Number(xInfo.mapValue(row.x))) : formatCategory(row.x);
  allRows.forEach((row) => {
    // Null y is a gap, not zero (yScale(null) === yScale(0) — REG-02): skip
    // the bubble entirely instead of drawing a phantom circle at the baseline.
    if (!isFiniteNumber(row.y)) return;
    const cx = mapX(xInfo, row.x);
    const cy = yScale(row.y);
    if (!isFiniteNumber(cx) || !isFiniteNumber(cy)) return;
    const radius = isFiniteNumber(row.r) && row.r >= 0 ? rScale(row.r) : minRadius;
    const seriesFill =
      row.seriesColorValue || theme.colors[(row.seriesIndex ?? row.index) % theme.colors.length];
    const fill =
      options.pointFill || (colorScale ? colorForRow(colorScale, row, theme) : seriesFill);
    const stroke = colorScale ? fill : seriesFill;
    const label = `${xText(row)}: ${fmt.number(row.y)}, r ${fmt.number(row.r ?? 0)}`;
    const circle = svgEl('circle', {
      class: 'vd-chart-bubble-point',
      cx,
      cy,
      r: radius,
      fill,
      'fill-opacity': options.pointOpacity ?? 0.6,
      stroke,
      'stroke-width': 1,
      'aria-roledescription': 'bubble',
      'aria-label': label,
    });
    addMark(
      instance,
      group,
      circle,
      options,
      {
        datum: row.raw,
        x: row.x,
        y: row.y,
        value: row.y,
        r: row.r,
        index: row.index,
        seriesIndex: row.seriesIndex,
        seriesName: row.seriesName,
      },
      `${xText(row)}, ${fmt.number(row.y)} (r ${fmt.number(row.r ?? 0)})`,
      typeof options.onPointClick === 'function' ? options.onPointClick : null,
    );
    if (labels) {
      drawDataLabel(svg, cx, cy - radius - 4, row.y, labels, theme, 'middle', fmt);
    }
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'bubble chart data',
    headers: [options.xAxis?.label || 'X', options.yAxis?.label || 'Y', 'R'],
    rows: allRows.map((r) => [String(r.x), fmt.number(r.y), fmt.number(r.r ?? 0)]),
  });

  if (options.legend !== false && multi) {
    renderCartesianLegend(svg, seriesLegendItems(instance, theme), options, theme, plot, instance);
  } else if (options.legend && colorScale && colorScale.scale) {
    renderCartesianLegend(
      svg,
      colorScale.scale.domain().map((cat) => ({ label: cat, color: colorScale.scale(cat) })),
      options,
      theme,
      plot,
      instance,
    );
  }
}

export const bubbleChartType = { render: renderBubble };
