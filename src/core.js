import { createHookEmitter, getChartType, registerBuiltinChartType } from './registry.js';
import { getRenderer, listRenderers, resolveRenderer } from './renderers.js';
import {
  DEFAULT_HEIGHT,
  DEFAULT_MARGIN,
  DEFAULT_WIDTH,
  POLAR_MARGIN,
  SVG_NS,
  append,
  createAccessor,
  dataTableContribution,
  getPlotBox,
  hasWindow,
  isElement,
  isFiniteNumber,
  measureTarget,
  nextId,
  normalizeMargin,
  readPathValue,
  resolveTarget,
  setText,
  svgEl,
  toArray,
  toNumber,
  toTime,
  isDateLike,
  unique,
} from './util.js';
import { COLORBLIND_COLORS, DEFAULT_COLORS, resolvePalette, resolveTheme } from './theme.js';
import {
  niceDomain,
  resolveContinuousScale,
  scaleBand,
  scaleLinear,
  scaleOrdinal,
  scalePoint,
  scaleTime,
  ticks,
} from './scales.js';
import { TAU, arcPath, areaPath, linePath, polarPoint, stackedAreaPath } from './curves.js';
import {
  createFormatter,
  formatCategory,
  formatNumber,
  formatTimeTick,
  formatTick,
  getNumberFormatter,
  setNumberFormatter,
} from './format.js';
import { setupInteractions } from './interaction.js';
import { animationConfig, applyMarkAnimations, captureMarkRects } from './animate.js';
import { chartToCSV, chartToPNG, chartToSVG } from './export.js';
import './types/index.js';
import { computeStack, stackKeyOf } from './stacking.js';
import {
  attachClick,
  attachTooltip,
  buildYScales,
  isCssColorString,
  renderLegend,
  viewBounds,
  yInfoForSeries,
  buildSeriesList,
  colorForRow,
  createSvgShell,
  dataLabelConfig,
  drawAnnotations,
  drawCartesianAxes,
  drawDataLabel,
  getColorScale,
  inferXScale,
  makeInteractive,
  mapX,
  renderCartesianLegend,
  renderDataTable,
  renderTopLegend,
  renderEmpty,
  seriesColor,
  seriesLegendItems,
  setupKeyboardNavigation,
} from './chrome.js';

export {
  CHART_LIFECYCLE_HOOKS,
  createHookEmitter,
  getChartType,
  listChartTypes,
  registerChartType,
  unregisterChartType,
} from './registry.js';
export {
  getRenderer,
  listRenderers,
  registerRenderer,
  resolveRenderer,
  svgRenderer,
  unregisterRenderer,
} from './renderers.js';

export { createAccessor, resolveTarget, hasWindow, isElement } from './util.js';
export { COLORBLIND_COLORS, DEFAULT_COLORS, resolvePalette, resolveTheme } from './theme.js';
export {
  niceDomain,
  resolveContinuousScale,
  scaleBand,
  scaleLinear,
  scaleLog,
  scaleOrdinal,
  scalePoint,
  scaleSqrt,
  scaleSymlog,
  scaleTime,
  ticks,
  timeIntervalTicks,
} from './scales.js';
export { arcPath, areaPath, linePath } from './curves.js';
export {
  createFormatter,
  formatTimeTick,
  getNumberFormatter,
  setNumberFormatter,
} from './format.js';

export const VD_CHARTS_VERSION = '1.2.1';

// ---------------------------------------------------------------------------
// Built-in renderers (bar / line / area / scatter / donut / pie)
// ---------------------------------------------------------------------------

/** Implicit single series' axis: `axis: 'right'` + `yAxisRight` binds right. */
function singleSeriesAxis(options) {
  return options.yAxisRight && options.axis === 'right' ? 'right' : 'left';
}

/** Stash scales for zoom/crosshair wiring (called by cartesian renderers). */
function stashInteractionScales(instance, xInfo, yScales, plot) {
  instance.interactionScales = { xInfo, yScales, plot };
  if (!instance.view) {
    const xd = xInfo.scale.domain().map((v) => (v instanceof Date ? v.getTime() : Number(v)));
    const yd = yScales.left.domain;
    const yr = yScales.right ? yScales.right.domain : null;
    instance.fullDomain = {
      x0: xd[0],
      x1: xd[1],
      y0: Math.min(yd[0], yr ? yr[0] : yd[0]),
      y1: Math.max(yd[1], yr ? yr[1] : yd[1]),
    };
  }
}

/** Right-axis config passed to drawCartesianAxes (null when unused). */
function rightAxisConfig(yScales) {
  return yScales.right ? { scale: yScales.right.scale, ticks: yScales.right.ticks } : null;
}

function renderBarChart(instance) {
  if (instance.options.series?.length) return renderMultiBarChart(instance);

  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = createFormatter(options);
  const data = toArray(options.data);
  const xAccessor = createAccessor(options.x, 'x');
  const yAccessor = createAccessor(options.y, 'y');
  const rows = data
    .map((datum, index) => ({
      raw: datum,
      index,
      x: xAccessor(datum),
      y: toNumber(yAccessor(datum)),
    }))
    .filter((row) => row.x != null && isFiniteNumber(row.y));

  if (!rows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const categories = unique(rows.map((row) => row.x)).map(String);
  const xScale = scaleBand({
    domain: categories,
    range: [plot.left, plot.right],
    padding: options.barPadding ?? 0.18,
  });
  const axis = singleSeriesAxis(options);
  const yScales = buildYScales(instance, plot, [{ axis, rows }], {
    includeZero: options.yIncludeZero !== false,
  });
  const yInfo = yInfoForSeries(yScales, axis);
  const yScale = yInfo.scale;
  const yDomain = yInfo.domain;
  const yTicks = yInfo.ticks;
  const color = getColorScale(rows, options.color, theme);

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
    rightAxis: rightAxisConfig(yScales),
  });

  drawAnnotations(svg, options, plot, xScale, yScale, theme, instance.clipId);
  const labels = dataLabelConfig(options);
  const markGroup = append(
    svg,
    svgEl('g', {
      class: 'vd-chart-marks vd-chart-bars',
      role: 'graphics-object',
      'aria-roledescription': 'data points',
    }),
  );
  // Clamp the bar baseline into the rendered domain so an explicit yMin > 0
  // (or yMax < 0) anchors bars to the axis floor instead of extrapolating past
  // it — mirrors the area/line renderers' yScale(Math.max(0, yDomain[0])) clamp.
  const baseline = yScale(Math.min(Math.max(0, yDomain[0]), yDomain[1]));
  rows.forEach((row) => {
    const x = xScale(row.x);
    const y = yScale(row.y);
    if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(baseline)) return;
    const rectY = Math.min(y, baseline);
    const rectHeight = Math.max(1, Math.abs(baseline - y));
    const fill = colorForRow(color, row, theme);
    const rect = svgEl('rect', {
      class: 'vd-chart-bar',
      x,
      y: rectY,
      width: xScale.bandwidth(),
      height: rectHeight,
      rx: 3,
      fill,
      role: 'graphics-symbol',
      'aria-roledescription': 'bar',
      'aria-label': `${formatCategory(row.x)}: ${fmt.number(row.y)}`,
    });
    makeInteractive(rect, typeof options.onBarClick === 'function', options.tooltip !== false);
    attachTooltip(
      instance,
      rect,
      options,
      {
        datum: row.raw,
        x: row.x,
        y: row.y,
        value: row.y,
        label: row.x,
        index: row.index,
      },
      `${formatCategory(row.x)}: ${fmt.number(row.y)}`,
    );
    attachClick(rect, options.onBarClick, row.raw, row.index);
    if (labels)
      drawDataLabel(
        svg,
        x + xScale.bandwidth() / 2,
        rectY - 4,
        row.y,
        labels,
        theme,
        'middle',
        fmt,
      );
    append(markGroup, rect);
  });

  setupKeyboardNavigation(svg, markGroup);
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'Category', options.yAxis?.label || 'Value'],
    rows: rows.map((r) => [formatCategory(r.x), fmt.number(r.y)]),
  });

  if (options.legend && color && color.scale) {
    renderCartesianLegend(
      svg,
      color.scale.domain().map((cat) => ({ label: cat, color: color.scale(cat) })),
      options,
      theme,
      plot,
      instance,
    );
  }
}

