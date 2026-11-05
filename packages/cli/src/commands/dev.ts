/**
 * `emiljs dev` — a Vite dev server. It serves the deck as HTML (base.css inlined,
 * the runtime imported as an ESM module) and watches the input: on change it
 * re-parses/emits and pushes the new `.emiljs` markup over Vite's websocket, so
 * the client swaps the deck and re-enhances **without a full page reload**.
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createExtensionRegistry,
  emit,
  extensionCss,
  fontFaceCss,
  fontHeadHtml,
  parse,
} from '@emiljs/core';
import type { Deck, ExtensionRegistry } from '@emiljs/core';
import { createServer, searchForWorkspaceRoot, type ViteDevServer } from 'vite';
import { renderDocument } from '../document.js';
import { builtinDefaults } from '../builtins.js';
import { extensionScripts, inlineScriptTag } from '../extension-runtime.js';
import { forwardExtensionWarnings, loadExtensions } from '../extensions.js';
import { consoleSink } from '../warnings.js';
import type { Highlighter } from '../highlight.js';
import { MIME } from '../export/inline.js';
import { rewriteThemeRefs } from '../export/themeAssets.js';
import { baseCssPath } from '../paths.js';
import {
  aspectPrintCss,
  customThemeFiles,
  resolveThemeAssetPath,
  resolveThemeCss,
} from '../theme.js';

/** The dev-server route prefix a `theme:<ref>` is rewritten to (issue #270); resolved per-request by `createDevServer`'s middleware rather than at render time, so a frontmatter `theme:` change picks up the right theme's asset without a server restart. */
const THEME_ASSET_PREFIX = '/theme-assets/';

/** Rewrite `theme:<ref>` references (issue #270) in an emitted fragment to `THEME_ASSET_PREFIX` routes the dev server's own middleware resolves. */
function rewriteThemeRefsForDev(fragment: string): string {
  return rewriteThemeRefs(fragment, (ref) => `${THEME_ASSET_PREFIX}${ref}`);
}

// The client imports the runtime from the CLI's own dependencies, not the
// user's deck project. Alias the workspace packages to their resolved entries
// so Vite serves them regardless of where the deck lives.
const runtimeEntry = fileURLToPath(import.meta.resolve('@emiljs/runtime'));
const contractEntry = fileURLToPath(import.meta.resolve('@emiljs/contract'));

export interface DevOptions {
  port?: number;
  open?: boolean;
  /** `false` (the `--no-extensions` flag) skips every third-party extension. */
  extensions?: boolean;
}

const CLIENT = `import { enhance } from '@emiljs/runtime';
const extensions = window.__EMILJS_EXTENSIONS__ || [];
let deck = document.querySelector('.emiljs') ? enhance(document.querySelector('.emiljs'), { extensions }) : null;
if (import.meta.hot) {
  import.meta.hot.on('emiljs:update', (data) => {
    const themeEl = document.getElementById('emiljs-theme');
    if (themeEl && typeof data.themeCss === 'string') themeEl.textContent = data.themeCss;
    // A theme-only update (a theme file changed): the styles changed and the slides did not, so keep the deck as it is.
    if (typeof data.fragment !== 'string') return;
    if (deck) deck.destroy();
    const tpl = document.createElement('template');
    tpl.innerHTML = data.fragment.trim();
    const fresh = tpl.content.firstElementChild;
    const old = document.querySelector('.emiljs');
    if (old && fresh) { old.replaceWith(fresh); deck = enhance(fresh, { extensions }); }
  });
}`;

/** Compiled theme CSS for a parsed deck (theme frontmatter + aspect print size). */
export function themeCssFor(
  deck: Deck,
  deckDir: string,
  registry: ExtensionRegistry,
): string {
  const themeCss = resolveThemeCss(
    deck.frontmatter.theme,
    deckDir,
    deck.frontmatter.vocabulary ?? true,
  );
  const aspectCss = aspectPrintCss(deck.frontmatter.aspect);
  // `fonts:` (SPEC A31) rules; deck-relative `src`s are served by Vite from the
  // deck folder. A `theme:` ref, in those rules or in the theme's own
  // `@font-face` (issue #269), routes through the theme-asset middleware.
  const fontCss = fontFaceCss(deck.frontmatter.fonts);
  return rewriteThemeRefsForDev(
    [themeCss, fontCss, extensionCss(registry.css), aspectCss]
      .filter(Boolean)
      .join('\n'),
  );
}

/**
 * The registry a render uses: the one `loadExtensions` composed, or a bare one
 * holding only the built-in defaults (KaTeX, and the highlighter when given).
 * Nothing is shared between renders or decks.
 */
function registryFor(
  deck: Deck,
  highlighter?: Highlighter,
  extensions?: ExtensionRegistry,
): ExtensionRegistry {
  return (
    extensions ??
    createExtensionRegistry([], {
      frontmatter: deck.frontmatter as Record<string, unknown>,
      defaults: builtinDefaults({ highlighter }),
    })
  );
}

