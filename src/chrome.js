// (split from core.js — see git history for the original single-file layout)
// DOM chrome shared by the built-in renderers and plugin chart types: SVG
// shell, axes, legends, annotations, data table, tooltip/click wiring, keyboard
// navigation. DOM is only touched inside functions (Node-safe at import).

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
  isDateLike,
  isElement,
  isFiniteNumber,
  measureTarget,
  nextId,
  normalizeMargin,
  resolveTarget,
  setText,
  svgEl,
  toArray,
  toNumber,
  toTime,
  unique,
} from './util.js';
import { DEFAULT_COLORS, resolveTheme } from './theme.js';
import {
  clampPositiveDomain,
  niceDomain,
  resolveContinuousScale,
  scaleBand,
  scaleLinear,
  scaleOrdinal,
  scalePoint,
  scaleTime,
  ticks,
  timeIntervalTicks,
} from './scales.js';
import { createFormatter, formatCategory, formatNumber, formatTick } from './format.js';

export function markIdentity(context) {
  if (context.datum?.id != null) return ['id', context.datum.id];
  if (context.label != null) return ['label', context.label];
  if (context.x != null) return ['x', context.x];
  return ['idx', context.index];
}

export function attachTooltip(instance, mark, options, context, fallback) {
  // Stable data ids are preferred; category/x and series identify ordinary rows.
  mark.setAttribute(
    'data-vd-mark-key',
    JSON.stringify([context.seriesName ?? context.seriesIndex ?? '', markIdentity(context)]),
  );
  const tooltip = options.tooltip;
  if (tooltip === false) return;

  const getContent = () => {
    if (typeof tooltip === 'function') {
      // Backward-compatible: the raw datum is the first arg (as before); the
      // typed context (x/y/value/label/index/seriesIndex/seriesName) is second.
      const result = tooltip(context.datum, context);
      return result === false ? null : result;
    }
    if (typeof tooltip === 'string') return tooltip;
    return fallback;
  };

  const show = (event) => {
    const content = getContent();
    if (content == null || content === '') return;
    instance.showTooltip(content, event);
  };
  const hide = () => instance.hideTooltip();
  mark.addEventListener('pointerenter', show);
  mark.addEventListener('pointermove', show);
  mark.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'touch') return;
    hide();
  });
  mark.addEventListener('focus', show);
  mark.addEventListener('blur', hide);
  mark.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'touch') {
      const content = getContent();
      if (content == null || content === '') return;
      instance.toggleTouchTooltip(mark, content, event);
    }
  });
  mark.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
  });
}

export function attachClick(mark, callback, datum, index) {
  if (typeof callback !== 'function') return;
  const fire = (event) => callback({ event, datum, index });
  mark.addEventListener('click', fire);
  mark.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fire(event);
    }
  });
}

export function makeInteractive(mark, hasClick, hasTooltip) {
  if (hasClick || hasTooltip) {
    mark.setAttribute('data-vd-interactive', 'true');
    mark.setAttribute('tabindex', '-1');
    mark.setAttribute('focusable', 'true');
  }
}

export function setupKeyboardNavigation(svg, markGroup) {
  const getMarks = () =>
    Array.from(markGroup.querySelectorAll('[data-vd-interactive="true"], [tabindex="0"]'));

  const initialMarks = getMarks();
  if (initialMarks.length) {
    initialMarks.forEach((mark, index) => {
      mark.setAttribute('tabindex', index === 0 ? '0' : '-1');
    });
  }

  const setRovingActive = (marks, targetIndex) => {
    marks.forEach((mark, idx) => {
      mark.setAttribute('tabindex', idx === targetIndex ? '0' : '-1');
    });
  };

  markGroup.addEventListener('focusin', (event) => {
    const marks = getMarks();
    const idx = marks.indexOf(event.target);
    if (idx !== -1) setRovingActive(marks, idx);
  });

  svg.addEventListener('keydown', (event) => {
    const active = document.activeElement;
    if (!active || !markGroup.contains(active)) return;

    const marks = getMarks();
    if (!marks.length) return;
    const currentIndex = marks.indexOf(active);
    if (currentIndex === -1) return;

    let targetIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      targetIndex = (currentIndex + 1) % marks.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      targetIndex = (currentIndex - 1 + marks.length) % marks.length;
    } else if (event.key === 'Home') {
      event.preventDefault();
      targetIndex = 0;
    } else if (event.key === 'End') {
      event.preventDefault();
      targetIndex = marks.length - 1;
    } else if (event.key === 'Escape') {
      event.preventDefault();
      active.blur();
    }

    if (targetIndex !== -1 && marks[targetIndex]) {
      setRovingActive(marks, targetIndex);
      marks[targetIndex].focus();
    }
  });
}

