<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `combo` mixes bar and line series in one cartesian chart; a series with
// `axis: 'right'` is drawn against the secondary y axis configured by
// `yAxisRight` (and can use `yScaleRight`).
const months = [
  { x: 'Jan', revenue: 120, deals: 8 },
  { x: 'Feb', revenue: 180, deals: 12 },
  { x: 'Mar', revenue: 150, deals: 10 },
];
</script>
<template>
  <VdChart
    type="combo"
    :data="months"
    x="x"
    :series="[
      { name: 'Revenue', y: 'revenue', type: 'bar' },
      { name: 'Deals', y: 'deals', type: 'line', axis: 'right' },
    ]"
    :y-axis-right="{ label: 'Deals' }"
    title="Revenue and deals"
    description="Revenue bars on the left axis, deals line on the right axis."
    :height="320"
  />
</template>
