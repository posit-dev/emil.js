/**
 * `emiljs new deck <dir>` / `emiljs new theme <name>` (issue #230): scaffold the
 * file layout and naming conventions a new project needs, so nobody has to read
 * source to learn them.
 *
 *   - `new deck`  -> `<dir>/deck.md` (`DECK_FILENAME`) with a starter slide or
 *     two, plus an empty `<dir>/assets/` folder.
 *   - `new theme-package` -> `<name>/` with the CSS, a starter `template.md`,
 *     `<name>.assets/` and a `package.json` (issue #281).
 *   - `new theme` -> `<name>.css`, a token-bridge-correct theme: every `stable`
 *     token is assigned as `--emiljs-<stem>`, every `unstable` one is listed
 *     commented out, both generated from `@emiljs/themes`'s `TOKEN_DEFS` (the
 *     source of truth), so the file passes the divergence lint as written.
 *
 * Nothing existing is ever overwritten: a scaffold target that already exists
 * is an error.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { DECK_FILENAME } from '@emiljs/core';
import { BUNDLED_THEMES, TOKEN_DEFS } from '@emiljs/themes';
import { EmiljsError } from '../errors.js';
import { BUILT_IN_NAMES } from '../builtins.js';
import { FIRST_PARTY } from '../extensions.js';

/** Lowercase letters, digits and single hyphens, starting with a letter. */
const NAME_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** The target of a scaffold already exists, or its name is unusable. */
export class ScaffoldError extends EmiljsError {
  constructor(message: string) {
    super('SCAFFOLD_FAILED', message);
    this.name = 'ScaffoldError';
  }
}

export interface NewDeckOptions {
  /** Deck title for the frontmatter (default: the folder name). */
  title?: string;
}

export interface NewThemeOptions {
  /** Directory to write `<name>.css` into (default: the working directory). */
  dir?: string;
}

/** Starter values for the stable tokens, mirroring the bundled default theme. */
const STARTER_VALUES: Record<string, string> = {
  bg: '#ffffff',
  fg: '#111111',
  accent: '#536e56',
  muted: '#515b52',
  link: '#536e56',
  'header-color': '#111111',
  'bg-image': 'none',
  'code-bg': '#f5f5f5',
  'margin-bg': '#000000',
  'font-family':
    "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', 'Noto Sans', Arial, sans-serif",
  'header-font-family':
    "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', 'Noto Sans', Arial, sans-serif",
  'mono-font-family':
    "ui-monospace, 'SF Mono', Menlo, 'Cascadia Mono', Consolas, 'DejaVu Sans Mono', 'Liberation Mono', monospace",
  'font-size': 'calc(var(--emiljs-basis) * 0.032)',
  'line-height': '1.4',
  padding: 'calc(var(--emiljs-basis) * 0.05)',
  gap: '0.75em',
  radius: '0.25em',
};

function deckSource(title: string): string {
  return `---
title: ${JSON.stringify(title)}
---

# ${title}

A first slide. Edit \`${DECK_FILENAME}\` and run \`emiljs dev ${DECK_FILENAME}\`.

***

## A second slide

- Slides are separated by \`***\`
- Put images and other files in \`assets/\`
`;
}

/** Create `<dir>/deck.md` and `<dir>/assets/`. Returns the paths written. */
export function newDeck(dir: string, options: NewDeckOptions = {}): string[] {
  const root = resolve(dir);
  const deckPath = join(root, DECK_FILENAME);
  if (existsSync(deckPath)) {
    throw new ScaffoldError(`${deckPath} already exists; not overwriting.`);
  }
  const assets = join(root, 'assets');
  mkdirSync(assets, { recursive: true });
  const title = options.title ?? root.split(/[\\/]/).pop() ?? 'Untitled';
  writeFileSync(deckPath, deckSource(title));
  writeFileSync(join(assets, '.gitkeep'), '');
  return [deckPath, join(assets, '.gitkeep')];
}

