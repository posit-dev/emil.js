import { defineConfig, devices } from '@playwright/test';

// The screenshots for the docs site's Editor guide (`docs-shots/`, run by
// `pnpm docs:shots`). It serves the docs-mode build of the app (`vite build
// --mode docs`, which swaps the starter deck for `docs-shots/deck/deck.md`) on
// its own port, so it can run next to the e2e suite. A fixed viewport and a
// device scale factor of 2 keep the images the same size and sharp.
export default defineConfig({
  testDir: './docs-shots',
  testMatch: '**/*.shots.ts',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'line',
  use: {
    baseURL: 'http://localhost:4301',
  },
  webServer: {
    command: 'pnpm exec vite preview --mode docs --port 4301 --strict-port',
    url: 'http://localhost:4301',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 2,
        // The images are of the light UI, whatever the machine's setting is.
        colorScheme: 'light',
      },
    },
  ],
});
