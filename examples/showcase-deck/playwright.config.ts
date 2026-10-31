import { defineConfig, devices } from '@playwright/test';

// The gates open the built dist/*.html over file:// (no server). Run
// `pnpm --filter @emiljs-examples/showcase-deck build` first. WebKit only
// runs the presenter spec (popup behavior differs per engine) and the step
// behavior spec (Web Animations reversal must hold in both engines).
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'line',
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'webkit',
      testMatch: /(presenter|steps-behaviors)\.spec\.ts/,
      use: { ...devices['Desktop Safari'] },
    },
  ],
});
