// `histogram` chart type — auto-binned numeric distribution as bars.
//
//   createChart('histogram', { target, data: [{ value: 3.2 }, ...], bins: 8 })
//   // bins: number (default 10) or explicit number[] thresholds
//
// The value accessor is `options.value` / `options.x` (default `value`, falling
// back to `x`).

import { createAccessor, isFiniteNumber, svgEl, toArray, toNumber } from '../util.js';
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

export function computeBins(values, bins) {
  const nums = values.filter(isFiniteNumber);
  if (!nums.length) return [];
  let thresholds;
  if (Array.isArray(bins) && bins.length >= 2) {
    thresholds = bins
      .map(Number)
      .filter(isFiniteNumber)
      .sort((a, b) => a - b);
  } else {
    const count = Math.max(1, Math.floor(Number(bins) || 10));
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    if (min === max) return [{ x0: min - 0.5, x1: max + 0.5, count: nums.length }];
    const step = (max - min) / count;
    thresholds = [];
    for (let i = 0; i <= count; i += 1) thresholds.push(min + i * step);
  }
  const result = [];
  for (let i = 0; i < thresholds.length - 1; i += 1) {
    result.push({
      x0: thresholds[i],
      x1: thresholds[i + 1],
      count: 0,
      last: i === thresholds.length - 2,
    });
  }
  nums.forEach((v) => {
    for (const bin of result) {
      if (v >= bin.x0 && (v < bin.x1 || (bin.last && v <= bin.x1))) {
        bin.count += 1;
        break;
      }
    }
  });
  return result;
}

function renderHistogram(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const data = toArray(options.data);
  const valueAccessor = createAccessor(
    options.value ?? options.x ?? 'value',
    options.x ? 'x' : 'value',
  );
  const values = data.map((d) => toNumber(valueAccessor(d)));
  const bins = computeBins(values, options.bins ?? 10);

  if (!bins.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  // RTL mirrors the horizontal axis: bins run right-to-left (reverse the bins
  // themselves so each bar keeps its own label).
  const ordered = shell.rtl ? bins.slice().reverse() : bins;
  const labels = ordered.map((b) => `${fmt.number(b.x0)}–${fmt.number(b.x1)}`);
  const xScale = scaleBand({ domain: labels, range: [plot.left, plot.right], padding: 0.08 });
  const yScales = buildYScales(
    instance,
    plot,
    [{ axis: 'left', rows: bins.map((b) => ({ y: b.count })) }],
    { includeZero: true },
  );
  const yScale = yScales.left.scale;
  const yTicks = yScales.left.ticks;

  drawCartesianAxes(svg, {
    plot,
    xScale,
    yScale,
    xTicks: labels,
    yTicks,
    theme,
    options,
    categoricalX: true,
    size,
    fmt,
    rtl: shell.rtl,
  });
  drawAnnotations(svg, options, plot, xScale, yScale, theme, instance.clipId);

  const group = marksGroup(svg, 'vd-chart-histogram', 'histogram bins');
  const baseline = yScale(Math.min(Math.max(0, yScales.left.domain[0]), yScales.left.domain[1]));
  const dataLabels = dataLabelConfig(options);
  ordered.forEach((bin, index) => {
    const x = xScale(labels[index]);
    const y = yScale(bin.count);
    if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(baseline)) return;
    const rectY = Math.min(y, baseline);
    const rect = svgEl('rect', {
      class: 'vd-chart-bar vd-chart-hist-bar',
      x,
      y: rectY,
      width: xScale.bandwidth(),
      height: Math.max(1, Math.abs(baseline - y)),
      rx: 2,
      fill: theme.colors[0],
      'aria-roledescription': 'histogram bin',
      'aria-label': `${labels[index]}: ${fmt.number(bin.count)}`,
    });
    addMark(
      instance,
      group,
      rect,
      options,
      {
        datum: { bin: labels[index], count: bin.count },
        label: labels[index],
        value: bin.count,
        index,
      },
      `${labels[index]}: ${fmt.number(bin.count)}`,
      typeof options.onBarClick === 'function' ? options.onBarClick : null,
    );
    if (dataLabels) {
      drawDataLabel(
        svg,
        x + xScale.bandwidth() / 2,
        rectY - 4,
        bin.count,
        dataLabels,
        theme,
        'middle',
        fmt,
      );
    }
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'histogram chart data',
    headers: [options.xAxis?.label || 'Bin', options.yAxis?.label || 'Count'],
    rows: bins.map((b, i) => [labels[i], fmt.number(b.count)]),
  });
}

export const histogramChartType = { defaults: { bins: 10 }, render: renderHistogram };
