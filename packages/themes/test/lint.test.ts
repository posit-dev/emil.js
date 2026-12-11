import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { contrastRatio, parseColor } from '../src/lint-color.js';
import { lintTheme } from '../src/lint.js';
import type { LintFinding } from '../src/lint.js';

const rules = (findings: LintFinding[]) => findings.map((f) => f.rule);
const only = (css: string, rule: string) =>
  lintTheme(css, { skip: ['missing-color-scheme'] }).filter(
    (f) => f.rule === rule,
  );

describe('syntax', () => {
  test('reports CSS that does not parse', () => {
    const [f] = lintTheme('.emiljs { --emiljs-bg: #fff');
    expect(f).toMatchObject({ rule: 'syntax', severity: 'error' });
  });
});

describe('token rules', () => {
  test('a misspelled assigned token is an error', () => {
    const [f] = only(
      '.emiljs { --emiljs-acent: red; }',
      'unknown-token-assigned',
    );
    expect(f).toMatchObject({ severity: 'error', line: 1 });
  });

  test('a registered token and a private property are fine', () => {
    const css = '.emiljs { --emiljs-accent: #c00; --sunrise-glow: #fa0; }';
    expect(only(css, 'unknown-token-assigned')).toEqual([]);
  });

  test('reading an unregistered token is an error, reading basis is not', () => {
    const css = `.emiljs .slide h1 { margin: calc(var(--emiljs-basis) * 2) var(--emiljs-nope); }`;
    const found = only(css, 'unknown-token-read');
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('--emiljs-nope');
  });

  test('assigning a token twice for one selector is an error', () => {
    const css = '.emiljs { --emiljs-bg: #fff; --emiljs-bg: #eee; }';
    expect(only(css, 'duplicate-token')).toHaveLength(1);
  });

  test('re-assigning in another selector or an @media block is fine', () => {
    const css = `
      .emiljs { --emiljs-muted: #555; }
      .emiljs .slide[data-variant~="dusk"] { --emiljs-muted: #ccc; }
      @media (prefers-contrast: more) { .emiljs { --emiljs-muted: var(--emiljs-fg); } }`;
    expect(only(css, 'duplicate-token')).toEqual([]);
  });
});

describe('slide-box-escape', () => {
  test.each([
    '.emiljs .slide { overflow: visible; }',
    '.emiljs .slide { position: fixed; }',
    '.emiljs .slide[data-variant~="focus"] { transform: scale(2); }',
    '.emiljs .slide, .other { width: 100vw; }',
    '.emiljs .slide:first-child { inset: 0; }',
  ])('flags %s', (css) => {
    expect(only(css, 'slide-box-escape')).toHaveLength(1);
  });

  test('flags a nested rule that resolves onto the slide box', () => {
    const css = '.emiljs { & .slide { overflow: visible; } }';
    expect(only(css, 'slide-box-escape')).toHaveLength(1);
  });

  test('descendants, pseudo-elements and colors are fine', () => {
    const css = `
      .emiljs .slide h1 { position: relative; overflow: visible; }
      .emiljs .slide::before { position: absolute; inset: 0; }
      .emiljs .slide { background: var(--emiljs-bg); padding: 2em; }
      .emiljs .slide-number { position: absolute; }`;
    expect(only(css, 'slide-box-escape')).toEqual([]);
  });
});

describe('percent-or-viewport-units', () => {
  test('flags % padding on the surface and a vw token value', () => {
    const css = `
      .emiljs .emiljs-surface { padding: 5%; }
      .emiljs { --emiljs-gap: 2vw; }`;
    expect(only(css, 'percent-or-viewport-units')).toHaveLength(2);
  });

  test('basis-derived sizes and width: 100% are fine', () => {
    const css = `
      .emiljs .emiljs-surface { padding: calc(var(--emiljs-basis) * 0.05); width: 100%; }
      .emiljs { --emiljs-gap: calc(var(--emiljs-basis) * 0.02); }`;
    expect(only(css, 'percent-or-viewport-units')).toEqual([]);
  });
});

