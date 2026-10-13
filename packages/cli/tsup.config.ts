import { readFileSync } from 'node:fs';
import { defineConfig, type Options } from 'tsup';

type EsbuildPlugin = NonNullable<Options['esbuildPlugins']>[number];

const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

/**
 * Resolves `emiljs-text:<specifier>` / `emiljs-binary:<specifier>` (used only
 * by `src/embedded/assets.ts`) to the file the bare specifier resolves to, and
 * inlines its contents as a string / `Uint8Array`. That is how the embedded
 * bundle carries core's `base.css`, the runtime and the bundled theme files.
 */
const embedAssets: EsbuildPlugin = {
  name: 'emiljs-embed-assets',
  setup(build) {
    build.onResolve({ filter: /^emiljs-(text|binary):/ }, async (args) => {
      const [, kind, specifier] = /^emiljs-(text|binary):(.*)$/.exec(
        args.path,
      )!;
      const resolved = await build.resolve(specifier!, {
        resolveDir: args.resolveDir,
        kind: 'import-statement',
      });
      if (resolved.errors.length > 0) return { errors: resolved.errors };
      // The virtual path must not end in `.css`, or esbuild's CSS handling
      // takes the file over and the module comes out empty.
      return {
        path: `${args.path}#${kind}`,
        namespace: 'emiljs-embed',
        pluginData: {
          file: resolved.path,
          loader: kind === 'text' ? 'text' : 'binary',
        },
      };
    });
    build.onLoad({ filter: /.*/, namespace: 'emiljs-embed' }, (args) => ({
      contents: readFileSync(args.pluginData.file),
      loader: args.pluginData.loader,
    }));
  },
};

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
  // The embeddable build: one self-contained ESM file a host (quarto-cli, on
  // Deno) imports and calls with `buildDeck`. Everything is bundled, including
  // the CSS and runtime (see `embedAssets`); `node:` imports stay prefixed so
  // Deno resolves them; the banner gives bundled CommonJS dependencies a
  // `require`. Needs `@emiljs/{core,runtime,themes}` built first (`pnpm -r build`
  // orders them).
  {
    entry: { 'emiljs-build': 'src/embedded/entry.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node22',
    outExtension: () => ({ js: '.mjs' }),
    clean: false,
    // One file: a dynamic import would otherwise split a chunk off.
    splitting: false,
    noExternal: [/.*/],
    removeNodeProtocol: false,
    esbuildPlugins: [embedAssets],
    define: { __EMILJS_VERSION__: JSON.stringify(version) },
    banner: {
      js: "import { createRequire as __emiljsCreateRequire } from 'node:module'; const require = __emiljsCreateRequire(import.meta.url);",
    },
  },
]);
