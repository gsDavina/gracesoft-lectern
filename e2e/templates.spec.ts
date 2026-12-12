import { readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { open, watchErrors } from './helpers';

/** Visual regression: every starter template × built-in theme, title slide and one content slide. */
const root = resolve(process.cwd(), 'templates');
const templates = readdirSync(root).filter((t) => existsSync(resolve(root, t, 'deck.json')));
const themes = ['light', 'dark', 'gracesoft'];

test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });

for (const t of templates) {
  for (const theme of themes) {
    test(`template ${t} × ${theme}`, async ({ page, browserName }) => {
      const errors = watchErrors(page);
      const shoot = async (name: string) => {
        expect(errors).toEqual([]);
        await expect(page).toHaveScreenshot(name, { maxDiffPixelRatio: 0.01 });
        // In WebKit, Playwright adds a <style> to take the screenshot and our CSP logs it as blocked.
        if (browserName === 'webkit') errors.length = 0;
      };
      await open(page, `/e2e/.pages/tpl-${t}-${theme}.html`);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('.gs-deck')).toHaveAttribute('data-gs-theme', theme);
      await shoot(`${t}-${theme}-1.png`);
      await open(page, `/e2e/.pages/tpl-${t}-${theme}.html#/2`);
      await shoot(`${t}-${theme}-2.png`);
      expect(errors).toEqual([]);
    });
  }
}