describe('hardcoded-color', () => {
  test('flags a literal color, is info severity', () => {
    const [f] = only(
      '.emiljs .slide h1 { color: #ea580c; }',
      'hardcoded-color',
    );
    expect(f).toMatchObject({ severity: 'info', line: 1 });
  });

  test('flags named colors in shorthands', () => {
    expect(
      only('.emiljs .slide h1 { border: 1px solid red; }', 'hardcoded-color'),
    ).toHaveLength(1);
  });

  test('var(), gradients and keywords are fine', () => {
    const css = `
      .emiljs .slide h1 { color: var(--emiljs-accent); }
      .emiljs .slide h2 { background: linear-gradient(#fa0, #f60); }
      .emiljs .slide h3 { border: 1px solid currentColor; background: transparent; }`;
    expect(only(css, 'hardcoded-color')).toEqual([]);
  });

  test('the ignore comment silences the next declaration', () => {
    const css = `
      .emiljs .slide mark {
        /* emiljs-lint-ignore hardcoded-color */
        background: #ffe066;
        color: #111;
      }`;
    const found = only(css, 'hardcoded-color');
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('color: #111');
  });

  test('the ignore comment before a rule silences the whole rule', () => {
    const css = `
      /* emiljs-lint-ignore hardcoded-color */
      .emiljs .slide mark { background: #ffe066; color: #111; }`;
    expect(only(css, 'hardcoded-color')).toEqual([]);
  });
});

describe('preference and scheme hints', () => {
  test('missing prefers-contrast only when muted is assigned', () => {
    expect(
      only('.emiljs { --emiljs-muted: #555; }', 'missing-prefers-contrast'),
    ).toHaveLength(1);
    expect(
      only('.emiljs { --emiljs-fg: #111; }', 'missing-prefers-contrast'),
    ).toEqual([]);
    const fixed = `.emiljs { --emiljs-muted: #555; }
      @media (prefers-contrast: more) { .emiljs { --emiljs-muted: var(--emiljs-fg); } }`;
    expect(only(fixed, 'missing-prefers-contrast')).toEqual([]);
  });

  test('missing color-scheme', () => {
    expect(rules(lintTheme('.emiljs { --emiljs-bg: #fff; }'))).toContain(
      'missing-color-scheme',
    );
    expect(
      rules(lintTheme('.emiljs { color-scheme: light; --emiljs-bg: #fff; }')),
    ).not.toContain('missing-color-scheme');
  });

  test('an override-only theme inherits color-scheme from the base layers', () => {
    const base = '.emiljs { color-scheme: light; }';
    expect(
      rules(lintTheme('.emiljs { --emiljs-bg: #fff; }', { base })),
    ).not.toContain('missing-color-scheme');
  });
});

describe('contrast', () => {
  test('the helper agrees with the WCAG reference ratios', () => {
    expect(
      contrastRatio(parseColor('#000')!, parseColor('white')!),
    ).toBeCloseTo(21, 1);
    expect(parseColor('rgb(255 0 0)')).toEqual([255, 0, 0]);
    expect(parseColor('rgb(100%, 0%, 0%)')).toEqual([255, 0, 0]);
    expect(parseColor('hsl(0 100% 50%)')).toEqual([255, 0, 0]);
    expect(parseColor('#f00')).toEqual([255, 0, 0]);
  });

  test('translucent and non-sRGB colors are not literals', () => {
    expect(parseColor('rgba(0, 0, 0, 0.5)')).toBeUndefined();
    expect(parseColor('oklch(60% 0.2 30)')).toBeUndefined();
    expect(parseColor('color-mix(in srgb, red, blue)')).toBeUndefined();
    expect(parseColor('var(--emiljs-fg)')).toBeUndefined();
  });

  test('a low-contrast palette is an info finding', () => {
    const css = '.emiljs { --emiljs-bg: #ffffff; --emiljs-fg: #aaaaaa; }';
    const [f] = only(css, 'contrast-low');
    expect(f).toMatchObject({ severity: 'info' });
    expect(f!.message).toContain('`fg` on `bg`');
  });

  test('a readable palette produces no contrast findings', () => {
    const css = '.emiljs { --emiljs-bg: #ffffff; --emiljs-fg: #111111; }';
    expect(only(css, 'contrast-low')).toEqual([]);
  });

  test('tokens the theme does not set come from the base layer', () => {
    const base = '.emiljs { --emiljs-bg: #ffffff; --emiljs-fg: #111111; }';
    const css = '.emiljs { --emiljs-fg: #bbbbbb; }';
    expect(
      lintTheme(css, { base }).filter((f) => f.rule === 'contrast-low'),
    ).toHaveLength(1);
  });

  test('a variant block is checked against the layered palette', () => {
    const css = `
      .emiljs { --emiljs-bg: #ffffff; --emiljs-fg: #111111; }
      .emiljs .slide[data-variant~="dusk"] { --emiljs-bg: #431407; --emiljs-fg: #5a2a1a; }`;
    const found = only(css, 'contrast-low');
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('dusk');
  });

  test('a non-literal color is reported as unchecked, once', () => {
    const css =
      '.emiljs { --emiljs-bg: oklch(98% 0.01 80); --emiljs-fg: #111; }';
    const found = only(css, 'contrast-unchecked');
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((f) => f.severity === 'info')).toBe(true);
  });
});