function renderMultiBarChart(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = createFormatter(options);
  const seriesList = buildSeriesList(options);
  const allRows = seriesList.flatMap((series) => series.rows);

  if (!allRows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const categories = unique(allRows.map((row) => String(row.x)));
  const xScale = scaleBand({
    domain: categories,
    range: [plot.left, plot.right],
    padding: options.barPadding ?? 0.18,
  });

  // Stacking (bar): `stack: true | 'percent' | <group key>` replaces grouping.
  const stack = options.stack ?? null;
  const byAxis = { left: [], right: [] };
  seriesList.forEach((series) => byAxis[series.axis === 'right' ? 'right' : 'left'].push(series));
  const stackByAxis = {};
  if (stack != null) {
    ['left', 'right'].forEach((axis) => {
      if (byAxis[axis].length) stackByAxis[axis] = computeStack(byAxis[axis], categories, stack);
    });
  }
  const bounds = viewBounds(instance);
  const yGroups = [];
  if (byAxis.left.length) {
    const st = stackByAxis.left;
    yGroups.push({
      axis: 'left',
      rows: byAxis.left.flatMap((s) => s.rows),
      domain: st
        ? niceDomain(st.domain, {
            includeZero: true,
            min: bounds.yMin,
            max: bounds.yMax,
            tickCount: options.yTickCount,
          })
        : undefined,
    });
  }
  if (byAxis.right.length) {
    const st = stackByAxis.right;
    yGroups.push({
      axis: 'right',
      rows: byAxis.right.flatMap((s) => s.rows),
      domain: st ? niceDomain(st.domain, { includeZero: true }) : undefined,
    });
  }
  const yScales = buildYScales(
    instance,
    plot,
    yGroups.length ? yGroups : [{ axis: 'left', rows: allRows }],
    {
      includeZero: options.yIncludeZero !== false,
    },
  );
  const innerScale = scaleBand({
    domain: seriesList.map((series) => series.name),
    range: [0, xScale.bandwidth()],
    padding: 0.08,
  });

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
    rightAxis: rightAxisConfig(yScales),
  });

  drawAnnotations(svg, options, plot, xScale, yScales.left.scale, theme, instance.clipId);
  const labels = dataLabelConfig(options);
  const markGroup = append(
    svg,
    svgEl('g', {
      class: 'vd-chart-marks vd-chart-bars',
      role: 'graphics-object',
      'aria-roledescription': stack ? 'stacked bars' : 'grouped bars',
    }),
  );
  // Clamp the bar baseline into the rendered domain (see renderBarChart) so a
  // grouped bar chart with an explicit yMin > 0 stays anchored to the axis floor.
  const baselineFor = (yInfo) =>
    yInfo.scale(Math.min(Math.max(0, yInfo.domain[0]), yInfo.domain[1]));

  if (stack != null) {
    // Stacked: series sharing a stack-group key pile bottom-up within the band;
    // distinct group keys sit side-by-side. Negative values stack downward.
    const allStacked = ['left', 'right'].flatMap((axis) => (stackByAxis[axis] ? byAxis[axis] : []));
    const groupKeys = stackByAxis.left?.groups?.length
      ? stackByAxis.left.groups
      : (stackByAxis.right?.groups ?? ['__all__']);
    const groupScale = scaleBand({
      domain: groupKeys,
      range: [0, xScale.bandwidth()],
      padding: 0.08,
    });
    const bw = groupScale.bandwidth();
    categories.forEach((cat) => {
      allStacked.forEach((series) => {
        const axis = series.axis === 'right' ? 'right' : 'left';
        const st = stackByAxis[axis];
        const seg = st?.segments.get(cat)?.get(series.seriesIndex);
        if (!seg) return;
        const yInfo = yInfoForSeries(yScales, axis);
        const yScale = yInfo.scale;
        const groupX =
          xScale(cat) + (groupScale(stackKeyOf(stack, series, series.seriesIndex)) ?? 0);
        const y0 = yScale(seg.base);
        const y1 = yScale(seg.base + seg.value);
        if (![groupX, y0, y1].every(isFiniteNumber)) return;
        const rectY = Math.min(y0, y1);
        const rectHeight = Math.max(1, Math.abs(y1 - y0));
        const fill = seriesColor(series, theme);
        const rect = svgEl('rect', {
          class: 'vd-chart-bar vd-chart-bar-stacked',
          x: groupX,
          y: rectY,
          width: bw,
          height: rectHeight,
          rx: 3,
          fill,
          role: 'graphics-symbol',
          'aria-roledescription': 'bar',
          'aria-label': `${series.name} — ${formatCategory(cat)}: ${fmt.number(seg.value)}`,
        });
        makeInteractive(rect, typeof options.onBarClick === 'function', options.tooltip !== false);
        attachTooltip(
          instance,
          rect,
          options,
          {
            datum: series.rows.find((r) => String(r.x) === cat)?.raw,
            x: cat,
            y: seg.value,
            value: seg.value,
            label: cat,
            index: series.rows.find((r) => String(r.x) === cat)?.index,
            seriesIndex: series.seriesIndex,
            seriesName: series.name,
          },
          `${series.name} — ${formatCategory(cat)}: ${fmt.number(seg.value)}`,
        );
        attachClick(
          rect,
          options.onBarClick,
          series.rows.find((r) => String(r.x) === cat)?.raw,
          series.rows.find((r) => String(r.x) === cat)?.index,
        );
        if (labels)
          drawDataLabel(svg, groupX + bw / 2, rectY - 4, seg.value, labels, theme, 'middle', fmt);
        append(markGroup, rect);
      });
    });
  } else {
    seriesList.forEach((series) => {
      const fill = seriesColor(series, theme);
      const yInfo = yInfoForSeries(yScales, series.axis);
      const yScale = yInfo.scale;
      const baseline = baselineFor(yInfo);
      series.rows.forEach((row) => {
        const groupX = xScale(String(row.x));
        const offset = innerScale(series.name);
        const y = yScale(row.y);
        if (![groupX, offset, y, baseline].every(isFiniteNumber)) return;
        const rectY = Math.min(y, baseline);
        const rectHeight = Math.max(1, Math.abs(baseline - y));
        const rect = svgEl('rect', {
          class: 'vd-chart-bar',
          x: groupX + offset,
          y: rectY,
          width: innerScale.bandwidth(),
          height: rectHeight,
          rx: 3,
          fill,
          role: 'graphics-symbol',
          'aria-roledescription': 'bar',
          'aria-label': `${series.name} — ${formatCategory(row.x)}: ${fmt.number(row.y)}`,
        });
        makeInteractive(rect, typeof options.onBarClick === 'function', options.tooltip !== false);
        attachTooltip(
          instance,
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
          `${series.name} — ${formatCategory(row.x)}: ${fmt.number(row.y)}`,
        );
        attachClick(rect, options.onBarClick, row.raw, row.index);
        if (labels)
          drawDataLabel(
            svg,
            groupX + offset + innerScale.bandwidth() / 2,
            rectY - 4,
            row.y,
            labels,
            theme,
            'middle',
            fmt,
          );
        append(markGroup, rect);
      });
    });
  }

  setupKeyboardNavigation(svg, markGroup);
  const tableRows = categories.map((cat) => {
    const rowCells = [cat];
    seriesList.forEach((s) => {
      const match = s.rows.find((r) => String(r.x) === cat);
      rowCells.push(match && isFiniteNumber(match.y) ? fmt.number(match.y) : '');
    });
    return rowCells;
  });
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'Category', ...seriesList.map((s) => s.name)],
    rows: tableRows,
  });

  if (options.legend !== false) {
    renderCartesianLegend(svg, seriesLegendItems(instance, theme), options, theme, plot, instance);
  }
}

