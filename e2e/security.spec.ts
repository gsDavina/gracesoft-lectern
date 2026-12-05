import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';
const BASE = '/examples/multi-deck/dist';
const PASS = 'example passphrase';

/** Records CSP violations (in every page of the context) and every non-same-origin request. */
async function watch(context: BrowserContext) {
  const violations: string[] = [];
  const external: string[] = [];
  await context.exposeBinding('__gsViolation', (_src, v: string) => void violations.push(v));
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as any).__gsViolation(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  context.on('request', (r) => {
    const url = r.url();
    if (!url.startsWith(ORIGIN) && !url.startsWith('blob:') && !url.startsWith('data:'))
      external.push(url);
  });
  return { violations, external };
}

async function runThrough(page: Page): Promise<void> {
  await expect(page.locator('.gs-page[data-gs-current]')).toHaveCount(1);
  const total = await page.locator('.gs-page').count();
  for (let i = 0; i < total * 3; i++) await page.keyboard.press(' ');
  await page.keyboard.press('o');
  await page.keyboard.press('Escape');
  await page.emulateMedia({ media: 'print' });
  await page.emulateMedia({ media: 'screen' });
}

test.beforeEach(async ({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

test('the test server and built pages use a strict CSP: no unsafe-inline, no unsafe-eval', async ({
  page,
  request,
}) => {
  for (const url of [`${BASE}/keynote/index.html`, '/e2e/.pages/demo.html']) {
    const res = await request.get(url);
    const header = res.headers()['content-security-policy']!;
    expect(header).toContain("default-src 'self'");
    expect(header).toContain("script-src 'self'");
    expect(header).toContain("style-src 'self'");
    expect(header).not.toMatch(/unsafe-|\*|https?:/);
  }
  await page.goto(`${BASE}/keynote/index.html`);
  const meta = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(meta).toContain("script-src 'self'");
  expect(meta).not.toMatch(/unsafe-|\*|https?:/);
  // No inline scripts that execute, no inline styles, no inline event handlers.
  const inline = await page.evaluate(() => ({
    scripts: [...document.querySelectorAll('script:not([src])')]
      .filter((s) => s.getAttribute('type') !== 'application/json')
      .map((s) => s.outerHTML.slice(0, 80)),
    styles: document.querySelectorAll('style').length,
    handlers: [...document.querySelectorAll('*')].flatMap((el) =>
      el.getAttributeNames().filter((n) => n.startsWith('on')),
    ),
  }));
  expect(inline).toEqual({ scripts: [], styles: 0, handlers: [] });
});

test('every example deck, the overview, presenter view and print run with zero CSP violations and no third-party requests', async ({
  context,
  page,
}) => {
  const { violations, external } = await watch(context);
  await page.goto(`${BASE}/index.html`);
  for (const slug of ['keynote', 'lightning']) {
    await page.goto(`${BASE}/${slug}/index.html`);
    await runThrough(page);
  }
  await page.goto(`${BASE}/secret/index.html`);
  await page.getByLabel('Passphrase').fill(PASS);
  await page.keyboard.press('Enter');
  await runThrough(page);

  await page.goto(`${BASE}/keynote/index.html`);
  const [presenter] = await Promise.all([
    context.waitForEvent('page'),
    page.click('.gs-presenter-button'),
  ]);
  await expect(presenter.locator('.gs-presenter')).toBeVisible();
  await presenter.keyboard.press('ArrowRight');
  await expect
    .poll(() => page.locator('.gs-page[data-gs-current]').getAttribute('data-gs-nav'))
    .toBe('2');

  expect(violations).toEqual([]);
  expect(external).toEqual([]);

  // Positive control: the watcher does catch a violation.
  await page.evaluate(() => {
    const s = document.createElement('script');
    s.textContent = 'window.__x = 1';
    document.body.append(s);
  });
  await expect.poll(() => violations.length).toBeGreaterThan(0);
  for (const v of violations) expect(v).toMatch(/^script-src/);
});
