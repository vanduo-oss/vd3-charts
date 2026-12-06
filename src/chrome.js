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
  niceDomain,
  scaleBand,
  scaleLinear,
  scaleOrdinal,
  scalePoint,
  scaleTime,
  ticks,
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

export function createSvgShell(instance) {
  const { target, options } = instance;
  const size = measureTarget(target, options);
  const theme = resolveTheme(target, options.theme);
  const margin = normalizeMargin(options.margin, options.polar ? POLAR_MARGIN : DEFAULT_MARGIN);
  const reserveRight =
    !options.polar && usesRightLegend(options) && size.width >= RIGHT_LEGEND_MIN_WIDTH;
  const plot = reserveRight
    ? getPlotBox(size.width, size.height, { ...margin, right: margin.right + RIGHT_LEGEND_WIDTH })
    : getPlotBox(size.width, size.height, margin);
  plot.legendGutter = reserveRight ? RIGHT_LEGEND_WIDTH : 0;

  target.innerHTML = '';
  target.classList.add('vd-chart-root', `vd-chart-${instance.kind}`);
  if (getComputedStyle(target).position === 'static') {
    target.style.position = 'relative';
    instance.addedRelativePosition = true;
  }

  const svg = svgEl('svg', {
    class: 'vd-chart-svg',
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
  return { svg, size, theme, plot, margin, clipId };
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
  const axisGroup = append(svg, svgEl('g', { class: 'vd-chart-axes', 'aria-hidden': 'true' }));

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
          x: plot.left - 10,
          y: y + 4,
          fill: theme.mutedTextColor,
          'font-size': 11,
          'text-anchor': 'end',
        }),
        formatTick(tick, options.yFormat),
      ),
    );
  });

  drawAxisLine(axisGroup, plot.left, plot.bottom, plot.right, plot.bottom, theme);
  drawAxisLine(axisGroup, plot.left, plot.top, plot.left, plot.bottom, theme);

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
        categoricalX ? formatCategory(tick) : formatTick(tick, options.xFormat),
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
    append(
      axisGroup,
      setText(
        svgEl('text', {
          x: -((plot.top + plot.bottom) / 2),
          y: 15,
          fill: theme.mutedTextColor,
          'font-size': 12,
          'text-anchor': 'middle',
          transform: 'rotate(-90)',
        }),
        options.yAxis.label,
      ),
    );
  }
}

export function inferXScale(rows, plot, options) {
  const values = rows.map((row) => row.x);
  const explicitType = options.xScale;
  const allNumeric = values.every((value) => toNumber(value) !== null);
  const allDates = values.every(isDateLike);

  if (explicitType === 'time' || (!explicitType && allDates)) {
    const times = values.map(toTime).filter(isFiniteNumber);
    const minTime = options.xMin != null ? toTime(options.xMin) : null;
    const maxTime = options.xMax != null ? toTime(options.xMax) : null;
    const domain = niceDomain(times, {
      min: isFiniteNumber(minTime) ? minTime : undefined,
      max: isFiniteNumber(maxTime) ? maxTime : undefined,
    });
    return {
      scale: scaleTime({ domain, range: [plot.left, plot.right] }),
      values: times,
      ticks: scaleLinear({ domain, range: [plot.left, plot.right] })
        .ticks(5)
        .map((value) => new Date(value)),
      type: 'time',
      mapValue: toTime,
    };
  }

  if (explicitType === 'linear' || (!explicitType && allNumeric)) {
    const nums = values.map(toNumber).filter(isFiniteNumber);
    const domain = niceDomain(nums, { min: options.xMin, max: options.xMax });
    const scale = scaleLinear({ domain, range: [plot.left, plot.right] });
    return {
      scale,
      values: nums,
      ticks: scale.ticks(5),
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
    return options.series.map((series, seriesIndex) => {
      const data = Array.isArray(series.data) && series.data.length ? series.data : sharedData;
      const yAccessor = createAccessor(series.y ?? options.y, 'y');
      return {
        name: series.name ?? `Series ${seriesIndex + 1}`,
        color: series.color,
        seriesIndex,
        rows: buildRows(data, yAccessor),
      };
    });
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
export function renderTopLegend(svg, items, theme, plot) {
  if (!items.length) return;
  const shown = items.slice(0, 8);
  const widths = shown.map((item) => 14 + String(item.label).length * 6.5 + 14);
  const total = widths.reduce((sum, w) => sum + w, 0);
  let x = Math.max(plot.left, plot.right - total);
  const y = 14;
  const legend = append(svg, svgEl('g', { class: 'vd-chart-legend', 'aria-hidden': 'true' }));
  shown.forEach((item, index) => {
    append(
      legend,
      svgEl('rect', {
        x,
        y: y - 8,
        width: 10,
        height: 10,
        rx: 2,
        fill: item.color,
      }),
    );
    append(
      legend,
      setText(
        svgEl('text', {
          x: x + 14,
          y,
          fill: theme.mutedTextColor,
          'font-size': 11,
        }),
        formatCategory(item.label),
      ),
    );
    x += widths[index];
  });
}

export function renderCartesianLegend(svg, items, options, theme, plot) {
  if (!items.length) return;
  if (plot.legendGutter) {
    renderRightLegend(svg, items, theme, plot);
    return;
  }
  renderTopLegend(svg, items, theme, plot);
}

/** Draws the legend in the right-hand gutter that `createSvgShell` reserved for it. */
export function renderRightLegend(svg, items, theme, plot) {
  const shown = items.slice(0, 8);
  renderLegend(svg, shown, (_label, item) => item.color, theme, plot.right + 12, plot.top + 12);
}

export function dataLabelConfig(options) {
  const dl = options.dataLabels;
  if (!dl) return null;
  return typeof dl === 'object' ? dl : {};
}

export function drawDataLabel(svg, x, y, value, cfg, theme, anchor = 'middle') {
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return;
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
      typeof cfg.format === 'function' ? cfg.format(value) : formatNumber(value),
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

export function renderLegend(svg, rows, colorScale, theme, x, y) {
  const legend = append(svg, svgEl('g', { class: 'vd-chart-legend', 'aria-hidden': 'true' }));
  rows.slice(0, 8).forEach((row, index) => {
    const itemY = y + index * 20;
    append(
      legend,
      svgEl('rect', {
        x,
        y: itemY - 9,
        width: 10,
        height: 10,
        rx: 2,
        fill: colorScale(row.label, row),
      }),
    );
    append(
      legend,
      setText(
        svgEl('text', {
          x: x + 16,
          y: itemY,
          fill: theme.mutedTextColor,
          'font-size': 11,
        }),
        formatCategory(row.label),
      ),
    );
  });
}
