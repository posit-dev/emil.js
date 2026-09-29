/**
 * `emiljs dev` — a Vite dev server. It serves the deck as HTML (base.css inlined,
 * the runtime imported as an ESM module) and watches the input: on change it
 * re-parses/emits and pushes the new `.emiljs` markup over Vite's websocket, so
 * the client swaps the deck and re-enhances **without a full page reload**.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emit, parse } from '@emiljs/core';
import type { Deck } from '@emiljs/core';
import { createServer, searchForWorkspaceRoot, type ViteDevServer } from 'vite';
import { renderDocument } from '../document.js';
import { baseCssPath } from '../paths.js';
import { aspectPrintCss, resolveThemeCss } from '../theme.js';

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
export function themeCssFor(deck: Deck, deckDir: string): string {
  const themeCss = resolveThemeCss(
    deck.frontmatter.theme,
    deckDir,
    deck.frontmatter.vocabulary ?? true,
  );
  const aspectCss = aspectPrintCss(deck.frontmatter.aspect);
  return aspectCss ? `${themeCss}\n${aspectCss}` : themeCss;
}

/** Render the dev HTML for a parsed deck (base.css inlined, runtime as a module). */
export function renderDevDocument(deck: Deck, deckDir: string): string {
  const { html: fragment } = emit(deck, { mode: 'scroll' });
  return renderDocument({
    fragment,
    lang: deck.frontmatter.lang ?? 'en',
    title: deck.frontmatter.title ?? 'emil.js',
    css: { inline: readFileSync(baseCssPath(), 'utf8') },
    // Theme CSS follows base.css (later in the head) so it overrides tokens; its
    // own <style id> lets HMR swap it in place on a frontmatter change.
    headExtra:
      `<style id="emiljs-theme">\n${themeCssFor(deck, deckDir)}\n</style>` +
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
            if (req.url && req.url.split('?')[0] !== '/') return next();
            try {
              const html = await s.transformIndexHtml(
                '/',
                renderDevDocument(readDeck(), root),
              );
              res.setHeader('Content-Type', 'text/html');
              res.end(html);
            } catch (err) {
              next(err);
            }
          });
        },
        handleHotUpdate(ctx) {
          if (resolve(ctx.file) === inputPath) {
            const deck = readDeck();
            const { html: fragment } = emit(deck, { mode: 'scroll' });
            ctx.server.ws.send({
              type: 'custom',
              event: 'emiljs:update',
              data: { fragment, themeCss: themeCssFor(deck, root) },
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
