<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `waterfall` stacks deltas from a running total; rows with `total: true`
// restart from zero (start/end bars).
const steps = [
  { label: 'Start', value: 100 },
  { label: 'Sales', value: 45 },
  { label: 'Costs', value: -30 },
  { label: 'Tax', value: -12 },
  { label: 'End', value: 103, total: true },
];
</script>
<template>
  <VdChart
    type="waterfall"
    :data="steps"
    label="label"
    value="value"
    title="Profit walk"
    description="From 100 start to 103 end after sales, costs, and tax."
    :height="320"
  />
</template>