/** The theme stylesheet text, generated from the token registry. */
export function themeSource(name: string): string {
  const stable = TOKEN_DEFS.filter((t) => t.tier === 'stable');
  const unstable = TOKEN_DEFS.filter((t) => t.tier === 'unstable');
  const line = (stem: string, prefix = '') =>
    `${prefix}--emiljs-${stem}: ${STARTER_VALUES[stem] ?? 'initial'};`;
  return `/*
 * ${name}: an emil.js theme. Use it from a deck with \`theme: ./${name}.css\`.
 *
 * \`@emiljs/cli\` always loads the shared rules and the default token values
 * first, so this file only needs the tokens it overrides. Each token is
 * \`--emiljs-<stem>\`, the same stem as the \`style:\` frontmatter key. Only these
 * names are assignable; \`--emiljs-basis\` and \`--emiljs-aspect\` are core-owned.
 */
.emiljs {
  /* Stable tokens */
${stable.map((t) => `  ${line(t.name)}`).join('\n')}

  /* Unstable tokens (names may change): uncomment to override */
${unstable.map((t) => `  /* ${line(t.name)} */`).join('\n')}
}

/* Someone who asks for more contrast gets muted text at full strength. Keep
 * this if you change \`muted\`. */
@media (prefers-contrast: more) {
  .emiljs {
    --emiljs-muted: var(--emiljs-fg);
  }
}
`;
}

function assertThemeName(name: string): void {
  if (!NAME_RE.test(name)) {
    throw new ScaffoldError(
      `Invalid theme name "${name}": use lowercase letters, digits and hyphens.`,
    );
  }
  if ((BUNDLED_THEMES as readonly string[]).includes(name)) {
    throw new ScaffoldError(
      `"${name}" is a bundled theme name and would be shadowed by it; pick another.`,
    );
  }
}

/** The starter `<name>.template.md`: a few layouts that pass `lint-template`. */
export function templateSource(): string {
  return `---
---

---
layout-name: "Title"
variant: title
---

# {placeholder="Click to add title"}

{placeholder="Click to add subtitle"}

***

---
layout-name: "Content"
variant: content
---

## {placeholder="Click to add title"}

{placeholder="Click to add text"}

***

---
layout-name: "Title with Picture"
variant: media
---

## {placeholder="Click to add title"}

:::: {.columns}
::: {.column}
{placeholder="Click to add text"}
:::

::: {.column}
![Click to add a picture](){placeholder="Click to add a picture"}
:::
::::
`;
}

/** The font-wiring boilerplate appended to a package's CSS, commented out. */
const FONT_BOILERPLATE = `
/* Bundled font: put the file in <name>.assets/fonts/, uncomment, and point a
 * font token at the family. \`theme:\` resolves inside <name>.assets/.
 *
 * @font-face {
 *   font-family: 'My Font';
 *   src: url(theme:fonts/my-font.woff2) format('woff2');
 *   font-display: swap;
 * }
 *
 * Then set \`--emiljs-header-font-family: 'My Font', Georgia, serif;\` above.
 * Check the font's license allows redistribution and ship its text too.
 */
`;

export interface NewThemePackageOptions {
  /** Directory to create `<name>/` in (default: the working directory). */
  dir?: string;
}

/**
 * Create a template package `<dir>/<name>/` (issue #281): the theme CSS, a
 * starter `template.md`, an `assets/` directory and a `package.json` whose `"."`
 * export is the CSS, laid out the way the resolver finds them (siblings sharing
 * one base name). Returns the paths written.
 */
export function newThemePackage(
  name: string,
  options: NewThemePackageOptions = {},
): string[] {
  assertThemeName(name);
  const root = join(resolve(options.dir ?? '.'), name);
  if (existsSync(root) && readdirSync(root).length > 0) {
    throw new ScaffoldError(`${root} already exists; not overwriting.`);
  }
  const assets = join(root, `${name}.assets`);
  mkdirSync(join(assets, 'fonts'), { recursive: true });
  const files: Record<string, string> = {
    [join(root, 'package.json')]:
      JSON.stringify(
        {
          name,
          version: '0.1.0',
          description: `The ${name} emil.js theme and layouts.`,
          type: 'module',
          exports: { '.': `./${name}.css` },
          files: [`${name}.css`, `${name}.template.md`, `${name}.assets`],
          scripts: {
            lint: `emiljs lint-theme --strict ${name}.css && emiljs lint-template ${name}.css`,
          },
        },
        null,
        2,
      ) + '\n',
    [join(root, `${name}.css`)]: themeSource(name) + FONT_BOILERPLATE,
    [join(root, `${name}.template.md`)]: templateSource(),
    [join(assets, '.gitkeep')]: '',
    [join(assets, 'fonts', '.gitkeep')]: '',
  };
  for (const [file, text] of Object.entries(files)) writeFileSync(file, text);
  return Object.keys(files);
}