export function renderDataTable(instance, tableData) {
  const { target, options } = instance;
  // Stash for `instance.toCSV()` even when the table is not rendered.
  instance.lastTable = tableData;
  if (options.dataTable === false) return;
  if (!tableData || !tableData.rows || (!tableData.rows.length && !tableData.allowEmpty)) return;

  const table = document.createElement('table');
  table.className = 'vd-chart-data-table';
  if (options.dataTable !== 'visible') {
    table.classList.add('vd-chart-sr-only');
  }

  const caption = document.createElement('caption');
  caption.textContent =
    tableData.caption || options.title || options.ariaLabel || `${instance.kind} chart data`;
  table.appendChild(caption);

  if (tableData.headers && tableData.headers.length) {
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    tableData.headers.forEach((h) => {
      const th = document.createElement('th');
      th.setAttribute('scope', 'col');
      th.textContent = String(h);
      headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);
  }

  const tbody = document.createElement('tbody');
  tableData.rows.forEach((row) => {
    const tr = document.createElement('tr');
    row.forEach((cell, idx) => {
      const el = idx === 0 ? document.createElement('th') : document.createElement('td');
      if (idx === 0) el.setAttribute('scope', 'row');
      el.textContent = cell == null ? '' : String(cell);
      tr.appendChild(el);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);

  target.appendChild(table);
}

/**
 * True when this chart draws its legend down the right edge of the plot, in
 * which case the plot must give up that width or the marks slide underneath it.
 */
export function usesRightLegend(options) {
  return Boolean(
    options.legend && typeof options.legend === 'object' && options.legend.position === 'right',
  );
}

/** Width reserved for a right-edge legend, matching the donut's reservation. */
export const RIGHT_LEGEND_WIDTH = 128;

/** Below this plot width a right legend is moved to the top instead of squeezing the marks. */
export const RIGHT_LEGEND_MIN_WIDTH = 520;

/** Extra right gutter reserved when a secondary (right) y axis is active. */
export const RIGHT_AXIS_GUTTER = 48;

/**
 * True when a secondary right y axis is requested: `yAxisRight` option set AND
 * at least one series (or the implicit single series via `axis: 'right'`) binds
 * to it via `series[].axis === 'right'`.
 */
export function wantsRightAxis(options) {
  if (!options || options.polar || !options.yAxisRight) return false;
  if (options.axis === 'right') return true;
  return Array.isArray(options.series) && options.series.some((s) => s && s.axis === 'right');
}

export function createSvgShell(instance) {
  const { target, options } = instance;
  const size = measureTarget(target, options);
  const theme = resolveTheme(target, options.theme, options.palette);
  const rtl = options.direction === 'rtl';
  let margin = normalizeMargin(options.margin, options.polar ? POLAR_MARGIN : DEFAULT_MARGIN);
  if (rtl && !options.polar) {
    // Mirror horizontal margins for RTL: the y axis moves to the right.
    margin = { ...margin, left: margin.right, right: margin.left };
  }
  const rightAxis = !options.polar && wantsRightAxis(options);
  const extraRight = rightAxis ? RIGHT_AXIS_GUTTER : 0;
  const reserveRight =
    !options.polar && usesRightLegend(options) && size.width >= RIGHT_LEGEND_MIN_WIDTH;
  const effectiveMargin = extraRight ? { ...margin, right: margin.right + extraRight } : margin;
  const plot = reserveRight
    ? getPlotBox(size.width, size.height, {
        ...effectiveMargin,
        right: effectiveMargin.right + RIGHT_LEGEND_WIDTH,
      })
    : getPlotBox(size.width, size.height, effectiveMargin);
  plot.legendGutter = reserveRight ? RIGHT_LEGEND_WIDTH : 0;
  plot.rtl = rtl;
  plot.rightAxis = rightAxis;

  target.innerHTML = '';
  target.classList.add('vd-chart-root', `vd-chart-${instance.kind}`);
  if (getComputedStyle(target).position === 'static') {
    target.style.position = 'relative';
    instance.addedRelativePosition = true;
  }

  const svg = svgEl('svg', {
    class: rtl ? 'vd-chart-svg vd-chart-rtl' : 'vd-chart-svg',
    width: size.width,
    height: size.height,
    viewBox: `0 0 ${size.width} ${size.height}`,
    role: options.role || 'graphics-document document',
    'aria-roledescription': options.ariaRoleDescription || `${instance.kind} chart`,
  });

  const clipId = nextId('vd-chart-clip');
  const defs = append(svg, svgEl('defs'));
  const clipPath = append(defs, svgEl('clipPath', { id: clipId }));
  append(
    clipPath,
    svgEl('rect', {
      x: plot.left,
      y: plot.top,
      width: Math.max(0, plot.right - plot.left),
      height: Math.max(0, plot.bottom - plot.top),
    }),
  );

  const titleId = nextId('vd-chart-title');
  const descId = nextId('vd-chart-desc');
  const labelledBy = [];

  if (options.title) {
    labelledBy.push(titleId);
    append(svg, setText(svgEl('title', { id: titleId }), options.title));
  }
  if (options.description) {
    labelledBy.push(descId);
    append(svg, setText(svgEl('desc', { id: descId }), options.description));
  }
  if (labelledBy.length) {
    svg.setAttribute('aria-labelledby', labelledBy.join(' '));
  } else {
    svg.setAttribute('aria-label', options.ariaLabel || `${instance.kind} chart`);
  }

  if (options.title) {
    append(
      svg,
      setText(
        svgEl('text', {
          x: margin.left,
          y: 18,
          fill: theme.textColor,
          'font-size': 14,
          'font-weight': 600,
          'aria-hidden': 'true',
        }),
        options.title,
      ),
    );
  }

  target.appendChild(svg);
  instance.theme = theme;
  instance.size = size;
  instance.plot = plot;
  instance.clipId = clipId;
  instance.tooltipEl = null;
  return { svg, size, theme, plot, margin, clipId, rtl, rightAxis };
}

export function renderEmpty(svg, size, theme, message = 'No data', instance = null) {
  append(
    svg,
    setText(
      svgEl('text', {
        class: 'vd-chart-empty',
        x: size.width / 2,
        y: size.height / 2,
        fill: theme.mutedTextColor,
        'text-anchor': 'middle',
      }),
      message,
    ),
  );
  if (instance) {
    renderDataTable(instance, {
      headers: [
        instance.options.xAxis?.label || 'Category',
        instance.options.yAxis?.label || 'Value',
      ],
      rows: [],
      allowEmpty: true,
    });
  }
}

export function drawAxisLine(svg, x1, y1, x2, y2, theme) {
  append(
    svg,
    svgEl('line', {
      x1,
      y1,
      x2,
      y2,
      stroke: theme.axisColor,
      'stroke-width': 1,
      'shape-rendering': 'crispEdges',
    }),
  );
}

export function drawCartesianAxes(svg, config) {
  const { plot, xScale, yScale, xTicks, yTicks, theme, options, categoricalX } = config;
  const rtl = config.rtl ?? plot.rtl ?? false;
  const fmt = config.fmt || createFormatter(options);
  const size = config.size || { width: plot.right + 24, height: plot.bottom + 46 };
  const axisGroup = append(svg, svgEl('g', { class: 'vd-chart-axes', 'aria-hidden': 'true' }));

  // Primary y axis: left by default, right under `direction: 'rtl'`.
  const primarySide = rtl ? 'right' : 'left';
  const yTickX = primarySide === 'left' ? plot.left - 10 : plot.right + 10;
  const yAnchor = primarySide === 'left' ? 'end' : 'start';

  yTicks.forEach((tick) => {
    const y = yScale(tick);
    if (!isFiniteNumber(y)) return;
    append(
      axisGroup,
      svgEl('line', {
        x1: plot.left,
        y1: y,
        x2: plot.right,
        y2: y,
        stroke: theme.gridColor,
        'stroke-width': 1,
        'shape-rendering': 'crispEdges',
      }),
    );
    append(
      axisGroup,
      setText(
        svgEl('text', {
          class: 'vd-chart-tick-y',
          x: yTickX,
          y: y + 4,
          fill: theme.mutedTextColor,
          'font-size': 11,
          'text-anchor': yAnchor,
        }),
        fmt.tick(tick, options.yFormat),
      ),
    );
  });

  drawAxisLine(axisGroup, plot.left, plot.bottom, plot.right, plot.bottom, theme);
  drawAxisLine(
    axisGroup,
    primarySide === 'left' ? plot.left : plot.right,
    plot.top,
    primarySide === 'left' ? plot.left : plot.right,
    plot.bottom,
    theme,
  );

  // Secondary (right/left in RTL) y axis with its own scale, domain and ticks.
  const rightAxis = config.rightAxis || null;
  if (rightAxis && rightAxis.scale) {
    const side = rtl ? 'left' : 'right';
    const rx = side === 'right' ? plot.right + 10 : plot.left - 10;
    const anchor = side === 'right' ? 'start' : 'end';
    drawAxisLine(
      axisGroup,
      side === 'right' ? plot.right : plot.left,
      plot.top,
      side === 'right' ? plot.right : plot.left,
      plot.bottom,
      theme,
    );
    (rightAxis.ticks || []).forEach((tick) => {
      const y = rightAxis.scale(tick);
      if (!isFiniteNumber(y)) return;
      append(
        axisGroup,
        svgEl('line', {
          class: 'vd-chart-tick-mark-y2',
          x1: side === 'right' ? plot.right : plot.left - 5,
          y1: y,
          x2: side === 'right' ? plot.right + 5 : plot.left,
          y2: y,
          stroke: theme.axisColor,
          'stroke-width': 1,
        }),
      );
      append(
        axisGroup,
        setText(
          svgEl('text', {
            class: 'vd-chart-tick-y2',
            x: rx,
            y: y + 4,
            fill: theme.mutedTextColor,
            'font-size': 11,
            'text-anchor': anchor,
          }),
          fmt.tick(tick, rightAxis.format || options.yAxisRight?.format),
        ),
      );
    });
    if (options.yAxisRight?.label) {
      const labelX =
        side === 'right' ? (plot.top + plot.bottom) / 2 : -((plot.top + plot.bottom) / 2);
      append(
        axisGroup,
        setText(
          svgEl('text', {
            class: 'vd-chart-axis-label-y2',
            x: labelX,
            y: side === 'right' ? -(size.width - 14) : 15,
            fill: theme.mutedTextColor,
            'font-size': 12,
            'text-anchor': 'middle',
            transform: side === 'right' ? 'rotate(90)' : 'rotate(-90)',
          }),
          options.yAxisRight.label,
        ),
      );
    }
  }

  xTicks.forEach((tick) => {
    let x = xScale(tick);
    if (categoricalX && typeof xScale.bandwidth === 'function') {
      x += xScale.bandwidth() / 2;
    }
    if (!isFiniteNumber(x)) return;
    append(
      axisGroup,
      svgEl('line', {
        x1: x,
        y1: plot.bottom,
        x2: x,
        y2: plot.bottom + 5,
        stroke: theme.axisColor,
        'stroke-width': 1,
      }),
    );
    const label = categoricalX
      ? formatCategory(tick)
      : config.xTickInterval && tick instanceof Date
        ? fmt.timeTick(tick, config.xTickInterval)
        : fmt.tick(tick, options.xFormat);
    append(
      axisGroup,
      setText(
        svgEl('text', {
          class: 'vd-chart-tick-x',
          x,
          y: plot.bottom + 20,
          fill: theme.mutedTextColor,
          'font-size': 11,
          'text-anchor': 'middle',
        }),
        label,
      ),
    );
  });

  if (options.xAxis?.label) {
    append(
      axisGroup,
      setText(
        svgEl('text', {
          x: (plot.left + plot.right) / 2,
          y: plot.bottom + 40,
          fill: theme.mutedTextColor,
          'font-size': 12,
          'text-anchor': 'middle',
        }),
        options.xAxis.label,
      ),
    );
  }

  if (options.yAxis?.label) {
    const labelX = rtl ? (plot.top + plot.bottom) / 2 : -((plot.top + plot.bottom) / 2);
    append(
      axisGroup,
      setText(
        svgEl('text', {
          x: labelX,
          y: rtl ? -(size.width - 14) : 15,
          fill: theme.mutedTextColor,
          'font-size': 12,
          'text-anchor': 'middle',
          transform: rtl ? 'rotate(90)' : 'rotate(-90)',
        }),
        options.yAxis.label,
      ),
    );
  }
}

export function inferXScale(rows, plot, options, view) {
  const values = rows.map((row) => row.x);
  const explicitType = options.xScale;
  const allNumeric = values.every((value) => toNumber(value) !== null);
  const allDates = values.every(isDateLike);
  const xMin = view?.xMin ?? options.xMin;
  const xMax = view?.xMax ?? options.xMax;

  if (explicitType === 'time' || (!explicitType && allDates)) {
    const times = values.map(toTime).filter(isFiniteNumber);
    const minTime = xMin != null ? toTime(xMin) : null;
    const maxTime = xMax != null ? toTime(xMax) : null;
    const domain = niceDomain(times, {
      min: isFiniteNumber(minTime) ? minTime : undefined,
      max: isFiniteNumber(maxTime) ? maxTime : undefined,
    });
    // Calendar-aware interval ticks when requested (`timeTicks: 'calendar'`,
    // or implicitly when `xTickCount` is set); otherwise the 1.x linear-epoch
    // ticks (the `timeTicks: 'linear'` escape hatch keeps them explicitly).
    const tickCount = options.xTickCount ?? 5;
    const timeMode = options.timeTicks ?? (options.xTickCount != null ? 'calendar' : 'linear');
    let ticks;
    let tickInterval = null;
    if (timeMode === 'calendar') {
      const selection = timeIntervalTicks(domain, options.xTickCount ?? 8);
      ticks = selection.ticks.map((value) => new Date(value));
      tickInterval = selection.interval;
    } else {
      ticks = scaleLinear({ domain, range: [plot.left, plot.right] })
        .ticks(tickCount)
        .map((value) => new Date(value));
    }
    return {
      scale: scaleTime({ domain, range: [plot.left, plot.right] }),
      values: times,
      ticks,
      tickInterval,
      type: 'time',
      mapValue: toTime,
    };
  }

  if (explicitType === 'linear' || (!explicitType && allNumeric)) {
    const nums = values.map(toNumber).filter(isFiniteNumber);
    const domain = niceDomain(nums, { min: xMin, max: xMax });
    const scale = scaleLinear({ domain, range: [plot.left, plot.right] });
    return {
      scale,
      values: nums,
      ticks: scale.ticks(options.xTickCount ?? 5),
      tickInterval: null,
      type: 'linear',
      mapValue: toNumber,
    };
  }

  const domain = unique(values).map(String);
  if (explicitType === 'band') {
    const scale = scaleBand({ domain, range: [plot.left, plot.right], padding: 0.5 });
    const bandwidth = scale.bandwidth();
    return {
      scale,
      values: domain,
      ticks: domain,
      tickInterval: null,
      type: 'band',
      mapValue: (value) => String(value),
      bandwidth,
      // Band scales anchor at the left edge; center marks and ticks so a band
      // chart looks like the categorical point chart it replaces.
      offset: bandwidth / 2,
    };
  }
  return {
    scale: scalePoint({ domain, range: [plot.left, plot.right], padding: 0.5 }),
    values: domain,
    ticks: domain,
    tickInterval: null,
    type: 'point',
    mapValue: (value) => String(value),
  };
}

/** Resolves an x value to a pixel position, centering it when the scale uses bands. */
export function mapX(xInfo, value) {
  const raw = xInfo.scale(xInfo.mapValue(value));
  if (!isFiniteNumber(raw)) return raw;
  return xInfo.offset ? raw + xInfo.offset : raw;
}

/** CSS named colors, used only when `CSS.supports` is unavailable (older SSR/jsdom). */
export const NAMED_COLORS = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue ' +
    'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk ' +
    'crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki ' +
    'darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue ' +
    'dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite ' +
    'gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
    'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen ' +
    'lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen ' +
    'magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
    'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream ' +
    'mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum ' +
    'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown ' +
    'seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen ' +
    'steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow ' +
    'yellowgreen transparent currentcolor'
  ).split(' '),
);

export function hasOwnPathValue(row, path) {
  if (row == null || typeof row !== 'object') return false;
  let cursor = row;
  for (const part of String(path).split('.')) {
    if (cursor == null || typeof cursor !== 'object') return false;
    if (!Object.prototype.hasOwnProperty.call(cursor, part)) return false;
    cursor = cursor[part];
  }
  return true;
}

export function isCssColorString(value, rows = []) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('#') ||
    /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|var)\s*\(/i.test(trimmed)
  ) {
    return true;
  }
  if (rows.length && rows.some((row) => hasOwnPathValue(row.raw ?? row, trimmed))) {
    return false;
  }
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('color', trimmed);
  }
  // Without CSS.supports there is no way to tell a bare color keyword (`red`,
  // `rebeccapurple`) from a field name. Prefer the documented keyword list so a
  // misspelled field never silently becomes an invalid fill.
  return NAMED_COLORS.has(trimmed.toLowerCase());
}

