// `heatmap` chart type — categorical x/y rect grid colored by value.
//
//   createChart('heatmap', { target, data: [{ x: 'Mon', y: 'AM', value: 3 }] })
//
// options: colorScale: [lowColor, highColor] (defaults to grid color → first
// palette color), colorBy accessor override (`value` default).

import {
  append,
  isFiniteNumber,
  parseColor,
  setText,
  svgEl,
  toArray,
  toNumber,
  unique,
} from '../util.js';
import { scaleBand } from '../scales.js';
import {
  createSvgShell,
  drawAxisLine,
  planXTickLabels,
  renderEmpty,
  XTICK_ROTATE_DEG,
} from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

function mixColor(low, high, t) {
  // parseColor handles #rgb, #rrggbb, rgb()/rgba() — non-hex inputs used to
  // collapse every cell to the solid `high` color.
  const a = parseColor(low);
  const b = parseColor(high);
  if (!a || !b) return high;
  const c = {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  };
  return `rgb(${c.r}, ${c.g}, ${c.b})`;
}

function renderHeatmap(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const data = toArray(options.data);
  const rows = data
    .map((datum, index) => ({
      raw: datum,
      index,
      x: datum?.x ?? datum?.col ?? datum?.[0],
      y: datum?.y ?? datum?.row ?? datum?.[1],
      value: toNumber(datum?.value ?? datum?.[2]),
    }))
    .filter((row) => row.x != null && row.y != null && isFiniteNumber(row.value));

  if (!rows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  // RTL mirrors the horizontal axis: categories run right-to-left.
  const xs = unique(rows.map((r) => String(r.x)));
  if (shell.rtl) xs.reverse();
  const ys = unique(rows.map((r) => String(r.y)));
  const values = rows.map((r) => r.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const colorScale = Array.isArray(options.colorScale) ? options.colorScale : null;
  const low = colorScale?.[0] || theme.gridColor;
  const high = colorScale?.[1] || theme.colors[0];

  const xScale = scaleBand({ domain: xs, range: [plot.left, plot.right], padding: 0.08 });
  const yScale = scaleBand({ domain: ys, range: [plot.top, plot.bottom], padding: 0.08 });
  const cellW = xScale.bandwidth();
  const cellH = yScale.bandwidth();

  // Axes (band on both sides). X labels go through the shared collision
  // planner (thinning / truncation / rotation) like cartesian charts.
  const axisGroup = append(svg, svgEl('g', { class: 'vd-chart-axes', 'aria-hidden': 'true' }));
  const xTickInfos = xs.map((x) => ({ x: xScale(x) + cellW / 2, label: String(x) }));
  const plannedX = planXTickLabels(
    xTickInfos.map((t) => t.label),
    xTickInfos.map((t) => t.x),
    plot,
    size,
  );
  plannedX.forEach((p) => {
    const info = xTickInfos[p.index];
    append(
      axisGroup,
      svgEl('line', {
        x1: info.x,
        y1: plot.bottom,
        x2: info.x,
        y2: plot.bottom + 5,
        stroke: theme.axisColor,
        'stroke-width': 1,
      }),
    );
    const attrs = {
      class: 'vd-chart-tick-x',
      x: info.x,
      y: plot.bottom + 20,
      fill: theme.mutedTextColor,
      'font-size': 11,
      'text-anchor': p.anchor,
    };
    if (p.rotate) attrs.transform = `rotate(${XTICK_ROTATE_DEG} ${info.x} ${plot.bottom + 20})`;
    append(axisGroup, setText(svgEl('text', attrs), p.label));
  });
  ys.forEach((y) => {
    const cy = yScale(y) + cellH / 2;
    append(
      axisGroup,
      svgEl('line', {
        x1: plot.left - 5,
        y1: cy,
        x2: plot.left,
        y2: cy,
        stroke: theme.axisColor,
        'stroke-width': 1,
      }),
    );
    append(
      axisGroup,
      setText(
        svgEl('text', {
          class: 'vd-chart-tick-y',
          x: plot.left - 10,
          y: cy + 4,
          fill: theme.mutedTextColor,
          'font-size': 11,
          'text-anchor': 'end',
        }),
        String(y),
      ),
    );
  });
  drawAxisLine(axisGroup, plot.left, plot.bottom, plot.right, plot.bottom, theme);
  drawAxisLine(axisGroup, plot.left, plot.top, plot.left, plot.bottom, theme);

  const group = marksGroup(svg, 'vd-chart-heatmap', 'heatmap cells');
  rows.forEach((row) => {
    const x = xScale(String(row.x));
    const y = yScale(String(row.y));
    if (!isFiniteNumber(x) || !isFiniteNumber(y)) return;
    const t = (row.value - min) / span;
    const rect = svgEl('rect', {
      class: 'vd-chart-heat-cell',
      x,
      y,
      width: cellW,
      height: cellH,
      rx: 2,
      fill: mixColor(low, high, t),
      'aria-roledescription': 'heatmap cell',
      'aria-label': `${String(row.x)}, ${String(row.y)}: ${fmt.number(row.value)}`,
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
        value: row.value,
        label: `${String(row.x)}, ${String(row.y)}`,
        index: row.index,
      },
      `${String(row.x)}, ${String(row.y)}: ${fmt.number(row.value)}`,
      typeof options.onBarClick === 'function' ? options.onBarClick : null,
    );
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'heatmap chart data',
    headers: [options.xAxis?.label || 'X', options.yAxis?.label || 'Y', 'Value'],
    rows: rows.map((r) => [String(r.x), String(r.y), fmt.number(r.value)]),
  });
}

export const heatmapChartType = { render: renderHeatmap };
