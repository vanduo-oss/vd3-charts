// `candlestick` chart type — OHLC bars.
//
//   createChart('candlestick', {
//     target,
//     data: [{ x: '2026-01-01', open: 10, high: 14, low: 9, close: 12 }],
//   })
//   options: open/high/low/close accessors (default field names), upColor /
//   downColor (default palette success/error).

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

function renderCandlestick(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
  const data = toArray(options.data);
  const xAccessor = createAccessor(options.x, 'x');
  const oAccessor = createAccessor(options.open, 'open');
  const hAccessor = createAccessor(options.high, 'high');
  const lAccessor = createAccessor(options.low, 'low');
  const cAccessor = createAccessor(options.close, 'close');

  const rows = data
    .map((datum, index) => ({
      raw: datum,
      index,
      x: xAccessor(datum),
      open: toNumber(oAccessor(datum)),
      high: toNumber(hAccessor(datum)),
      low: toNumber(lAccessor(datum)),
      close: toNumber(cAccessor(datum)),
    }))
    .filter(
      (row) =>
        row.x != null &&
        [row.open, row.high, row.low, row.close].every(isFiniteNumber) &&
        row.high >= row.low,
    );

  if (!rows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const categories = unique(rows.map((r) => String(r.x)));
  // RTL mirrors the horizontal axis: categories run right-to-left.
  if (shell.rtl) categories.reverse();
  const xScale = scaleBand({ domain: categories, range: [plot.left, plot.right], padding: 0.25 });
  const yScales = buildYScales(
    instance,
    plot,
    [{ axis: 'left', rows: rows.flatMap((r) => [{ y: r.high }, { y: r.low }]) }],
    { includeZero: options.yIncludeZero === true },
  );
  const yScale = yScales.left.scale;
  const yTicks = yScales.left.ticks;
  const upColor = options.upColor || theme.colors[2];
  const downColor = options.downColor || theme.colors[4];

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

  const group = marksGroup(svg, 'vd-chart-candlestick', 'candlesticks');
  const bodyWidth = Math.max(2, xScale.bandwidth() * 0.6);
  rows.forEach((row) => {
    const cx = xScale(String(row.x)) + xScale.bandwidth() / 2;
    const yHigh = yScale(row.high);
    const yLow = yScale(row.low);
    const yOpen = yScale(row.open);
    const yClose = yScale(row.close);
    if (![cx, yHigh, yLow, yOpen, yClose].every(isFiniteNumber)) return;
    const up = row.close >= row.open;
    const color = up ? upColor : downColor;

    append(
      group,
      svgEl('line', {
        class: 'vd-chart-candle-wick',
        x1: cx,
        y1: yHigh,
        x2: cx,
        y2: yLow,
        stroke: color,
        'stroke-width': 1.5,
        'aria-hidden': 'true',
      }),
    );

    const body = svgEl('rect', {
      class: 'vd-chart-candle-body',
      x: cx - bodyWidth / 2,
      y: Math.min(yOpen, yClose),
      width: bodyWidth,
      height: Math.max(1, Math.abs(yClose - yOpen)),
      fill: up ? color : theme.backgroundColor,
      stroke: color,
      'stroke-width': 1.5,
      'aria-roledescription': 'candlestick',
      'aria-label': `${String(row.x)}: O ${fmt.number(row.open)} H ${fmt.number(row.high)} L ${fmt.number(row.low)} C ${fmt.number(row.close)}`,
    });
    addMark(
      instance,
      group,
      body,
      options,
      {
        datum: row.raw,
        x: row.x,
        value: row.close,
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        index: row.index,
      },
      `${String(row.x)}: O ${fmt.number(row.open)} H ${fmt.number(row.high)} L ${fmt.number(row.low)} C ${fmt.number(row.close)}`,
      typeof options.onBarClick === 'function' ? options.onBarClick : null,
    );
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'candlestick chart data',
    headers: ['X', 'Open', 'High', 'Low', 'Close'],
    rows: rows.map((r) => [
      String(r.x),
      fmt.number(r.open),
      fmt.number(r.high),
      fmt.number(r.low),
      fmt.number(r.close),
    ]),
  });
}

export const candlestickChartType = { render: renderCandlestick };
