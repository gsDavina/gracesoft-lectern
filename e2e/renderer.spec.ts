import { expect, test } from '@playwright/test';
import { DEMO, current, open, pos, watchErrors } from './helpers';

test.describe('canvas scaling', () => {
  for (const [w, hgt] of [
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [390, 844],
  ] as const) {
    test(`fits ${w}×${hgt} with letterboxing and preserved aspect`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: hgt });
      await open(page);
      const box = (await page.locator('.gs-canvas').boundingBox())!;
      expect(box.width / box.height).toBeCloseTo(16 / 9, 2);
      expect(box.x).toBeGreaterThanOrEqual(-0.5);
      expect(box.y).toBeGreaterThanOrEqual(-0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(w + 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(hgt + 0.5);
      // Fills one dimension exactly (letterbox on the other).
      const fillsW = Math.abs(box.width - w) < 1;
      const fillsH = Math.abs(box.height - hgt) < 1;
      expect(fillsW || fillsH).toBe(true);
      // No content clipping: slide content fits inside the slide.
      const clipped = await page.evaluate(() => {
        const s = document.querySelector(
          '.gs-page[data-gs-current] .gs-slide-content',
        ) as HTMLElement;
        return s.scrollHeight > s.clientHeight + 1 || s.scrollWidth > s.clientWidth + 1;
      });
      expect(clipped).toBe(false);
    });
  }
});

test('every block type renders with its data-gs-block hook', async ({ page }) => {
  await open(page);
  for (const t of ['heading', 'text', 'list', 'code', 'image', 'quote', 'columns']) {
    expect(await page.locator(`[data-gs-block="${t}"]`).count(), t).toBeGreaterThan(0);
  }
  await expect(page.locator('.gs-slide[data-gs-slide-layout="title"]')).toHaveCount(1);
  // Raw HTML in content stays text.
  await expect(page.locator('.gs-page[data-gs-nav="1"] [data-gs-block="text"]')).toContainText(
    '<b>not bold</b>',
  );
  await expect(page.locator('.gs-page[data-gs-nav="1"] b')).toHaveCount(0);
});

test.describe('keyboard navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
  });

  test('Right/Left arrows move between top-level slides', async ({ page }) => {
    await page.keyboard.press('ArrowRight');
    expect(await current(page)).toBe('2');
    // Right steps through fragments on slide 2 first (4 fragments), then moves on.
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    expect(await pos(page)).toBe('2.0:4');
    await page.keyboard.press('ArrowRight');
    expect(await current(page)).toBe('3');
    await page.keyboard.press('ArrowRight');
    expect(await current(page)).toBe('4');
    await page.keyboard.press('ArrowLeft');
    expect(await current(page)).toBe('3');
  });

  test('Down/Up arrows move between child slides', async ({ page }) => {
    await page.goto(`${DEMO}#/3`);
    await page.keyboard.press('ArrowDown');
    expect(await current(page)).toBe('3.1');
    await page.keyboard.press('ArrowDown');
    expect(await current(page)).toBe('3.2');
    await page.keyboard.press('ArrowDown');
    expect(await current(page)).toBe('3.2');
    await page.keyboard.press('ArrowUp');
    expect(await current(page)).toBe('3.1');
    await page.keyboard.press('ArrowLeft');
    expect(await current(page)).toBe('3');
  });

  test('Space and Page Down advance in navigation order', async ({ page }) => {
    const seen: string[] = [];
    for (let i = 0; i < 10; i++) {
      seen.push((await pos(page)).split(':')[0]!);
      await page.keyboard.press(i % 2 ? 'PageDown' : ' ');
    }
    expect([...new Set(seen)]).toEqual(['1.0', '2.0', '3.0', '3.1', '3.2', '4.0']);
    expect(await current(page)).toBe('5');
    await page.keyboard.press('Shift+ ');
    await page.keyboard.press('PageUp');
    expect(await current(page)).toBe('3.2');
  });

  test('Home/End jump to first/last slide', async ({ page }) => {
    await page.keyboard.press('End');
    expect(await current(page)).toBe('5');
    await page.keyboard.press('Home');
    expect(await current(page)).toBe('1');
  });
});

test.describe('URL hash', () => {
  test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

  test('updates on navigation', async ({ page }) => {
    await open(page);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/#\/2$/);
    await page.goto(`${DEMO}#/3`);
    await page.keyboard.press('ArrowDown');
    await expect(page).toHaveURL(/#\/3\/1$/);
  });

  test('#/3/2 opens that slide directly; ids work too', async ({ page }) => {
    await page.goto(`${DEMO}#/3/2`);
    expect(await current(page)).toBe('3.2');
    await page.goto(`${DEMO}#/intro`);
    await page.reload();
    expect(await current(page)).toBe('1');
  });

  test('invalid hash falls back to the first slide without errors', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`${DEMO}#/99/9`);
    expect(await current(page)).toBe('1');
    await expect(page).toHaveURL(/#\/1$/);
    expect(errors).toEqual([]);
  });

  test('browser back/forward follows slide history', async ({ page }) => {
    await open(page);
    await page.keyboard.press('ArrowRight');
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    expect(await current(page)).toBe('3');
    await page.goBack();
    await expect.poll(() => current(page)).toBe('2');
    await page.goBack();
    await expect.poll(() => current(page)).toBe('1');
    await page.goForward();
    await expect.poll(() => current(page)).toBe('2');
  });
});

