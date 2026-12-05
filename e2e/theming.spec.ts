import { expect, test } from '@playwright/test';
import { DEMO, open, watchErrors } from './helpers';

const CUSTOM = '/e2e/.pages/theme-custom.html';

test('changing a token updates the expected elements only', async ({ page }) => {
  await open(page, CUSTOM);
  // --gs-color-accent drives the quote border; headings/body don't use it.
  const quoteBorder = await page
    .locator('[data-gs-block="quote"] blockquote')
    .evaluate((el) => getComputedStyle(el).borderLeftColor);
  expect(quoteBorder).toBe('rgb(10, 200, 30)');
  await open(page, DEMO);
  const defaultBorder = await page
    .locator('[data-gs-block="quote"] blockquote')
    .evaluate((el) => getComputedStyle(el).borderLeftColor);
  expect(defaultBorder).toBe('rgb(55, 42, 172)');
  // Body text colour is the same in both (token not touched).
  await open(page, CUSTOM);
  const body = await page
    .locator('[data-gs-block="text"]')
    .evaluate((el) => getComputedStyle(el).color);
  expect(body).toBe('rgb(27, 27, 31)');
});

test('a theme attempting to set canvas size, position or transform has no effect', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, CUSTOM);
  const box = (await page.locator('.gs-canvas').boundingBox())!;
  expect(box.x).toBeCloseTo(0, 0);
  expect(box.y).toBeCloseTo(0, 0);
  expect(box.width).toBeCloseTo(1280, 0);
  expect(box.height).toBeCloseTo(720, 0);
  const t = await page.locator('.gs-canvas').evaluate((el) => getComputedStyle(el).transform);
  expect(t).toBe('matrix(0.666667, 0, 0, 0.666667, -960, -540)');
});

test('slot-hook styling applies to the intended blocks only', async ({ page }) => {
  await open(page, CUSTOM);
  const colors = await page.evaluate(() =>
    ['quote', 'heading', 'text'].map(
      (t) => getComputedStyle(document.querySelector(`[data-gs-block="${t}"]`)!).color,
    ),
  );
  expect(colors).toEqual(['rgb(200, 0, 0)', 'rgb(27, 27, 31)', 'rgb(27, 27, 31)']);
});

test('@layer gs-user overrides apply (unsupported escape hatch)', async ({ page }) => {
  await open(page, CUSTOM);
  const deco = await page
    .locator('[data-gs-block="heading"]')
    .evaluate((el) => getComputedStyle(el).textDecorationLine);
  expect(deco).toBe('underline');
});

test('missing theme file produces a clear error, not a blank deck', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/e2e/.pages/theme-missing.html');
  await expect(page.locator('.gs-error:not(.gs-presenter-blocked)')).toContainText(
    'could not be loaded',
  );
  await expect(page.locator('.gs-page[data-gs-current] h2')).toHaveText('Still here');
  await expect(page.locator('.gs-deck')).toHaveAttribute('data-gs-theme', 'light');
  expect(errors.some((e) => e.includes('[lectern] Theme stylesheet'))).toBe(true);
});

test('built-in themes switch tokens via data-gs-theme', async ({ page }) => {
  await open(page, DEMO);
  const bg = async () =>
    page.locator('.gs-canvas').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await bg()).toBe('rgb(255, 255, 255)');
  await page.evaluate(() =>
    document.querySelector('.gs-deck')!.setAttribute('data-gs-theme', 'dark'),
  );
  expect(await bg()).toBe('rgb(18, 18, 24)');
  await page.evaluate(() =>
    document.querySelector('.gs-deck')!.setAttribute('data-gs-theme', 'gracesoft'),
  );
  expect(await bg()).toBe('rgb(247, 246, 255)');
});
