/**
 * `emiljs dev` — a Vite dev server. It serves the deck as HTML (base.css inlined,
 * the runtime imported as an ESM module) and watches the input: on change it
 * re-parses/emits and pushes the new `.emiljs` markup over Vite's websocket, so
 * the client swaps the deck and re-enhances **without a full page reload**.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  emit,
  fontFaceCss,
  fontHeadHtml,
  parse,
  setMarkdownHooks,
} from '@emiljs/core';
import type { Deck } from '@emiljs/core';
import { createServer, searchForWorkspaceRoot, type ViteDevServer } from 'vite';
import { renderDocument } from '../document.js';
import { loadHighlighter, type Highlighter } from '../highlight.js';
import { MIME } from '../export/inline.js';
import { rewriteThemeRefs } from '../export/themeAssets.js';
import { baseCssPath } from '../paths.js';
import {
  aspectPrintCss,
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
}

const CLIENT = `import { enhance } from '@emiljs/runtime';
let deck = document.querySelector('.emiljs') ? enhance(document.querySelector('.emiljs')) : null;
if (import.meta.hot) {
  import.meta.hot.on('emiljs:update', (data) => {
    const themeEl = document.getElementById('emiljs-theme');
    if (themeEl && typeof data.themeCss === 'string') themeEl.textContent = data.themeCss;
    if (deck) deck.destroy();
    const tpl = document.createElement('template');
    tpl.innerHTML = data.fragment.trim();
    const fresh = tpl.content.firstElementChild;
    const old = document.querySelector('.emiljs');
    if (old && fresh) { old.replaceWith(fresh); deck = enhance(fresh); }
  });
}`;

/** Compiled theme CSS for a parsed deck (theme frontmatter + aspect print size). */
export function themeCssFor(
  deck: Deck,
  deckDir: string,
  highlighter?: Highlighter,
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
    [themeCss, fontCss, highlighter?.css, aspectCss].filter(Boolean).join('\n'),
  );
}

/** Emit the deck's scroll-mode fragment, highlighting code when the deck asked for it (`shiki: true`). The hook is core's module-level singleton, so it is set for this emit only. */
function emitFragment(deck: Deck, highlighter?: Highlighter): string {
  setMarkdownHooks({ highlightCode: highlighter?.highlightCode });
  try {
    return emit(deck, { mode: 'scroll' }).html;
  } finally {
    setMarkdownHooks({});
  }
}

/** Render the dev HTML for a parsed deck (base.css inlined, runtime as a module). */
export function renderDevDocument(
  deck: Deck,
  deckDir: string,
  highlighter?: Highlighter,
): string {
  const fragment = emitFragment(deck, highlighter);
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
      `<style id="emiljs-theme">\n${themeCssFor(deck, deckDir, highlighter)}\n</style>` +
      `<script type="module">${CLIENT}</script>`,
  });
}

export async function createDevServer(
  input: string,
  options: DevOptions = {},
): Promise<ViteDevServer> {
  const inputPath = resolve(input);
  const root = dirname(inputPath);
  const readDeck = () => parse(readFileSync(inputPath, 'utf8'));
  // The deck's highlighter (`shiki: true`), loaded afresh per render so a
  // frontmatter or fence change is picked up; a setup failure is logged and
  // leaves the code plain rather than breaking the page.
  const readDeckHighlighted = async () => {
    const source = readFileSync(inputPath, 'utf8');
    const deck = parse(source);
    let highlighter: Highlighter | undefined;
    try {
      highlighter = await loadHighlighter(deck.frontmatter, source, root);
    } catch (err) {
      console.warn(`shiki: ${(err as Error).message}`);
    }
    return { deck, highlighter };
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
              const { deck, highlighter } = await readDeckHighlighted();
              const html = await s.transformIndexHtml(
                '/',
                renderDevDocument(deck, root, highlighter),
              );
              res.setHeader('Content-Type', 'text/html');
              res.end(html);
            } catch (err) {
              next(err);
            }
          });
        },
        async handleHotUpdate(ctx) {
          if (resolve(ctx.file) === inputPath) {
            const { deck, highlighter } = await readDeckHighlighted();
            const fragment = emitFragment(deck, highlighter);
            ctx.server.ws.send({
              type: 'custom',
              event: 'emiljs:update',
              data: {
                fragment: rewriteThemeRefsForDev(fragment),
                themeCss: themeCssFor(deck, root, highlighter),
              },
            });
            return []; // we handled it; no default full reload
          }
          return undefined;
        },
      },
    ],
  });

  return server;
}