/** Emit the deck's scroll-mode fragment: the built-in highlighting and math, and any listed extension, come from the registry. */
function emitFragment(deck: Deck, registry: ExtensionRegistry): string {
  const warningsSeen = registry.warnings.length;
  const html = emit(deck, { mode: 'scroll', extensions: registry }).html;
  forwardExtensionWarnings(registry, warningsSeen, consoleSink);
  return html;
}

/** Render the dev HTML for a parsed deck (base.css inlined, runtime as a module). */
export function renderDevDocument(
  deck: Deck,
  deckDir: string,
  highlighter?: Highlighter,
  extensions?: ExtensionRegistry,
): string {
  const registry = registryFor(deck, highlighter, extensions);
  const fragment = emitFragment(deck, registry);
  return renderDocument({
    fragment: rewriteThemeRefsForDev(fragment),
    lang: deck.frontmatter.lang ?? 'en',
    title: deck.frontmatter.title ?? 'emil.js',
    css: { inline: readFileSync(baseCssPath(), 'utf8') },
    // Theme CSS follows base.css (later in the head) so it overrides tokens; its
    // own <style id> lets HMR swap it in place on a frontmatter change.
    headExtra:
      // Provider fonts load from the provider in dev (no build-time download).
      fontHeadHtml(deck.frontmatter.fonts) +
      `<style id="emiljs-theme">\n${themeCssFor(deck, deckDir, registry)}\n</style>` +
      // The extensions' runtime halves, as classic scripts that run before the
      // module below. A change to one needs a page reload (a deck edit only
      // swaps the slides).
      extensionScripts(registry)
        .map((s) => inlineScriptTag(s.text))
        .join('') +
      `<script type="module">${CLIENT}</script>`,
  });
}

/**
 * An absolute path with symlinks resolved (a missing file keeps its resolved
 * path), so the paths the loader read and the ones the file watcher reports are
 * comparable (macOS reports `/private/var` for a `/var` temp folder).
 */
function realPath(file: string): string {
  const abs = resolve(file);
  try {
    return realpathSync(abs);
  } catch {
    // Not there (yet): resolve the folder it would be in.
    try {
      return join(realpathSync(dirname(abs)), basename(abs));
    } catch {
      return abs;
    }
  }
}

/**
 * The files an edit to which must rebuild the deck: the ones the loader read
 * plus every local module they import (from Vite's server-side module graph,
 * leaving out `node_modules`), as absolute paths.
 */
async function watchedFiles(
  server: ViteDevServer,
  read: readonly string[],
): Promise<Set<string>> {
  const files = new Set(read.map(realPath));
  const graph = server.environments.ssr.moduleGraph;
  const visit = (file: string): void => {
    for (const mod of graph.getModulesByFile(file) ?? []) {
      for (const dep of mod.importedModules) {
        const f = dep.file;
        if (f && !f.includes('node_modules') && !files.has(realPath(f))) {
          files.add(realPath(f));
          visit(f);
        }
      }
    }
  };
  for (const f of [...files]) visit(f);
  return files;
}

