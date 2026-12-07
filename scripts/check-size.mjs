// Gzip size budgets per dist entry, enforced inside `pnpm run release:check`
// (runs after `pnpm build`, before pack-smoke — a breach exits non-zero there).
//
// Budgets are REGRESSION budgets at the 1.2.1 level plus headroom for the
// v2-performance additions (canvas renderer, LTTB, delegation/keyed updates,
// streaming). The aspirational 2.0.0 targets from the design (index ≤ 30 KB,
// core ≤ 26 KB gzip) are noted per entry; bump budgets deliberately per
// release — CI fails on any regression beyond the budget.
//
// 2.0.1 bump (deliberate): the stress-audit fixes (adaptive chrome layout,
// palette precedence, strict date detection, plugin prop parity, canvas
// export/clip) added ~0.6–1.2 KB gzip per entry — index/vue 52→54 KB,
// core 45→47 KB.
// 2.0.2 bump (deliberate): REG-01..REG-04 + residual fixes (base-margin layout
// recompute, null-y guards, vertical -90° rotated ticks, two-way donut legend,
// title ellipsis, funnel/gauge label placement, RTL parity, strict month-name
// date detection, data-label hideOverlap) added ~0.8–1.4 KB gzip per entry —
// core 47→48 KB, index/vue 54→55 KB.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { gzipSync } from 'node:zlib';

const root = process.cwd();

// file -> { budgetBytes, note }
const KB = 1024;
const BUDGETS = [
  // design 2.0.0 target: 30 KB gzip; 1.2.1+v2-perf ≈ 48 KB, v2.0.1 ≈ 52.2 KB, v2.0.2 ≈ 53.8 KB
  { file: 'dist/index.js', budget: 55 * KB },
  { file: 'dist/index.cjs', budget: 55 * KB },
  // design 2.0.0 target: 26 KB gzip; 1.2.1+v2-perf ≈ 41.5 KB, v2.0.1 ≈ 45.7 KB, v2.0.2 ≈ 47.1 KB
  { file: 'dist/core.js', budget: 48 * KB },
  { file: 'dist/core.cjs', budget: 48 * KB },
  { file: 'dist/vue.js', budget: 55 * KB },
  { file: 'dist/vue.cjs', budget: 55 * KB },
  // design target: 6 KB gzip; current ≈ 2 KB
  { file: 'dist/vd3-charts.css', budget: 6 * KB },
];

let failed = false;
console.log('gzip size budgets (dist entries):');
for (const { file, budget } of BUDGETS) {
  const path = resolve(root, file);
  if (!existsSync(path)) {
    console.error(`  MISSING ${file} (run pnpm build first)`);
    failed = true;
    continue;
  }
  const raw = readFileSync(path);
  const gz = gzipSync(raw).length;
  const ok = gz <= budget;
  if (!ok) failed = true;
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'} ${file.padEnd(24)} gzip ${String(gz).padStart(7)} B  (budget ${budget} B, raw ${raw.length} B)`,
  );
}
if (failed) {
  console.error(
    '\ncheck-size: gzip budget breach (or missing dist) — bump budgets deliberately per release, never silently.',
  );
  process.exit(1);
}
console.log('check-size: all gzip budgets satisfied.');
