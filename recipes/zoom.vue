<script setup lang="ts">
import { useChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// Zoom is an option on cartesian charts: brush-drag selects an x range, the
// wheel zooms around the cursor, +/- keys zoom, 0 resets. `resetZoom()` on the
// core instance (exposed by `useChart`) restores the full domain.
const data = Array.from({ length: 24 }, (_, i) => ({ x: i, y: (i % 5) + 1 }));
const { el, instance } = useChart({
  type: 'line',
  data,
  x: 'x',
  y: 'y',
  zoom: { x: true, brush: true, wheel: true },
  title: 'Brush or scroll to zoom',
});
</script>
<template>
  <div ref="el" style="min-height: 320px"></div>
  <button type="button" @click="instance?.resetZoom()">Reset zoom</button>
</template>
