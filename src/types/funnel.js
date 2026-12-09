// `funnel` chart type — centered trapezoid segments, width ∝ value.
//
//   createChart('funnel', {
//     target,
//     data: [{ label: 'Visited', value: 1000 }, { label: 'Signed up', value: 400 }],
//   })

import {
  append,
  createAccessor,
  isFiniteNumber,
  setText,
  svgEl,
  toArray,
  toNumber,
} from '../util.js';
import { CHAR_W_LABEL, contrastFill, createSvgShell, renderEmpty } from '../chrome.js';
import { addMark, finishChart, fmtOf, marksGroup } from './shared.js';

/** Ellipsis-truncate a label to `maxChars` (keeps at least 2 chars). */
function truncate(text, maxChars) {
  const s = String(text);
  return s.length <= maxChars ? s : `${s.slice(0, Math.max(1, maxChars - 1))}…`;
}

function renderFunnel(instance) {
  const shell = createSvgShell(instance);
  const { svg, size, theme, plot } = shell;
  const options = instance.options;
  const fmt = fmtOf(instance);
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
    .filter((row) => row.label != null && isFiniteNumber(row.value) && row.value >= 0)
    .sort((a, b) => b.value - a.value);

  if (!rows.length) {
    renderEmpty(svg, size, theme, 'No data', instance);
    return;
  }

  const max = rows[0].value || 1;
  const cx = (plot.left + plot.right) / 2;
  const top = plot.top + 4;
  const bottom = plot.bottom - 4;
  const maxHalfWidth = Math.min((plot.right - plot.left) / 2 - 8, 160);
  const segHeight = (bottom - top) / rows.length;

  const group = marksGroup(svg, 'vd-chart-funnel', 'funnel segments');
  let prevValue = max;
  rows.forEach((row, index) => {
    const y0 = top + index * segHeight;
    const y1 = y0 + segHeight - 2;
    const topHalf = (prevValue / max) * maxHalfWidth;
    const bottomHalf = (row.value / max) * maxHalfWidth;
    const color = theme.colors[index % theme.colors.length];
    const d = [
      `M${cx - topHalf},${y0}`,
      `L${cx + topHalf},${y0}`,
      `L${cx + bottomHalf},${y1}`,
      `L${cx - bottomHalf},${y1}`,
      'Z',
    ].join(' ');
    const path = svgEl('path', {
      class: 'vd-chart-funnel-segment',
      d,
      fill: color,
      'fill-opacity': 0.85,
      stroke: theme.backgroundColor,
      'stroke-width': 1.5,
      'aria-roledescription': 'funnel segment',
      'aria-label': `${String(row.label)}: ${fmt.number(row.value)} (${Math.round((row.value / max) * 100)}%)`,
    });
    addMark(
      instance,
      group,
      path,
      options,
      { datum: row.raw, label: row.label, value: row.value, index: row.index },
      `${String(row.label)}: ${fmt.number(row.value)} (${Math.round((row.value / max) * 100)}%)`,
      typeof options.onSliceClick === 'function' ? options.onSliceClick : null,
    );
    // Stage label: centered inside the trapezoid with a fill that contrasts
    // the segment when it fits; otherwise moved outside the right edge (left
    // when the right side is too narrow) in the theme text color, truncated
    // to the remaining space — so no label ever renders invisibly (1:1
    // contrast against the card background) or clipped.
    const text = `${String(row.label)} ${fmt.number(row.value)}`;
    const estW = text.length * CHAR_W_LABEL;
    const usable = 2 * Math.min(topHalf, bottomHalf) - 8;
    const labelY = (y0 + y1) / 2 + 4;
    if (estW <= usable) {
      append(
        svg,
        setText(
          svgEl('text', {
            class: 'vd-chart-funnel-label',
            x: cx,
            y: labelY,
            fill: contrastFill(color, theme),
            'font-size': 11,
            'font-weight': 600,
            'text-anchor': 'middle',
            'pointer-events': 'none',
            'aria-hidden': 'true',
          }),
          text,
        ),
      );
    } else {
      // The label doesn't fit inside the trapezoid. Moving it outside only
      // helps when the outside room fits MORE characters than the inside —
      // on wide top stages of a narrow plot the outside room can be ~12 px
      // (truncating to "O…"), so the label stays INSIDE and truncates to the
      // usable trapezoid width instead.
      const maxHalf = Math.max(topHalf, bottomHalf);
      const rightRoom = plot.right - (cx + maxHalf + 6);
      const leftRoom = cx - maxHalf - 6 - plot.left;
      const outsideRight = rightRoom >= leftRoom;
      const room = Math.max(0, (outsideRight ? rightRoom : leftRoom) - 4);
      const outsideChars = Math.floor(room / CHAR_W_LABEL);
      const insideChars = Math.max(2, Math.floor(usable / CHAR_W_LABEL));
      if (outsideChars > insideChars) {
        append(
          svg,
          setText(
            svgEl('text', {
              class: 'vd-chart-funnel-label vd-chart-funnel-label-outside',
              x: outsideRight ? cx + maxHalf + 6 : cx - maxHalf - 6,
              y: labelY,
              fill: theme.textColor,
              'font-size': 11,
              'font-weight': 600,
              'text-anchor': outsideRight ? 'start' : 'end',
              'pointer-events': 'none',
              'aria-hidden': 'true',
            }),
            truncate(text, Math.max(2, outsideChars)),
          ),
        );
      } else {
        append(
          svg,
          setText(
            svgEl('text', {
              class: 'vd-chart-funnel-label',
              x: cx,
              y: labelY,
              fill: contrastFill(color, theme),
              'font-size': 11,
              'font-weight': 600,
              'text-anchor': 'middle',
              'pointer-events': 'none',
              'aria-hidden': 'true',
            }),
            truncate(text, insideChars),
          ),
        );
      }
    }
    prevValue = row.value;
  });

  finishChart(instance, svg, group, {
    caption: options.title || options.ariaLabel || 'funnel chart data',
    headers: ['Stage', 'Value', 'Share'],
    rows: rows.map((r) => [
      String(r.label),
      fmt.number(r.value),
      `${Math.round((r.value / max) * 100)}%`,
    ]),
  });
}

export const funnelChartType = { render: renderFunnel };
