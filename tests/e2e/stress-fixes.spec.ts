import { expect, test, type ConsoleMessage } from '@playwright/test';

// Real-browser invariants for the v2.0.1 stress-audit fixes, against the
// BUILT dist. Geometry is measured with getBBox (real text metrics), unlike
// the jsdom unit specs which assert the deterministic layout decisions.

interface StressWindow {
  __ready?: boolean;
  chartsVersion: string;
  instances: Record<
    string,
    { toSVG(): string; toPNG(o?: { scale?: number; background?: string }): Promise<string> }
  >;
  pngNonBackground: (dataUrl: string) => Promise<{ count: number; w: number; h: number }>;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

test.describe('v2.0.1 stress-audit fixes — built dist, real text metrics', () => {
  const errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors.length = 0;
    page.on('console', (msg: ConsoleMessage) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(String(err)));
    await page.goto('/tests/e2e/fixtures/stress-fixes.html');
    await page.waitForFunction(() => (window as unknown as StressWindow).__ready === true);
  });

  test.afterEach(async () => {
    expect(errors).toEqual([]);
  });

  test('LIB-14: no y tick renders above plot.top or outside the svg', async ({ page }) => {
    const res = await page.evaluate(() => {
      const el = document.querySelector('#phantom')!;
      const svg = el.querySelector('svg')!;
      const svgBox = svg.getBoundingClientRect();
      // plot geometry from attributes (clipPath rects have no layout box)
      const clip = el.querySelector('clipPath rect')!;
      const plotTop = Number(clip.getAttribute('y'));
      const ticks = Array.from(el.querySelectorAll('text.vd-chart-tick-y')).map((t) => {
        const r = t.getBoundingClientRect();
        return { text: t.textContent, y: r.top - svgBox.top, h: r.height };
      });
      return { plotTop, ticks, svgHeight: Number(svg.getAttribute('height')) };
    });
    expect(res.ticks.map((t) => t.text)).not.toContain('200');
    for (const t of res.ticks) {
      expect(t.y).toBeGreaterThanOrEqual(res.plotTop - 1);
      expect(t.y + t.h).toBeLessThanOrEqual(res.svgHeight + 1);
    }
  });

  test('LIB-03: title and legend bboxes do not intersect; legend stays above the plot', async ({
    page,
  }) => {
    const res = await page.evaluate(() => {
      const el = document.querySelector('#title-legend')!;
      const svg = el.querySelector('svg')!;
      const svgBox = svg.getBoundingClientRect();
      const title = el.querySelector('text.vd-chart-title-text') as SVGGraphicsElement;
      const legendItems = Array.from(el.querySelectorAll('.vd-chart-legend-top text')).map((t) =>
        (t as SVGGraphicsElement).getBoundingClientRect(),
      );
      // plot.top from attributes (clipPath rects have no layout box); convert
      // everything to svg-local coordinates via the svg's own bbox
      const plotTopAttr = Number(el.querySelector('clipPath rect')!.getAttribute('y'));
      const tb = title.getBoundingClientRect();
      return {
        title: {
          x: tb.x - svgBox.x,
          y: tb.y - svgBox.y,
          width: tb.width,
          height: tb.height,
        },
        legend: legendItems.map((r) => ({
          x: r.x - svgBox.x,
          y: r.y - svgBox.y,
          width: r.width,
          height: r.height,
        })),
        plotTop: plotTopAttr,
      };
    });
    for (const item of res.legend) {
      expect(overlap(res.title, item)).toBe(0);
      expect(item.y + item.height).toBeLessThanOrEqual(res.plotTop + 1);
    }
  });