export function getColorScale(rows, colorOption, theme) {
  if (colorOption == null) return null;
  // A function returns a CSS color per datum directly (e.g. (row) => '#40c057').
  if (typeof colorOption === 'function') {
    return { direct: colorOption };
  }
  if (typeof colorOption === 'string' && isCssColorString(colorOption, rows)) {
    const trimmed = colorOption.trim();
    return { direct: () => trimmed };
  }
  // A string names a category field → ordinal palette (legacy behavior).
  const colorAccessor = createAccessor(colorOption);
  const domain = unique(rows.map((row) => colorAccessor(row.raw))).map(String);
  return {
    accessor: colorAccessor,
    scale: scaleOrdinal({ domain, range: theme.colors }),
  };
}

export function colorForRow(color, row, theme) {
  if (color) {
    if (typeof color.direct === 'function') return color.direct(row.raw);
    if (color.scale) return color.scale(color.accessor(row.raw));
  }
  return theme.colors[row.index % theme.colors.length];
}

/**
 * Normalize `options.series` (or the implicit single series) into a list of
 * `{ name, color, seriesIndex, rows }`. Series may share `options.data` with
 * their own `y` accessor, or carry their own `data`.
 */
export function buildSeriesList(options) {
  const xAccessor = createAccessor(options.x, 'x');
  const sharedData = toArray(options.data);
  const buildRows = (data, yAccessor) =>
    data
      .map((datum, index) => ({
        raw: datum,
        index,
        x: xAccessor(datum),
        y: toNumber(yAccessor(datum)),
      }))
      .filter((row) => row.x != null && isFiniteNumber(row.y));

  if (Array.isArray(options.series) && options.series.length) {
    return options.series
      .map((series, seriesIndex) => {
        const data = Array.isArray(series.data) && series.data.length ? series.data : sharedData;
        const yAccessor = createAccessor(series.y ?? options.y, 'y');
        return {
          name: series.name ?? `Series ${seriesIndex + 1}`,
          color: series.color,
          axis: series.axis === 'right' ? 'right' : 'left',
          type: series.type,
          hidden: series.hidden === true,
          seriesIndex,
          rows: buildRows(data, yAccessor),
        };
      })
      .filter((series) => !series.hidden);
  }

  const singleRows = buildRows(sharedData, createAccessor(options.y, 'y'));
  const fallbackColor =
    typeof options.color === 'string' && isCssColorString(options.color, singleRows)
      ? options.color.trim()
      : undefined;

  return [
    {
      name: options.name ?? null,
      color: options.stroke || fallbackColor,
      seriesIndex: 0,
      rows: singleRows,
    },
  ];
}

