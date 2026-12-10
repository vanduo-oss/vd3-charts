#!/usr/bin/env node
/**
 * Tier 2 Browser Stress & Visual Invariant Audit Runner for @vanduo-oss/vd3-charts.
 *
 * Modes:
 *   node scripts/stress-audit.mjs --full              Full 3-viewport x 2-theme matrix + all interactive probes + screenshots + JSON + SUMMARY.md
 *   node scripts/stress-audit.mjs                     Lightweight local matrix (desktop + narrow, light + dark); screenshots on failure
 *   node scripts/stress-audit.mjs --type=pie          Targeted single-type dev slice
 *   node scripts/stress-audit.mjs --type=funnel,gauge --viewport=narrow --theme=dark
 *
 * Always exits non-zero if any console/page error, Vue warning, or visual/contrast/tooltip/export invariant fails.
 */

import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { URL, URLSearchParams } from 'node:url';

const VIEWPORTS = {
  desktop: { name: 'desktop', width: 1440, height: 900 },
  mobile: { name: 'mobile', width: 375, height: 812 },
  narrow: { name: 'narrow', width: 320, height: 568 },
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function printHelp() {
  console.log(`Usage: node scripts/stress-audit.mjs [options]

Options:
  --full                  Run exhaustive 3-viewport x 2-theme matrix + all interactive probes
                          and always write PNG screenshots, JSON report, and SUMMARY.md
  --type=<t1,t2>          Filter mounted charts & probes by chart type (e.g. --type=pie,donut)
  --section=<s1,s2>       Filter sections: cramped,dashboard,themes,edge,interactive
  --viewport=<v1,v2>      Filter viewports: desktop,mobile,narrow
  --theme=<light,dark>    Filter themes: light,dark
  --screenshots           Always save PNG screenshots (default on --full; failure-only otherwise)
  --no-screenshots        Disable PNG screenshot output
  --out-dir=<dir>         Output directory (default: test-results/stress-audit)
  --json=<file>           JSON report path (default: <out-dir>/stress-audit-report.json)
  --help                  Show this help
`);
}

function parseArgs(argv) {
  const opts = {
    full: false,
    types: null,
    sections: null,
    viewports: null,
    themes: null,
    screenshots: null,
    outDir: path.resolve(process.cwd(), 'test-results/stress-audit'),
    jsonOut: null,
    help: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--full') opts.full = true;
    else if (arg === '--screenshots') opts.screenshots = true;
    else if (arg === '--no-screenshots') opts.screenshots = false;
    else if (arg.startsWith('--type=')) opts.types = splitCsv(arg.slice('--type='.length));
    else if (arg === '--type' && argv[i + 1]) opts.types = splitCsv(argv[++i]);
    else if (arg.startsWith('--section=')) opts.sections = splitCsv(arg.slice('--section='.length));
    else if (arg === '--section' && argv[i + 1]) opts.sections = splitCsv(argv[++i]);
    else if (arg.startsWith('--viewport='))
      opts.viewports = splitCsv(arg.slice('--viewport='.length));
    else if (arg === '--viewport' && argv[i + 1]) opts.viewports = splitCsv(argv[++i]);
    else if (arg.startsWith('--theme=')) opts.themes = splitCsv(arg.slice('--theme='.length));
    else if (arg === '--theme' && argv[i + 1]) opts.themes = splitCsv(argv[++i]);
    else if (arg.startsWith('--out-dir='))
      opts.outDir = path.resolve(process.cwd(), arg.slice('--out-dir='.length));
    else if (arg === '--out-dir' && argv[i + 1])
      opts.outDir = path.resolve(process.cwd(), argv[++i]);
    else if (arg.startsWith('--json='))
      opts.jsonOut = path.resolve(process.cwd(), arg.slice('--json='.length));
    else if (arg === '--json' && argv[i + 1]) opts.jsonOut = path.resolve(process.cwd(), argv[++i]);
  }
  if (opts.screenshots === null) opts.screenshots = opts.full;
  if (!opts.jsonOut) opts.jsonOut = path.join(opts.outDir, 'stress-audit-report.json');
  return opts;
}

function splitCsv(value) {
  return value
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function startStaticServer(rootDir) {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
    const resolved = path.resolve(rootDir, relPath || 'index.html');
    if (resolved !== rootDir && !resolved.startsWith(rootDir + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!existsSync(resolved)) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(readFileSync(resolved));
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function buildWorkbenchUrl(baseUrl, { theme, types, sections }) {
  const params = new URLSearchParams();
  params.set('theme', theme);
  if (types && types.length) params.set('types', types.join(','));
  if (sections && sections.length) {
    const pageSections = sections.filter((s) => s !== 'interactive');
    if (pageSections.length) params.set('sections', pageSections.join(','));
  }
  return `${baseUrl}/tests/e2e/fixtures/stress-workbench.html?${params.toString()}`;
}

function attachListeners(page) {
  const consoleErrors = [];
  const vueWarnings = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') consoleErrors.push(text);
    else if (msg.type() === 'warning' && text.includes('[Vue warn]')) vueWarnings.push(text);
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  return { consoleErrors, vueWarnings, pageErrors };
}

function writeSummaryMarkdown(outDir, report) {
  const lines = [
    '# vd3-charts Stress & Visual Audit Summary',
    '',
    `- Timestamp: ${report.timestamp}`,
    `- Mode: ${report.mode}`,
    `- Scenarios run: ${report.totals.scenariosRun}`,
    `- Chart instances audited: ${report.totals.chartInstancesAudited}`,
    `- Console / page errors: ${report.totals.consoleOrPageErrors}`,
    `- Vue warnings: ${report.totals.vueWarnings}`,
    `- Matrix visual/contrast/a11y violations: ${report.totals.matrixViolations}`,
    `- Interactive probe failures: ${report.totals.interactiveFailures}`,
    '',
    '## Matrix Scorecard',
    '',
    '| Viewport | Theme | Charts | Overlaps | Clipped Text | Clipped Marks | Overflow | Non-Mark Contrast | On-Mark Contrast | A11y | Errors |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];
  for (const s of report.scenarios) {
    lines.push(
      `| ${s.viewport} | ${s.theme} | ${s.summary.chartCount} | ${s.summary.chartsWithTextOverlaps} | ${s.summary.chartsWithClippedText} | ${s.summary.chartsWithClippedMarks} | ${s.summary.chartsWithContainerOverflow + (s.summary.horizontalPageOverflowPx > 1 ? 1 : 0)} | ${s.summary.chartsWithLowContrastNonMark} | ${s.summary.chartsWithLowContrastOnMark} | ${s.summary.chartsWithA11yIssues} | ${s.consoleErrors.length + s.pageErrors.length + s.vueWarnings.length} |`,
    );
  }
  lines.push('', '## Interactive Probes', '');
  for (const [name, probe] of Object.entries(report.interactive)) {
    lines.push(
      `- **${name}**: ${probe.ok ? 'PASS' : `FAIL (${probe.failures?.length || 1} issue(s))`}`,
    );
  }
  if (report.screenshots.length > 0) {
    lines.push('', '## Generated Screenshots', '');
    for (const shot of report.screenshots) {
      lines.push(`- ${path.relative(process.cwd(), shot)}`);
    }
  }
  lines.push('');
  writeFileSync(path.join(outDir, 'SUMMARY.md'), lines.join('\n'));
}

async function run() {
  const opts = parseArgs(process.argv);
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  const rootDir = process.cwd();
  if (!existsSync(path.join(rootDir, 'dist/index.js'))) {
    console.error('stress-audit: dist/index.js not found — run `pnpm run build` first.');
    process.exit(1);
  }

  const viewportNames =
    opts.viewports || (opts.full ? ['desktop', 'mobile', 'narrow'] : ['desktop', 'narrow']);
  for (const v of viewportNames) {
    if (!VIEWPORTS[v]) {
      console.error(`Unknown viewport "${v}". Valid: ${Object.keys(VIEWPORTS).join(', ')}`);
      process.exit(1);
    }
  }
  const themes = opts.themes || ['light', 'dark'];
  const runInteractive = !opts.sections || opts.sections.includes('interactive');
  const runMatrixPages = !opts.sections || opts.sections.some((s) => s !== 'interactive');

  if (opts.screenshots || opts.full) {
    mkdirSync(opts.outDir, { recursive: true });
  }

  const { server, baseUrl } = await startStaticServer(rootDir);
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const report = {
    timestamp: new Date().toISOString(),
    mode: opts.full ? 'full' : opts.types ? `targeted(${opts.types.join(',')})` : 'standard',
    filters: {
      types: opts.types,
      sections: opts.sections,
      viewports: viewportNames,
      themes,
    },
    scenarios: [],
    interactive: {},
    screenshots: [],
    totals: {},
  };

  try {
    // 1. Viewport x Theme matrix
    if (runMatrixPages) {
      for (const vpKey of viewportNames) {
        const vp = VIEWPORTS[vpKey];
        for (const theme of themes) {
          const context = await browser.newContext({
            viewport: { width: vp.width, height: vp.height },
            deviceScaleFactor: 2,
          });
          const page = await context.newPage();
          const logs = attachListeners(page);
          const url = buildWorkbenchUrl(baseUrl, {
            theme,
            types: opts.types,
            sections: opts.sections,
          });
          await page.goto(url, { waitUntil: 'networkidle' });
          await page.waitForFunction(() => window.__ready === true);
          await page.evaluate(() => window.__workbench.settle());

          const audit = await page.evaluate(() => window.__workbench.auditPage());
          const hasFailure =
            logs.consoleErrors.length > 0 ||
            logs.vueWarnings.length > 0 ||
            logs.pageErrors.length > 0 ||
            audit.violations.length > 0;

          let screenshotPath = null;
          if (opts.screenshots || (opts.screenshots !== false && hasFailure)) {
            mkdirSync(opts.outDir, { recursive: true });
            screenshotPath = path.join(opts.outDir, `${vp.name}-${theme}.png`);
            await page.screenshot({ path: screenshotPath, fullPage: true });
            report.screenshots.push(screenshotPath);
          }

          report.scenarios.push({
            viewport: `${vp.name} (${vp.width}x${vp.height})`,
            theme,
            consoleErrors: logs.consoleErrors,
            vueWarnings: logs.vueWarnings,
            pageErrors: logs.pageErrors,
            screenshot: screenshotPath,
            summary: audit.summary,
            violations: audit.violations,
          });
          await context.close();
        }
      }
    }

    // 2. Interactive Probes
    if (runInteractive) {
      // Probe A: Dense Dashboard Extreme + dataLabels + 4-col + 3-pass REG-01 theme stability
      const includeDashProbe =
        !opts.sections ||
        opts.sections.includes('dashboard') ||
        opts.sections.includes('interactive');
      if (includeDashProbe) {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 },
          deviceScaleFactor: 2,
        });
        const page = await context.newPage();
        const logs = attachListeners(page);
        const url = buildWorkbenchUrl(baseUrl, {
          theme: 'light',
          types: opts.types,
          sections: ['dashboard'],
        });
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.waitForFunction(() => window.__ready === true);
        await page.evaluate(() =>
          window.__workbench.setDashboard({ labelMode: 'extreme', dataLabels: true, cols: 4 }),
        );
        const r1 = await page.evaluate(() => window.__workbench.auditPage());
        const failures = [];
        if (r1.violations.length > 0)
          failures.push({ phase: 'render1-light', violations: r1.violations });

        if (opts.screenshots || r1.violations.length > 0) {
          mkdirSync(opts.outDir, { recursive: true });
          const p = path.join(opts.outDir, 'desktop-light_dashboard-extreme-4col.png');
          await page.screenshot({ path: p, fullPage: true });
          report.screenshots.push(p);
        }

        await page.evaluate(() => window.__workbench.setTheme('dark'));
        const r2 = await page.evaluate(() => window.__workbench.auditPage());
        if (r2.violations.length > 0)
          failures.push({ phase: 'render2-dark', violations: r2.violations });

        if (opts.screenshots || r2.violations.length > 0) {
          mkdirSync(opts.outDir, { recursive: true });
          const p = path.join(opts.outDir, 'desktop-dark_dashboard-extreme-4col.png');
          await page.screenshot({ path: p, fullPage: true });
          report.screenshots.push(p);
        }

        await page.evaluate(() => window.__workbench.setTheme('light'));
        const r3 = await page.evaluate(() => window.__workbench.auditPage());
        if (r3.violations.length > 0)
          failures.push({ phase: 'render3-light', violations: r3.violations });

        for (let i = 0; i < r1.charts.length; i += 1) {
          const b1 = JSON.stringify(r1.charts[i].plotBox);
          const b2 = JSON.stringify(r2.charts[i]?.plotBox);
          const b3 = JSON.stringify(r3.charts[i]?.plotBox);
          if (b1 !== b2 || b1 !== b3) {
            failures.push({
              phase: 'reg01-plotBox-drift',
              testId: r1.charts[i].testId,
              r1: b1,
              r2: b2,
              r3: b3,
            });
          }
        }
        if (logs.consoleErrors.length || logs.vueWarnings.length || logs.pageErrors.length) {
          failures.push({ phase: 'logs', ...logs });
        }
        report.interactive.denseDashboardExtreme4Col = {
          ok: failures.length === 0,
          chartCount: r1.summary.chartCount,
          failures,
        };
        await context.close();
      }

      // Probe B: REG-04 Two-Way Legend Toggle (donut, pie, radar)
      {
        const context = await browser.newContext({
          viewport: { width: 1280, height: 800 },
          deviceScaleFactor: 2,
        });
        const page = await context.newPage();
        const logs = attachListeners(page);
        const url = buildWorkbenchUrl(baseUrl, {
          theme: 'light',
          types: opts.types,
          sections: ['cramped'],
        });
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.waitForFunction(() => window.__ready === true);
        const failures = [];
        const checked = [];

        const toggleTargets = [
          { testId: 'cramped-donut', markSelector: 'path.vd-chart-slice', hideAllTest: true },
          { testId: 'cramped-pie', markSelector: 'path.vd-chart-slice', hideAllTest: true },
          {
            testId: 'cramped-radar',
            markSelector: 'path.vd-chart-radar-polygon',
            hideAllTest: false,
          },
        ];

        for (const t of toggleTargets) {
          const card = page.locator(`[data-testid="${t.testId}"]`);
          if ((await card.count()) === 0) continue;
          checked.push(t.testId);
          const items = card.locator('.vd-chart-legend-item');
          const itemCount = await items.count();
          const marksBefore = await card.locator(t.markSelector).count();
          if (itemCount < 2 || marksBefore < 2) {
            failures.push({
              testId: t.testId,
              reason: `unexpected counts items=${itemCount} marks=${marksBefore}`,
            });
            continue;
          }
          await items.first().locator('rect').click();
          const marksAfterOne = await card.locator(t.markSelector).count();
          const itemsAfterOne = await items.count();
          if (marksAfterOne >= marksBefore || itemsAfterOne !== itemCount) {
            failures.push({
              testId: t.testId,
              reason: `toggle 1 failed: marks ${marksBefore}->${marksAfterOne}, legend ${itemCount}->${itemsAfterOne}`,
            });
          }
          if (t.hideAllTest) {
            for (let k = 1; k < itemCount; k += 1) {
              await items.nth(k).locator('rect').click();
            }
            const emptyVisible = await card.locator('.vd-chart-empty').isVisible();
            const itemsAtEmpty = await items.count();
            if (!emptyVisible || itemsAtEmpty !== itemCount) {
              failures.push({
                testId: t.testId,
                reason: `hide-all failed: emptyVisible=${emptyVisible} legend=${itemsAtEmpty}`,
              });
            }
            await items.first().locator('rect').click();
            const marksRestored = await card.locator(t.markSelector).count();
            if (marksRestored < 1) {
              failures.push({ testId: t.testId, reason: 'restore after hide-all failed' });
            }
          } else {
            await items.first().locator('rect').click();
          }
        }
        const postAudit = await page.evaluate(() => window.__workbench.auditPage());
        if (postAudit.violations.length > 0)
          failures.push({ phase: 'postToggleAudit', violations: postAudit.violations });
        if (logs.consoleErrors.length || logs.vueWarnings.length || logs.pageErrors.length) {
          failures.push({ phase: 'logs', ...logs });
        }
        report.interactive.twoWayLegendToggle = { ok: failures.length === 0, checked, failures };
        await context.close();
      }

      // Probe C: Tooltip Bounds & WCAG Contrast (desktop + narrow, light + dark)
      {
        const failures = [];
        const checked = [];
        const probeViewports = viewportNames.includes('narrow')
          ? ['desktop', 'narrow']
          : [viewportNames[0]];
        for (const vpKey of probeViewports) {
          const vp = VIEWPORTS[vpKey] || VIEWPORTS.desktop;
          for (const theme of themes) {
            const context = await browser.newContext({
              viewport: { width: vp.width, height: vp.height },
              deviceScaleFactor: 2,
            });
            const page = await context.newPage();
            const logs = attachListeners(page);
            const url = buildWorkbenchUrl(baseUrl, {
              theme,
              types: opts.types,
              sections: ['cramped', 'edge'],
            });
            await page.goto(url, { waitUntil: 'networkidle' });
            await page.waitForFunction(() => window.__ready === true);

            const candidateIds = [
              'cramped-bar',
              'cramped-donut',
              'cramped-funnel',
              'edge-canvas-3k',
            ];
            for (const tid of candidateIds) {
              const target = await page.evaluate(
                (id) => window.__workbench.getHoverTarget(id),
                tid,
              );
              if (!target) continue;
              checked.push(`${vp.name}:${theme}:${tid}`);
              await page.mouse.move(target.x, target.y);
              await page.waitForTimeout(80);
              const tip = await page.evaluate((id) => window.__workbench.inspectTooltip(id), tid);
              if (!tip.ok) {
                failures.push({
                  viewport: vp.name,
                  theme,
                  testId: tid,
                  reason: tip.reason || tip.issues,
                });
              }
            }
            if (logs.consoleErrors.length || logs.vueWarnings.length || logs.pageErrors.length) {
              failures.push({ viewport: vp.name, theme, phase: 'logs', ...logs });
            }
            await context.close();
          }
        }
        report.interactive.tooltipBoundsAndContrast = {
          ok: failures.length === 0,
          checked,
          failures,
        };
      }

      // Probe D: Standalone toSVG() sweep across mounted/all chart types
      {
        const context = await browser.newContext({
          viewport: { width: 1280, height: 800 },
          deviceScaleFactor: 2,
        });
        const page = await context.newPage();
        const logs = attachListeners(page);
        const url = buildWorkbenchUrl(baseUrl, {
          theme: 'light',
          types: opts.types,
          sections: ['edge'],
        });
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.waitForFunction(() => window.__ready === true);
        const svgAudit = await page.evaluate((t) => window.__workbench.auditToSVG(t), opts.types);
        const failures = [...svgAudit.failures];
        if (logs.consoleErrors.length || logs.vueWarnings.length || logs.pageErrors.length) {
          failures.push({ phase: 'logs', ...logs });
        }
        report.interactive.toSVGSweep = {
          ok: failures.length === 0,
          checked: svgAudit.checked,
          failures,
        };
        await context.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  // Compute totals
  let chartInstancesAudited = 0;
  let consoleOrPageErrors = 0;
  let vueWarnings = 0;
  let matrixViolations = 0;
  for (const s of report.scenarios) {
    chartInstancesAudited += s.summary.chartCount;
    consoleOrPageErrors += s.consoleErrors.length + s.pageErrors.length;
    vueWarnings += s.vueWarnings.length;
    matrixViolations += s.violations.length;
  }
  let interactiveFailures = 0;
  for (const probe of Object.values(report.interactive)) {
    if (!probe.ok) interactiveFailures += probe.failures?.length || 1;
  }

  report.totals = {
    scenariosRun: report.scenarios.length,
    chartInstancesAudited,
    consoleOrPageErrors,
    vueWarnings,
    matrixViolations,
    interactiveFailures,
  };

  if (opts.full || opts.screenshots || process.argv.some((a) => a.startsWith('--json'))) {
    mkdirSync(path.dirname(opts.jsonOut), { recursive: true });
    writeFileSync(opts.jsonOut, JSON.stringify(report, null, 2));
    writeSummaryMarkdown(path.dirname(opts.jsonOut), report);
  }

  console.log(
    JSON.stringify(
      {
        mode: report.mode,
        ...report.totals,
        reportPath: existsSync(opts.jsonOut) ? path.relative(rootDir, opts.jsonOut) : null,
      },
      null,
      2,
    ),
  );

  const failed =
    consoleOrPageErrors > 0 || vueWarnings > 0 || matrixViolations > 0 || interactiveFailures > 0;
  if (failed) {
    for (const s of report.scenarios) {
      if (
        s.violations.length ||
        s.consoleErrors.length ||
        s.vueWarnings.length ||
        s.pageErrors.length
      ) {
        console.error(
          `FAIL [${s.viewport} ${s.theme}]:`,
          JSON.stringify({
            errors: s.consoleErrors,
            pageErrors: s.pageErrors,
            vueWarnings: s.vueWarnings,
            violations: s.violations,
          }),
        );
      }
    }
    for (const [name, probe] of Object.entries(report.interactive)) {
      if (!probe.ok) {
        console.error(`FAIL [probe:${name}]:`, JSON.stringify(probe.failures));
      }
    }
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
