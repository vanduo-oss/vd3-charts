<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `histogram` bins the `value` field into `bins` buckets (number or explicit
// thresholds array) and renders the counts as bars.
const sample = Array.from({ length: 60 }, (_, i) => ({
  value: Math.round(50 + 30 * Math.sin(i / 5) + (i % 7)),
}));
</script>
<template>
  <VdChart
    type="histogram"
    :data="sample"
    :bins="8"
    title="Score distribution"
    description="Sixty samples binned into eight buckets."
    :height="320"
  />
</template>
