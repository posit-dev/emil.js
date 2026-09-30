/**
 * Build the reference deck to static HTML for the three render modes. Each file
 * is self-contained (base.css inlined) so the Playwright gates can open it over
 * file:// with no server. This is the artifact the Stage 0 gate runs against.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '@emiljs/cli';
import { emit, parse } from '@emiljs/core';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(root, 'dist');

const baseCss = readFileSync(
  fileURLToPath(import.meta.resolve('@emiljs/core/base.css')),
  'utf8',
);
const deck = parse(readFileSync(join(root, 'deck.md'), 'utf8'));

mkdirSync(dist, { recursive: true });
cpSync(join(root, 'assets'), join(dist, 'assets'), { recursive: true });

const lang = deck.frontmatter.lang ?? 'en';
const title = deck.frontmatter.title ?? 'emil.js';

for (const mode of ['scroll', 'deck', 'print']) {
  const { html } = emit(deck, { mode });
  const doc = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
html, body { margin: 0; }
${baseCss}
</style>
</head>
<body>
${html}</body>
</html>
`;
  writeFileSync(join(dist, `${mode}.html`), doc);
}

// The deck-enabled artifacts for the Stage 1 gates, via the CLI's build() API
// (calling it directly avoids depending on the `emiljs` bin being on PATH).
build(join(root, 'deck.md'), { out: dist });
build(join(root, 'deck-autoplay.md'), { out: join(root, 'dist-autoplay') });

// Non-default themes, to prove the full YAML -> CLI -> injected-CSS path for
// more than the light default (Phase 6). `emiljs.css` (base) + `theme.css` are
// linked, so the e2e can assert the rendered palette actually differs.
build(join(root, 'deck-dark.md'), { out: join(root, 'dist-dark') });
build(join(root, 'deck-editorial.md'), { out: join(root, 'dist-editorial') });

// A user-authored local theme (`theme: ./themes/brand.css`): the CLI reads it
// directly and injects it, proving the non-bundled path end to end.
build(join(root, 'deck-custom.md'), { out: join(root, 'dist-custom') });

// A layered (additive) theme: `theme: [dark, ./themes/brand.css]` injects the
// bundled base then the local override, proving list order (last wins).
build(join(root, 'deck-layered.md'), { out: join(root, 'dist-layered') });

// The Quarto-parity content-type kitchen sink (Step 4,
// implementation/CONTENT-TYPES.md): one slide per construct landed in that
// matrix, so the browser e2e gate (not just jsdom/schema fixtures) checks
// tables, task lists, definition lists, sup/sub, asides/callouts, and media
// embeds actually render.
build(join(root, 'deck-content-types.md'), {
  out: join(root, 'dist-content-types'),
});

// The Grammar of Slides reference (phases 1-2): one slide per bundled layout
// variant (title/section/content/statement/media/two-col) and content role
// (title/subtitle/quote/attribution), so the browser e2e gate checks
// data-role emission and the bundled [data-variant~="…"] CSS render for real,
// not just the jsdom-level unit tests in packages/core and packages/themes.
build(join(root, 'deck-grammar.md'), {
  out: join(root, 'dist-grammar'),
});

// The writing-mode reference (issue #81): a document-level `vertical-rl`
// deck plus a per-slide override back to `horizontal-tb`, so the browser e2e
// gate checks the real reflow (block/inline axis reorientation, logical
// properties), not just the jsdom-level string fixtures in packages/contract.
build(join(root, 'deck-writing-mode.md'), {
  out: join(root, 'dist-writing-mode'),
});

// A single-file build (CSS + runtime + assets inlined) for the Stage 3
// self-contained gate: the e2e opens this over file:// with the network off
// and asserts it renders identically to the linked build (M3.a).
build(join(root, 'deck.md'), {
  out: join(root, 'dist-selfcontained'),
  selfContained: true,
});

console.log(`built reference deck (${deck.slides.length} slides) to ${dist}`);
