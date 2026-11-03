import { defineConfig } from 'tsup';

export default defineConfig([
  // ESM API: `@emiljs/runtime`, `@emiljs/runtime/auto`,
  // `@emiljs/runtime/testing` and `@emiljs/runtime/overflow` (the overflow
  // measurer alone, so the CLI can send it to a browser without loading the
  // whole runtime into Node). core/contract stay external (resolved at the
  // consumer); no core runtime code is inlined.
  {
    entry: ['src/index.ts', 'src/auto.ts', 'src/testing.ts', 'src/overflow.ts'],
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
  // Standalone IIFE of the step helpers alone, for a page that has no runtime
  // (the print page the PDF exporter opens). It enhances nothing.
  {
    entry: { steps: 'src/steps-entry.ts' },
    format: ['iife'],
    clean: false,
    minify: true,
  },
]);