export function seriesColor(series, theme) {
  return series.color || theme.colors[series.seriesIndex % theme.colors.length];
}

/**
 * Horizontal legend along the top-right of the plot. Items: `{ label, color }`.
 * Widths are estimated (no DOM text measurement available), which is fine for
 * the short series/category labels legends carry.
 */
/**
 * Legend paging: with more than 8 entries, show the first page of 7 plus a
 * "+N more" button that cycles pages of 8 (1.x silently truncated at 8).
 */
export const LEGEND_PAGE_SIZE = 8;

function legendToggleEnabled(options) {
  return Boolean(
    options &&
    (options.legendToggle === true ||
      (typeof options.legend === 'object' && options.legend?.toggle === true)),
  );
}

function legendPageSlice(items, instance) {
  if (items.length <= LEGEND_PAGE_SIZE) {
    return { shown: items.slice(), moreCount: 0, page: 0, pageCount: 1 };
  }
  // Page 0 shows 7 items + "+N more"; later pages show 8 each, continuing
  // right after the first page so no entry is ever skipped.
  const pageCount = 1 + Math.ceil((items.length - (LEGEND_PAGE_SIZE - 1)) / LEGEND_PAGE_SIZE);
  const page = Math.max(0, Math.min((instance?.legendPage ?? 0) | 0, pageCount - 1));
  const startIndex = page === 0 ? 0 : LEGEND_PAGE_SIZE - 1 + (page - 1) * LEGEND_PAGE_SIZE;
  const count = page === 0 ? LEGEND_PAGE_SIZE - 1 : LEGEND_PAGE_SIZE;
  const shown = items.slice(startIndex, startIndex + count);
  const moreCount = items.length - (startIndex + shown.length);
  return { shown, moreCount, page, pageCount };
}

