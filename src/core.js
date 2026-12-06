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
import { TAU, arcPath, areaPath, linePath, polarPoint } from './curves.js';
import {
  createFormatter,
  formatCategory,
  formatNumber,
  formatTimeTick,
  formatTick,
  getNumberFormatter,
  setNumberFormatter,
} from './format.js';
import {
  attachClick,
  attachTooltip,
  isCssColorString,
  renderLegend,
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

function renderBarChart(instance) {
  if (instance.options.series?.length) return renderMultiBarChart(instance);

  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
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
  const yDomain = niceDomain(
    rows.map((row) => row.y),
    {
      includeZero: options.yIncludeZero !== false,
      min: options.yMin,
      max: options.yMax,
      tickCount: options.yTickCount,
    },
  );
  const yScale = scaleLinear({ domain: yDomain, range: [plot.bottom, plot.top] });
  const yTicks = yScale.ticks(options.yTickCount ?? 5);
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
      'aria-label': `${formatCategory(row.x)}: ${formatNumber(row.y)}`,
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
      `${formatCategory(row.x)}: ${formatNumber(row.y)}`,
    );
    attachClick(rect, options.onBarClick, row.raw, row.index);
    if (labels) drawDataLabel(svg, x + xScale.bandwidth() / 2, rectY - 4, row.y, labels, theme);
    append(markGroup, rect);
  });

  setupKeyboardNavigation(svg, markGroup);
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'Category', options.yAxis?.label || 'Value'],
    rows: rows.map((r) => [formatCategory(r.x), formatNumber(r.y)]),
  });

  if (options.legend && color && color.scale) {
    renderCartesianLegend(
      svg,
      color.scale.domain().map((cat) => ({ label: cat, color: color.scale(cat) })),
      options,
      theme,
      plot,
    );
  }
}

function renderMultiBarChart(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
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
  const innerScale = scaleBand({
    domain: seriesList.map((series) => series.name),
    range: [0, xScale.bandwidth()],
    padding: 0.08,
  });
  const yDomain = niceDomain(
    allRows.map((row) => row.y),
    {
      includeZero: options.yIncludeZero !== false,
      min: options.yMin,
      max: options.yMax,
      tickCount: options.yTickCount,
    },
  );
  const yScale = scaleLinear({ domain: yDomain, range: [plot.bottom, plot.top] });
  const yTicks = yScale.ticks(options.yTickCount ?? 5);

  drawCartesianAxes(svg, {
    plot,
    xScale,
    yScale,
    xTicks: categories,
    yTicks,
    theme,
    options,
    categoricalX: true,
  });

  drawAnnotations(svg, options, plot, xScale, yScale, theme, instance.clipId);
  const labels = dataLabelConfig(options);
  const markGroup = append(
    svg,
    svgEl('g', {
      class: 'vd-chart-marks vd-chart-bars',
      role: 'graphics-object',
      'aria-roledescription': 'grouped bars',
    }),
  );
  // Clamp the bar baseline into the rendered domain (see renderBarChart) so a
  // grouped bar chart with an explicit yMin > 0 stays anchored to the axis floor.
  const baseline = yScale(Math.min(Math.max(0, yDomain[0]), yDomain[1]));
  seriesList.forEach((series) => {
    const fill = seriesColor(series, theme);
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
        'aria-label': `${series.name} — ${formatCategory(row.x)}: ${formatNumber(row.y)}`,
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
        `${series.name} — ${formatCategory(row.x)}: ${formatNumber(row.y)}`,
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
        );
      append(markGroup, rect);
    });
  });

  setupKeyboardNavigation(svg, markGroup);
  const tableRows = categories.map((cat) => {
    const rowCells = [cat];
    seriesList.forEach((s) => {
      const match = s.rows.find((r) => String(r.x) === cat);
      rowCells.push(match && isFiniteNumber(match.y) ? formatNumber(match.y) : '');
    });
    return rowCells;
  });
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'Category', ...seriesList.map((s) => s.name)],
    rows: tableRows,
  });

  if (options.legend !== false) {
    renderCartesianLegend(
      svg,
      seriesList.map((series) => ({ label: series.name, color: seriesColor(series, theme) })),
      options,
      theme,
      plot,
    );
  }
}

function renderLineLikeChart(instance, mode) {
  if (instance.options.series?.length) return renderMultiLineChart(instance, mode);

  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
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

  const xInfo = inferXScale(rows, plot, options);
  const yDomain = niceDomain(
    rows.map((row) => row.y),
    {
      includeZero: mode === 'area' || options.yIncludeZero === true,
      min: options.yMin,
      max: options.yMax,
      tickCount: options.yTickCount,
    },
  );
  const yScale = scaleLinear({ domain: yDomain, range: [plot.bottom, plot.top] });
  const yTicks = yScale.ticks(options.yTickCount ?? 5);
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
      y: yScale(row.y),
    }))
    .filter((point) => isFiniteNumber(point.x) && isFiniteNumber(point.y));

  drawCartesianAxes(svg, {
    plot,
    xScale: xInfo.scale,
    yScale,
    xTicks: xInfo.ticks,
    yTicks,
    theme,
    options,
    categoricalX: xInfo.type === 'point' || xInfo.type === 'band',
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
        d: areaPath(points, baseline),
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
      d: linePath(points),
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
        'aria-label': `${formatCategory(point.xValue)}: ${formatNumber(point.yValue)}`,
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
        `${formatCategory(point.xValue)}: ${formatNumber(point.yValue)}`,
      );
      attachClick(circle, options.onPointClick, point.raw, point.index);
      append(markGroup, circle);
    });
  }

  if (labels) {
    points.forEach((point) =>
      drawDataLabel(svg, point.x, point.y - 8, point.yValue, labels, theme),
    );
  }

  setupKeyboardNavigation(svg, markGroup);
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'X', options.yAxis?.label || 'Y'],
    rows: points.map((p) => [formatCategory(p.xValue), formatNumber(p.yValue)]),
  });
}

