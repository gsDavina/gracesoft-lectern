import { expect, test, type Page } from '@playwright/test';
import { current } from './helpers';

const URL = '/e2e/.pages/transitions.html';

/** Records every view transition (preset + direction) the deck starts. */
async function record(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as any).__vt = [];
    new MutationObserver(() => {
      const el = document.documentElement;
      const vt = el.getAttribute('data-gs-vt');
      if (vt) (window as any).__vt.push(`${vt}:${el.getAttribute('data-gs-dir')}`);
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-gs-vt'] });
  });
}
const vts = (page: Page) => page.evaluate(() => (window as any).__vt as string[]);
async function settle(page: Page) {
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-gs-vt'));
}

test('each preset animates forwards and backwards, across both depths, with per-slide overrides', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'View Transitions are asserted in Chromium; others use the fallback',
  );
  await record(page);
  await page.goto(URL);
  const go = async (key: string) => {
    await page.keyboard.press(key);
    await settle(page);
  };
  await go('ArrowRight'); // → 2 fade
  await go('ArrowRight'); // → 3 slide (deck default)
  for (let i = 0; i < 3; i++) await go(' '); // reveal the 3 fragments (no view transition)
  await go('ArrowDown'); // → 3.1 slide down
  await go('ArrowDown'); // → 3.2 zoom (override)
  await go('ArrowUp'); // → 3.1 slide up
  await go('ArrowLeft'); // → 3 slide (v up within the stack)
  await go('ArrowLeft'); // → 2 fade backwards
  await go('ArrowLeft'); // → 1 slide backwards
  await page.evaluate(() => (window as any).Lectern.deck.goTo(4));
  await settle(page);
  await page.evaluate(() => (window as any).Lectern.deck.goTo(3));
  await settle(page);
  await page.evaluate(() => (window as any).Lectern.deck.goTo(5));
  await settle(page);
  expect(await vts(page)).toEqual([
    'fade:right',
    'slide:right',
    'slide:down',
    'zoom:down',
    'slide:up',
    'slide:up',
    'fade:left',
    'slide:left',
    'zoom:right',
    'slide:left',
    // goTo(5): "none" preset → no view transition at all
  ]);
  expect(await current(page)).toBe('5');
});

test('prefers-reduced-motion disables slide motion', async ({ page }) => {
  await record(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(URL);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  expect(await vts(page)).toEqual([]);
  expect(await current(page)).toBe('3');
  // Hovering the deck reveals the presenter button without a fade.
  await page.mouse.move(300, 300);
  await expect(page.locator('.gs-presenter-button')).toHaveCSS('opacity', '1');
  await expect(page.locator('.gs-presenter-button')).toHaveCSS('transition-duration', '0s');
  // Fragments appear without animation.
  await page.keyboard.press(' ');
  const anims = await page.evaluate(() => document.getAnimations().length);
  expect(anims).toBe(0);
});

test('falls back cleanly where View Transitions are unsupported', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    delete (Document.prototype as any).startViewTransition;
  });
  await record(page);
  await page.goto(URL);
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
  expect(await current(page)).toBe('3');
  expect(await vts(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("rapid key presses during a transition don't skip slides or desync state", async ({
  page,
}) => {
  await page.goto(URL);
  // Fire 6 "next" presses with no waiting (fragments on slide 3 count as steps).
  await page.evaluate(() => {
    for (let i = 0; i < 6; i++) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
    }
  });
  await settle(page);
  // 1 → 2 → 3 → frag a → frag b → frag c → 3.1
  const state = await page.evaluate(() => {
    const d = (window as any).Lectern.deck;
    return {
      deck: `${d.position.h}.${d.position.v}`,
      dom: document.querySelector('.gs-page[data-gs-current]')!.getAttribute('data-gs-nav'),
      currentCount: document.querySelectorAll('.gs-page[data-gs-current]').length,
      hash: location.hash,
    };
  });
  expect(state).toEqual({ deck: '3.1', dom: '3.1', currentCount: 1, hash: '#/3/1' });
});

test('fragment animations complete before the next fragment triggers', async ({ page }) => {
  await page.goto(`${URL}#/3`);
  await settle(page);
  const opacities = await page.evaluate(() => {
    const d = (window as any).Lectern.deck;
    d.next();
    d.next(); // immediately, while the first fragment is still animating
    const frags = Array.from(
      document.querySelectorAll('.gs-page[data-gs-current] [data-gs-fragment]'),
    );
    return frags.map((f) => Number(getComputedStyle(f).opacity));
  });
  expect(opacities[0]).toBe(1);
  expect(opacities[2]).toBe(0);
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const after = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.gs-page[data-gs-current] [data-gs-fragment]')).map((f) =>
      Number(getComputedStyle(f).opacity),
    ),
  );
  expect(after).toEqual([1, 1, 0]);
});
