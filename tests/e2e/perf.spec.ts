import { expect, test, type ConsoleMessage } from '@playwright/test';

// Perf budgets against the BUILT dist (Chromium, pinned project in
// playwright.config.ts). Budgets (from the v2-performance design):
//   - svg 10k points: update() 5-trial MEDIAN < 1500 ms, p95 within budget
//   - canvas/auto 100k points: update() 5-trial median < 400 ms, p95 within budget
//   - hover hit-test (canvas spatial index): < 16 ms per call (median + p95)
// Numbers are MEASURED, not asserted in unit tests (jsdom is not a browser);
// the measured medians are logged per run and recorded in SKILL.md.

interface PerfWindow {
  __ready?: boolean;
  charts: Record<string, unknown>;
  __make: (
    id: string,
    n: number,
    renderer: string,
    extra?: Record<string, unknown>,
  ) => { createMs: number; renderer: string; marks: number; hasCanvas: boolean; svgPoints: number };
  __measureUpdate: (id: string, trials?: number) => number[];
  __measureHit: (id: string, iterations?: number) => number[];
  __pointClient: (id: string, i?: number) => { x: number; y: number };
  __canvasNonBlank: (id: string) => { error?: string; painted: number; w: number; h: number };
}

function stats(xs: number[]) {
  const sorted = [...xs].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
  return { median, p95, max: sorted[sorted.length - 1], trials: xs };
}

test.describe('perf budgets — built dist entry, 10k / 100k points', () => {
  const errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors.length = 0;
    page.on('console', (msg: ConsoleMessage) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(String(err)));
    await page.goto('/tests/e2e/fixtures/perf.html');
    await page.waitForFunction(() => (window as unknown as PerfWindow).__ready === true);
  });

  test.afterEach(async () => {
    expect(errors).toEqual([]);
  });

  test('svg 10k points: update() median < 1500 ms, p95 within budget', async ({ page }) => {
    const info = await page.evaluate(() =>
      (window as unknown as PerfWindow).__make('svg10k', 10_000, 'svg'),
    );
    expect(info.renderer).toBe('svg');
    expect(info.hasCanvas).toBe(false);

    const trials = await page.evaluate(() =>
      (window as unknown as PerfWindow).__measureUpdate('svg10k', 5),
    );
    const { median, p95 } = stats(trials);
    console.warn(
      `[perf] svg 10k update() trials=${trials.map((t) => t.toFixed(1)).join(',')} median=${median.toFixed(1)}ms p95=${p95.toFixed(1)}ms`,
    );
    expect(median).toBeLessThan(1500);
    expect(p95).toBeLessThanOrEqual(1500);
  });

  test("renderer 'auto' picks canvas at 10k and renders within the canvas budget", async ({
    page,
  }) => {
    const info = await page.evaluate(() =>
      (window as unknown as PerfWindow).__make('auto10k', 10_000, 'auto'),
    );
    expect(info.renderer).toBe('canvas');
    expect(info.hasCanvas).toBe(true);
    expect(info.svgPoints).toBe(0); // no per-point SVG circles

    const trials = await page.evaluate(() =>
      (window as unknown as PerfWindow).__measureUpdate('auto10k', 5),
    );
    const { median, p95 } = stats(trials);
    console.warn(
      `[perf] auto 10k (canvas) update() median=${median.toFixed(1)}ms p95=${p95.toFixed(1)}ms`,
    );
    expect(median).toBeLessThan(400);
    expect(p95).toBeLessThanOrEqual(400);
  });

  test('auto 100k points: canvas layer, update() median < 400 ms, p95 within budget', async ({
    page,
  }) => {
    const info = await page.evaluate(() =>
      (window as unknown as PerfWindow).__make('auto100k', 100_000, 'auto'),
    );
    expect(info.renderer).toBe('canvas');
    expect(info.hasCanvas).toBe(true);
    expect(info.svgPoints).toBe(0);

    const trials = await page.evaluate(() =>
      (window as unknown as PerfWindow).__measureUpdate('auto100k', 5),
    );
    const { median, p95 } = stats(trials);
    console.warn(
      `[perf] auto 100k (canvas) update() trials=${trials.map((t) => t.toFixed(1)).join(',')} median=${median.toFixed(1)}ms p95=${p95.toFixed(1)}ms`,
    );
    expect(median).toBeLessThan(400);
    expect(p95).toBeLessThanOrEqual(400);
  });

  test('canvas 100k: hit-test < 16 ms per call (median + p95) and hover shows the nearest original point tooltip', async ({
    page,
  }) => {
    await page.evaluate(() => (window as unknown as PerfWindow).__make('c100k', 100_000, 'canvas'));

    const times = await page.evaluate(() =>
      (window as unknown as PerfWindow).__measureHit('c100k', 200),
    );
    const { median, p95 } = stats(times);
    console.warn(
      `[perf] canvas 100k hitTest() median=${median.toFixed(3)}ms p95=${p95.toFixed(3)}ms (200 iterations)`,
    );
    expect(median).toBeLessThan(16);
    expect(p95).toBeLessThanOrEqual(16);

    // hover hit-testing still works: nearest ORIGINAL point tooltip via mouse move
    const p = await page.evaluate(() =>
      (window as unknown as PerfWindow).__pointClient('c100k', 0),
    );
    await page.mouse.move(p.x, p.y);
    const tooltip = page.locator('#c100k .vd-chart-tooltip.is-visible');
    await expect(tooltip).toBeVisible();
    const text = (await tooltip.textContent()) ?? '';
    expect(text).toMatch(/: -?\d/); // "x: y" of the nearest original point
  });

  test('canvas marks layer rasterizes non-blank (marks actually painted)', async ({ page }) => {
    await page.evaluate(() => (window as unknown as PerfWindow).__make('c10k', 10_000, 'canvas'));
    const result = await page.evaluate(() =>
      (window as unknown as PerfWindow).__canvasNonBlank('c10k'),
    );
    expect(result.error).toBeUndefined();
    // decimated line path + ~2000 point circles ⇒ a substantial painted area
    expect(result.painted).toBeGreaterThan(1000);
  });
});