function appendLegendMoreButton(legend, x, y, moreCount, instance, theme) {
  const button = svgEl('g', {
    class: 'vd-chart-legend-more',
    role: 'button',
    tabindex: '0',
    'aria-label': `${moreCount} more legend entries`,
  });
  append(
    button,
    setText(
      svgEl('text', {
        x,
        y,
        fill: theme.mutedTextColor,
        'font-size': 11,
      }),
      `+${moreCount} more`,
    ),
  );
  const cycle = () => {
    if (!instance) return;
    const total = instance.lastLegendItems?.length ?? 0;
    const pageCount =
      total <= LEGEND_PAGE_SIZE
        ? 1
        : 1 + Math.ceil((total - (LEGEND_PAGE_SIZE - 1)) / LEGEND_PAGE_SIZE);
    instance.legendPage = ((((instance.legendPage ?? 0) + 1) % pageCount) + pageCount) % pageCount;
    instance.render();
  };
  button.addEventListener('click', cycle);
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      cycle();
    }
  });
  append(legend, button);
  return button;
}

function appendLegendItem(legend, item, x, y, theme, options, instance, style = 'top') {
  // 'top' items: swatch at y-8, label at x+14 (1.x renderTopLegend geometry).
  // 'right' items: swatch at y-9, label at x+16 (1.x renderLegend geometry).
  const rectDy = style === 'right' ? -9 : -8;
  const labelDx = style === 'right' ? 16 : 14;
  const interactive = legendToggleEnabled(options) && typeof item.onToggle === 'function';
  const itemGroup = interactive
    ? svgEl('g', {
        class: `vd-chart-legend-item${item.hidden ? ' vd-chart-legend-item-hidden' : ''}`,
        role: 'button',
        tabindex: '0',
        'aria-pressed': item.hidden ? 'true' : 'false',
        'aria-label': `Toggle series ${formatCategory(item.label)}`,
      })
    : null;
  const parent = itemGroup || legend;
  append(
    parent,
    svgEl('rect', {
      x,
      y: y + rectDy,
      width: 10,
      height: 10,
      rx: 2,
      fill: item.color,
    }),
  );
  append(
    parent,
    setText(
      svgEl('text', {
        x: x + labelDx,
        y,
        fill: theme.mutedTextColor,
        'font-size': 11,
      }),
      formatCategory(item.label),
    ),
  );
  if (itemGroup) {
    const toggle = () => {
      item.onToggle();
      instance?.render();
    };
    itemGroup.addEventListener('click', toggle);
    itemGroup.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggle();
      }
    });
    append(legend, itemGroup);
  }
}