function renderLineLikeChart(instance, mode) {
  if (instance.options.series?.length) return renderMultiLineChart(instance, mode);

  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = createFormatter(options);
  const keepGaps = options.connectNulls === false;
  const curve = typeof options.curve === 'string' ? options.curve : 'linear';
  const data = toArray(options.data);
  const xAccessor = createAccessor(options.x, 'x');
  const yAccessor = createAccessor(options.y, 'y');
  const rows = data
    .map((datum, index) => ({
      raw: datum,
      index,
      x: xAccessor(datum),
      y: toNumber(yAccessor(datum)),
    }))
    .filter((row) => row.x != null && (keepGaps || isFiniteNumber(row.y)));

  if (!rows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const xInfo = inferXScale(rows, plot, options, viewBounds(instance));
  const axis = singleSeriesAxis(options);
  const yScales = buildYScales(instance, plot, [{ axis, rows }], {
    includeZero: mode === 'area' || options.yIncludeZero === true,
  });
  const yInfo = yInfoForSeries(yScales, axis);
  const yScale = yInfo.scale;
  const yDomain = yInfo.domain;
  const yTicks = yInfo.ticks;
  const fallbackStroke =
    typeof options.color === 'string' && isCssColorString(options.color, rows)
      ? options.color.trim()
      : null;
  const color = options.stroke || fallbackStroke || theme.colors[0];
  const pointColorScale = getColorScale(rows, options.color, theme);
  const points = rows
    .map((row) => ({
      raw: row.raw,
      index: row.index,
      xValue: row.x,
      yValue: row.y,
      x: mapX(xInfo, row.x),
      y: isFiniteNumber(row.y) ? yScale(row.y) : null,
    }))
    .filter((point) => isFiniteNumber(point.x) && (keepGaps || isFiniteNumber(point.y)));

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
    rightAxis: rightAxisConfig(yScales),
  });

  drawAnnotations(svg, options, plot, xInfo.scale, yScale, theme, instance.clipId);
  const labels = dataLabelConfig(options);
  const markGroup = append(
    svg,
    svgEl('g', {
      class: `vd-chart-marks vd-chart-${mode}`,
      role: 'graphics-object',
      'aria-roledescription': `${mode} series`,
      'clip-path': instance.clipId ? `url(#${instance.clipId})` : null,
    }),
  );

  if (mode === 'area' && options.fill !== false) {
    const baseline = yScale(Math.min(Math.max(0, yDomain[0]), yDomain[1]));
    append(
      markGroup,
      svgEl('path', {
        class: 'vd-chart-area-path',
        d: areaPath(points, baseline, curve, options.connectNulls !== false),
        fill: typeof options.fill === 'string' ? options.fill : color,
        opacity: options.fillOpacity ?? 0.18,
        stroke: 'none',
      }),
    );
  }

  append(
    markGroup,
    svgEl('path', {
      class: 'vd-chart-line-path',
      d: linePath(points, curve, options.connectNulls !== false),
      fill: 'none',
      stroke: color,
      'stroke-width': options.strokeWidth || 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      ...(options.points === false
        ? {
            role: 'graphics-symbol',
            'aria-roledescription': `${mode} series`,
            'aria-label': options.title || options.ariaLabel || `${mode} series`,
          }
        : {}),
    }),
  );

  if (options.points !== false) {
    points.forEach((point) => {
      if (!isFiniteNumber(point.y)) return;
      const pointStroke = pointColorScale ? colorForRow(pointColorScale, point, theme) : color;
      const circle = svgEl('circle', {
        class: 'vd-chart-point',
        cx: point.x,
        cy: point.y,
        r: options.pointRadius || 3.5,
        fill: options.pointFill || theme.backgroundColor,
        stroke: pointStroke,
        'stroke-width': 2,
        role: 'graphics-symbol',
        'aria-roledescription': 'data point',
        'aria-label': `${formatCategory(point.xValue)}: ${fmt.number(point.yValue)}`,
      });
      makeInteractive(
        circle,
        typeof options.onPointClick === 'function',
        options.tooltip !== false,
      );
      attachTooltip(
        instance,
        circle,
        options,
        {
          datum: point.raw,
          x: point.xValue,
          y: point.yValue,
          value: point.yValue,
          index: point.index,
        },
        `${formatCategory(point.xValue)}: ${fmt.number(point.yValue)}`,
      );
      attachClick(circle, options.onPointClick, point.raw, point.index);
      append(markGroup, circle);
    });
  }

  if (labels) {
    points.forEach((point) => {
      if (isFiniteNumber(point.y)) {
        drawDataLabel(svg, point.x, point.y - 8, point.yValue, labels, theme, 'middle', fmt);
      }
    });
  }

  setupKeyboardNavigation(svg, markGroup);
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'X', options.yAxis?.label || 'Y'],
    rows: points
      .filter((p) => isFiniteNumber(p.y))
      .map((p) => [formatCategory(p.xValue), fmt.number(p.yValue)]),
  });

  stashInteractionScales(instance, xInfo, yScales, plot);
  if (options.crosshair) {
    instance.crosshairData = {
      plot,
      xInfo,
      series: [
        {
          name: options.name || 'Series 1',
          color,
          points: points.filter((p) => isFiniteNumber(p.y)),
        },
      ],
    };
  }
}