  test('LIB-04: crowded x labels never overlap, never intrude into plot, and stay inside the svg', async ({
    page,
  }) => {
    const res = await page.evaluate(() => {
      const el = document.querySelector('#crowded')!;
      const svg = el.querySelector('svg')!;
      const svgBox = svg.getBoundingClientRect();
      const clip = el.querySelector('clipPath rect')!;
      const plotBottom = Number(clip.getAttribute('y')) + Number(clip.getAttribute('height'));
      return {
        svgWidth: Number(svg.getAttribute('width')),
        plotBottom,
        ticks: Array.from(el.querySelectorAll('text.vd-chart-tick-x')).map((t) => {
          const r = (t as SVGGraphicsElement).getBoundingClientRect();
          return {
            x: r.x - svgBox.x,
            y: r.y - svgBox.y,
            width: r.width,
            height: r.height,
            rotate: (t.getAttribute('transform') || '').includes('rotate'),
          };
        }),
      };
    });
    expect(res.ticks.length).toBeLessThan(35);
    const rotated = res.ticks.filter((t) => t.rotate).length > 0;
    for (let i = 0; i < res.ticks.length; i += 1) {
      const a = res.ticks[i];
      expect(a.x).toBeGreaterThanOrEqual(-0.5);
      expect(a.x + a.width).toBeLessThanOrEqual(res.svgWidth + 0.5);
      if (a.rotate) {
        expect(a.y).toBeGreaterThanOrEqual(res.plotBottom - 2);
      }
      for (let j = i + 1; j < res.ticks.length; j += 1) {
        const b = res.ticks[j];
        expect(overlap(a, b)).toBe(0);
      }
    }
    expect(rotated).toBe(true);
  });

  test('LIB-05: billion-scale y ticks stay inside the svg on the left', async ({ page }) => {
    const res = await page.evaluate(() => {
      const el = document.querySelector('#billions')!;
      const svg = el.querySelector('svg')!;
      const svgBox = svg.getBoundingClientRect();
      return {
        ticks: Array.from(el.querySelectorAll('text.vd-chart-tick-y')).map((t) => {
          const r = (t as SVGGraphicsElement).getBoundingClientRect();
          return { x: r.x - svgBox.x, width: r.width, text: t.textContent };
        }),
      };
    });
    expect(res.ticks.length).toBeGreaterThan(3);
    for (const t of res.ticks) {
      expect(t.x).toBeGreaterThanOrEqual(-0.5);
      expect(t.text).toMatch(/[0-9]/);
    }
  });

  test('LIB-06: funnel labels stay inside the svg; narrow stages render outside labels', async ({
    page,
  }) => {
    const res = await page.evaluate(() => {
      const el = document.querySelector('#funnel')!;
      const svg = el.querySelector('svg')!;
      const svgBox = svg.getBoundingClientRect();
      const labels = Array.from(el.querySelectorAll('text.vd-chart-funnel-label')).map((t) => {
        const r = (t as SVGGraphicsElement).getBoundingClientRect();
        return {
          outside: t.classList.contains('vd-chart-funnel-label-outside'),
          x: r.x - svgBox.x,
          width: r.width,
          text: t.textContent,
        };
      });
      return { svgWidth: Number(svg.getAttribute('width')), labels };
    });
    expect(res.labels.some((l) => l.outside)).toBe(true);
    for (const l of res.labels) {
      expect(l.x).toBeGreaterThanOrEqual(-0.5);
      expect(l.x + l.width).toBeLessThanOrEqual(res.svgWidth + 0.5);
    }
  });