/**
 * Horizontal legend along the top-right of the plot. Items: `{ label, color }`.
 * Widths are estimated (no DOM text measurement available), which is fine for
 * the short series/category labels legends carry.
 */
export function renderTopLegend(svg, items, theme, plot, options, instance) {
  if (!items.length) return;
  const opts = options || {};
  const page = legendPageSlice(items, instance);
  if (instance) instance.lastLegendItems = items;
  const shown = page.shown;
  const widths = shown.map((item) => 14 + String(item.label).length * 6.5 + 14);
  let total = widths.reduce((sum, w) => sum + w, 0);
  if (page.moreCount) total += 14 + String(`+${page.moreCount} more`).length * 6.5 + 14;
  let x = Math.max(plot.left, plot.right - total);
  const y = 14;
  const legend = append(svg, svgEl('g', { class: 'vd-chart-legend', 'aria-hidden': 'true' }));
  shown.forEach((item, index) => {
    appendLegendItem(legend, item, x, y, theme, opts, instance);
    x += widths[index];
  });
  if (page.moreCount) appendLegendMoreButton(legend, x, y, page.moreCount, instance, theme);
}

export function renderCartesianLegend(svg, items, options, theme, plot, instance) {
  if (!items.length) return;
  if (plot.legendGutter) {
    renderRightLegend(svg, items, theme, plot, options, instance);
    return;
  }
  renderTopLegend(svg, items, theme, plot, options, instance);
}