function renderMultiLineChart(instance, mode) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = createFormatter(options);
  const keepGaps = options.connectNulls === false;
  const curve = typeof options.curve === 'string' ? options.curve : 'linear';
  const stack = mode === 'area' && options.stack != null ? options.stack : null;
  const seriesList = buildSeriesList(options);
  const allRows = seriesList.flatMap((series) => series.rows);

  if (!allRows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const xInfo = inferXScale(allRows, plot, options, viewBounds(instance));

  // Stacked areas share cumulative baselines across series (per x).
  let stackInfo = null;
  const unionX = [];
  if (stack) {
    const seen = new Map();
    allRows.forEach((row) => {
      const key = String(xInfo.mapValue(row.x));
      if (!seen.has(key)) {
        seen.set(key, row.x);
        unionX.push(row.x);
      }
    });
    // numeric/time order for the union
    unionX.sort((a, b) => {
      const na = xInfo.mapValue(a);
      const nb = xInfo.mapValue(b);
      return Number(na) - Number(nb);
    });
    stackInfo = computeStack(
      seriesList,
      unionX.map((x) => String(x)),
      stack,
    );
  }

  const byAxis = { left: [], right: [] };
  seriesList.forEach((series) => byAxis[series.axis === 'right' ? 'right' : 'left'].push(series));
  const bounds = viewBounds(instance);
  const yGroups = [];
  if (byAxis.left.length) {
    yGroups.push({
      axis: 'left',
      rows: byAxis.left.flatMap((s) => s.rows),
      domain: stack
        ? niceDomain(stackInfo.domain, {
            includeZero: true,
            min: bounds.yMin,
            max: bounds.yMax,
            tickCount: options.yTickCount,
          })
        : undefined,
    });
  }
  if (byAxis.right.length) {
    yGroups.push({ axis: 'right', rows: byAxis.right.flatMap((s) => s.rows) });
  }
  const yScales = buildYScales(
    instance,
    plot,
    yGroups.length ? yGroups : [{ axis: 'left', rows: allRows }],
    { includeZero: mode === 'area' || options.yIncludeZero === true },
  );

  drawCartesianAxes(svg, {
    plot,
    xScale: xInfo.scale,
    yScale: yScales.left.scale,
    xTicks: xInfo.ticks,
    yTicks: yScales.left.ticks,
    theme,
    options,
    categoricalX: xInfo.type === 'point' || xInfo.type === 'band',
    size,
    fmt,
    rtl: shell.rtl,
    xTickInterval: xInfo.tickInterval,
    rightAxis: rightAxisConfig(yScales),
  });

  drawAnnotations(svg, options, plot, xInfo.scale, yScales.left.scale, theme, instance.clipId);
  const labels = dataLabelConfig(options);
  const markGroup = append(
    svg,
    svgEl('g', {
      class: `vd-chart-marks vd-chart-${mode}`,
      role: 'graphics-object',
      'aria-roledescription': `multi-series ${mode}`,
      'clip-path': instance.clipId ? `url(#${instance.clipId})` : null,
    }),
  );
  const baselineFor = (yInfo) =>
    yInfo.scale(Math.min(Math.max(0, yInfo.domain[0]), yInfo.domain[1]));
  const baseline = baselineFor(yScales.left);

  const crosshairSeries = [];
  seriesList.forEach((series) => {
    const stroke = seriesColor(series, theme);
    const yInfo = yInfoForSeries(yScales, series.axis);
    const yScale = yInfo.scale;
    const points = series.rows
      .map((row) => ({
        raw: row.raw,
        index: row.index,
        xValue: row.x,
        yValue: row.y,
        x: mapX(xInfo, row.x),
        y: isFiniteNumber(row.y) ? yScale(row.y) : null,
      }))
      .filter((point) => isFiniteNumber(point.x) && (keepGaps || isFiniteNumber(point.y)));

    if (stack) {
      // Stacked area: cumulative baseline per x across series.
      const lowerPoints = [];
      const upperPoints = [];
      unionX.forEach((xVal) => {
        const key = String(xInfo.mapValue(xVal));
        const seg = stackInfo.segments.get(String(xVal))?.get(series.seriesIndex);
        const v = seg ? seg.value : 0;
        const base = seg ? seg.base : 0;
        const px = mapX(xInfo, xVal);
        lowerPoints.push({ x: px, y: yScale(base) });
        upperPoints.push({ x: px, y: yScale(base + v) });
      });
      if (mode === 'area' && options.fill !== false) {
        append(
          markGroup,
          svgEl('path', {
            class: 'vd-chart-area-path vd-chart-area-stacked',
            d: stackedAreaPath(upperPoints, lowerPoints, curve),
            fill: typeof options.fill === 'string' ? options.fill : series.color || stroke,
            opacity: options.fillOpacity ?? 0.18,
            stroke: 'none',
          }),
        );
      }
      append(
        markGroup,
        svgEl('path', {
          class: 'vd-chart-line-path',
          d: linePath(upperPoints, curve, false),
          fill: 'none',
          stroke,
          'stroke-width': options.strokeWidth || 2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      if (options.points !== false) {
        upperPoints.forEach((point, i) => {
          if (!isFiniteNumber(point.y)) return;
          const circle = svgEl('circle', {
            class: 'vd-chart-point',
            cx: point.x,
            cy: point.y,
            r: options.pointRadius || 3.5,
            fill: options.pointFill || theme.backgroundColor,
            stroke,
            'stroke-width': 2,
            role: 'graphics-symbol',
            'aria-roledescription': 'data point',
            'aria-label': `${series.name} ${formatCategory(unionX[i])}: ${fmt.number(stackInfo.segments.get(String(unionX[i]))?.get(series.seriesIndex)?.value ?? 0)}`,
          });
          makeInteractive(
            circle,
            typeof options.onPointClick === 'function',
            options.tooltip !== false,
          );
          append(markGroup, circle);
        });
      }
      crosshairSeries.push({ name: series.name, color: stroke, points: upperPoints });
      return;
    }

    if (mode === 'area' && options.fill !== false) {
      const base = baselineFor(yInfo);
      append(
        markGroup,
        svgEl('path', {
          class: 'vd-chart-area-path',
          d: areaPath(points, base, curve, options.connectNulls !== false),
          fill: typeof options.fill === 'string' ? options.fill : series.color || stroke,
          opacity: options.fillOpacity ?? 0.18,
          stroke: 'none',
        }),
      );
    }

    append(
      markGroup,
      svgEl('path', {
        class: 'vd-chart-line-path',
        d: linePath(points, curve, options.connectNulls !== false),
        fill: 'none',
        stroke,
        'stroke-width': options.strokeWidth || 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );

    if (options.points !== false) {
      points.forEach((point) => {
        if (!isFiniteNumber(point.y)) return;
        const circle = svgEl('circle', {
          class: 'vd-chart-point',
          cx: point.x,
          cy: point.y,
          r: options.pointRadius || 3.5,
          fill: options.pointFill || theme.backgroundColor,
          stroke,
          'stroke-width': 2,
          role: 'graphics-symbol',
          'aria-roledescription': 'data point',
          'aria-label': `${series.name} ${formatCategory(point.xValue)}: ${fmt.number(point.yValue)}`,
        });
        makeInteractive(
          circle,
          typeof options.onPointClick === 'function',
          options.tooltip !== false,
        );
        attachTooltip(
          instance,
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
          `${series.name} — ${formatCategory(point.xValue)}: ${fmt.number(point.yValue)}`,
        );
        attachClick(circle, options.onPointClick, point.raw, point.index);
        append(markGroup, circle);
      });
    }

    if (labels) {
      points.forEach((point) => {
        if (isFiniteNumber(point.y)) {
          drawDataLabel(svg, point.x, point.y - 8, point.yValue, labels, theme, 'middle', fmt);
        }
      });
    }

    crosshairSeries.push({
      name: series.name,
      color: stroke,
      points: points.filter((p) => isFiniteNumber(p.y)),
    });
  });

  setupKeyboardNavigation(svg, markGroup);
  // Match table cells by the same normalized x used for the scale, so
  // per-series Date/object x values compare by value rather than reference.
  const xKey = (value) => String(xInfo.mapValue(value));
  const uniqueX = new Map();
  for (const row of allRows) {
    const key = xKey(row.x);
    if (!uniqueX.has(key)) uniqueX.set(key, row.x);
  }
  const seriesValues = seriesList.map((s) => {
    const byX = new Map();
    for (const row of s.rows) byX.set(xKey(row.x), row.y);
    return byX;
  });
  const tableRows = [...uniqueX.entries()].map(([key, xVal]) => {
    const rowCells = [formatCategory(xVal)];
    seriesValues.forEach((byX) => {
      const y = byX.get(key);
      rowCells.push(isFiniteNumber(y) ? fmt.number(y) : '');
    });
    return rowCells;
  });
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'X', ...seriesList.map((s) => s.name)],
    rows: tableRows,
  });

  if (options.legend !== false) {
    renderCartesianLegend(svg, seriesLegendItems(instance, theme), options, theme, plot, instance);
  }

  stashInteractionScales(instance, xInfo, yScales, plot);
  if (options.crosshair) {
    instance.crosshairData = { plot, xInfo, series: crosshairSeries };
  }
}

function renderScatterChart(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = createFormatter(options);
  const data = toArray(options.data);
  const xAccessor = createAccessor(options.x, 'x');
  const yAccessor = createAccessor(options.y, 'y');
  const rows = data
    .map((datum, index) => ({
      raw: datum,
      index,
      x: xAccessor(datum),
      y: toNumber(yAccessor(datum)),
    }))
    .filter((row) => row.x != null && isFiniteNumber(row.y));

  if (!rows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const xInfo = inferXScale(rows, plot, options, viewBounds(instance));
  const axis = singleSeriesAxis(options);
  const yScales = buildYScales(instance, plot, [{ axis, rows }], {
    includeZero: options.yIncludeZero === true,
  });
  const yInfo = yInfoForSeries(yScales, axis);
  const yScale = yInfo.scale;
  const yTicks = yInfo.ticks;
  const color = getColorScale(rows, options.color, theme);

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
    rightAxis: rightAxisConfig(yScales),
  });

  drawAnnotations(svg, options, plot, xInfo.scale, yScale, theme, instance.clipId);
  const labels = dataLabelConfig(options);
  const markGroup = append(
    svg,
    svgEl('g', {
      class: 'vd-chart-marks vd-chart-scatter',
      role: 'graphics-object',
      'aria-roledescription': 'data points',
    }),
  );
  const points = [];
  rows.forEach((row) => {
    const cx = mapX(xInfo, row.x);
    const cy = yScale(row.y);
    if (!isFiniteNumber(cx) || !isFiniteNumber(cy)) return;
    const fill = options.pointFill || colorForRow(color, row, theme);
    const circle = svgEl('circle', {
      class: 'vd-chart-scatter-point',
      cx,
      cy,
      r: options.pointRadius || 4,
      fill,
      opacity: options.pointOpacity ?? 0.88,
      role: 'graphics-symbol',
      'aria-roledescription': 'data point',
      'aria-label': `${formatCategory(row.x)}: ${fmt.number(row.y)}`,
    });
    makeInteractive(circle, typeof options.onPointClick === 'function', options.tooltip !== false);
    attachTooltip(
      instance,
      circle,
      options,
      {
        datum: row.raw,
        x: row.x,
        y: row.y,
        value: row.y,
        index: row.index,
      },
      `${formatCategory(row.x)}: ${fmt.number(row.y)}`,
    );
    attachClick(circle, options.onPointClick, row.raw, row.index);
    if (labels) drawDataLabel(svg, cx, cy - 8, row.y, labels, theme, 'middle', fmt);
    append(markGroup, circle);
    points.push({ raw: row.raw, index: row.index, xValue: row.x, yValue: row.y, x: cx, y: cy });
  });

  setupKeyboardNavigation(svg, markGroup);
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'X', options.yAxis?.label || 'Y'],
    rows: rows.map((r) => [formatCategory(r.x), fmt.number(r.y)]),
  });

  if (options.legend && color && color.scale) {
    renderCartesianLegend(
      svg,
      color.scale.domain().map((cat) => ({ label: cat, color: color.scale(cat) })),
      options,
      theme,
      plot,
      instance,
    );
  }

  stashInteractionScales(instance, xInfo, yScales, plot);
  if (options.crosshair) {
    instance.crosshairData = {
      plot,
      xInfo,
      series: [{ name: options.name || 'Series 1', color: theme.colors[0], points }],
    };
  }
}