export async function createDevServer(
  input: string,
  options: DevOptions = {},
): Promise<ViteDevServer> {
  const inputPath = resolve(input);
  const root = dirname(inputPath);
  const readDeck = () => parse(readFileSync(inputPath, 'utf8'));
  // Every file an extension is made of (its folder's files, the modules it
  // imports), so an edit to one rebuilds and reloads. Refreshed on each load.
  let extensionFiles = new Set<string>();
  // The deck's own theme files (a `theme:` path or npm package), refreshed on
  // each load since the deck's `theme:` may change. An edit to one pushes the
  // new theme CSS to the page (issue #559); Vite would not, because a theme file
  // is not in its module graph.
  let themeFiles = new Set<string>();
  const watchThemeFiles = (theme: string | string[] | undefined) => {
    themeFiles = new Set(customThemeFiles(theme, root).map(realPath));
    // A theme outside the deck folder is not under Vite's watched root.
    server.watcher.add([...themeFiles]);
  };
  // The deck's extensions and the built-in highlighter, loaded afresh per render
  // (an edited extension, a frontmatter change or a new fence is picked up). A
  // local extension module is loaded through Vite's `ssrLoadModule`, which
  // re-evaluates an edited module and everything that imports it, so an edit to a
  // helper the extension imports is seen too (Node's `import()` would keep the
  // helper cached). A highlighter setup failure is logged and leaves the code
  // plain rather than breaking the page; a listed extension that cannot load
  // throws, as it does in a build, and the caller reports it.
  const readDeckHighlighted = async () => {
    const source = readFileSync(inputPath, 'utf8');
    const deck = parse(source);
    const loaded = await loadExtensions({
      entries: deck.frontmatter.extensions,
      deckDir: root,
      source,
      frontmatter: deck.frontmatter as Record<string, unknown>,
      skipThirdParty: options.extensions === false,
      lenientHighlighter: true,
      importModule: (path) => server.ssrLoadModule(path),
    });
    extensionFiles = await watchedFiles(server, loaded.files);
    server.watcher.add([...extensionFiles]);
    watchThemeFiles(deck.frontmatter.theme);
    return {
      deck,
      highlighter: loaded.highlighter,
      extensions: loaded.registry,
    };
  };

  const server = await createServer({
    root,
    configFile: false,
    server: {
      port: options.port ?? 5173,
      open: options.open ?? false,
      fs: {
        allow: [
          searchForWorkspaceRoot(root),
          dirname(runtimeEntry),
          dirname(contractEntry),
        ],
      },
    },
    resolve: {
      alias: {
        '@emiljs/runtime': runtimeEntry,
        '@emiljs/contract': contractEntry,
      },
    },
    optimizeDeps: { exclude: ['@emiljs/runtime', '@emiljs/contract'] },
    appType: 'custom',
    plugins: [
      {
        name: 'emiljs-dev',
        configureServer(s) {
          s.middlewares.use(async (req, res, next) => {
            const path = req.url?.split('?')[0];
            if (path?.startsWith(THEME_ASSET_PREFIX)) {
              const ref = decodeURIComponent(
                path.slice(THEME_ASSET_PREFIX.length),
              );
              const abs = resolveThemeAssetPath(
                readDeck().frontmatter.theme,
                root,
                ref,
              );
              if (!abs || !existsSync(abs) || !statSync(abs).isFile()) {
                res.statusCode = 404;
                res.end();
                return;
              }
              res.setHeader(
                'Content-Type',
                MIME[extname(abs).toLowerCase()] ?? 'application/octet-stream',
              );
              res.end(readFileSync(abs));
              return;
            }
            if (path !== '/') return next();
            try {
              const { deck, highlighter, extensions } =
                await readDeckHighlighted();
              const html = await s.transformIndexHtml(
                '/',
                renderDevDocument(deck, root, highlighter, extensions),
              );
              res.setHeader('Content-Type', 'text/html');
              res.end(html);
            } catch (err) {
              next(err);
            }
          });
        },
        // One hook for both of Vite's environments (a `hotUpdate` hook makes Vite
        // ignore `handleHotUpdate`). The server-side one holds the modules an
        // extension was loaded from: Vite would reload the page by itself when
        // one changes, which is wrong for a broken edit (it would land on an
        // error page), so it is silenced and the client one below decides.
        async hotUpdate(ctx) {
          if (this.environment.name === 'ssr') {
            return extensionFiles.has(realPath(ctx.file)) ? [] : undefined;
          }
          if (this.environment.name !== 'client') return undefined;
          if (resolve(ctx.file) === inputPath) {
            let loaded;
            try {
              loaded = await readDeckHighlighted();
            } catch (err) {
              // A broken extension must not take the server down: say so and
              // keep the last good page until the next save.
              console.error(`emiljs: ${(err as Error).message}`);
              return [];
            }
            const { deck, highlighter, extensions } = loaded;
            const registry = registryFor(deck, highlighter, extensions);
            const fragment = emitFragment(deck, registry);
            ctx.server.ws.send({
              type: 'custom',
              event: 'emiljs:update',
              data: {
                fragment: rewriteThemeRefsForDev(fragment),
                themeCss: themeCssFor(deck, root, registry),
              },
            });
            return []; // we handled it; no default full reload
          }
          if (themeFiles.has(realPath(ctx.file))) {
            // A theme file changed: send the new theme CSS and leave the slides
            // (and where the deck is) alone. A save that is half done, or a
            // mistake, must not take the server down: say so and keep the last
            // good styles until the next save.
            try {
              const { deck, highlighter, extensions } =
                await readDeckHighlighted();
              ctx.server.ws.send({
                type: 'custom',
                event: 'emiljs:update',
                data: {
                  themeCss: themeCssFor(
                    deck,
                    root,
                    registryFor(deck, highlighter, extensions),
                  ),
                },
              });
            } catch (err) {
              console.error(`emiljs: ${(err as Error).message}`);
            }
            return [];
          }
          if (extensionFiles.has(realPath(ctx.file))) {
            // An extension changed. Load it again now, so a mistake is reported
            // here and the last good page stays, then reload the page: its
            // runtime half and styles live outside the slides an HMR swap replaces.
            try {
              // Drop what the server-side graph evaluated, so every module an
              // extension imports is read again from disk.
              ctx.server.environments.ssr.moduleGraph.invalidateAll();
              await readDeckHighlighted();
            } catch (err) {
              console.error(`emiljs: ${(err as Error).message}`);
              return [];
            }
            ctx.server.ws.send({ type: 'full-reload' });
            return [];
          }
          return undefined;
        },
      },
    ],
  });

  // Watch the deck's theme files from the start, not from the first page load.
  // A deck that does not parse yet has none; the next load finds them.
  try {
    watchThemeFiles(readDeck().frontmatter.theme);
  } catch {
    // Reported when the page loads.
  }

  return server;
}
