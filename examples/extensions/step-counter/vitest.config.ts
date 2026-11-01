import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests run before build, so the runtime resolves from source.
const runtime = (file: string) =>
  fileURLToPath(
    new URL(`../../../packages/runtime/src/${file}`, import.meta.url),
  );

export default defineConfig({
  test: { include: ['test/**/*.test.ts'], environment: 'happy-dom' },
  resolve: {
    alias: [
      { find: '@emiljs/runtime/testing', replacement: runtime('testing.ts') },
      { find: '@emiljs/runtime', replacement: runtime('index.ts') },
    ],
  },
});
