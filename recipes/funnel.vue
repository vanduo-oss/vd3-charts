<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `funnel` draws centered trapezoids, widest first, with the share of the
// top stage in the data table's percent column.
const stages = [
  { label: 'Visited', value: 1000 },
  { label: 'Signed up', value: 420 },
  { label: 'Activated', value: 250 },
  { label: 'Bought', value: 90 },
];
</script>
<template>
  <VdChart
    type="funnel"
    :data="stages"
    label="label"
    value="value"
    title="Conversion funnel"
    description="1000 visitors narrow to 90 buyers."
    :height="320"
  />
</template>
