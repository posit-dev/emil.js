import { fileURLToPath } from 'node:url';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// A fixed, repo-local scratch deck folder for `tauri dev` (App.tsx's dev-only
// startup effect empties and re-seeds it every launch), so testing the
// drop/paste image-import flow doesn't require re-clicking "Open folder"
// every session, and dropped files land somewhere you can just `open` in
// Finder rather than an ephemeral OS temp dir. Computed here (not read from
// an env var) so the absolute path is correct on every contributor's
// machine without a committed, machine-specific `.env` file.
//
// Deliberately not dot-prefixed (not `.dev-deck`): Tauri's fs-scope glob
// matching rejects dotfile path segments against a bare `**` pattern (its
// scope engine defaults to requiring a literal leading dot in the pattern
// itself, unlike the underlying `glob` crate's own default), so a
// dot-prefixed folder here throws "forbidden path ... not allowed on the
// scope for `allow-mkdir`" even with `fs:scope` set to `**`.
const devDeckFolder = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'dev-deck',
);

// The showcase deck's own folder (not just its `deck.md`, already imported
// via `?raw` in App.tsx), so the dev-seed effect can copy its sibling assets
// (`assets/city.svg` etc.) into the scratch folder alongside it -- otherwise
// the deck's `<img>`/background references point at files that were never
// copied (issue #255).
const showcaseDeckFolder = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'examples',
  'showcase-deck',
);

const appDir = path.dirname(fileURLToPath(import.meta.url));

// `vite build --mode docs` builds the app the docs screenshots are taken of
// (`pnpm docs:shots`, `docs-shots/`): the starter deck, which the web build
// otherwise reads from the showcase deck, is swapped for the docs deck, and the
// docs deck's own assets are served instead of `public/`. It is a build-time
// alias, so nothing about it exists in the shipped bundle.
const SHOWCASE_IMPORT = '../../../examples/showcase-deck/deck.md?raw';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: {
    alias:
      mode === 'docs'
        ? [
            {
              find: SHOWCASE_IMPORT,
              replacement: path.join(appDir, 'docs-shots/deck/deck.md?raw'),
            },
          ]
        : [],
  },
  publicDir:
    mode === 'docs' ? path.join(appDir, 'docs-shots/deck/public') : 'public',
  // Also expose `EMILJS_EDITOR_*` env vars to the app, so
  // `EMILJS_EDITOR_CLOSE_GUARD=1 tauri dev` reaches `closeGuard.ts` as
  // `import.meta.env.EMILJS_EDITOR_CLOSE_GUARD` (Vite hides unprefixed vars).
  envPrefix: ['VITE_', 'EMILJS_EDITOR_'],
  define: {
    __DEV_DECK_FOLDER__: JSON.stringify(devDeckFolder),
    __SHOWCASE_DECK_FOLDER__: JSON.stringify(showcaseDeckFolder),
  },
  build: {
    outDir: mode === 'docs' ? 'dist-docs' : 'dist',
  },
  // Tauri's tauri.conf.json hardcodes devUrl to http://localhost:5173; without
  // strictPort, Vite silently picks a different port when 5173 is taken and
  // the Tauri window loads nothing at the stale URL (a blank window with no
  // error). clearScreen/watch.ignored match Tauri's own Vite template so the
  // dev server doesn't clear Tauri's CLI output or reload on Rust rebuilds.
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
}));