/** Draws the legend in the right-hand gutter that `createSvgShell` reserved for it. */
export function renderRightLegend(svg, items, theme, plot, options, instance) {
  const page = legendPageSlice(items, instance);
  if (instance) instance.lastLegendItems = items;
  renderLegend(
    svg,
    page.shown,
    (_label, item) => item.color,
    theme,
    plot.right + 12,
    plot.top + 12,
    {
      moreCount: page.moreCount,
      options,
      instance,
    },
  );
}

export function dataLabelConfig(options) {
  const dl = options.dataLabels;
  if (!dl) return null;
  return typeof dl === 'object' ? dl : {};
}

export function drawDataLabel(svg, x, y, value, cfg, theme, anchor = 'middle', fmt) {
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return;
  const format = fmt || createFormatter();
  append(
    svg,
    setText(
      svgEl('text', {
        class: 'vd-chart-data-label',
        x,
        y,
        fill: cfg.color || theme.textColor,
        'font-size': 10,
        'text-anchor': anchor,
        'aria-hidden': 'true',
      }),
      typeof cfg.format === 'function' ? cfg.format(value) : format.number(value),
    ),
  );
}

/**
 * Reference lines. `annotations: Array<{ y?, x?, label?, color?, dash? }>` —
 * `y` draws a horizontal line, `x` (numeric/category) a vertical one.
 */
export function drawAnnotations(svg, options, plot, xScale, yScale, theme, clipId = null) {
  const annotations = toArray(options.annotations);
  if (!annotations.length) return;
  const group = append(
    svg,
    svgEl('g', {
      class: 'vd-chart-annotations',
      role: 'graphics-object',
      'aria-roledescription': 'annotations',
      'clip-path': clipId ? `url(#${clipId})` : null,
    }),
  );
  annotations.forEach((ann) => {
    const color = ann.color || theme.mutedTextColor;
    const dash = ann.dash === false ? null : '4 3';
    if (isFiniteNumber(ann.y) && yScale) {
      const y = yScale(ann.y);
      if (!isFiniteNumber(y)) return;
      append(
        group,
        svgEl('line', {
          class: 'vd-chart-annotation-line',
          x1: plot.left,
          y1: y,
          x2: plot.right,
          y2: y,
          stroke: color,
          'stroke-width': 1,
          'stroke-dasharray': dash,
        }),
      );
      if (ann.label) {
        append(
          group,
          setText(
            svgEl('text', {
              x: plot.right - 4,
              y: y - 4,
              fill: color,
              'font-size': 10,
              'text-anchor': 'end',
            }),
            ann.label,
          ),
        );
      }
    }
    if (ann.x != null && xScale) {
      let x = xScale(ann.x);
      if (typeof xScale.bandwidth === 'function' && isFiniteNumber(x)) {
        x += xScale.bandwidth() / 2;
      }
      if (!isFiniteNumber(x)) return;
      append(
        group,
        svgEl('line', {
          class: 'vd-chart-annotation-line',
          x1: x,
          y1: plot.top,
          x2: x,
          y2: plot.bottom,
          stroke: color,
          'stroke-width': 1,
          'stroke-dasharray': dash,
        }),
      );
      if (ann.label) {
        append(
          group,
          setText(
            svgEl('text', {
              x: x + 4,
              y: plot.top + 10,
              fill: color,
              'font-size': 10,
            }),
            ann.label,
          ),
        );
      }
    }
  });
}

