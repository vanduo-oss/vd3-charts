// `combo` chart type — bar + line series on one chart, with optional
// secondary (right) y axis for `series[].axis === 'right'`.
//
//   createChart('combo', {
//     target,
//     data: [{ x: 'Jan', revenue: 120, deals: 8 }, ...],
//     series: [
//       { name: 'Revenue', y: 'revenue', type: 'bar' },
//       { name: 'Deals', y: 'deals', type: 'line', axis: 'right' },
//     ],
//     yAxisRight: { label: 'Deals' },
//   })

import { append, isFiniteNumber, svgEl, unique } from '../util.js';
import { scaleBand } from '../scales.js';
import { linePath } from '../curves.js';
import {
  buildSeriesList,
  buildYScales,
  createSvgShell,
  dataLabelConfig,
  drawAnnotations,
  drawCartesianAxes,
  drawDataLabel,
  renderCartesianLegend,
  renderEmpty,
  seriesColor,
  seriesLegendItems,
  yInfoForSeries,
} from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

function renderCombo(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const seriesList = buildSeriesList(options);
  const allRows = seriesList.flatMap((s) => s.rows);

  if (!allRows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  // Series default: first series bar, rest line? No — explicit `type`,
  // defaulting to 'bar' when no line is declared, else 'bar'.
  seriesList.forEach((s) => {
    s.kind = s.type === 'line' ? 'line' : 'bar';
  });

  const categories = shell.rtl
    ? unique(allRows.map((r) => String(r.x))).reverse()
    : unique(allRows.map((r) => String(r.x)));
  const xScale = scaleBand({ domain: categories, range: [plot.left, plot.right], padding: 0.25 });

  const byAxis = { left: [], right: [] };
  seriesList.forEach((s) => byAxis[s.axis === 'right' ? 'right' : 'left'].push(s));
  const yGroups = [];
  if (byAxis.left.length) yGroups.push({ axis: 'left', rows: byAxis.left.flatMap((s) => s.rows) });
  if (byAxis.right.length)
    yGroups.push({ axis: 'right', rows: byAxis.right.flatMap((s) => s.rows) });
  const yScales = buildYScales(
    instance,
    plot,
    yGroups.length ? yGroups : [{ axis: 'left', rows: allRows }],
    { includeZero: true },
  );

  const rightAxisCfg = yScales.right
    ? { scale: yScales.right.scale, ticks: yScales.right.ticks }
    : null;

  drawCartesianAxes(svg, {
    plot,
    xScale,
    yScale: yScales.left.scale,
    xTicks: categories,
    yTicks: yScales.left.ticks,
    theme,
    options,
    categoricalX: true,
    size,
    fmt,
    rtl: shell.rtl,
    rightAxis: rightAxisCfg,
  });
  drawAnnotations(svg, options, plot, xScale, yScales.left.scale, theme, instance.clipId);

  const group = marksGroup(svg, 'vd-chart-combo', 'combo bars and lines');

  // Bars: grouped among bar series within each band.
  const barSeries = seriesList.filter((s) => s.kind === 'bar');
  const innerScale =
    barSeries.length > 1
      ? scaleBand({
          domain: barSeries.map((s) => s.name),
          range: [0, xScale.bandwidth()],
          padding: 0.1,
        })
      : null;
  const dataLabels = dataLabelConfig(options);
  barSeries.forEach((series) => {
    const yInfo = yInfoForSeries(yScales, series.axis);
    const yScale = yInfo.scale;
    const baseline = yScale(Math.min(Math.max(0, yInfo.domain[0]), yInfo.domain[1]));
    const fill = seriesColor(series, theme);
    series.rows.forEach((row) => {
      // Null y is a gap, not zero (yScale(null) === yScale(0) — REG-02).
      if (!isFiniteNumber(row.y)) return;
      const groupX = xScale(String(row.x)) + (innerScale ? innerScale(series.name) : 0);
      const width = innerScale ? innerScale.bandwidth() : xScale.bandwidth() * 0.7;
      const x = innerScale ? groupX : groupX + (xScale.bandwidth() - width) / 2;
      const y = yScale(row.y);
      if (![x, y, baseline].every(isFiniteNumber)) return;
      const rect = svgEl('rect', {
        class: 'vd-chart-bar vd-chart-combo-bar',
        x,
        y: Math.min(y, baseline),
        width,
        height: Math.max(1, Math.abs(baseline - y)),
        rx: 2,
        fill,
        'aria-roledescription': 'bar',
        'aria-label': `${series.name} — ${String(row.x)}: ${fmt.number(row.y)}`,
      });
      addMark(
        instance,
        group,
        rect,
        options,
        {
          datum: row.raw,
          x: row.x,
          y: row.y,
          value: row.y,
          label: row.x,
          index: row.index,
          seriesIndex: series.seriesIndex,
          seriesName: series.name,
        },
        `${series.name} — ${String(row.x)}: ${fmt.number(row.y)}`,
        typeof options.onBarClick === 'function' ? options.onBarClick : null,
      );
      if (dataLabels) {
        const rectTop = Math.min(y, baseline);
        const rectH = Math.max(1, Math.abs(baseline - y));
        drawDataLabel(
          svg,
          x + width / 2,
          row.y < 0 ? rectTop + rectH + 12 : rectTop - 4,
          row.y,
          dataLabels,
          theme,
          'middle',
          fmt,
        );
      }
    });
  });

  // Lines: one path + points per line series.
  const lineSeries = seriesList.filter((s) => s.kind === 'line');
  lineSeries.forEach((series) => {
    const yInfo = yInfoForSeries(yScales, series.axis);
    const yScale = yInfo.scale;
    const stroke = seriesColor(series, theme);
    const points = series.rows
      .map((row) => ({
        raw: row.raw,
        index: row.index,
        xValue: row.x,
        yValue: row.y,
        x: xScale(String(row.x)) + xScale.bandwidth() / 2,
        // Map non-finite y to a null POINT (not yScale(null) === yScale(0)):
        // linePath splits the path at nulls when connectNulls is false and
        // bridges them otherwise, instead of plunging the line to zero.
        y: isFiniteNumber(row.y) ? yScale(row.y) : null,
      }))
      .filter((p) => isFiniteNumber(p.x));
    append(
      group,
      svgEl('path', {
        class: 'vd-chart-line-path vd-chart-combo-line',
        d: linePath(
          points,
          typeof options.curve === 'string' ? options.curve : 'linear',
          options.connectNulls !== false,
        ),
        fill: 'none',
        stroke,
        'stroke-width': options.strokeWidth || 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
      }),
    );
    points.forEach((point) => {
      if (!isFiniteNumber(point.y)) return;
      const circle = svgEl('circle', {
        class: 'vd-chart-point vd-chart-combo-point',
        cx: point.x,
        cy: point.y,
        r: options.pointRadius || 3.5,
        fill: options.pointFill || theme.backgroundColor,
        stroke,
        'stroke-width': 2,
        'aria-roledescription': 'data point',
        'aria-label': `${series.name} ${String(point.xValue)}: ${fmt.number(point.yValue)}`,
      });
      addMark(
        instance,
        group,
        circle,
        options,
        {
          datum: point.raw,
          x: point.xValue,
          y: point.yValue,
          value: point.yValue,
          index: point.index,
          seriesIndex: series.seriesIndex,
          seriesName: series.name,
        },
        `${series.name} — ${String(point.xValue)}: ${fmt.number(point.yValue)}`,
        typeof options.onPointClick === 'function' ? options.onPointClick : null,
      );
      if (dataLabels) {
        drawDataLabel(
          svg,
          point.x,
          point.y - (options.pointRadius || 3.5) - 4,
          point.yValue,
          dataLabels,
          theme,
          'middle',
          fmt,
        );
      }
    });
  });

  const tableRows = categories.map((cat) => {
    const cells = [cat];
    seriesList.forEach((s) => {
      const match = s.rows.find((r) => String(r.x) === cat);
      cells.push(match && isFiniteNumber(match.y) ? fmt.number(match.y) : '');
    });
    return cells;
  });
  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'combo chart data',
    headers: [options.xAxis?.label || 'Category', ...seriesList.map((s) => s.name)],
    rows: tableRows,
  });

  if (options.legend !== false) {
    renderCartesianLegend(svg, seriesLegendItems(instance, theme), options, theme, plot, instance);
  }
}

export const comboChartType = { render: renderCombo };
