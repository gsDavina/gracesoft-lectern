import { defineConfig, devices } from '@playwright/test';

const all = !!process.env.LECTERN_ALL_BROWSERS;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  // Visual baselines are per platform; a platform without baselines records them instead of failing.
  updateSnapshots: 'missing',
  snapshotPathTemplate:
    '{testDir}/__screenshots__/{testFilePath}/{projectName}-{platform}/{arg}{ext}',
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './e2e/global-setup.ts',
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure' },
  webServer: {
    command: 'node e2e/serve.mjs . 4173',
    url: 'http://127.0.0.1:4173/e2e/serve.mjs',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(all
      ? [
          // One retry on CI, where the Firefox page process has crashed mid-test.
          {
            name: 'firefox',
            use: { ...devices['Desktop Firefox'] },
            retries: process.env.CI ? 1 : 0,
          },
          { name: 'webkit', use: { ...devices['Desktop Safari'] } },
          { name: 'mobile-chrome', use: { ...devices['Pixel 7'] }, grep: /@touch/ },
          { name: 'mobile-safari', use: { ...devices['iPhone 14'] }, grep: /@touch/ },
        ]
      : []),
  ],
});
