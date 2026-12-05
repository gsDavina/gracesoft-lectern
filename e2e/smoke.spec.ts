import { test, expect } from '@playwright/test';

test('playwright is wired up', async ({ page }) => {
  await page.setContent('<p>ok</p>');
  await expect(page.locator('p')).toHaveText('ok');
});
