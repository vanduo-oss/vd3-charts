<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `gauge` is a built-in chart type (registered from the package entry), so
// `<VdChart type="gauge">` works with no plugin code. `value` is the reading,
// `min`/`max` set the dial range, `thresholds` draws tick marks on the arc.
const completion = 72;
</script>
<template>
  <VdChart
    type="gauge"
    :data="[{ value: completion, max: 100 }]"
    :min="0"
    :max="100"
    :thresholds="[
      { value: 60, color: '#fab005' },
      { value: 85, color: '#20c997' },
    ]"
    label="Completion"
    title="Quarterly completion"
    description="72 of 100 quarterly points reached."
    :height="260"
  />
</template>
