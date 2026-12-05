import { expect, type Page } from '@playwright/test';

export const DEMO = '/e2e/.pages/demo.html';

/** Collects console errors and CSP violations for the page's lifetime. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

export async function open(page: Page, url = DEMO): Promise<void> {
  await page.goto(url);
  await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
}

export async function pos(page: Page): Promise<string> {
  return page.evaluate(() => {
    const d = (window as any).Lectern.deck;
    const p = d.position;
    return `${p.h}.${p.v}:${p.f}`;
  });
}

export async function current(page: Page): Promise<string | null> {
  return page.locator('.gs-page[data-gs-current]').getAttribute('data-gs-nav');
}