function renderDonutChart(instance) {
  instance.options.polar = true;
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = createFormatter(options);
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
    .filter((row) => row.label != null && isFiniteNumber(row.value) && row.value > 0);
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  if (!rows.length || total <= 0) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const legendPos =
    typeof options.legend === 'object' && options.legend !== null ? options.legend.position : null;
  const showLegend = options.legend !== false;
  const useTopLegend = showLegend && (legendPos === 'top' || size.width < 520);
  const legendSpace = !showLegend || useTopLegend ? 0 : 128;
  const cx = (plot.left + plot.right - legendSpace) / 2;
  const cy = (plot.top + plot.bottom) / 2 + 5;
  const outerRadius = Math.max(
    28,
    Math.min(plot.right - plot.left - legendSpace, plot.bottom - plot.top) / 2,
  );
  const rawRatio = options.innerRadiusRatio;
  const defaultRatio = instance.kind === 'pie' ? 0 : 0.62;
  const parsedRatio = rawRatio == null ? defaultRatio : Number(rawRatio);
  const ratio = Math.max(0, Math.min(0.9, Number.isNaN(parsedRatio) ? defaultRatio : parsedRatio));
  const innerRadius = outerRadius * ratio;
  const defaultColorScale = scaleOrdinal({
    domain: rows.map((row) => row.label),
    range: theme.colors,
  });
  const customColor = options.color ? getColorScale(rows, options.color, theme) : null;
  const resolveSliceColor = (row) =>
    customColor ? colorForRow(customColor, row, theme) : defaultColorScale(row.label);
  const labels = dataLabelConfig(options);
  const markGroup = append(
    svg,
    svgEl('g', {
      class: 'vd-chart-marks vd-chart-slices',
      role: 'graphics-object',
      'aria-roledescription': 'pie slices',
    }),
  );
  let cursor = -Math.PI / 2;

  rows.forEach((row) => {
    const angle = (row.value / total) * TAU;
    const start = cursor;
    const end = cursor + angle;
    cursor = end;
    const path = svgEl('path', {
      class: 'vd-chart-slice',
      d: arcPath(cx, cy, outerRadius, innerRadius, start, end),
      fill: resolveSliceColor(row),
      stroke: theme.backgroundColor,
      'stroke-width': 2,
      role: 'graphics-symbol',
      'aria-roledescription': 'slice',
      'aria-label': `${formatCategory(row.label)}: ${fmt.number(row.value)}`,
    });
    makeInteractive(path, typeof options.onSliceClick === 'function', options.tooltip !== false);
    attachTooltip(
      instance,
      path,
      options,
      {
        datum: row.raw,
        label: row.label,
        value: row.value,
        y: row.value,
        index: row.index,
      },
      `${formatCategory(row.label)}: ${fmt.number(row.value)}`,
    );
    attachClick(path, options.onSliceClick, row.raw, row.index);
    if (labels) {
      const mid = (start + end) / 2;
      const point = polarPoint(cx, cy, (innerRadius + outerRadius) / 2, mid);
      drawDataLabel(svg, point.x, point.y, row.value, labels, theme);
    }
    append(markGroup, path);
  });

  setupKeyboardNavigation(svg, markGroup);
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: ['Category', 'Value', 'Percentage'],
    rows: rows.map((r) => [
      formatCategory(r.label),
      fmt.number(r.value),
      total > 0 ? `${Math.round((r.value / total) * 100)}%` : '0%',
    ]),
  });

  if (innerRadius > 16 && options.centerLabel !== false) {
    append(
      svg,
      setText(
        svgEl('text', {
          x: cx,
          y: cy - 2,
          fill: theme.textColor,
          'font-size': 18,
          'font-weight': 700,
          'text-anchor': 'middle',
        }),
        typeof options.centerLabel === 'string' && options.centerLabel
          ? options.centerLabel
          : fmt.number(total),
      ),
    );
    append(
      svg,
      setText(
        svgEl('text', {
          x: cx,
          y: cy + 16,
          fill: theme.mutedTextColor,
          'font-size': 11,
          'text-anchor': 'middle',
        }),
        options.centerSubLabel || 'total',
      ),
    );
  }

  if (useTopLegend) {
    renderTopLegend(
      svg,
      rows.map((row) => ({ label: row.label, color: resolveSliceColor(row) })),
      theme,
      plot,
      options,
      instance,
    );
  } else if (legendSpace) {
    renderLegend(
      svg,
      rows,
      (_label, row) => resolveSliceColor(row),
      theme,
      plot.right - legendSpace + 8,
      plot.top + 28,
      { options, instance },
    );
  }
}

