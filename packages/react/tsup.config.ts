import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  // React and the workspace contract resolve at the consumer; never inline them.
  external: [
    'react',
    'react-dom',
    'react/jsx-runtime',
    '@emiljs/contract',
    '@emiljs/core',
    '@emiljs/runtime',
  ],
});
