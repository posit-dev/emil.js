import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { lintTheme } from '../src/lint.js';
import { RESERVED_VARS, TOKENS } from '../src/tokens.js';

// The divergence lint (DESIGN 5.6): hold every bundled theme's `--emiljs-*`
// usage against the registry. With element-scoped tokens, a theme's
// authorable set is a superset of what it *assigns* (specific tokens like
// `h2-color` are fallback slots a theme never emits), so the lint is two
// subset checks rather than an equality:
//   1. assigned  (--emiljs-X: ...)     subset of TOKENS   — no stray/misspelled emit
//   2. consumed  (var(--emiljs-X, ...)) subset of TOKENS + RESERVED_VARS —
//      no reading a token no author can ever set, except core-owned geometry
//      (`basis`, `aspect`) a theme may read to stay proportional to it
// Both derive from the same registry, so the plain-CSS theme files and the
// schema cannot drift.
//
// Bundled themes are authored as *values only* (`src/themes/<name>.css`); the
// shared *rules* (`src/base/rules.css`) are a separate file the CLI always
// loads first (`@emiljs/cli`'s `theme.ts`, which always injects `rules.css`
// *and* `themes/default.css` ahead of whatever `theme:` resolves to).
//
// Two readings, for two different purposes:
//   - `ownCss(name)`: rules + only the named theme's own file. dark/editorial
//     are override-only, so this is what a divergence check on *that file's
//     own* assigned/consumed set should see (no cross-file duplicate noise
//     from default.css assigning the same stems dark/editorial re-point).
//   - `resolvedCss(name)`: rules + default + the named theme's file, i.e. the
//     CSS a real deck actually sees (`@emiljs/cli` always loads default
//     first). Needed wherever a check must know a token's *final* resolved
//     value, since dark/editorial don't assign tokens they don't override
//     (typography, spacing, ...) and those fall through from default.css.
const readSrc = (path: string) =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const rulesCss = readSrc('../src/base/rules.css');
const defaultCss = readSrc('../src/themes/default.css');
const ownFileCss = (name: string) => readSrc(`../src/themes/${name}.css`);

const themeNames = [
  'default',
  'dark',
  'editorial',
  'solarized-dark',
  'solarized-light',
  'nord',
  'catppuccin-latte',
  'catppuccin-mocha',
] as const;
const themeNames = ['default', 'dark', 'editorial', 'dracula'] as const;
const ownCss = (name: string) => `${rulesCss}\n${ownFileCss(name)}`;
const resolvedCss = (name: string) =>
  name === 'default'
    ? `${rulesCss}\n${defaultCss}`
    : `${rulesCss}\n${defaultCss}\n${ownFileCss(name)}`;

const registry = new Set(TOKENS);
const readable = new Set([...TOKENS, ...RESERVED_VARS]);

