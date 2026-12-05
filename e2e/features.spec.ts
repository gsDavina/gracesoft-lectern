import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const ON = '/e2e/.pages/features-on.html';
const OFF = '/e2e/.pages/features-off.html';

test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

const visible = (page: Page, cls: string) =>
  page.locator(`.gs-chrome .${cls}`).evaluate((el) => !el.hasAttribute('data-gs-hidden'));
const go = (page: Page, h: number, v = 0) =>
  page.evaluate(([h, v]) => (window as any).Lectern.deck.goTo(h, v), [h, v] as const);

test('progress bar reflects top-level position only; hideOnFirst hides it on slide 1', async ({
  page,
}) => {
  await open(page, ON);
  expect(await visible(page, 'gs-progress')).toBe(false);
  await go(page, 2);
  expect(await visible(page, 'gs-progress')).toBe(true);
  const frac = () =>
    page
      .locator('.gs-progress-bar')
      .evaluate((el) => (el as HTMLElement).style.getPropertyValue('--gs-progress'));
  expect(await frac()).toBe('0.25');
  await go(page, 2, 1);
  expect(await frac()).toBe('0.25');
  await expect(page.locator('.gs-progress')).toHaveAttribute('aria-valuenow', '2');
  await go(page, 5);
  expect(await frac()).toBe('1');
});

test('vertical indicator appears only on slides with children', async ({ page }) => {
  await open(page, ON);
  expect(await visible(page, 'gs-vertical')).toBe(false);
  await go(page, 2);
  expect(await visible(page, 'gs-vertical')).toBe(true);
  await expect(page.locator('.gs-vertical-dot')).toHaveCount(2);
  await go(page, 2, 1);
  await expect(page.locator('.gs-vertical-dot[data-gs-current]')).toHaveCount(1);
  await expect(page.locator('.gs-vertical-dot').nth(1)).toHaveAttribute('data-gs-current', '');
  await go(page, 4);
  expect(await visible(page, 'gs-vertical')).toBe(false);
});

test('counter renders the configured format', async ({ page }) => {
  await open(page, ON);
  await expect(page.locator('.gs-counter')).toHaveText('1/5');
  await go(page, 2, 1);
  await expect(page.locator('.gs-counter')).toHaveText('2.1/5');
});

test('section label shows the parent title; absent when the parent has no title', async ({
  page,
}) => {
  await open(page, ON);
  expect(await visible(page, 'gs-section-label')).toBe(false);
  await go(page, 2, 1);
  await expect(page.locator('.gs-section-label')).toHaveText('Parent');
  expect(await visible(page, 'gs-section-label')).toBe(true);
  await go(page, 3, 1);
  expect(await visible(page, 'gs-section-label')).toBe(false);
});

test('presenting-time estimate is shown when enabled', async ({ page }) => {
  await open(page, ON);
  await expect(page.locator('.gs-timing')).toHaveText(/^≈ \d+:\d\d left$/);
});

test('features can be disabled at deck level and toggled per slide', async ({ page }) => {
  await open(page, OFF);
  for (const cls of ['gs-progress', 'gs-counter', 'gs-vertical', 'gs-section-label', 'gs-timing']) {
    expect(await visible(page, cls), cls).toBe(false);
  }
  await go(page, 2, 1);
  expect(await visible(page, 'gs-section-label')).toBe(false);
  // Slide 5 turns sectionLabel on but it has no parent, so nothing shows; slide 4 turns
  // counter/progress off in the "on" deck.
  await open(page, ON);
  await go(page, 4);
  expect(await visible(page, 'gs-counter')).toBe(false);
  expect(await visible(page, 'gs-progress')).toBe(false);
  await go(page, 5);
  expect(await visible(page, 'gs-counter')).toBe(true);
});

test('toggling features causes no layout shift on the canvas', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const measure = async (url: string) => {
    await open(page, url);
    const out: string[] = [];
    for (const [h, v] of [
      [1, 0],
      [2, 1],
      [4, 0],
    ] as const) {
      await go(page, h, v);
      out.push(
        await page.evaluate(() => {
          const rects = [
            document.querySelector('.gs-canvas')!,
            ...document.querySelectorAll('.gs-page[data-gs-current] .gs-slide-content > *'),
          ].map((el) => el.getBoundingClientRect());
          return JSON.stringify(
            rects.map((r) => [r.x, r.y, r.width, r.height].map((n) => Math.round(n))),
          );
        }),
      );
    }
    return out;
  };
  expect(await measure(OFF)).toEqual(await measure(ON));
  // Visual check of the canvas region only (chrome sits outside the slide content).
  await open(page, ON);
  await go(page, 2);
  const a = await page.locator('.gs-page[data-gs-current] .gs-slide-content').screenshot();
  await open(page, OFF);
  await go(page, 2);
  const b = await page.locator('.gs-page[data-gs-current] .gs-slide-content').screenshot();
  expect(Buffer.compare(a, b)).toBe(0);
});
