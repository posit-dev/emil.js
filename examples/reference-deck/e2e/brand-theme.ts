import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The author-theme fixture shared by the theme specs: the plain-CSS local theme
 * (`theme: ./themes/brand.css`, no compile step) that sets a palette, a
 * content-role token, and a `focus` variant. It is the same file the docs
 * site's custom/layered example decks use. Passed to `buildFixture` as a
 * `files` entry so the relative `theme:` path resolves beside the deck.
 */
export const BRAND_FILES = {
  'themes/brand.css': readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', 'themes', 'brand.css'),
    'utf8',
  ),
};
