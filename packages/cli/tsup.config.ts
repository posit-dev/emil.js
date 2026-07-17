import { defineConfig } from 'tsup';

export default defineConfig([
  // Library API (programmatic use + tests).
  {
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
  },
  // The `emiljs` executable.
  {
    entry: ['src/bin.ts'],
    format: ['esm'],
    clean: false,
    banner: { js: '#!/usr/bin/env node' },
  },
]);
