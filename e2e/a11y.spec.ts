import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { current, open } from './helpers';

const BASE = '/examples/multi-deck/dist';
const PASS = 'example passphrase';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

async function axe(page: Page, label: string): Promise<void> {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = r.violations.map(
    (v) => `${label}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary).toEqual([]);
}

async function deckReady(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
}

test('axe: example index page', async ({ page }) => {
  await page.goto(`${BASE}/index.html`);
  await axe(page, 'index');
});

for (const slug of ['keynote', 'lightning']) {
  test(`axe: example deck ${slug}, every slide and the overview`, async ({ page }) => {
    await deckReady(page, `${BASE}/${slug}/index.html`);
    const total = await page.locator('.gs-page').count();
    for (let i = 0; i < total; i++) {
      await axe(page, `${slug} ${await current(page)}`);
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowDown');
    }
    await page.keyboard.press('o');
    await expect(page.locator('.gs-overview')).toBeVisible();
    await axe(page, `${slug} overview`);
  });
}

test('axe: encrypted deck unlock screen, error state and unlocked deck', async ({ page }) => {
  // By id, not getByLabel: Firefox 159 crashes when Playwright and then the page (axe) read the
  // form's aria-labelledby element. examples.spec.ts checks the label.
  const passphrase = page.locator('#gs-passphrase');
  await page.goto(`${BASE}/secret/index.html`);
  await expect(passphrase).toBeFocused();
  await axe(page, 'unlock');
  await passphrase.fill('wrong passphrase');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Wrong passphrase');
  await axe(page, 'unlock error');
  await passphrase.fill(PASS);
  await page.keyboard.press('Enter');
  await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
  await axe(page, 'unlocked');
});

test('axe: presenter view', async ({ context, page }) => {
  await deckReady(page, `${BASE}/keynote/index.html`);
  const [p] = await Promise.all([context.waitForEvent('page'), page.click('.gs-presenter-button')]);
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await expect(p.locator('.gs-presenter')).toBeVisible();
  await axe(p, 'presenter');
});

test('axe: every starter template on every built-in theme (title slide)', async ({ page }) => {
  test.slow();
  const templates = [
    'blank',
    'conference-talk',
    'lightning-talk',
    'pitch-deck',
    'product-demo',
    'sermon',
    'workshop',
  ];
  for (const t of templates) {
    for (const theme of ['light', 'dark', 'gracesoft']) {
      await deckReady(page, `/e2e/.pages/tpl-${t}-${theme}.html`);
      await axe(page, `${t}/${theme}`);
    }
  }
});

test('slide changes are announced through a polite live region', async ({ page }) => {
  await open(page);
  const live = page.locator('.gs-deck > [aria-live="polite"]');
  await expect(live).toHaveAttribute('aria-atomic', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(live).toHaveText(/^Slide 2 of \d+/);
  await page.goto('/e2e/.pages/demo.html#/3');
  await expect(live).toHaveText(/^Slide 3 of \d+/);
  await page.keyboard.press('ArrowDown');
  await expect(live).toHaveText(/^Slide 3\.1 of \d+/);
  // Visually hidden but present for assistive technology.
  const box = await live.boundingBox();
  expect(box === null || box.width <= 1).toBe(true);
});

test('focus is predictable: deck keeps focus, overview moves it in and returns it', async ({
  page,
}) => {
  await open(page);
  const deck = page.locator('.gs-deck');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  // Navigation never moves focus to an off-screen slide.
  const offscreenFocus = await page.evaluate(() => {
    const a = document.activeElement;
    return !!a?.closest('.gs-page:not([data-gs-current])');
  });
  expect(offscreenFocus).toBe(false);

  await page.keyboard.press('o');
  await expect(page.locator('.gs-overview [aria-current="true"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.gs-overview')).toBeHidden();
  await expect(deck).toBeFocused();
});

test('no focus trap: Tab leaves the deck when the overview is closed', async ({ page }) => {
  await page.setContent('');
  await page.goto('/e2e/.pages/demo.html');
  await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'after';
    b.textContent = 'after';
    document.body.append(b);
  });
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Tab');
    if (await page.locator('#after').evaluate((el) => el === document.activeElement)) break;
  }
  await expect(page.locator('#after')).toBeFocused();
});

test('keyboard only: a whole deck can be presented without a mouse', async ({ page }) => {
  await open(page);
  const total = await page.locator('.gs-page').count();
  const seen = new Set<string | null>([await current(page)]);
  for (let i = 0; i < total * 4 && seen.size < total; i++) {
    await page.keyboard.press(' ');
    seen.add(await current(page));
  }
  expect(seen.size).toBe(total);
  await page.keyboard.press('Home');
  expect(await current(page)).toBe('1');
  await page.keyboard.press('End');
  expect(await current(page)).not.toBe('1');
});
