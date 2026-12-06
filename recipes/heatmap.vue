<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `heatmap` renders a categorical x/y grid of rects colored by `value`.
// `colorScale` is a [low, high] sequential pair; it defaults to grid → palette.
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const slots = ['AM', 'PM'];
const cells = days.flatMap((day, di) =>
  slots.map((slot, si) => ({
    x: day,
    y: slot,
    value: ((di * 2 + si * 3) % 9) + 1,
  })),
);
</script>
<template>
  <VdChart
    type="heatmap"
    :data="cells"
    :color-scale="['#e7f5ff', '#1971c2']"
    title="Weekly activity"
    description="Activity per weekday and daypart, darker cells are busier."
    :height="320"
  />
</template>
