import { defineConfig, devices } from '@playwright/test';

// Runs against the built app (`pnpm -r build` first, same as the other
// e2e gates) served over a static preview server, since this suite drives
// the real @emiljs/react + @emiljs/editor UI (issue #136's background field)
// rather than a self-contained harness.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'line',
  use: {
    baseURL: 'http://localhost:4300',
  },
  webServer: {
    command: 'pnpm exec vite preview --port 4300 --strict-port',
    url: 'http://localhost:4300',
    reuseExistingServer: !process.env.CI,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
