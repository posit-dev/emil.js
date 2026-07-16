import { defineConfig } from 'vitest/config';

// Root config: discovers each package's own tests. Individual packages may add
// their own vitest.config.ts; `pnpm -r test` runs those, while a root `vitest`
// run uses the projects globs below.
export default defineConfig({
  test: {
    projects: ['packages/*'],
  },
});
