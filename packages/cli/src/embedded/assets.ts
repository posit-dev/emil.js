/**
 * The embedded asset provider: the same bytes `assets.ts` reads from the
 * installed `@emiljs/*` packages, carried inside the bundle instead. The
 * `emiljs-text:` / `emiljs-binary:` specifiers are resolved by the esbuild
 * plugin in `scripts/build-embed.mjs` (they inline the file at bundle time) and
 * typed in `modules.d.ts`; nothing else imports this file, so tsup, vitest and
 * the CLI never see them.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import baseCss from 'emiljs-text:@emiljs/core/base.css';
import runtimeJs from 'emiljs-text:@emiljs/runtime/auto.global.js';
import rulesCss from 'emiljs-text:@emiljs/themes/base/rules.css';
import vocabularyCss from 'emiljs-text:@emiljs/themes/vocabulary.css';
import defaultCss from 'emiljs-text:@emiljs/themes/themes/default.css';
import darkCss from 'emiljs-text:@emiljs/themes/themes/dark.css';
import editorialCss from 'emiljs-text:@emiljs/themes/themes/editorial.css';
import solarizedDarkCss from 'emiljs-text:@emiljs/themes/themes/solarized-dark.css';
import solarizedLightCss from 'emiljs-text:@emiljs/themes/themes/solarized-light.css';
import nordCss from 'emiljs-text:@emiljs/themes/themes/nord.css';
import draculaCss from 'emiljs-text:@emiljs/themes/themes/dracula.css';
import catppuccinLatteCss from 'emiljs-text:@emiljs/themes/themes/catppuccin-latte.css';
import catppuccinMochaCss from 'emiljs-text:@emiljs/themes/themes/catppuccin-mocha.css';
import placeholderPhoto from 'emiljs-binary:@emiljs/themes/themes/default.assets/placeholder-photo.jpg';
import { setAssets, type Assets } from '../assets.js';

const THEME_TEXT: Record<string, string> = {
  'base/rules.css': rulesCss,
  'vocabulary.css': vocabularyCss,
  'themes/default.css': defaultCss,
  'themes/dark.css': darkCss,
  'themes/editorial.css': editorialCss,
  'themes/solarized-dark.css': solarizedDarkCss,
  'themes/solarized-light.css': solarizedLightCss,
  'themes/nord.css': nordCss,
  'themes/dracula.css': draculaCss,
  'themes/catppuccin-latte.css': catppuccinLatteCss,
  'themes/catppuccin-mocha.css': catppuccinMochaCss,
};

/** Bundled theme asset files, by `@emiljs/themes` subpath. */
const THEME_FILES: Record<string, Uint8Array> = {
  'themes/default.assets/placeholder-photo.jpg': placeholderPhoto,
};

let tmpRoot: string | undefined;

const embedded: Assets = {
  baseCss: () => baseCss,
  runtimeJs: () => runtimeJs,
  themeText(subpath) {
    const text = THEME_TEXT[subpath];
    if (text === undefined) {
      throw new Error(`@emiljs/themes file not embedded: ${subpath}`);
    }
    return text;
  },
  // The theme-asset pipeline reads files by path (to base64 them), so an
  // embedded asset is written out on first use, under a per-build temp folder
  // that `dispose` removes. Only known subpaths are served (no traversal).
  themeFilePath(subpath) {
    const bytes = THEME_FILES[subpath];
    if (!bytes) return undefined;
    tmpRoot ??= mkdtempSync(join(tmpdir(), 'emiljs-embed-'));
    const path = join(tmpRoot, subpath);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
    return path;
  },
  dispose() {
    if (tmpRoot) rmSync(tmpRoot, { recursive: true, force: true });
    tmpRoot = undefined;
  },
};

setAssets(embedded);