describe('CSS token bridge', () => {
  // The subset checks are the theme lint's `unknown-token-*` and
  // `duplicate-token` rules (`src/lint.ts`), the same engine `emiljs
  // lint-theme` runs on a third-party theme. A token may be re-assigned in
  // another selector (a variant) or inside an `@media` block, but not twice in
  // one rule.
  const tokenErrors = (css: string) =>
    lintTheme(css, { skip: ['slide-box-escape'] }).filter((f) =>
      [
        'syntax',
        'unknown-token-assigned',
        'unknown-token-read',
        'duplicate-token',
      ].includes(f.rule),
    );

  test.each(themeNames)(
    '%s: every assigned and consumed --emiljs-* is a registered token',
    (name) => {
      expect(tokenErrors(ownCss(name))).toEqual([]);
    },
  );

  // Guards the lint above from passing vacuously on a file with no reads.
  test.each(themeNames)('%s: the theme reads tokens with var()', (name) => {
    const consumed = [...ownCss(name).matchAll(/var\(\s*--emiljs-([\w-]+)/g)];
    expect(consumed.length).toBeGreaterThan(0);
    for (const m of consumed) expect(readable.has(m[1]!)).toBe(true);
  });

  test('the lint catches a misspelled token (the divergence it exists for)', () => {
    expect(
      tokenErrors('.emiljs { --emiljs-acent: red; }').map((f) => f.rule),
    ).toEqual(['unknown-token-assigned']);
  });

  test.each(themeNames)(
    '%s: every emitted property is under .emiljs',
    (name) => {
      expect(ownCss(name)).toContain('.emiljs {');
    },
  );

  // A theme restyles the canvas and margin but is upstream-bounded by core's
  // hard bounding box (DESIGN 5.2): it must never reposition the `.slide` box or
  // reopen its `overflow: clip`, or content could escape. Assert no theme touches
  // the box's geometry/overflow/position.
  test.each(themeNames)('%s: cannot let content escape the box', (name) => {
    const css = ownCss(name);
    const escapes = lintTheme(css).filter((f) => f.rule === 'slide-box-escape');
    expect(escapes).toEqual([]);
    expect(css).not.toContain('overflow: visible');
  });

  // Regression: `.emiljs-surface` establishes the container-query context
  // (`container-type: size` in base.css), so it can never size itself with
  // `cqw`/`cqh`/`cqi`/`cqb` — a container can't query its own containment
  // context, so the unit silently falls back to the viewport instead of the
  // fixed `--emiljs-basis` canvas, growing text with the window instead of
  // keeping it fixed (the bug this guards against). The unit doesn't
  // literally appear in the `.emiljs .slide .emiljs-surface { ... }` block
  // itself (that block only reads `var(--emiljs-<token>)`) — it hides behind
  // the token's *assignment* on `.emiljs`, so resolve each token consumed by
  // the surface back to its assigned value before checking for cq units.
  test.each(themeNames)(
    '%s: no token the slide surface consumes resolves to a container-query unit',
    (name) => {
      const css = resolvedCss(name);
      const slideBlock =
        /\.emiljs\s+\.slide\s+\.emiljs-surface\s*\{([^}]*)\}/.exec(css)?.[1];
      expect(slideBlock).toBeTruthy();
      const consumedBySlide = [
        ...slideBlock!.matchAll(/var\(\s*--emiljs-([\w-]+)/g),
      ].map((m) => m[1]!);
      expect(consumedBySlide.length).toBeGreaterThan(0);
      for (const stem of consumedBySlide) {
        // Later layers win in the real cascade (default -> theme override),
        // so take the last assignment, not the first, when a stem is
        // assigned more than once across the resolved CSS.
        const matches = [
          ...css.matchAll(new RegExp(`--emiljs-${stem}:\\s*([^;]+);`, 'g')),
        ];
        const assigned = matches.at(-1)?.[1];
        expect(assigned).toBeTruthy();
        expect(assigned).not.toMatch(/cq[whib](?![a-z])/);
      }
    },
  );

  test('default emits the light palette and the h2 fall-through chain', () => {
    const css = ownCss('default');
    expect(css).toContain('--emiljs-header-color: #111111');
    expect(css).toContain(
      'color: var(--emiljs-h2-color, var(--emiljs-header-color, var(--emiljs-fg)))',
    );
  });

  // The content-role tokens' `var()` nesting in rules.css must match exactly
  // what `fallbackChain()` (test/tokens.test.ts) says the registry declares —
  // same rule the pre-existing h2 check above already pins for headings.
  // subtitle-color/attribution-color terminate at `muted` (a root token, no
  // further fallback), not a third `fg` level; title/quote's chains are one
  // level deeper because header-color/font-family themselves fall to fg.
  test('content-role tokens fall through exactly as fallbackChain() declares', () => {
    // Whitespace-tolerant: the title rule's chain wraps across lines
    // (prettier), unlike the single-line chains below.
    const collapsed = rulesCss.replace(/\s+/g, ' ');
    expect(collapsed).toContain(
      'color: var( --emiljs-title-color, var(--emiljs-h1-color, var(--emiljs-header-color, var(--emiljs-fg))) )',
    );
    expect(rulesCss).toContain(
      'color: var(--emiljs-subtitle-color, var(--emiljs-muted))',
    );
    expect(rulesCss).toContain(
      'color: var(--emiljs-quote-color, var(--emiljs-fg))',
    );
    expect(rulesCss).toContain(
      'color: var(--emiljs-attribution-color, var(--emiljs-muted))',
    );
  });

  // Per-element tokens (issue #19): the emitted chains must match the registry,
  // and an unset slot must resolve to today's value (a root slot's default is
  // the value rules.css used before the slot existed).
  test('per-element tokens read the chains the registry declares', () => {
    const css = rulesCss
      .replace(/\s+/g, ' ')
      .replace(/\( /g, '(')
      .replace(/ \)/g, ')');
    expect(css).toContain(
      'font-size: var(--emiljs-h2-font-size, calc(1em * pow(var(--emiljs-scale-ratio), 2)))',
    );
    expect(css).toContain(
      'font-family: var(--emiljs-h3-font-family, var(--emiljs-header-font-family))',
    );
    expect(css).toContain(
      'font-weight: var(--emiljs-h4-weight, var(--emiljs-header-weight))',
    );
    expect(css).toContain(
      'line-height: var(--emiljs-h1-line-height, var(--emiljs-header-line-height, 1.1))',
    );
    expect(css).toContain(
      'color: var(--emiljs-link-hover, var(--emiljs-link, var(--emiljs-fg)))',
    );
    expect(css).toContain(
      'background: var(--emiljs-pre-bg, var(--emiljs-code-bg))',
    );
    expect(css).toContain(
      'color: var(--emiljs-pre-color, var(--emiljs-code-color, inherit))',
    );
    expect(css).toContain('color: var(--emiljs-code-color, inherit)');
    expect(css).toContain('color: var(--emiljs-strong-color, inherit)');
    expect(css).toContain('color: var(--emiljs-em-color, inherit)');
    expect(css).toContain(
      'color: var(--emiljs-list-marker-color, var(--emiljs-accent))',
    );
    expect(css).toContain('margin-block-start: var(--emiljs-list-gap, 0.25em)');
    expect(css).toContain('color: var(--emiljs-blockquote-color, inherit)');
    expect(css).toContain(
      'background: var(--emiljs-blockquote-bg, transparent)',
    );
    expect(css).toContain(
      'var(--emiljs-blockquote-border, var(--emiljs-accent))',
    );
  });

  // Assert each non-default theme actually re-points the palette, so a broken
  // override can't pass silently: dark inverts bg/fg, editorial swaps in its
  // serif stacks. Checked against the theme's own values file (not the
  // combined CSS) since these are override-only.
  test('dark overrides the palette away from the light default', () => {
    const css = readSrc('../src/themes/dark.css');
    expect(css).toContain('--emiljs-bg: #14161a');
    expect(css).toContain('--emiljs-fg: #f2f2f2');
    expect(css).not.toContain('--emiljs-bg: #ffffff');
  });

  test('editorial overrides colors and the typography stacks', () => {
    const css = readSrc('../src/themes/editorial.css');
    expect(css).toContain('--emiljs-bg: #faf9f6');
    expect(css).toContain("'Fraunces'");
    expect(css).not.toContain('--emiljs-header-font-family: system-ui');
  });
});
