<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `radar` plots one polygon per entry in `series`; each series field defaults
// to its name (`y` overrides), and rows carry the axis labels via `x`/`axis`.
const axes = [
  { axis: 'Speed', A: 80, B: 60 },
  { axis: 'Power', A: 50, B: 90 },
  { axis: 'Range', A: 70, B: 55 },
  { axis: 'Safety', A: 65, B: 75 },
];
</script>
<template>
  <VdChart
    type="radar"
    :data="axes"
    x="axis"
    :series="[
      { name: 'A', y: 'A' },
      { name: 'B', y: 'B' },
    ]"
    title="Model comparison"
    description="Model A leads on speed and range; B on power and safety."
    :height="360"
  />
</template>