test('fragments reveal one at a time and reverse correctly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${DEMO}#/2`);
  const frags = page.locator('.gs-page[data-gs-current] [data-gs-fragment]');
  await expect(frags).toHaveCount(4);
  const visible = () =>
    page.locator('.gs-page[data-gs-current] [data-gs-fragment][data-gs-visible]').count();
  expect(await visible()).toBe(0);
  await expect(frags.nth(0)).toBeHidden();
  for (let i = 1; i <= 4; i++) {
    await page.keyboard.press(' ');
    expect(await visible()).toBe(i);
    await expect(frags.nth(i - 1)).toBeVisible();
  }
  for (let i = 3; i >= 0; i--) {
    await page.keyboard.press('PageUp');
    expect(await visible()).toBe(i);
  }
  // Going back into a slide shows all its fragments.
  for (let i = 0; i < 4; i++) await page.keyboard.press(' ');
  await page.keyboard.press(' ');
  expect(await current(page)).toBe('3');
  await page.keyboard.press('PageUp');
  expect(await pos(page)).toBe('2.0:4');
});

test('Esc opens the overview grid; selecting a slide navigates to it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.keyboard.press('Escape');
  const overview = page.locator('.gs-overview');
  await expect(overview).toBeVisible();
  await expect(page.locator('.gs-overview-item')).toHaveCount(7);
  await expect(page.locator('.gs-overview-item[data-gs-current]')).toBeFocused();
  await page.locator('.gs-overview-item[data-gs-index="4"]').click();
  await expect(overview).toBeHidden();
  expect(await current(page)).toBe('3.2');
  // Keyboard selection
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect(await current(page)).toBe('4');
  // Esc closes without navigating
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(overview).toBeHidden();
  expect(await current(page)).toBe('4');
});

test('runtime API: next/prev/goTo and events', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const log = await page.evaluate(() => {
    const d = (window as any).Lectern.deck;
    const events: string[] = [];
    d.on('slidechanged', (e: any) =>
      events.push(`slide ${e.previous.h}.${e.previous.v}>${e.position.h}.${e.position.v}`),
    );
    d.on('fragmentshown', (e: any) => events.push(`frag+ ${e.position.f}`));
    d.on('fragmenthidden', (e: any) => events.push(`frag- ${e.position.f}`));
    d.root.addEventListener('gs:overviewshown', () => events.push('overview'));
    d.next();
    d.next();
    d.prev();
    const ok = d.goTo(3, 2);
    const bad = d.goTo(9, 9);
    d.prev();
    d.toggleOverview(true);
    d.toggleOverview(false);
    events.push(`goTo ${ok} ${bad} total ${d.total} index ${d.index}`);
    return events;
  });
  expect(log).toEqual([
    'slide 1.0>2.0',
    'frag+ 1',
    'frag- 0',
    'slide 2.0>3.2',
    'slide 3.2>3.1',
    'overview',
    'goTo true false total 7 index 3',
  ]);
});

test('@touch swipe gestures navigate', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox desktop lacks TouchEvent construction');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${DEMO}#/3`);
  await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
  const swipe = (dx: number, dy: number) =>
    page.evaluate(
      ([dx, dy]) => {
        const el = document.querySelector('.gs-viewport')!;
        const mk = (x: number, y: number) =>
          ({ identifier: 1, target: el, clientX: x, clientY: y }) as unknown as Touch;
        // Playwright's WebKit can't construct Touch, so put the touch lists on plain events.
        const fire = (type: string, touches: Touch[], changedTouches: Touch[]) =>
          el.dispatchEvent(
            Object.assign(new Event(type, { bubbles: true }), { touches, changedTouches }),
          );
        fire('touchstart', [mk(200, 200)], [mk(200, 200)]);
        fire('touchend', [], [mk(200 + dx!, 200 + dy!)]);
      },
      [dx, dy],
    );
  await swipe(0, -120);
  expect(await current(page)).toBe('3.1');
  await swipe(0, 120);
  expect(await current(page)).toBe('3');
  await swipe(-150, 10);
  expect(await current(page)).toBe('4');
  await swipe(150, 0);
  expect(await current(page)).toBe('3');
  await swipe(10, 5);
  expect(await current(page)).toBe('3');
});

test('no console errors across a full run-through (under strict CSP)', async ({ page }) => {
  const errors = watchErrors(page);
  const external: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:4173')) external.push(r.url());
  });
  await open(page);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(' ');
    await page.waitForTimeout(60);
  }
  expect(await current(page)).toBe('5');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test.describe('split layout', () => {
  for (const [nav, name] of [
    ['1', 'a tall first block'],
    ['2', 'a short first block'],
  ] as const) {
    test(`centres both columns inside the slide with ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await open(page, `/e2e/.pages/split.html#/${nav}`);
      const box = await page.evaluate(() => {
        const content = document.querySelector('.gs-page[data-gs-current] .gs-slide-content')!;
        const rects = [...content.children].map((el) => el.getBoundingClientRect());
        const [left, ...right] = rects;
        const c = content.getBoundingClientRect();
        return {
          middle: c.top + c.height / 2,
          contentTop: c.top,
          contentBottom: c.bottom,
          leftMiddle: left!.top + left!.height / 2,
          rightTop: right[0]!.top,
          rightBottom: right.at(-1)!.bottom,
          gaps: right.slice(1).map((r, i) => r.top - right[i]!.bottom),
        };
      });
      expect(box.rightTop).toBeGreaterThanOrEqual(box.contentTop - 1);
      expect(box.rightBottom).toBeLessThanOrEqual(box.contentBottom + 1);
      expect(Math.abs(box.leftMiddle - box.middle)).toBeLessThan(2);
      expect(Math.abs((box.rightTop + box.rightBottom) / 2 - box.middle)).toBeLessThan(2);
      for (const gap of box.gaps) expect(gap).toBeGreaterThan(10);
    });
  }
});
