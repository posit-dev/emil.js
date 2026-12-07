// The prose half of the generated CLI reference. The commands, their options,
// defaults and one-line descriptions are read from `createCli()` in
// `@emiljs/cli`, so they cannot drift from what the binary accepts; this file
// holds what a command definition cannot: summaries, synopses, examples,
// notes and the defaults that are computed rather than literal.
//
// A test (packages/cli/test/cli-reference.test.ts) fails when a command or
// option is missing here or when an entry here names one that no longer exists.

export const INTRO =
  'The `emiljs` binary builds, serves and exports decks, and scaffolds themes and extensions. Every command takes `--json` for machine-readable output.';

/** Defaults that are not a literal in the option definition, and richer text. */
export const OPTIONS = {
  'build --asset-inline-limit': { default: '100 KB' },
  'build --theme': { default: 'from the deck' },
  'build --browser': { default: 'discovered' },
  'build --sanitize': {
    text: 'Sanitize raw HTML, for untrusted input. Third-party extensions are not loaded.',
  },
  'build --check': {
    text: 'Warn about slides whose content overflows the slide box. Needs a browser; never fails the build.',
  },
  'export --format': {
    text: '`pdf`, `png` or `pptx`. Required unless `--og-image` is given.',
  },
  'export --range': { default: 'all' },
  'export --steps': {
    text: 'PDF only. One page per step: a slide with S steps is S + 1 pages.',
  },
  'export --out': {
    default: 'current folder',
    text: 'Where to write. PDF, PPTX and the social card accept a file or a folder; PNG writes one file per slide, so it is a folder.',
  },
  'export --browser': { default: 'discovered' },
  'export --theme': { default: 'from the deck' },
  'add --as': { default: 'the repo name' },
  'grammar --grammars-version': { default: 'lock file, else pinned' },
};

