// @vitest-environment jsdom

// DOM-stability pin for the v2-foundation refactor: the golden snapshots in
// fixtures/dom-golden-1x.json were captured from the UNMODIFIED 1.2.1 source.
// Rendering the same option sets through the registry/renderer-wired core must
// produce byte-identical DOM (vd-chart-* classes, attributes, structure).
// Only auto-incremented ids (vd-chart-clip/title/desc-N) are normalized.
//
// v2.0.1 (stress-audit fixes) intentionally added marker classes
// (vd-chart-title-text, vd-chart-axis-label-x, vd-chart-center-label,
// vd-chart-center-sublabel, vd-chart-legend-top/-right) and contrast-aware
// slice label fills; the fixture was regenerated for exactly those additive
// changes (REGEN_GOLDEN=1) — all geometry/attributes of the pinned cases are
// unchanged, which the regenerated file keeps pinning against regressions.

import { writeFileSync } from 'node:fs';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  AreaChart,
  BarChart,
  DonutChart,
  LineChart,
  PieChart,
  ScatterChart,
} from '../../src/core.js';
import type { ChartInstance } from '../../src/core.js';
import golden from './fixtures/dom-golden-1x.json';

const instances: ChartInstance[] = [];

function el(): HTMLDivElement {
  const d = document.createElement('div');
  document.body.appendChild(d);
  return d;
}

function normalize(html: string): string {
  return html
    .replace(/vd-chart-(clip|title|desc)-\d+/g, 'vd-chart-$1-N')
    .replace(/url\(#vd-chart-clip-\d+\)/g, 'url(#vd-chart-clip-N)');
}

function track(chart: ChartInstance): ChartInstance {
  instances.push(chart);
  return chart;
}

let prevTz: string | undefined;

beforeEach(() => {
  prevTz = process.env.TZ;
  process.env.TZ = 'Europe/Helsinki';
});

afterEach(() => {
  instances.splice(0).forEach((chart) => chart.destroy());
  document.body.replaceChildren();
  if (prevTz === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = prevTz;
  }
});

const CASES: Array<[string, (target: HTMLDivElement) => void]> = [
  [
    'bar-full',
    (t) =>
      track(
        BarChart({
          target: t,
          data: [
            { cat: 'a', val: 3, grp: 'x' },
            { cat: 'b', val: 7, grp: 'y' },
            { cat: 'c', val: 5, grp: 'x' },
          ],
          x: 'cat',
          y: 'val',
          color: 'grp',
          title: 'Sales',
          description: 'desc',
          ariaLabel: 'aria',
          width: 640,
          height: 360,
          margin: { top: 30, right: 20, bottom: 50, left: 60 },
          legend: { position: 'right' },
          dataLabels: true,
          annotations: [{ y: 4, label: 'target' }],
          barPadding: 0.3,
          xAxis: { label: 'Cat' },
          yAxis: { label: 'Val' },
          yTickCount: 4,
          tooltip: (d) => `${(d as { cat: string }).cat}`,
          onBarClick: () => {},
        }),
      ),
  ],
  [
    'bar-multi',
    (t) =>
      track(
        BarChart({
          target: t,
          width: 640,
          height: 360,
          series: [
            {
              name: 'A',
              data: [
                { x: 'p', y: 1 },
                { x: 'q', y: 2 },
              ],
              color: '#111111',
            },
            {
              name: 'B',
              data: [
                { x: 'p', y: 3 },
                { x: 'q', y: 4 },
              ],
            },
          ],
          x: 'x',
          y: 'y',
          title: 'Multi',
        }),
      ),
  ],
  [
    'line-full',
    (t) =>
      track(
        LineChart({
          target: t,
          data: [
            { x: 0, y: 1 },
            { x: 1, y: 3 },
            { x: 2, y: 2 },
          ],
          x: 'x',
          y: 'y',
          width: 640,
          height: 360,
          stroke: '#e03131',
          strokeWidth: 3,
          pointRadius: 5,
          pointFill: '#1971c2',
          points: true,
          dataLabels: { format: (v: number) => `#${v}` },
          title: 'Line',
          legend: true,
          annotations: [{ x: 1, label: 'mid' }],
        }),
      ),
  ],
  [
    'area-time',
    (t) =>
      track(
        AreaChart({
          target: t,
          data: [
            { d: '2024-01-01', v: 2 },
            { d: '2024-02-01', v: 5 },
            { d: '2024-03-01', v: 3 },
          ],
          x: 'd',
          y: 'v',
          width: 640,
          height: 360,
          fill: '#fcc419',
          fillOpacity: 0.4,
          title: 'Area',
        }),
      ),
  ],
  [
    'scatter-full',
    (t) =>
      track(
        ScatterChart({
          target: t,
          data: [
            { x: 1, y: 2, c: 'u' },
            { x: 3, y: 4, c: 'v' },
          ],
          x: 'x',
          y: 'y',
          color: 'c',
          width: 640,
          height: 360,
          pointRadius: 6,
          pointOpacity: 0.5,
          legend: true,
          title: 'Scatter',
        }),
      ),
  ],
  [
    'donut-full',
    (t) =>
      track(
        DonutChart({
          target: t,
          data: [
            { label: 'A', value: 40 },
            { label: 'B', value: 60 },
          ],
          label: 'label',
          value: 'value',
          width: 640,
          height: 360,
          centerLabel: '100%',
          centerSubLabel: 'total',
          legend: { position: 'right' },
          dataLabels: true,
          title: 'Donut',
        }),
      ),
  ],
  [
    'pie-full',
    (t) =>
      track(
        PieChart({
          target: t,
          data: [
            { label: 'A', value: 30 },
            { label: 'B', value: 70 },
          ],
          label: 'label',
          value: 'value',
          width: 640,
          height: 360,
          legend: true,
          title: 'Pie',
        }),
      ),
  ],
  [
    'bar-empty',
    (t) => track(BarChart({ target: t, data: [], x: 'cat', y: 'val', width: 640, height: 360 })),
  ],
];

const REGEN = process.env.REGEN_GOLDEN === '1';
const regen: Record<string, string> = {};

describe('DOM stability — 1.x options render identical structure through the v2 core', () => {
  for (const [name, render] of CASES) {
    it(`${name} matches the golden snapshot`, () => {
      const t = el();
      render(t);
      const html = normalize(t.innerHTML);
      if (REGEN) regen[name] = html;
      else expect(html).toBe(golden[name as keyof typeof golden]);
      t.remove();
    });
  }

  it('bar-update (update() re-render) matches the golden snapshot', () => {
    const t = el();
    const chart = track(BarChart({ target: t, data: [{ cat: 'a', val: 3 }], x: 'cat', y: 'val' }));
    chart.update({ data: [{ cat: 'z', val: 9 }], title: 'Upd' });
    const html = normalize(t.innerHTML);
    if (REGEN) regen['bar-update'] = html;
    else expect(html).toBe(golden['bar-update']);
    t.remove();
  });

  afterAll(() => {
    if (REGEN) {
      // vitest runs with the repo root as cwd.
      writeFileSync(
        'tests/charts/fixtures/dom-golden-1x.json',
        `${JSON.stringify(regen, null, 2)}\n`,
      );
      process.stdout.write('regenerated fixtures/dom-golden-1x.json\n');
    }
  });
});