  test('LIB-07: narrow donut top legend does not overlap slices', async ({ page }) => {
    const res = await page.evaluate(() => {
      const el = document.querySelector('#donut-narrow')!;
      const slices = Array.from(el.querySelectorAll('path.vd-chart-slice')).map((p) =>
        (p as SVGGraphicsElement).getBoundingClientRect(),
      );
      const legend = Array.from(el.querySelectorAll('.vd-chart-legend-top text')).map((t) =>
        (t as SVGGraphicsElement).getBoundingClientRect(),
      );
      return {
        slices: slices.map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })),
        legend: legend.map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })),
      };
    });
    for (const item of res.legend) {
      for (const slice of res.slices) {
        expect(overlap(item, slice)).toBe(0);
      }
    }
  });

  test('LIB-02: palette="colorblind" wins with the package css imported', async ({ page }) => {
    const fills = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#palette rect.vd-chart-bar')).map((r) =>
        r.getAttribute('fill'),
      ),
    );
    expect(fills).toEqual(['#E69F00', '#56B4E9', '#009E73']);
  });

  test('LIB-18: "Day 1".."Day 7" stays categorical in a real browser', async ({ page }) => {
    const labels = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#ordinal text.vd-chart-tick-x')).map(
        (t) => t.textContent,
      ),
    );
    expect(labels).toEqual(['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7']);
  });

  test('LIB-17: canvas-mode toPNG contains the marks (non-blank plot)', async ({ page }) => {
    const res = await page.evaluate(async () => {
      const inst = (window as unknown as StressWindow).instances['canvas-export'];
      const hasCanvas = !!document.querySelector('#canvas-export canvas.vd-chart-canvas');
      const svg = inst.toSVG();
      const png = await inst.toPNG({ scale: 1, background: '#ffffff' });
      const stats = await (window as unknown as StressWindow).pngNonBackground(png);
      return { hasCanvas, svgHasImage: svg.includes('vd-chart-canvas-export'), ...stats };
    });
    expect(res.hasCanvas).toBe(true); // 3000 points > autoThreshold 2000 → canvas
    expect(res.svgHasImage).toBe(true);
    expect(res.count).toBeGreaterThan(1000);
  });

  test('LIB-10: negative bar label sits below the negative bar', async ({ page }) => {
    const res = await page.evaluate(() => {
      const el = document.querySelector('#neg-bars')!;
      const bars = Array.from(el.querySelectorAll('rect.vd-chart-bar')).map((r) =>
        (r as SVGGraphicsElement).getBoundingClientRect(),
      );
      const labels = Array.from(el.querySelectorAll('text.vd-chart-data-label')).map((t) => ({
        text: t.textContent,
        rect: (t as SVGGraphicsElement).getBoundingClientRect(),
      }));
      const negBar = bars[1];
      const negLabel = labels.find((l) => l.text === '-18')!;
      return { negBarBottom: negBar.bottom, negLabelTop: negLabel.rect.top };
    });
    expect(res.negLabelTop).toBeGreaterThanOrEqual(res.negBarBottom - 0.5);
  });
});

interface WorkbenchWindow {
  __ready?: boolean;
  __workbench: {
    setTheme: (theme: 'light' | 'dark') => Promise<void>;
    auditPage: (opts?: Record<string, unknown>) => {
      summary: { chartCount: number; totalViolations: number };
      charts: Array<{
        testId: string;
        plotBox: { left: number; top: number; width: number; height: number } | null;
      }>;
      violations: unknown[];
    };
    getHoverTarget: (testId: string) => { x: number; y: number; mode: string } | null;
    inspectTooltip: (testId: string) => {
      ok: boolean;
      issues: string[];
      contrast: number;
    };
    auditToSVG: (
      filterTypes?: string[] | null,
    ) => Promise<{ checked: number; failures: unknown[] }>;
    settle: () => Promise<void>;
  };
}

