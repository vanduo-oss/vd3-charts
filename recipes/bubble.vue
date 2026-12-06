<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `bubble` is scatter with a radius: `r` is an accessor (field or function)
// scaled between `minRadius` and `maxRadius`.
const points = [
  { x: 1, y: 2, r: 5 },
  { x: 2, y: 3, r: 40 },
  { x: 3, y: 2.5, r: 18 },
  { x: 4, y: 5, r: 28 },
];
</script>
<template>
  <VdChart
    type="bubble"
    :data="points"
    x="x"
    y="y"
    r="r"
    title="Impact vs effort"
    description="Bubble area scales with the r field."
    :height="320"
  />
</template>