class ChartInstance {
  constructor(kind, options, drawChart, defaults = {}) {
    this.kind = kind;
    this.defaults = defaults;
    this.options = { ...options };
    this.target = resolveTarget(options.target);
    // Chart-type draw function (the SVG implementation, delegated to by the
    // active renderer) — formerly the `renderer` constructor argument.
    this.drawChart = drawChart;
    // Active renderer name (`'svg'` default) + the registered renderer object
    // implementing the renderer interface (see src/renderers.js). Unknown
    // names warn and fall back to svg, so `renderer` always names the active one.
    this.activeRenderer = resolveRenderer(
      typeof options.renderer === 'string' && options.renderer ? options.renderer : 'svg',
    );
    this.renderer = this.activeRenderer.name;
    this.hooks = createHookEmitter();
    this.marksLayer = null;
    this.lastMarks = [];
    this.resizeObserver = null;
    this.themeObserver = null;
    this.themeFrame = null;
    this.destroyed = false;
    this.theme = null;
    this.size = null;
    this.plot = null;
    this.clipId = null;
    this.addedRelativePosition = false;
    this.touchTooltipMark = null;
    this.onOutsidePointerDown = null;
    this.tooltipEl = null;
    // v2 capabilities state
    this.view = null; // zoom view domain { xMin?, xMax?, yMin?, yMax? } | null
    this.legendPage = 0; // legend overflow paging cursor
    this.lastLegendItems = null;
    this.lastTable = null; // stashed for toCSV()
    this.interactionScales = null; // { xInfo, yScales, plot } for zoom/crosshair
    this.crosshairData = null; // { plot, xInfo, series: [{ name, color, points }] }
    this.fullDomain = null; // unzoomed domain captured while view == null
    this.render();
    this.setupResizeObserver();
    this.setupThemeObserver();
  }

  /** Register a lifecycle hook listener (`beforeRender` | `afterRender` | `beforeUpdate` | `destroy`). Returns an unsubscribe function. */
  on(event, fn) {
    return this.hooks.on(event, fn);
  }

