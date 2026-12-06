<script setup lang="ts">
import { VdChart, registerChartType, type ChartInstance } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// Register a custom chart type once at module scope. The render function
// receives the ChartInstance and owns the target DOM (shell, marks, table).
// `type` resolution is registry → built-ins → BarChart fallback, so
// `<VdChart type="meter">` below renders through this plugin and unknown
// types still fall back to a bar chart.
registerChartType('meter', {
  render(instance: ChartInstance) {
    const el = instance.target as HTMLElement;
    const options = instance.options as { data?: Array<{ value: number }> };
    const rows = Array.isArray(options.data) ? options.data : [{ value: 0 }];
    const ratio = Math.max(0, Math.min(1, Number(rows[0]?.value ?? 0) / 100));
    const NS = 'http://www.w3.org/2000/svg';
    const arc = (r: number, sweep: number) => {
      const a0 = Math.PI;
      const a1 = Math.PI * (1 + sweep);
      const x0 = 100 + r * Math.cos(a0);
      const y0 = 100 + r * Math.sin(a0);
      const x1 = 100 + r * Math.cos(a1);
      const y1 = 100 + r * Math.sin(a1);
      return `M${x0},${y0} A${r},${r} 0 ${sweep > 0.5 ? 1 : 0} 1 ${x1},${y1}`;
    };

    el.innerHTML = '';
    el.classList.add('vd-chart-root', `vd-chart-${instance.kind}`);
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'vd-chart-svg');
    svg.setAttribute('viewBox', '0 0 200 120');
    svg.setAttribute('width', '320');
    svg.setAttribute('height', '192');
    svg.setAttribute('role', 'graphics-document document');
    svg.setAttribute('aria-roledescription', 'meter chart');
    svg.setAttribute('aria-label', `Meter: ${Math.round(ratio * 100)}%`);

    const bg = document.createElementNS(NS, 'path');
    bg.setAttribute('d', arc(80, 1));
    bg.setAttribute('fill', 'none');
    bg.setAttribute('stroke', 'var(--vd-border-color, #e9ecef)');
    bg.setAttribute('stroke-width', '16');
    const fg = document.createElementNS(NS, 'path');
    fg.setAttribute('d', arc(80, ratio));
    fg.setAttribute('fill', 'none');
    fg.setAttribute('stroke', 'var(--vd-color-primary, #5c7cfa)');
    fg.setAttribute('stroke-width', '16');
    const label = document.createElementNS(NS, 'text');
    label.setAttribute('x', '100');
    label.setAttribute('y', '92');
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('font-size', '28');
    label.setAttribute('font-weight', '700');
    label.textContent = `${Math.round(ratio * 100)}%`;

    svg.append(bg, fg, label);
    el.appendChild(svg);
  },
});
</script>
<template>
  <VdChart type="meter" :data="[{ value: 72 }]" title="Custom meter" :height="220" />
</template>