function renderMultiLineChart(instance, mode) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const seriesList = buildSeriesList(options);
  const allRows = seriesList.flatMap((series) => series.rows);

  if (!allRows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const xInfo = inferXScale(allRows, plot, options);
  const yDomain = niceDomain(
    allRows.map((row) => row.y),
    {
      includeZero: mode === 'area' || options.yIncludeZero === true,
      min: options.yMin,
      max: options.yMax,
      tickCount: options.yTickCount,
    },
  );
  const yScale = scaleLinear({ domain: yDomain, range: [plot.bottom, plot.top] });
  const yTicks = yScale.ticks(options.yTickCount ?? 5);

  drawCartesianAxes(svg, {
    plot,
    xScale: xInfo.scale,
    yScale,
    xTicks: xInfo.ticks,
    yTicks,
    theme,
    options,
    categoricalX: xInfo.type === 'point' || xInfo.type === 'band',
  });

  drawAnnotations(svg, options, plot, xInfo.scale, yScale, theme, instance.clipId);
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
  const baseline = yScale(Math.min(Math.max(0, yDomain[0]), yDomain[1]));

  seriesList.forEach((series) => {
    const stroke = seriesColor(series, theme);
    const points = series.rows
      .map((row) => ({
        raw: row.raw,
        index: row.index,
        xValue: row.x,
        yValue: row.y,
        x: mapX(xInfo, row.x),
        y: yScale(row.y),
      }))
      .filter((point) => isFiniteNumber(point.x) && isFiniteNumber(point.y));

    if (mode === 'area' && options.fill !== false) {
      append(
        markGroup,
        svgEl('path', {
          class: 'vd-chart-area-path',
          d: areaPath(points, baseline),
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
        d: linePath(points),
        fill: 'none',
        stroke,
        'stroke-width': options.strokeWidth || 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );

    if (options.points !== false) {
      points.forEach((point) => {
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
          'aria-label': `${series.name} ${formatCategory(point.xValue)}: ${formatNumber(point.yValue)}`,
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
          `${series.name} — ${formatCategory(point.xValue)}: ${formatNumber(point.yValue)}`,
        );
        attachClick(circle, options.onPointClick, point.raw, point.index);
        append(markGroup, circle);
      });
    }

    if (labels) {
      points.forEach((point) =>
        drawDataLabel(svg, point.x, point.y - 8, point.yValue, labels, theme),
      );
    }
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
      rowCells.push(isFiniteNumber(y) ? formatNumber(y) : '');
    });
    return rowCells;
  });
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'X', ...seriesList.map((s) => s.name)],
    rows: tableRows,
  });

  if (options.legend !== false) {
    renderCartesianLegend(
      svg,
      seriesList.map((series) => ({ label: series.name, color: seriesColor(series, theme) })),
      options,
      theme,
      plot,
    );
  }
}

function renderScatterChart(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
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

  const xInfo = inferXScale(rows, plot, options);
  const yDomain = niceDomain(
    rows.map((row) => row.y),
    {
      includeZero: options.yIncludeZero === true,
      min: options.yMin,
      max: options.yMax,
      tickCount: options.yTickCount,
    },
  );
  const yScale = scaleLinear({ domain: yDomain, range: [plot.bottom, plot.top] });
  const yTicks = yScale.ticks(options.yTickCount ?? 5);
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
      'aria-label': `${formatCategory(row.x)}: ${formatNumber(row.y)}`,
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
      `${formatCategory(row.x)}: ${formatNumber(row.y)}`,
    );
    attachClick(circle, options.onPointClick, row.raw, row.index);
    if (labels) drawDataLabel(svg, cx, cy - 8, row.y, labels, theme);
    append(markGroup, circle);
  });

  setupKeyboardNavigation(svg, markGroup);
  renderDataTable(instance, {
    caption: options.title || options.ariaLabel || `${instance.kind} chart data`,
    headers: [options.xAxis?.label || 'X', options.yAxis?.label || 'Y'],
    rows: rows.map((r) => [formatCategory(r.x), formatNumber(r.y)]),
  });

  if (options.legend && color && color.scale) {
    renderCartesianLegend(
      svg,
      color.scale.domain().map((cat) => ({ label: cat, color: color.scale(cat) })),
      options,
      theme,
      plot,
    );
  }
}

function renderDonutChart(instance) {
  instance.options.polar = true;
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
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
      'aria-label': `${formatCategory(row.label)}: ${formatNumber(row.value)}`,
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
      `${formatCategory(row.label)}: ${formatNumber(row.value)}`,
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
      formatNumber(r.value),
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
          : formatNumber(total),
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
    );
  } else if (legendSpace) {
    renderLegend(
      svg,
      rows,
      (_label, row) => resolveSliceColor(row),
      theme,
      plot.right - legendSpace + 8,
      plot.top + 28,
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
    tooltip.textContent = String(content);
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
