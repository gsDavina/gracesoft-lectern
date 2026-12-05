import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { current, watchErrors } from './helpers';

const BASE = '/examples/multi-deck/dist';
const PASS = 'example passphrase';

test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

test('the three-deck example builds and its index links to every deck', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${BASE}/index.html`);
  await expect(page.locator('h1')).toHaveText('Lectern examples');
  const links = page.locator('.decks a');
  await expect(links).toHaveText(['Building Lectern', 'Five-minute Lectern', 'secret']);
  await expect(page.locator('.decks')).not.toContainText('Confidential');
  for (const name of ['Building Lectern', 'Five-minute Lectern']) {
    await page.goto(`${BASE}/index.html`);
    await page.getByRole('link', { name }).click();
    await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
    await expect(page).toHaveTitle(name);
  }
  expect(errors).toEqual([]);
});

test('shared and overridden themes apply per deck', async ({ page }) => {
  await page.goto(`${BASE}/keynote/index.html`);
  await expect(page.locator('.gs-deck')).toHaveAttribute('data-gs-theme', 'custom');
  await expect
    .poll(() => page.locator('.gs-canvas').evaluate((el) => getComputedStyle(el).backgroundColor))
    .toBe('rgb(242, 248, 251)');
  await page.goto(`${BASE}/lightning/index.html`);
  await expect(page.locator('.gs-deck')).toHaveAttribute('data-gs-theme', 'gracesoft');
  await expect(page.locator('.gs-counter')).toHaveText('1/4');
});

test.describe('passphrase-protected deck', () => {
  test('unlock screen is keyboard accessible and labelled; wrong passphrase reveals nothing', async ({
    page,
  }) => {
    await page.goto(`${BASE}/secret/index.html`);
    await expect(page).toHaveTitle('Protected deck');
    const input = page.getByLabel('Passphrase');
    await expect(input).toBeFocused();
    await expect(page.getByRole('heading', { name: 'This deck is protected' })).toBeVisible();
    await input.fill('not the passphrase');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('Wrong passphrase');
    await expect(page.locator('.gs-page')).toHaveCount(0);
    expect(await page.content()).not.toContain('Confidential');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  test("repeated wrong attempts don't freeze the page; correct passphrase unlocks", async ({
    page,
  }) => {
    await page.goto(`${BASE}/secret/index.html`);
    const input = page.getByLabel('Passphrase');
    for (let i = 0; i < 3; i++) {
      await input.fill(`wrong ${i}`);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('button', { name: 'Unlock' })).toBeEnabled();
      // The page stays responsive between attempts.
      expect(await page.evaluate(() => 1 + 1)).toBe(2);
    }
    await expect(page.getByRole('alert')).toContainText('3 attempts');
    await input.fill(PASS);
    await page.keyboard.press('Enter');
    await expect(page.locator('.gs-page[data-gs-current] h2')).toHaveText('Confidential roadmap');
    await expect(page).toHaveTitle('Confidential Roadmap');
    // Embedded image decrypted into a blob: URL and actually rendered.
    const img = page.locator('.gs-page[data-gs-current] img');
    await expect(img).toHaveAttribute('src', /^blob:/);
    await expect
      .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  });

  test('presenter window opens on an unlocked deck without a second prompt', async ({
    context,
    page,
  }) => {
    await page.goto(`${BASE}/secret/index.html`);
    await page.getByLabel('Passphrase').fill(PASS);
    await page.keyboard.press('Enter');
    await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
    const popup = context.waitForEvent('page');
    await page.keyboard.press('s');
    const p = await popup;
    await expect(p.locator('.gs-presenter')).toBeVisible();
    await expect(p.locator('.gs-unlock')).toHaveCount(0);
    await expect(p.locator('.gs-presenter-notes-body')).toContainText(
      'Do not share outside the team.',
    );
    await page.keyboard.press('ArrowRight');
    await expect
      .poll(() =>
        p.locator('.gs-presenter-current .gs-page[data-gs-current]').getAttribute('data-gs-nav'),
      )
      .toBe('2');
  });

  test('opening the presenter URL directly still requires the passphrase', async ({ page }) => {
    await page.goto(`${BASE}/secret/index.html?presenter`);
    await expect(page.getByLabel('Passphrase')).toBeVisible();
  });
});

test('built decks work from file:// under their CSP meta tag', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(
    pathToFileURL(resolve(process.cwd(), 'examples/multi-deck/dist/keynote/index.html')).href,
  );
  await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  expect(await current(page)).toBe('2');
  expect(errors).toEqual([]);
});
