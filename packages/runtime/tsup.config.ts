import { defineConfig } from 'tsup';

export default defineConfig([
  // ESM API: `@emiljs/runtime` and `@emiljs/runtime/auto`. core/contract stay
  // external (resolved at the consumer); no core runtime code is inlined.
  {
    entry: ['src/index.ts', 'src/auto.ts'],
    format: ['esm'],
    dts: true,
    clean: true,
    external: ['@emiljs/core', '@emiljs/contract'],
  },
  // Standalone IIFE for `<script>` injection by the CLI/Quarto. Everything
  // reachable from auto.ts is bundled into one file (auto.ts uses no core or
  // contract code), so it drops into a page with no imports.
  {
    entry: { auto: 'src/auto.ts' },
    format: ['iife'],
    clean: false,
    minify: true,
  },
]);
