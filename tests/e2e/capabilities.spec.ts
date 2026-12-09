import { expect, test, type ConsoleMessage } from '@playwright/test';

// Real-browser smoke for the v2-capabilities change against the BUILT dist:
// the ten plugin chart types, zoom/brush + resetZoom, crosshair shared tooltip,
// legend toggle, stacking, WAAPI animation, and the export APIs (toSVG/toCSV/
// toPNG non-blank per the spec scenario).

interface CapWindow {
  __ready?: boolean;
  chartsVersion: string;
  chartTypes: string[];
  instances: Record<string, unknown>;
  animateCalls: number;
  pngNonBackground: (dataUrl: string) => Promise<{ count: number; w: number; h: number }>;
}

const PLUGIN_TYPES = [
  'gauge',
  'heatmap',
  'boxplot',
  'candlestick',
  'histogram',
  'waterfall',
  'funnel',
  'radar',
  'bubble',
  'combo',
];

test.describe('v2 capabilities smoke — built dist', () => {
  const errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors.length = 0;
    page.on('console', (msg: ConsoleMessage) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(String(err)));
    await page.goto('/tests/e2e/fixtures/capabilities.html');
    await page.waitForFunction(() => (window as unknown as CapWindow).__ready === true);
  });

  test('registers all plugin chart types in the built entry', async ({ page }) => {
    const types = await page.evaluate(() => (window as unknown as CapWindow).chartTypes);
    for (const kind of PLUGIN_TYPES) expect(types).toContain(kind);
    const version = await page.evaluate(() => (window as unknown as CapWindow).chartsVersion);
    expect(version).toBe('2.0.1');
  });

  test('each plugin type renders SVG marks in a real browser', async ({ page }) => {
    for (const kind of PLUGIN_TYPES) {
      const count = await page.locator(`#${kind} svg g.vd-chart-marks [data-vd-mark-key]`).count();
      expect(count, kind).toBeGreaterThan(0);
      const tables = await page.locator(`#${kind} table.vd-chart-data-table`).count();
      expect(tables, kind).toBe(1);
    }
  });

  test('combo renders a secondary right axis', async ({ page }) => {
    await expect(page.locator('#combo .vd-chart-tick-y2').first()).toBeVisible();
    await expect(page.locator('#combo .vd-chart-axis-label-y2')).toHaveText('Deals');
  });

  test('brush zoom narrows the x domain; resetZoom restores it', async ({ page }) => {
    const before = await page.locator('#zoom text.vd-chart-tick-x').allTextContents();
    await page.locator('#zoom svg').scrollIntoViewIfNeeded();
    const box = await page.locator('#zoom svg').boundingBox();
    expect(box).toBeTruthy();
    // drag from 30% to 60% of the plot width (plot spans most of the 640px svg)
    await page.mouse.move(box!.x + 640 * 0.3, box!.y + 180);
    await page.mouse.down();
    await page.mouse.move(box!.x + 640 * 0.6, box!.y + 180, { steps: 5 });
    await page.mouse.up();
    const zoomed = await page.locator('#zoom text.vd-chart-tick-x').allTextContents();
    expect(zoomed.join(',')).not.toBe(before.join(','));
    const view = await page.evaluate(
      () =>
        (window as unknown as CapWindow).instances.zoom &&
        (window as unknown as CapWindow).instances.zoom.view,
    );
    expect(view).toBeTruthy();
    await page.evaluate(() => (window as unknown as CapWindow).instances.zoom.resetZoom());
    const restored = await page.locator('#zoom text.vd-chart-tick-x').allTextContents();
    expect(restored.join(',')).toBe(before.join(','));
  });

  test('crosshair shows the shared tooltip with one row per series', async ({ page }) => {
    await page.locator('#crosshair svg').scrollIntoViewIfNeeded();
    const box = await page.locator('#crosshair svg').boundingBox();
    await page.mouse.move(box!.x + 320, box!.y + 180);
    await expect(page.locator('#crosshair g.vd-chart-crosshair')).toBeVisible();
    await expect(page.locator('#crosshair circle.vd-chart-crosshair-dot')).toHaveCount(2);
    const tooltip = page.locator('#crosshair .vd-chart-tooltip.is-visible');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('A');
    await expect(tooltip).toContainText('B');
    expect(await page.locator('#crosshair .vd-chart-tooltip-row').count()).toBe(2);
  });

  test('legend toggle hides a stacked series and recomputes the domain', async ({ page }) => {
    const barsBefore = await page.locator('#stacked rect.vd-chart-bar').count();
    expect(barsBefore).toBe(4);
    await page.locator('#stacked svg').scrollIntoViewIfNeeded();
    // click the swatch (the item group's bbox center can fall in the gap
    // between swatch and label, where the svg background is the hit target)
    await page.locator('#stacked g.vd-chart-legend-item rect').first().click();
    const barsAfter = await page.locator('#stacked rect.vd-chart-bar').count();
    expect(barsAfter).toBe(2);
  });

  test('animation option runs WAAPI animate() on marks', async ({ page }) => {
    const calls = await page.evaluate(() => (window as unknown as CapWindow).animateCalls);
    expect(calls).toBeGreaterThan(0);
  });

  test('toSVG returns a standalone svg string; toCSV returns the table', async ({ page }) => {
    const result = await page.evaluate(() => {
      const inst = (window as unknown as CapWindow).instances['bar-export'] as {
        toSVG(): string;
        toCSV(): string;
      };
      return { svg: inst.toSVG(), csv: inst.toCSV() };
    });
    expect(result.svg.startsWith('<svg')).toBe(true);
    expect(result.svg).toContain('xmlns=');
    expect(result.svg).toContain('--vd-chart-1:');
    expect(result.csv).toBe('Category,Value\nJan,120\nFeb,180');
  });

  test('toPNG resolves a non-blank PNG (> 1000 non-background pixels)', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const inst = (window as unknown as CapWindow).instances['bar-export'] as {
        toPNG(o?: { scale?: number; background?: string }): Promise<string>;
      };
      const dataUrl = await inst.toPNG({ scale: 2, background: '#ffffff' });
      const stats = await (window as unknown as CapWindow).pngNonBackground(dataUrl);
      return { dataUrl: dataUrl.slice(0, 30), ...stats };
    });
    expect(result.dataUrl.startsWith('data:image/png')).toBe(true);
    expect(result.w).toBe(1280);
    expect(result.h).toBe(720);
    expect(result.count).toBeGreaterThan(1000);
  });

  test.afterEach(() => {
    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });
});
