import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'page.pdf() is Chromium-only; others are manual spot checks',
);

async function pdf(page: Page): Promise<{ pages: number; boxes: string[] }> {
  const buf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const text = buf.toString('latin1');
  const pages = (text.match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
  const boxes = [...text.matchAll(/\/MediaBox\s*\[\s*([\d.\s]+)\]/g)].map((m) =>
    m[1]!
      .trim()
      .split(/\s+/)
      .map((n) => Math.round(Number(n)))
      .join(' '),
  );
  return { pages, boxes: [...new Set(boxes)] };
}
const setAttr = (page: Page, name: string, value: string) =>
  page.evaluate(
    ([n, v]) => document.querySelector('.gs-deck')!.setAttribute(n!, v!),
    [name, value],
  );

test('one slide per page, @page sized to the 16:9 aspect ratio', async ({ page }) => {
  await open(page);
  await setAttr(page, 'data-gs-print-notes', 'none');
  const r = await pdf(page);
  expect(r.pages).toBe(7);
  expect(r.boxes).toEqual(['0 0 1440 810']); // 1920×1080 CSS px = 1440×810 pt
});

test('@page matches 4:3 and handout notes use A4 portrait', async ({ page }) => {
  await open(page, '/e2e/.pages/print-43.html');
  await setAttr(page, 'data-gs-print-notes', 'none');
  expect(await pdf(page)).toEqual({ pages: 3, boxes: ['0 0 1080 810'] });
  await setAttr(page, 'data-gs-print-notes', 'handout');
  expect(await pdf(page)).toEqual({ pages: 3, boxes: ['0 0 595 842'] });
});

test('notes below the slide make taller pages and show the notes', async ({ page }) => {
  await open(page); // demo deck: features.print.notes = "below"
  await expect(page.locator('.gs-deck')).toHaveAttribute('data-gs-print-notes', 'below');
  expect(await pdf(page)).toEqual({ pages: 7, boxes: ['0 0 1440 1215'] });
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.gs-page[data-gs-nav="1"] .gs-notes')).toBeVisible();
  await expect(page.locator('.gs-page[data-gs-nav="1"] .gs-notes strong')).toHaveText('Smile.');
});

test('notes "none" renders no notes at all', async ({ page }) => {
  await open(page, '/e2e/.pages/transitions.html');
  await expect(page.locator('.gs-notes')).toHaveCount(0);
});

test('all fragments visible and nothing animates in print', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ media: 'print' });
  const r = await page.evaluate(() => {
    const frags = Array.from(document.querySelectorAll('[data-gs-fragment]'));
    const all = Array.from(document.querySelectorAll('.gs-deck *'));
    return {
      frags: frags.length,
      hidden: frags.filter((f) => {
        const s = getComputedStyle(f);
        return s.visibility !== 'visible' || s.opacity !== '1';
      }).length,
      animated: all.filter((el) => {
        const s = getComputedStyle(el);
        return s.animationName !== 'none' || !/^0s(, 0s)*$/.test(s.transitionDuration);
      }).length,
      vtName: getComputedStyle(document.querySelector('.gs-canvas')!).viewTransitionName,
    };
  });
  expect(r).toEqual({ frags: 4, hidden: 0, animated: 0, vtName: 'none' });
});

test('vertical slides appear in navigation order, every page displayed', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ media: 'print' });
  const pages = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.gs-page')).map(
      (p) => `${p.getAttribute('data-gs-nav')}:${getComputedStyle(p).display}`,
    ),
  );
  expect(pages).toEqual(['1', '2', '3', '3.1', '3.2', '4', '5'].map((n) => `${n}:block`));
});

test('backgrounds on/off option', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ media: 'print' });
  const adjust = () =>
    page
      .locator('.gs-page[data-gs-nav="1"] .gs-slide')
      .evaluate((el) => getComputedStyle(el).printColorAdjust);
  expect(await adjust()).toBe('exact');
  await setAttr(page, 'data-gs-print-backgrounds', 'false');
  expect(await adjust()).toBe('economy');
});

test('page numbers on/off option', async ({ page }) => {
  await open(page);
  await page.emulateMedia({ media: 'print' });
  const num = page.locator('.gs-page[data-gs-nav="3.1"] .gs-page-number');
  await expect(num).toBeVisible();
  await expect(num).toHaveText('3.1');
  await setAttr(page, 'data-gs-print-page-numbers', 'false');
  await expect(num).toBeHidden();
});

for (const deck of ['demo', 'transitions', 'features-on', 'theme-custom']) {
  test(`page count matches slide count: ${deck}`, async ({ page }) => {
    await open(page, `/e2e/.pages/${deck}.html`);
    await setAttr(page, 'data-gs-print-notes', 'none');
    const total = await page.evaluate(() => (window as any).Lectern.deck.total);
    expect((await pdf(page)).pages).toBe(total);
  });
}

test('page count matches slide count for every example deck (and the 100-slide fixture)', async ({
  page,
}) => {
  test.slow();
  for (const url of [
    '/examples/multi-deck/dist/keynote/index.html',
    '/examples/multi-deck/dist/lightning/index.html',
    '/e2e/.pages/perf-100.html',
  ]) {
    await open(page, url);
    await setAttr(page, 'data-gs-print-notes', 'none');
    const slides = await page.locator('.gs-page').count();
    expect((await pdf(page)).pages, url).toBe(slides);
  }
});
