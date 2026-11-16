/**
 * `emiljs lint-template <theme.css | file.template.md>` (issue #281): check a
 * template package's layout skeletons against the theme they ship with, so a
 * skeleton that leans on a variant, class or style token the theme never
 * defines is caught here rather than breaking under one theme only.
 *
 * Checks (each finding has a stable `rule` id, same shape as `lint-theme`):
 *
 *   - `no-layouts`           error    the file has no `layout-name` slide
 *   - `missing-layout-name`  warning  a slide with no `layout-name` (the picker ignores it)
 *   - `duplicate-layout-name` error   two slides share one `layout-name`
 *   - `unknown-variant`      warning  `variant:` names a variant no loaded CSS styles
 *   - `unknown-style-token`  error    a `style:` key that is not a registered token
 *   - `unknown-class`        warning  a `.class` no loaded CSS defines
 *   - `missing-theme-asset`  warning  a `theme:<ref>` (skeleton or `@font-face`) the
 *                                     package's `.assets/` directory does not hold
 *
 * "Loaded CSS" is what a build loads: core's base.css, the shared rules, the
 * default token values, the class vocabulary, then the package's own CSS.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from '@emiljs/core';
import { CLASSES, TOKENS, themeVocabulary } from '@emiljs/themes';
import type { LintFinding } from '@emiljs/themes/lint';
import { getAssets } from '../assets.js';

export type { LintFinding };

/** Classes the contract itself emits or consumes, not defined by any theme. */
const CONTRACT_CLASSES = ['columns', 'column', 'notes', 'fragment'];

/** The CSS beneath every theme, as a build loads it. */
function baseLayers(): string[] {
  const assets = getAssets();
  return [
    assets.baseCss(),
    assets.themeText('base/rules.css'),
    assets.themeText('themes/default.css'),
    assets.themeText('vocabulary.css'),
  ];
}

/** Class names a stylesheet mentions in a selector (approximate: it also reads values). */
export function scanClasses(css: string): string[] {
  const text = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/url\([^)]*\)/g, '')
    .replace(/"[^"]*"|'[^']*'/g, '');
  const found = new Set<string>();
  for (const m of text.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) found.add(m[1]!);
  return [...found];
}

/** Class names written in a slide's Markdown attributes (`{.a .b}`, `::: {.a}`). */
function slideClasses(source: string): string[] {
  const found = new Set<string>();
  const stripped = source.replace(/"[^"]*"|'[^']*'/g, '""');
  for (const block of stripped.matchAll(/\{([^{}\n]*)\}/g)) {
    for (const m of block[1]!.matchAll(/(?:^|\s)\.(-?[_a-zA-Z][\w-]*)/g)) {
      found.add(m[1]!);
    }
  }
  return [...found];
}

