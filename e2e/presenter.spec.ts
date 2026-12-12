import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { DEMO, current, open } from './helpers';

test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

async function openPresenter(
  context: BrowserContext,
  page: Page,
  how: 'key' | 'button' = 'key',
): Promise<Page> {
  const popup = context.waitForEvent('page');
  if (how === 'key') await page.keyboard.press('s');
  else {
    await page.hover('.gs-deck');
    await page.click('.gs-presenter-button');
  }
  const p = await popup;
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await expect(p.locator('.gs-presenter')).toBeVisible();
  return p;
}
const presenterPos = (p: Page) =>
  p.locator('.gs-presenter-current .gs-page[data-gs-current]').getAttribute('data-gs-nav');

test('opens from the keyboard shortcut and from a button', async ({ context, page }) => {
  await open(page);
  const p1 = await openPresenter(context, page, 'key');
  await expect(p1).toHaveTitle('Presenter — Demo deck');
  await p1.close();
  const p2 = await openPresenter(context, page, 'button');
  expect(new URL(p2.url()).searchParams.has('presenter')).toBe(true);
});

test('audience → presenter and presenter → audience stay in sync', async ({ context, page }) => {
  await open(page);
  const p = await openPresenter(context, page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => presenterPos(p)).toBe('2');
  await page.keyboard.press(' '); // fragment
  await expect.poll(() => p.evaluate(() => (window as any).Lectern.deck.position.f)).toBe(1);
  await p.keyboard.press(' ');
  await p.keyboard.press(' ');
  await expect.poll(() => page.evaluate(() => (window as any).Lectern.deck.position.f)).toBe(3);
  await p.keyboard.press('End');
  await expect.poll(() => current(page)).toBe('5');
  await page.keyboard.press('Home');
  await expect.poll(() => presenterPos(p)).toBe('1');
});

test('next-slide preview follows the shared navigation order, including child slides', async ({
  context,
  page,
}) => {
  await page.goto(`${DEMO}#/3`);
  const p = await openPresenter(context, page);
  const next = p.locator('.gs-presenter-next .gs-presenter-deck');
  await expect(next).toHaveAttribute('data-gs-next', '3.1');
  await page.keyboard.press('ArrowDown');
  await expect(next).toHaveAttribute('data-gs-next', '3.2');
  await page.keyboard.press('ArrowDown');
  await expect(next).toHaveAttribute('data-gs-next', '4');
  await page.keyboard.press('End');
  await expect(p.locator('.gs-presenter-end')).toBeVisible();
});

test('notes render inline Markdown with HTML escaped', async ({ context, page }) => {
  await open(page);
  const p = await openPresenter(context, page);
  await expect(p.locator('.gs-presenter-notes-body strong')).toHaveText('Smile.');
  await page.keyboard.press('ArrowRight');
  const notes = p.locator('.gs-presenter-notes-body');
  await expect(notes).toContainText('<script>alert(1)</script>');
  await expect(notes.locator('script, img')).toHaveCount(0);
});

test('clock and elapsed timer run; pause/reset; pace vs estimate', async ({ context, page }) => {
  await context.clock.install({ time: new Date('2026-12-05T09:30:00') });
  await open(page);
  const p = await openPresenter(context, page);
  await expect(p.locator('.gs-presenter-clock')).toHaveText('09:30');
  await expect(p.locator('.gs-presenter-pace')).toHaveText('On time');
  await context.clock.runFor(65_000);
  await expect(p.locator('.gs-presenter-elapsed')).toHaveText('1:05');
  await expect(p.locator('.gs-presenter-clock')).toHaveText('09:31');
  // Still on slide 1 (expected elapsed 0) → behind by 1:05.
  await expect(p.locator('.gs-presenter-pace')).toHaveText('1:05 behind');
  await expect(p.locator('.gs-presenter-pace')).toHaveAttribute('data-gs-pace', 'behind');
  await p.click('.gs-presenter-pause');
  await context.clock.runFor(30_000);
  await expect(p.locator('.gs-presenter-elapsed')).toHaveText('1:05');
  await p.click('.gs-presenter-pause');
  await context.clock.runFor(5_000);
  await expect(p.locator('.gs-presenter-elapsed')).toHaveText('1:10');
  await p.click('.gs-presenter-reset');
  await expect(p.locator('.gs-presenter-elapsed')).toHaveText('0:00');
  // Jump ahead: at the last slide with 0 elapsed we are ahead of the estimate.
  await page.keyboard.press('End');
  await expect(p.locator('.gs-presenter-pace')).toHaveAttribute('data-gs-pace', 'ahead');
  const expected = await p.evaluate(() => {
    const d = (window as any).Lectern.deck;
    return d.order.slice(0, d.index).length;
  });
  expect(expected).toBe(6);
});

test('closing and reopening the presenter window resyncs to the current slide', async ({
  context,
  page,
}) => {
  await open(page);
  const p1 = await openPresenter(context, page);
  await p1.close();
  await page.goto(`${DEMO}#/3/1`);
  await page.reload();
  const p2 = await openPresenter(context, page);
  await expect.poll(() => presenterPos(p2)).toBe('3.1');
});

test('popup blocked: user sees a clear message', async ({ page }) => {
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await open(page);
  await page.keyboard.press('s');
  await expect(page.locator('.gs-presenter-blocked')).toBeVisible();
  await expect(page.locator('.gs-presenter-blocked')).toContainText('blocked');
});

test('works on file:// (no server)', async ({ context, page, browserName }) => {
  test.skip(
    browserName === 'webkit',
    'WebKit restricts file:// popups in automation; covered manually',
  );
  const url = pathToFileURL(resolve(process.cwd(), 'e2e/.pages/demo.html')).href;
  await page.goto(url);
  await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
  const p = await openPresenter(context, page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => presenterPos(p)).toBe('2');
  await p.keyboard.press('End');
  await expect.poll(() => current(page)).toBe('5');
});

test('slide headings in the previews keep the slide type scale', async ({ context, page }) => {
  await open(page, '/e2e/.pages/split.html#/2');
  const style = (p: Page, selector: string) =>
    p
      .locator(selector)
      .first()
      .evaluate((el) => {
        const { fontSize, textTransform, color } = getComputedStyle(el);
        return { fontSize, textTransform, color };
      });
  const heading = '.gs-page[data-gs-current] h2[data-gs-block]';
  const audience = await style(page, heading);
  const p = await openPresenter(context, page);
  expect(await style(p, `.gs-presenter-current ${heading}`)).toEqual(audience);
  // The panel labels keep their own small style.
  expect((await style(p, '.gs-presenter-notes > h2')).fontSize).toBe('13px');
});