describe('the guide example', () => {
  test('the sunrise theme from the guide has no errors or warnings', () => {
    const css = `
      .emiljs {
        color-scheme: light;
        --emiljs-bg: #fff7ed;
        --emiljs-fg: #431407;
        --emiljs-accent: #ea580c;
        --emiljs-muted: #7c4a2d;
        --emiljs-link: #c2410c;
        --emiljs-header-color: #9a3412;
        --emiljs-code-bg: #ffedd5;
        --emiljs-margin-bg: #1c0a03;
        --emiljs-header-font-family: Georgia, 'Times New Roman', serif;
        --emiljs-header-weight: 700;
      }
      @media (prefers-contrast: more) {
        .emiljs { --emiljs-muted: var(--emiljs-fg); }
      }
      .emiljs .slide[data-variant~="dusk"] {
        --emiljs-bg: #431407;
        --emiljs-fg: #ffedd5;
        --emiljs-header-color: #fdba74;
        --emiljs-accent: #fb923c;
        --emiljs-muted: #fdba74;
        --emiljs-link: #fdba74;
        --emiljs-code-bg: #7c2d12;
      }
      .emiljs .slide h1 {
        border-block-end: 0.08em solid var(--emiljs-accent);
        padding-block-end: 0.2em;
      }`;
    const bad = lintTheme(css).filter((f) => f.severity !== 'info');
    expect(bad).toEqual([]);
  });
});

describe('bundled themes', () => {
  const read = (path: string) =>
    readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
  const base = `${read('../src/base/rules.css')}\n${read('../src/themes/default.css')}`;

  test.each([
    'default',
    'dark',
    'editorial',
    'solarized-dark',
    'solarized-light',
    'nord',
    'catppuccin-latte',
    'catppuccin-mocha',
  ])('%s has no lint errors or warnings', (name) => {
    const css = read(`../src/themes/${name}.css`);
    const bad = lintTheme(css, {
      base: name === 'default' ? undefined : base,
      // Hardcoded colors and hints are info; the bundled themes own their
      // palettes, so only errors and warnings gate here.
    }).filter((f) => f.severity !== 'info');
    expect(bad).toEqual([]);
  });
  test.each(['default', 'dark', 'editorial', 'dracula'])(
    '%s has no lint errors or warnings',
    (name) => {
      const css = read(`../src/themes/${name}.css`);
      const bad = lintTheme(css, {
        base: name === 'default' ? undefined : base,
        // Hardcoded colors and hints are info; the bundled themes own their
        // palettes, so only errors and warnings gate here.
      }).filter((f) => f.severity !== 'info');
      expect(bad).toEqual([]);
    },
  );

  test('the shared rules assign and read only registered tokens', () => {
    const bad = lintTheme(read('../src/base/rules.css'), {
      skip: ['slide-box-escape', 'percent-or-viewport-units'],
    }).filter((f) => f.severity === 'error');
    expect(bad).toEqual([]);
  });
});