const themeRefs = (text: string): string[] => [
  ...new Set(
    [...text.matchAll(/theme:([^\s)"'\]`]+)/g)].map((m) =>
      m[1]!.replace(/[,;.]+$/, ''),
    ),
  ),
];

export interface LintTemplateInput {
  /** The `template.md` text. */
  template: string;
  /** The package's own CSS, when it has one next to the template. */
  css?: string;
  /** The package's `<name>.assets/` directory, to check `theme:` references. */
  assetsDir?: string;
}

/** Lint one template's skeletons against the CSS they will render under. */
export function lintTemplate(input: LintTemplateInput): LintFinding[] {
  const findings: LintFinding[] = [];
  const add = (f: LintFinding) => findings.push(f);

  const layers = [...baseLayers(), ...(input.css ? [input.css] : [])];
  const variants = new Set(themeVocabulary(layers).variants);
  const classes = new Set<string>([
    ...CLASSES,
    ...CONTRACT_CLASSES,
    ...layers.flatMap(scanClasses),
  ]);
  const tokens = new Set<string>(TOKENS);
  const assetExists = (ref: string) =>
    input.assetsDir !== undefined && existsSync(resolve(input.assetsDir, ref));

  let deck: ReturnType<typeof parse>;
  try {
    deck = parse(input.template);
  } catch (err) {
    return [
      {
        rule: 'parse-error',
        severity: 'error',
        message: `the template does not parse: ${err instanceof Error ? err.message : String(err)} (it starts with an empty \`---\` / \`---\` document frontmatter block, then one slide per layout).`,
      },
    ];
  }
  const seen = new Map<string, number>();
  let named = 0;

  deck.slides.forEach((slide, i) => {
    const fm = slide.frontmatter ?? {};
    const name = fm['layout-name'];
    const where = slide.line;
    if (typeof name !== 'string' || name.trim() === '') {
      add({
        rule: 'missing-layout-name',
        severity: 'warning',
        message: `slide ${i + 1} has no \`layout-name\`, so the layout picker ignores it.`,
        line: where,
      });
    } else {
      named++;
      const label = `layout "${name}"`;
      const first = seen.get(name);
      if (first !== undefined) {
        add({
          rule: 'duplicate-layout-name',
          severity: 'error',
          message: `${label} is already used by slide ${first}; layout names must be unique.`,
          line: where,
        });
      } else {
        seen.set(name, i + 1);
      }

      for (const v of slide.config.variant) {
        if (!variants.has(v)) {
          add({
            rule: 'unknown-variant',
            severity: 'warning',
            message: `${label} uses variant "${v}", which no loaded CSS styles (add a \`[data-variant~="${v}"]\` rule to the theme).`,
            line: where,
          });
        }
      }
      for (const key of Object.keys(slide.config.style ?? {})) {
        if (!tokens.has(key)) {
          add({
            rule: 'unknown-style-token',
            severity: 'error',
            message: `${label} sets style token "${key}", which is not a registered token.`,
            line: where,
          });
        }
      }
      for (const cls of [
        ...new Set([...slide.config.class, ...slideClasses(slide.source)]),
      ]) {
        if (!classes.has(cls)) {
          add({
            rule: 'unknown-class',
            severity: 'warning',
            message: `${label} uses class ".${cls}", which no loaded CSS defines.`,
            line: where,
          });
        }
      }
      for (const ref of themeRefs(slide.source)) {
        if (!assetExists(ref)) {
          add({
            rule: 'missing-theme-asset',
            severity: 'warning',
            message: `${label} references \`theme:${ref}\`, which the package's .assets/ directory does not hold.`,
            line: where,
          });
        }
      }
    }
  });

  if (named === 0) {
    add({
      rule: 'no-layouts',
      severity: 'error',
      message:
        'no slide has a `layout-name`, so this template defines no layouts.',
    });
  }

  for (const ref of themeRefs(
    (input.css ?? '').replace(/\/\*[\s\S]*?\*\//g, ''),
  )) {
    if (!assetExists(ref)) {
      add({
        rule: 'missing-theme-asset',
        severity: 'warning',
        message: `the theme CSS references \`theme:${ref}\`, which the package's .assets/ directory does not hold.`,
      });
    }
  }
  return findings;
}

/**
 * Lint a package given the path of its theme CSS or its `.template.md`; the
 * sibling files (`<name>.css`, `<name>.template.md`, `<name>.assets/`) are found
 * by the same naming convention the resolver uses.
 */
export function lintTemplateFile(path: string): LintFinding[] {
  const abs = resolve(path);
  const isTemplate = abs.endsWith('.template.md');
  const stem = isTemplate
    ? abs.slice(0, -'.template.md'.length)
    : abs.replace(/\.css$/, '');
  const templatePath = `${stem}.template.md`;
  const cssPath = `${stem}.css`;
  if (!existsSync(templatePath)) {
    return [
      {
        rule: 'no-template',
        severity: 'error',
        message: `${templatePath} does not exist; a template package ships \`<name>.template.md\` next to \`<name>.css\`.`,
      },
    ];
  }
  return lintTemplate({
    template: readFileSync(templatePath, 'utf8'),
    css: existsSync(cssPath) ? readFileSync(cssPath, 'utf8') : undefined,
    assetsDir: `${stem}.assets`,
  });
}
