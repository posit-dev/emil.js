import { defineConfig, devices } from '@playwright/test';

// Themes gates render a self-contained harness (base.css + vocabulary.css
// inlined via page.setContent), so no build or server is needed. The suite
// proves the bundled class vocabulary is size-independent: a helper lands at
// one exact place across wildly different viewport sizes (DESIGN 5.2, 5.6).
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'line',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