export function renderLegend(svg, rows, colorScale, theme, x, y, extras = {}) {
  const legend = append(svg, svgEl('g', { class: 'vd-chart-legend', 'aria-hidden': 'true' }));
  const opts = extras.options || {};
  rows.forEach((row, index) => {
    const itemY = y + index * 20;
    appendLegendItem(
      legend,
      {
        label: row.label,
        color: colorScale(row.label, row),
        hidden: row.hidden,
        onToggle: row.onToggle,
      },
      x,
      itemY,
      theme,
      opts,
      extras.instance,
      'right',
    );
  });
  if (extras.moreCount) {
    appendLegendMoreButton(
      legend,
      x,
      y + rows.length * 20,
      extras.moreCount,
      extras.instance,
      theme,
    );
  }
}

// ---------------------------------------------------------------------------
// v2 capabilities: zoom view bounds + per-axis y scale construction
// ---------------------------------------------------------------------------

/**
 * Effective axis bounds: the zoom view (`instance.view`) overrides the static
 * `xMin/xMax/yMin/yMax` options until `resetZoom()` clears it.
 */
export function viewBounds(instance) {
  const options = instance.options || {};
  const view = instance.view || {};
  return {
    xMin: view.xMin ?? options.xMin,
    xMax: view.xMax ?? options.xMax,
    yMin: view.yMin ?? options.yMin,
    yMax: view.yMax ?? options.yMax,
  };
}

/**
 * Build the left (and, when used, right) y scales for a cartesian chart.
 * `groups`: `[{ axis: 'left' | 'right', rows: [{ y }], domain? }]` — a group's
 * `domain` may be precomputed (stacked charts) to override niceDomain.
 * Returns `{ left: { scale, domain, ticks }, right: { ... } | null }`.
 * With no `yScale`/`yScaleRight` option and a single left group this produces
 * exactly the 1.x `scaleLinear` + `ticks(yTickCount ?? 5)`.
 */
export function buildYScales(instance, plot, groups, opts = {}) {
  const options = instance.options || {};
  const view = viewBounds(instance);
  const build = (group) => {
    const right = group.axis === 'right';
    const cfg = right ? options.yAxisRight || {} : {};
    const scaleName = right ? (options.yScaleRight ?? options.yScale) : options.yScale;
    const values = group.rows.map((row) => row.y);
    let domain =
      group.domain != null
        ? group.domain
        : niceDomain(values, {
            includeZero:
              opts.includeZero !== undefined ? opts.includeZero : options.yIncludeZero !== false,
            min: right ? undefined : view.yMin,
            max: right ? undefined : view.yMax,
            tickCount: cfg.tickCount ?? options.yTickCount,
          });
    if (scaleName === 'log') {
      domain = clampPositiveDomain(domain, values);
    }
    const scale = resolveContinuousScale(scaleName, {
      domain,
      range: [plot.bottom, plot.top],
    });
    return {
      scale,
      domain,
      ticks: scale.ticks(cfg.tickCount ?? options.yTickCount ?? 5),
      axis: group.axis,
    };
  };
  const leftGroup = groups.find((g) => g.axis !== 'right') || { axis: 'left', rows: [] };
  const rightGroup = groups.find((g) => g.axis === 'right');
  const left = build(leftGroup);
  const right =
    rightGroup && options.yAxisRight && rightGroup.rows.length ? build(rightGroup) : null;
  return { left, right };
}

/** Pick the y-scale info for a series (per-series `axis: 'right'` binding). */
export function yInfoForSeries(yScales, axis) {
  return axis === 'right' && yScales.right ? yScales.right : yScales.left;
}

/** Legend items for a multi-series chart, including hidden series (toggle). */
export function seriesLegendItems(instance, theme) {
  const options = instance.options;
  const raw = Array.isArray(options.series) ? options.series : [];
  return raw.map((series, index) => ({
    label: series.name ?? `Series ${index + 1}`,
    color: series.color || theme.colors[index % theme.colors.length],
    hidden: series.hidden === true,
    onToggle: () => {
      const target = options.series[index];
      if (target) target.hidden = target.hidden !== true;
    },
  }));
}
