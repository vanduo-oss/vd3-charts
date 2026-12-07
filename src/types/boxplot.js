// `boxplot` chart type — box (Q1–Q3), median line, whiskers (min–max) and
// outliers per category.
//
//   createChart('boxplot', { target, data: [{ label: 'A', values: [1, 2, 9] }] })
//   // or precomputed: { label: 'A', min, q1, median, q3, max }
//
// Raw `values` arrays are summarized with linear-interpolation quartiles.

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
  drawAnnotations,
  drawCartesianAxes,
  renderEmpty,
} from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined)
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  return sorted[base];
}

export function summarize(values) {
  const sorted = values
    .filter(isFiniteNumber)
    .slice()
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  return {
    min: sorted[0],
    q1: quantile(sorted, 0.25),
    median: quantile(sorted, 0.5),
    q3: quantile(sorted, 0.75),
    max: sorted[sorted.length - 1],
    outliers: [],
  };
}

function renderBoxplot(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const data = toArray(options.data);
  const labelAccessor = createAccessor(options.label ?? options.x, 'label');
  const valuesAccessor = createAccessor(options.values, 'values');

  const boxes = [];
  data.forEach((datum, index) => {
    const label = labelAccessor(datum);
    if (label == null) return;
    let stats = null;
    if (Array.isArray(valuesAccessor(datum))) {
      stats = summarize(valuesAccessor(datum).map(toNumber));
    } else {
      const nums = ['min', 'q1', 'median', 'q3', 'max'].map((k) => toNumber(datum?.[k]));
      if (nums.every(isFiniteNumber)) {
        stats = {
          min: nums[0],
          q1: nums[1],
          median: nums[2],
          q3: nums[3],
          max: nums[4],
          outliers: [],
        };
      }
    }
    if (stats) boxes.push({ raw: datum, index, label: String(label), ...stats });
  });

  if (!boxes.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const categories = unique(boxes.map((b) => b.label));
  // RTL mirrors the horizontal axis: categories run right-to-left.
  if (shell.rtl) categories.reverse();
  const allValues = boxes.flatMap((b) => [b.min, b.q1, b.median, b.q3, b.max]);
  const xScale = scaleBand({ domain: categories, range: [plot.left, plot.right], padding: 0.3 });
  const yScales = buildYScales(
    instance,
    plot,
    [{ axis: 'left', rows: allValues.map((y) => ({ y })) }],
    { includeZero: options.yIncludeZero === true },
  );
  const yScale = yScales.left.scale;
  const yTicks = yScales.left.ticks;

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

  const group = marksGroup(svg, 'vd-chart-boxplot', 'box plots');
  const boxWidth = Math.min(48, xScale.bandwidth() * 0.6);
  boxes.forEach((box) => {
    const cx = xScale(box.label) + xScale.bandwidth() / 2;
    const yQ3 = yScale(box.q3);
    const yQ1 = yScale(box.q1);
    const yMed = yScale(box.median);
    const yMin = yScale(box.min);
    const yMax = yScale(box.max);
    if (![cx, yQ3, yQ1, yMed, yMin, yMax].every(isFiniteNumber)) return;
    const color = theme.colors[box.index % theme.colors.length];

    // Whiskers + caps (decorative).
    append(
      group,
      svgEl('line', {
        class: 'vd-chart-boxplot-whisker',
        x1: cx,
        y1: yMax,
        x2: cx,
        y2: yQ3,
        stroke: color,
        'stroke-width': 1.5,
        'aria-hidden': 'true',
      }),
    );
    append(
      group,
      svgEl('line', {
        class: 'vd-chart-boxplot-whisker',
        x1: cx,
        y1: yQ1,
        x2: cx,
        y2: yMin,
        stroke: color,
        'stroke-width': 1.5,
        'aria-hidden': 'true',
      }),
    );
    append(
      group,
      svgEl('line', {
        class: 'vd-chart-boxplot-cap',
        x1: cx - boxWidth / 4,
        y1: yMax,
        x2: cx + boxWidth / 4,
        y2: yMax,
        stroke: color,
        'stroke-width': 1.5,
        'aria-hidden': 'true',
      }),
    );
    append(
      group,
      svgEl('line', {
        class: 'vd-chart-boxplot-cap',
        x1: cx - boxWidth / 4,
        y1: yMin,
        x2: cx + boxWidth / 4,
        y2: yMin,
        stroke: color,
        'stroke-width': 1.5,
        'aria-hidden': 'true',
      }),
    );

    // Box (Q1–Q3) — the interactive mark.
    const rect = svgEl('rect', {
      class: 'vd-chart-boxplot-box',
      x: cx - boxWidth / 2,
      y: yQ3,
      width: boxWidth,
      height: Math.max(1, yQ1 - yQ3),
      fill: color,
      'fill-opacity': 0.35,
      stroke: color,
      'stroke-width': 1.5,
      'aria-roledescription': 'box plot',
      'aria-label': `${box.label}: min ${fmt.number(box.min)}, Q1 ${fmt.number(box.q1)}, median ${fmt.number(box.median)}, Q3 ${fmt.number(box.q3)}, max ${fmt.number(box.max)}`,
    });
    addMark(
      instance,
      group,
      rect,
      options,
      { datum: box.raw, label: box.label, value: box.median, index: box.index },
      `${box.label}: median ${fmt.number(box.median)} (Q1 ${fmt.number(box.q1)} – Q3 ${fmt.number(box.q3)})`,
      typeof options.onBarClick === 'function' ? options.onBarClick : null,
    );
    append(
      group,
      svgEl('line', {
        class: 'vd-chart-boxplot-median',
        x1: cx - boxWidth / 2,
        y1: yMed,
        x2: cx + boxWidth / 2,
        y2: yMed,
        stroke: theme.textColor,
        'stroke-width': 2,
        'aria-hidden': 'true',
      }),
    );
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'boxplot chart data',
    headers: ['Category', 'Min', 'Q1', 'Median', 'Q3', 'Max'],
    rows: boxes.map((b) => [
      b.label,
      fmt.number(b.min),
      fmt.number(b.q1),
      fmt.number(b.median),
      fmt.number(b.q3),
      fmt.number(b.max),
    ]),
  });
}

export const boxplotChartType = { render: renderBoxplot };
