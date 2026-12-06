<script setup lang="ts">
import { ref } from 'vue';
import { useChart } from '@vanduo-oss/vd3-charts';
import '@vanduo-oss/vd3-charts/css';

// Every core instance can export itself: toSVG() (standalone svg string),
// toCSV() (the same data as the accessible table), toPNG() (rasterized, async).
const data = [
  { month: 'Jan', value: 120 },
  { month: 'Feb', value: 180 },
  { month: 'Mar', value: 150 },
];
const { el, instance } = useChart({
  type: 'bar',
  data,
  x: 'month',
  y: 'value',
  title: 'Export me',
});
const message = ref('');

function download(name: string, href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
}
function asSvg() {
  const svg = instance.value?.toSVG() ?? '';
  message.value = `SVG: ${svg.length} chars`;
  download('chart.svg', `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}
function asCsv() {
  message.value = instance.value?.toCSV() ?? '';
}
async function asPng() {
  const url = await instance.value?.toPNG();
  if (url) download('chart.png', url);
}
</script>
<template>
  <div ref="el" style="min-height: 320px"></div>
  <button type="button" @click="asSvg">SVG</button>
  <button type="button" @click="asCsv">CSV</button>
  <button type="button" @click="asPng">PNG</button>
  <p aria-live="polite">{{ message }}</p>
</template>