  /** Remove a lifecycle hook listener. Returns `true` when a listener was removed. */
  off(event, fn) {
    return this.hooks.off(event, fn);
  }

  /** Emit a lifecycle hook to its listeners (throwing listeners are isolated via `console.warn`). */
  emit(event) {
    this.hooks.emit(event, this);
    return this;
  }

  /**
   * Switch the active renderer by name (registered via `registerRenderer`).
   * Unknown names warn and keep the current renderer. Re-renders so the new
   * renderer takes over the marks layer.
   */
  setRenderer(name) {
    if (this.destroyed) return this;
    const next = typeof name === 'string' ? getRenderer(name) : undefined;
    if (!next) {
      console.warn(
        `[vd3-charts] unknown renderer ${JSON.stringify(name)}; keeping ${JSON.stringify(this.renderer)}. Registered: ${listRenderers().join(', ')}`,
      );
      return this;
    }
    if (next.name === this.renderer) return this;
    this.renderer = next.name;
    this.activeRenderer = next;
    this.options.renderer = next.name;
    return this.render();
  }

  /** Delegate pointer hit testing to the active renderer. */
  hitTest(x, y) {
    if (this.destroyed || typeof this.activeRenderer.hitTest !== 'function') return null;
    return this.activeRenderer.hitTest(this, x, y);
  }

  /** Sync `this.renderer` / `this.activeRenderer` from `options.renderer` without rendering. */
  applyRendererOption() {
    const name =
      typeof this.options.renderer === 'string' && this.options.renderer
        ? this.options.renderer
        : 'svg';
    if (name === this.renderer) return;
    const next = getRenderer(name);
    if (!next) {
      console.warn(
        `[vd3-charts] unknown renderer ${JSON.stringify(name)}; keeping ${JSON.stringify(this.renderer)}. Registered: ${listRenderers().join(', ')}`,
      );
      return;
    }
    this.renderer = next.name;
    this.activeRenderer = next;
  }

  render() {
    if (this.destroyed) return this;
    Object.entries(this.defaults).forEach(([key, value]) => {
      if (this.options[key] === undefined) this.options[key] = value;
    });
    this.interactionScales = null;
    this.crosshairData = null;
    const animConfig = animationConfig(this);
    const beforeRects = animConfig ? captureMarkRects(this) : null;
    const marks = Array.from(this.target.querySelectorAll('[data-vd-mark-key][tabindex]'));
    const focused = document.activeElement;
    const focusIndex = marks.indexOf(focused);
    const focusKey = focusIndex >= 0 ? focused.getAttribute('data-vd-mark-key') : null;
    const tableHeight = dataTableContribution(this.target);
    this.emit('beforeRender');
    const renderer = this.activeRenderer;
    if (typeof renderer.mount === 'function') {
      this.marksLayer = renderer.mount(this, this.marksLayer) ?? this.marksLayer;
    }
    renderer.render(this, this.lastMarks);
    // The first visible table does not exist when the shell is measured. If
    // its layout contribution changed, render once more so the SVG uses the
    // chart area rather than the full target height. This also covers runtime
    // dataTable mode/row-height changes without an unbounded render loop.
    if (!Number(this.options.height) && dataTableContribution(this.target) !== tableHeight) {
      renderer.render(this, this.lastMarks);
    }
    this.lastMarks = Array.from(this.target.querySelectorAll('[data-vd-mark-key]'));
    if (!this.marksLayer) this.marksLayer = this.target.querySelector('g.vd-chart-marks');
    if (focusIndex >= 0) {
      const next = Array.from(this.target.querySelectorAll('[data-vd-mark-key][tabindex]'));
      const mark =
        next.find((el) => el.getAttribute('data-vd-mark-key') === focusKey) ??
        next[Math.min(focusIndex, next.length - 1)];
      const destination = mark ?? this.target.querySelector('svg');
      if (destination) {
        if (!mark) destination.setAttribute('tabindex', '-1');
        destination.focus({ preventScroll: true });
      }
    }
    this.emit('afterRender');
    setupInteractions(this);
    if (beforeRects) applyMarkAnimations(this, beforeRects);
    return this;
  }

  update(nextOptions = {}) {
    if (this.destroyed) return this;
    this.emit('beforeUpdate');
    this.options = { ...this.options, ...nextOptions };
    this.applyRendererOption();
    this.setupResizeObserver();
    // Re-arm theme observation: the target may have been detached (which tears
    // the observer down) or replaced since the previous render.
    this.setupThemeObserver();
    return this.render();
  }

  resize() {
    return this.render();
  }

  /**
   * Clear the zoom view (set by `zoom.brush` / wheel / keyboard zoom) and
   * re-render with the full domain. No-op when nothing is zoomed.
   */
  resetZoom() {
    if (this.destroyed) return this;
    this.view = null;
    return this.render();
  }

  /** Standalone SVG string of the chart with the resolved theme inlined. */
  toSVG() {
    return chartToSVG(this);
  }

  /** The visible data table serialized as CSV (locale-formatted cells). */
  toCSV() {
    return chartToCSV(this);
  }

  /**
   * Rasterize the chart to a PNG data URL (`{ scale = 2, background }`).
   * Resolves asynchronously; requires a browser environment.
   */
  toPNG(options = {}) {
    return chartToPNG(this, options);
  }

  setupResizeObserver() {
    if (this.options.responsive === false) {
      this.resizeObserver?.disconnect();
      this.resizeObserver = null;
      return;
    }
    if (this.resizeObserver) return;
    if (this.options.responsive === false || !hasWindow() || typeof ResizeObserver === 'undefined')
      return;
    const chartHeight = () =>
      Math.max(0, this.target.clientHeight - dataTableContribution(this.target));
    let lastWidth = this.target.clientWidth;
    let lastHeight = chartHeight();
    this.resizeObserver = new ResizeObserver(() => {
      const width = this.target.clientWidth;
      const height = chartHeight();
      if (width === lastWidth && height === lastHeight) return;
      lastWidth = width;
      lastHeight = height;
      this.resize();
    });
    this.resizeObserver.observe(this.target);
  }

