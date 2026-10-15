import { defineConfig, devices } from '@playwright/test';

// The wedge gate for the AI skills (Stage 8): a skill's repair must show up in
// a real axe-core run, not only in the Markdown. Each spec renders a deck with
// the real core emitter into a self-contained page, so no build or server is
// needed beyond the workspace packages the skills import.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'line',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
