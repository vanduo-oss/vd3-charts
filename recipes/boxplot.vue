<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `boxplot` computes the five-number summary (min, Q1, median, Q3, max) from
// the raw `values` array of each row; outliers stay inside the whiskers here.
const groups = [
  { label: 'Control', values: [12, 14, 15, 16, 17, 18, 19, 21] },
  { label: 'Treatment', values: [15, 16, 17, 18, 19, 22, 24, 30] },
];
</script>
<template>
  <VdChart
    type="boxplot"
    :data="groups"
    values="values"
    label="label"
    title="Response by group"
    description="Treatment shifts the median up and widens the upper range."
    :height="320"
  />
</template>
