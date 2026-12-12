import { expect, test } from '@playwright/test';
import { current } from './helpers';

const PERF = '/e2e/.pages/perf-100.html';

test.describe('100-slide deck', () => {
  test.beforeEach(async ({ page }) => {
    // Record long tasks (> 50 ms main-thread blocks) from the very start.
    await page.addInitScript(() => {
      (window as any).__longTasks = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) (window as any).__longTasks.push(e.duration);
      }).observe({ type: 'longtask', buffered: true });
    });
  });

  test('loads quickly and renders all 100 pages', async ({ page }) => {
    await page.goto(PERF);
    await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
    await expect(page.locator('.gs-page')).toHaveCount(100);
    const t = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      return { ready: nav.domContentLoadedEventEnd, longTasks: (window as any).__longTasks };
    });
    // Generous for shared CI runners; locally this is ~100 ms.
    expect(t.ready).toBeLessThan(2000);
    expect(Math.max(0, ...t.longTasks)).toBeLessThan(300);
  });

  test('navigates through every slide without jank (with transitions on)', async ({
    page,
    browserName,
  }) => {
    // Playwright's Linux WebKit keeps every view transition's snapshots until garbage collection,
    // even on a page without Lectern, and runs out of memory here. WebKit on macOS does not.
    const leaksSnapshots = browserName === 'webkit' && process.platform === 'linux';
    await page.emulateMedia({ reducedMotion: leaksSnapshots ? 'reduce' : 'no-preference' });
    await page.goto(PERF);
    await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
    await page.evaluate(() => ((window as any).__longTasks = []));
    const stats = await page.evaluate(async () => {
      const deck = (window as any).Lectern.deck;
      const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
      const times: number[] = [];
      let guard = 0;
      while (guard++ < 1000) {
        const before = deck.position;
        const t0 = performance.now();
        deck.next();
        times.push(performance.now() - t0);
        await frame();
        const after = deck.position;
        if (after.h === before.h && after.v === before.v && after.f === before.f) break;
      }
      times.sort((a, b) => a - b);
      return {
        steps: times.length,
        p95: times[Math.floor(times.length * 0.95)]!,
        max: times[times.length - 1]!,
        longTasks: (window as any).__longTasks as number[],
      };
    });
    expect(await current(page)).toBe('80');
    // 100 slides × 3 fragments, plus the final no-op step.
    expect(stats.steps).toBe(100 * 4);
    expect(stats.p95).toBeLessThan(16); // a navigation call fits in one frame
    expect(stats.max).toBeLessThan(100);
    expect(stats.longTasks.filter((d) => d > 100)).toEqual([]);
  });

  test('images on other slides are lazy: only the current slide’s image is fetched', async ({
    page,
  }) => {
    const fetched = new Set<string>();
    page.on('request', (r) => {
      const m = /pixel\.svg\?slide=([\d.]+)/.exec(r.url());
      if (m) fetched.add(m[1]!);
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(PERF);
    await expect(page.locator('.gs-page[data-gs-current] img')).toHaveJSProperty('complete', true);
    expect([...fetched]).toEqual(['1']);
    const img = page.locator('.gs-page img').nth(50);
    await expect(img).toHaveAttribute('loading', 'lazy');
    await page.goto(`${PERF}#/5`);
    await expect(page.locator('.gs-page[data-gs-current] img')).toHaveJSProperty('complete', true);
    expect([...fetched].sort()).toEqual(['1', '5']);
  });
});