test.describe('v2.0.1 crucial-core Vue visual & lifecycle invariants (Tier 1)', () => {
  const errors: string[] = [];
  const vueWarnings: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors.length = 0;
    vueWarnings.length = 0;
    page.on('console', (msg: ConsoleMessage) => {
      const text = msg.text();
      if (msg.type() === 'error') errors.push(text);
      else if (msg.type() === 'warning' && text.includes('[Vue warn]')) vueWarnings.push(text);
    });
    page.on('pageerror', (err) => errors.push(String(err)));
  });

  test.afterEach(() => {
    expect(errors, `console/page errors: ${errors.join(' | ')}`).toEqual([]);
    expect(vueWarnings, `Vue warnings: ${vueWarnings.join(' | ')}`).toEqual([]);
  });

  test('all 16 Vue chart types pass visual, contrast, toSVG, and REG-01 3-pass theme toggle invariants', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/tests/e2e/fixtures/stress-workbench.html?preset=tier1&theme=light');
    await page.waitForFunction(() => (window as unknown as WorkbenchWindow).__ready === true);

    const r1 = await page.evaluate(() =>
      (window as unknown as WorkbenchWindow).__workbench.auditPage(),
    );
    expect(r1.summary.chartCount).toBeGreaterThanOrEqual(18);
    expect(r1.violations, `Render #1 (light) violations: ${JSON.stringify(r1.violations)}`).toEqual(
      [],
    );

    // REG-01: Light -> Dark -> Light must preserve grown margins and pass all invariants
    await page.evaluate(() => (window as unknown as WorkbenchWindow).__workbench.setTheme('dark'));
    const r2 = await page.evaluate(() =>
      (window as unknown as WorkbenchWindow).__workbench.auditPage(),
    );
    expect(r2.violations, `Render #2 (dark) violations: ${JSON.stringify(r2.violations)}`).toEqual(
      [],
    );

    await page.evaluate(() => (window as unknown as WorkbenchWindow).__workbench.setTheme('light'));
    const r3 = await page.evaluate(() =>
      (window as unknown as WorkbenchWindow).__workbench.auditPage(),
    );
    expect(r3.violations, `Render #3 (light) violations: ${JSON.stringify(r3.violations)}`).toEqual(
      [],
    );

    for (let i = 0; i < r1.charts.length; i += 1) {
      expect(r2.charts[i].plotBox, r1.charts[i].testId).toEqual(r1.charts[i].plotBox);
      expect(r3.charts[i].plotBox, r1.charts[i].testId).toEqual(r1.charts[i].plotBox);
    }

    const svgAudit = await page.evaluate(() =>
      (window as unknown as WorkbenchWindow).__workbench.auditToSVG(),
    );
    expect(svgAudit.checked).toBeGreaterThanOrEqual(16);
    expect(svgAudit.failures, `toSVG failures: ${JSON.stringify(svgAudit.failures)}`).toEqual([]);
  });

  test('REG-04 two-way donut legend toggle + 320px narrow viewport & tooltip bounds/contrast', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/tests/e2e/fixtures/stress-workbench.html?preset=tier1&theme=light');
    await page.waitForFunction(() => (window as unknown as WorkbenchWindow).__ready === true);

    const narrowAudit = await page.evaluate(() =>
      (window as unknown as WorkbenchWindow).__workbench.auditPage(),
    );
    expect(
      narrowAudit.violations,
      `320px violations: ${JSON.stringify(narrowAudit.violations)}`,
    ).toEqual([]);

    // Narrow tooltip bounds & contrast check on cramped-bar
    const target = await page.evaluate(() =>
      (window as unknown as WorkbenchWindow).__workbench.getHoverTarget('cramped-bar'),
    );
    expect(target).toBeTruthy();
    await page.mouse.move(target!.x, target!.y);
    const tipCheck = await page.evaluate(() =>
      (window as unknown as WorkbenchWindow).__workbench.inspectTooltip('cramped-bar'),
    );
    expect(tipCheck.ok, `tooltip issues: ${tipCheck.issues.join(', ')}`).toBe(true);

    // REG-04: two-way legend toggle on cramped-donut
    const donutCard = page.locator('[data-testid="cramped-donut"]');
    const slicesBefore = await donutCard.locator('path.vd-chart-slice').count();
    const legendItems = donutCard.locator('.vd-chart-legend-item');
    const itemCount = await legendItems.count();
    expect(slicesBefore).toBe(4);
    expect(itemCount).toBe(4);

    await legendItems.first().locator('rect').click();
    expect(await donutCard.locator('path.vd-chart-slice').count()).toBe(3);
    expect(await legendItems.count()).toBe(4);

    // Hide remaining slices -> "No data" appears while legend stays interactive
    for (let i = 1; i < itemCount; i += 1) {
      await legendItems.nth(i).locator('rect').click();
    }
    await expect(donutCard.locator('.vd-chart-empty')).toBeVisible();
    expect(await legendItems.count()).toBe(4);

    // Restore first slice
    await legendItems.first().locator('rect').click();
    expect(await donutCard.locator('path.vd-chart-slice').count()).toBe(1);
  });
});
