import { defineConfig, devices } from '@playwright/test';

const all = !!process.env.LECTERN_ALL_BROWSERS;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './e2e/global-setup.ts',
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(all
      ? [
          { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
          { name: 'webkit', use: { ...devices['Desktop Safari'] } },
          { name: 'mobile-chrome', use: { ...devices['Pixel 7'] }, grep: /@touch/ },
          { name: 'mobile-safari', use: { ...devices['iPhone 14'] }, grep: /@touch/ },
        ]
      : []),
  ],
});
