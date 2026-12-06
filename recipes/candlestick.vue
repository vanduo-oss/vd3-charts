<script setup lang="ts">
import { VdChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// `candlestick` reads open/high/low/close per row; `upColor`/`downColor`
// default to palette entries but can be overridden.
const days = [
  { x: 'Mon', open: 10, high: 15, low: 8, close: 12 },
  { x: 'Tue', open: 12, high: 14, low: 9, close: 10 },
  { x: 'Wed', open: 10, high: 16, low: 9, close: 15 },
  { x: 'Thu', open: 15, high: 17, low: 12, close: 13 },
];
</script>
<template>
  <VdChart
    type="candlestick"
    :data="days"
    x="x"
    open="open"
    high="high"
    low="low"
    close="close"
    title="Daily OHLC"
    description="Wednesday closed at the high; Thursday gave most of it back."
    :height="320"
  />
</template>