/** Create `<dir>/<name>.css`. Returns the path written. */
export function newTheme(
  name: string,
  options: NewThemeOptions = {},
): string[] {
  assertThemeName(name);
  const dir = resolve(options.dir ?? '.');
  const file = join(dir, `${name}.css`);
  if (existsSync(file)) {
    throw new ScaffoldError(`${file} already exists; not overwriting.`);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, themeSource(name));
  return [file];
}

export interface NewExtensionOptions {
  /** Directory to create `<name>/` in (default: the working directory). */
  dir?: string;
}

function assertExtensionName(name: string): void {
  if (!NAME_RE.test(name)) {
    throw new ScaffoldError(
      `Invalid extension name "${name}": use lowercase letters, digits and hyphens.`,
    );
  }
  if (
    (BUILT_IN_NAMES as readonly string[]).includes(name) ||
    Object.hasOwn(FIRST_PARTY, name)
  ) {
    throw new ScaffoldError(
      `"${name}" is a built-in extension name and would be ignored as a local folder; pick another.`,
    );
  }
}

/**
 * Create a folder extension `<dir>/<name>/`: a manifest `index.js`, a sibling
 * `style.css` and `template.md`, a `package.json`, and a `deck.md` that loads it
 * with `extensions: [./]` so `emiljs dev deck.md` shows it at once. The shape
 * mirrors `examples/extensions/callouts`. Returns the paths written.
 */
export function newExtension(
  name: string,
  options: NewExtensionOptions = {},
): string[] {
  assertExtensionName(name);
  const root = join(resolve(options.dir ?? '.'), name);
  if (
    existsSync(root) &&
    (!statSync(root).isDirectory() || readdirSync(root).length > 0)
  ) {
    throw new ScaffoldError(`${root} already exists; not overwriting.`);
  }
  mkdirSync(root, { recursive: true });
  const cls = name;
  const layout = name
    .split('-')
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
  const files: Record<string, string> = {
    [join(root, 'index.js')]:
      `// The extension's manifest. The stylesheet is the sibling \`style.css\` and the
// layout skeleton is \`template.md\` (the folder form). The vocabulary names what
// a deck may use, so the schema, the editor's completion and the class lint
// accept it.
export default {
  name: ${JSON.stringify(name)},
  apiVersion: 1,
  vocabulary: {
    classes: [${JSON.stringify(cls)}],
    layouts: [${JSON.stringify(layout)}],
  },
};
`,
    [join(root, 'style.css')]:
      `/* In this extension's own cascade layer, below the theme: the theme and the deck
   can override any of it without raising specificity. */
.${cls} {
  border-inline-start: 0.35em solid currentColor;
  padding: 0.5em 1em;
  margin-block: 1em;
}
`,
    [join(root, 'template.md')]: `---
---

---
layout-name: ${JSON.stringify(layout)}
---

## {placeholder="Click to add title"}

{.${cls} placeholder="Click to add text"}
`,
    [join(root, 'deck.md')]: `---
title: ${JSON.stringify(layout)}
extensions:
  - ./
---

# ${layout}

Text styled by the extension. {.${cls}}
`,
    [join(root, 'package.json')]:
      JSON.stringify(
        {
          name,
          version: '0.1.0',
          description: `The ${name} emil.js extension.`,
          type: 'module',
          files: ['index.js', 'style.css', 'template.md'],
        },
        null,
        2,
      ) + '\n',
  };
  for (const [file, text] of Object.entries(files)) writeFileSync(file, text);
  return Object.keys(files);
}
