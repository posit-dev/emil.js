import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/cli.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  // Make the built CLI directly executable as the `emiljs` bin.
  banner: { js: '#!/usr/bin/env node' },
});