  setupThemeObserver() {
    if (this.themeObserver || !hasWindow() || typeof MutationObserver === 'undefined') return;
    const attributeFilter = [
      'data-theme',
      'data-primary',
      'data-palette',
      'data-neutral',
      'class',
      'style',
    ];
    this.themeObserver = new MutationObserver(() => {
      if (this.destroyed) return;
      // A detached target can no longer resolve tokens against the document, so
      // stop observing rather than waking up on every root mutation.
      if (!this.target.isConnected) {
        this.teardownThemeObserver();
        return;
      }
      // Coalesce bursts (a class swap plus a style tweak in one frame) into a
      // single theme resolution and re-render.
      if (this.themeFrame != null) return;
      const schedule =
        typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame
          : (callback) => setTimeout(callback, 16);
      this.themeFrame = schedule(() => {
        this.themeFrame = null;
        if (this.destroyed || !this.target.isConnected) return;
        const nextTheme = resolveTheme(this.target, this.options.theme);
        if (JSON.stringify(nextTheme) === JSON.stringify(this.theme)) return;
        this.render();
      });
    });
    if (document.documentElement) {
      this.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter,
      });
    }
    this.themeObserver.observe(this.target, {
      attributes: true,
      attributeFilter,
    });
  }

  teardownThemeObserver() {
    if (this.themeObserver) {
      this.themeObserver.disconnect();
      this.themeObserver = null;
    }
    if (this.themeFrame != null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.themeFrame);
    }
    this.themeFrame = null;
  }

  ensureTooltip() {
    if (this.tooltipEl && this.tooltipEl.isConnected) return this.tooltipEl;
    const tooltip = document.createElement('div');
    tooltip.className = 'vd-chart-tooltip';
    tooltip.setAttribute('role', 'status');
    tooltip.setAttribute('aria-live', 'polite');
    this.target.appendChild(tooltip);
    this.tooltipEl = tooltip;
    return tooltip;
  }

  detachOutsideTouchListener() {
    if (this.onOutsidePointerDown && typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', this.onOutsidePointerDown);
      this.onOutsidePointerDown = null;
    }
    this.touchTooltipMark = null;
  }

  toggleTouchTooltip(mark, content, event) {
    if (this.touchTooltipMark === mark && this.tooltipEl?.classList.contains('is-visible')) {
      this.hideTooltip();
      return;
    }
    this.showTooltip(content, event);
    this.touchTooltipMark = mark;
    if (!this.onOutsidePointerDown && typeof document !== 'undefined') {
      this.onOutsidePointerDown = (e) => {
        if (!this.target.contains(e.target)) {
          this.hideTooltip();
        }
      };
      document.addEventListener('pointerdown', this.onOutsidePointerDown);
    }
  }

  showTooltip(content, event) {
    const tooltip = this.ensureTooltip();
    if (content != null && typeof content === 'object' && typeof content.nodeType === 'number') {
      tooltip.replaceChildren(content);
    } else {
      tooltip.textContent = String(content);
    }
    const rect = this.target.getBoundingClientRect();
    let x = rect.width / 2;
    let y = rect.height / 2;
    if (event && isFiniteNumber(event.clientX) && isFiniteNumber(event.clientY)) {
      x = event.clientX - rect.left;
      y = event.clientY - rect.top;
    } else if (event && event.target && typeof event.target.getBoundingClientRect === 'function') {
      const markRect = event.target.getBoundingClientRect();
      x = markRect.left + markRect.width / 2 - rect.left;
      y = markRect.top - rect.top;
    }
    const tipW = tooltip.offsetWidth || 0;
    const tipH = tooltip.offsetHeight || 0;
    const halfW = tipW / 2;
    const minLeft = Math.min(rect.width / 2, Math.max(8, halfW + 8));
    const maxLeft = Math.max(minLeft, rect.width - Math.max(8, halfW + 8));
    const clampedLeft = Math.max(minLeft, Math.min(maxLeft, x));
    const shouldFlip = y - tipH - 16 < 0;
    tooltip.classList.toggle('is-flipped', shouldFlip);
    const clampedTop = shouldFlip
      ? Math.max(8, Math.min(Math.max(8, rect.height - tipH - 8), y))
      : Math.max(Math.min(rect.height - 8, Math.max(18, tipH + 16)), Math.min(rect.height - 8, y));
    tooltip.style.left = `${clampedLeft}px`;
    tooltip.style.top = `${clampedTop}px`;
    tooltip.classList.add('is-visible');
  }

  hideTooltip() {
    this.detachOutsideTouchListener();
    if (this.tooltipEl) {
      this.tooltipEl.classList.remove('is-visible', 'is-flipped');
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.emit('destroy');
    if (typeof this.activeRenderer.destroy === 'function') {
      this.activeRenderer.destroy(this);
    }
    this.detachOutsideTouchListener();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.teardownThemeObserver();
    this.target.innerHTML = '';
    this.target.classList.remove('vd-chart-root', `vd-chart-${this.kind}`);
    if (this.addedRelativePosition) {
      this.target.style.position = '';
      this.addedRelativePosition = false;
    }
    this.destroyed = true;
  }
}

function createChartFactory(kind, renderer, defaults = {}) {
  return function chartFactory(options = {}) {
    // Registry first: a plugin registered for this kind (even overriding a
    // built-in) wins; otherwise the built-in definition registered at module
    // load; otherwise the factory's own renderer/defaults.
    const definition = getChartType(kind);
    const draw = definition?.render ?? renderer;
    const mergedDefaults = definition?.defaults
      ? { ...defaults, ...definition.defaults }
      : defaults;
    return new ChartInstance(kind, { ...mergedDefaults, ...options }, draw, mergedDefaults);
  };
}

// The six built-ins self-register at module load so `type` resolution is
// uniform across the core factories, `createChart`, and the Vue wrappers.
registerBuiltinChartType('bar', { render: renderBarChart });
registerBuiltinChartType('line', { render: (instance) => renderLineLikeChart(instance, 'line') });
registerBuiltinChartType('area', { render: (instance) => renderLineLikeChart(instance, 'area') });
registerBuiltinChartType('scatter', { render: renderScatterChart });
registerBuiltinChartType('donut', {
  render: renderDonutChart,
  defaults: { innerRadiusRatio: 0.62 },
});
registerBuiltinChartType('pie', { render: renderDonutChart, defaults: { innerRadiusRatio: 0 } });

export const BarChart = createChartFactory('bar', renderBarChart);
export const LineChart = createChartFactory('line', (instance) =>
  renderLineLikeChart(instance, 'line'),
);
export const AreaChart = createChartFactory('area', (instance) =>
  renderLineLikeChart(instance, 'area'),
);
export const ScatterChart = createChartFactory('scatter', renderScatterChart);
export const DonutChart = createChartFactory('donut', renderDonutChart, { innerRadiusRatio: 0.62 });
export const PieChart = createChartFactory('pie', renderDonutChart, { innerRadiusRatio: 0 });

/**
 * Generic factory: resolve `type` through the chart-type registry first, then
 * the six built-ins, then fall back to `BarChart` for unknown types (1.x
 * behavior for invalid `VdChart` `type` values).
 */
export function createChart(type, options = {}) {
  const kind = type == null || String(type).trim() === '' ? 'bar' : String(type).trim();
  const definition = getChartType(kind);
  if (!definition) return BarChart(options);
  return createChartFactory(kind, definition.render, definition.defaults ?? {})(options);
}