export const COMMANDS = {
  build: {
    summary: 'Build a deck to static HTML',
    about:
      'Build a deck to static HTML. The default is deck mode: the static page plus the runtime that adds navigation.',
    synopsis: ['emiljs build <input> [options]'],
    examples: [
      'emiljs build deck.md',
      'emiljs build deck.md --out public --self-contained',
      'emiljs build deck.md --mode print --theme dark',
      'emiljs build deck.md --check --browser /usr/bin/chromium',
    ],
  },
  dev: {
    summary: 'Serve a deck with live reload',
    about:
      "Serve a deck with live reload. Saving swaps the slides in place and stays on the current slide. A change to the deck's theme or extension files is picked up too.",
    synopsis: ['emiljs dev <input> [options]'],
    examples: ['emiljs dev deck.md --port 4000 --open'],
  },
  export: {
    summary: 'Export to PDF, PNG or PPTX, or make a social card',
    about:
      'Export a deck to PDF, PNG or PPTX, or render a social card. It drives a browser you already have installed, and one is discovered unless you pass `--browser`.',
    synopsis: [
      'emiljs export <input> --format pdf|png|pptx [options]',
      'emiljs export <input> --og-image [spec]',
    ],
    examples: [
      'emiljs export deck.md --format pdf',
      'emiljs export deck.md --format pdf --steps --range 2-4',
      'emiljs export deck.md --format png --scale 2',
      'emiljs export deck.md --format pptx --out handouts',
      'emiljs export deck.md --og-image slide-3',
    ],
    notes: [
      '`--steps` with PNG or PPTX is an error (`STEPS_NEEDS_PDF`). PPTX output maps block-level text and images to editable shapes.',
    ],
  },
  new: {
    summary: 'Scaffold a deck, theme or theme package',
    about:
      'Scaffold a project. Existing files are never overwritten, and a bundled theme name is refused.',
    synopsis: [
      'emiljs new deck <dir> [--title <title>]',
      'emiljs new theme <name> [--dir <dir>]',
      'emiljs new theme-package <name> [--dir <dir>]',
    ],
    after: [
      '| Kind | Writes |',
      '| --- | --- |',
      '| `deck` | `deck.md` with a starter slide pair, and an `assets/` folder |',
      "| `theme` | `<name>.css`, with every stable token set to the default theme's value |",
      '| `theme-package` | A folder with the CSS, a starter `.template.md` of layouts, and an assets folder for fonts |',
    ],
    examples: [
      'emiljs new deck talk --title "Q3 review"',
      'emiljs new theme sunrise',
      'emiljs new theme-package acme --dir packages',
    ],
  },
  'lint-theme': {
    summary: "Check a theme's CSS",
    about:
      'Check theme CSS: token names, slide-box limits, units, contrast and more. It also prints the variants a theme adds. `build` and `dev` run it once on a theme the deck brings itself.',
    synopsis: ['emiljs lint-theme <files...> [--strict]'],
    after: [
      '| Severity | Examples | Fails the command? |',
      '| --- | --- | --- |',
      '| error | An unregistered token, a rule that moves the slide box, CSS that does not parse | Always |',
      '| warning | Percent or viewport units where a size should follow the canvas | With `--strict` |',
      '| info | Contrast under AA, a hardcoded color, a missing `color-scheme` | Never |',
    ],
    examples: ['emiljs lint-theme sunrise.css --strict'],
  },
  'lint-template': {
    summary: "Check a template package's layouts",
    about:
      "Check a template package's layout skeletons, given its `<name>.css` or `<name>.template.md`, against the theme they render under. Duplicate layout names and unknown tokens are errors; unknown variants and classes are warnings.",
    synopsis: ['emiljs lint-template <files...> [--strict]'],
    examples: ['emiljs lint-template acme.template.md --strict'],
  },
  extensions: {
    summary: 'List, inspect or scaffold extensions',
    about: 'See what a build includes, or scaffold an extension.',
    synopsis: [
      'emiljs extensions list <deck>',
      'emiljs extensions inspect <deck|name>',
      'emiljs extensions new <name> [--dir <dir>]',
    ],
    after: [
      '| Action | What it does |',
      '| --- | --- |',
      "| `list` | Load a deck's extensions the way `build` does and print each with its version, source and what it provides, then any warnings |",
      '| `inspect` | The same, with every slot spelled out. Given a name or `./` path instead of a deck, it inspects that one extension |',
      '| `new` | Write a folder extension: manifest, stylesheet, template and a demo deck that loads it |',
    ],
    examples: [
      'emiljs extensions list deck.md',
      'emiljs extensions inspect ./emiljs-extensions/progress',
      'emiljs extensions new callouts --dir emiljs-extensions',
    ],
  },
  add: {
    summary: 'Install an extension from GitHub',
    about:
      'Install an extension from a GitHub repository into `emiljs-extensions/<name>/`. Nothing that is downloaded is imported or run, so read its `index.js` first: an extension is code that runs in your build. The deck is not edited; the `extensions:` line to paste is printed.',
    synopsis: ['emiljs add <org/name[@ref]> [options]'],
    examples: [
      'emiljs add acme/emiljs-callouts',
      'emiljs add acme/emiljs-callouts@v1.2.0 --as callouts',
    ],
    notes: [
      'A lock file, `extensions.lock.json`, records the source, ref, commit and a checksum per file.',
    ],
  },
  grammar: {
    summary: 'Download Shiki grammars',
    about:
      "Download Shiki grammars into the deck's folder so code in more languages highlights.",
    synopsis: [
      'emiljs grammar add <lang...>',
      'emiljs grammar fetch <deck>',
      'emiljs grammar list [query]',
    ],
    examples: [
      'emiljs grammar list rust',
      'emiljs grammar add rust haskell',
      'emiljs grammar fetch deck.md',
    ],
  },
};

export const GLOBAL_TEXT = {
  json: 'Print one JSON object instead of human text, for results and errors.',
  help: 'Show help for the CLI or a command.',
  version: 'Print the version.',
};

export const JSON_SUCCESS = `{
  "ok": true,
  "command": "build",
  "written": ["dist/index.html"]
}`;

export const JSON_FAILURE = `{
  "ok": false,
  "command": "build",
  "error": {
    "code": "FRONTMATTER_YAML_INVALID",
    "message": "...",
    "location": { "line": 4, "column": 2 }
  }
}`;

export const EXIT_CODES = [
  '**0** when the command succeeded. Warnings, including `--check` findings, do not change it.',
  '**1** when it failed: a bad deck or extension, or a lint error (and a lint warning under `--strict`).',
];
