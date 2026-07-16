import { defineConfig, devices } from '@playwright/test';

// The gates open the built dist/*.html over file:// (no server). Run
// `pnpm --filter @emiljs-examples/reference-deck build` first.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'line',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
