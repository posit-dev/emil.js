/**
 * `@emiljs/cli` — the Node command-line front-end onto the contract. Stage 1
 * ships `build` (md -> html, runtime bundled for deck mode) and `dev` (server +
 * HMR). Self-contained output and exports (PDF/PNG/PPTX) are Stage 3.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { cac } from 'cac';
import { parse } from '@emiljs/core';
import { addExtension } from './add.js';
import { build, type BuildOptions } from './commands/build.js';
import { checkDeck } from './commands/check.js';
import {
  newDeck,
  newExtension,
  newTheme,
  newThemePackage,
} from './commands/new.js';
import { createDevServer, type DevOptions } from './commands/dev.js';
import {
  formatInspect,
  formatList,
  loadReport,
} from './commands/extensions.js';
import {
  exportDeck,
  generateOgImage,
  type ExportFormat,
  type ExportOptions,
} from './commands/export.js';
import { fetchProviderFonts } from './export/fontFetch.js';
import { resolveOgSlide } from './export/og.js';
import { loadExtensions } from './extensions.js';
import {
  ExtensionInstallError,
  ExtensionLoadError,
  isFrontmatterError,
  MissingFormatError,
  toErrorPayload,
} from './errors.js';
import { restoreStrings, type StringOptionSpec } from './options.js';
import { consoleSink, type WarningSink } from './warnings.js';

/** Options shared by every command: the opt-in structured error output. */
interface JsonOption {
  json?: boolean;
}

/**
 * Run a command body, honouring the opt-in `--json` contract. On success it
 * either prints the human lines (default) or one `{ ok: true, ... }` object
 * (`--json`). On failure with `--json` it prints one `{ ok: false, ... }` error
 * object to stderr and sets a non-zero exit code; without `--json` it rethrows,
 * so the human-readable output is exactly as before.
 */
async function run(
  command: string,
  options: JsonOption,
  fn: () => Promise<CommandResult> | CommandResult,
): Promise<void> {
  try {
    const result = await fn();
    if (options.json) {
      const payload: Record<string, unknown> = { ok: true, command };
      if (result.written != null) payload.written = result.written;
      if (result.data != null) Object.assign(payload, result.data);
      process.stdout.write(`${JSON.stringify(payload)}\n`);
    } else {
      for (const line of result.lines ?? []) console.log(line);
    }
  } catch (err) {
    if (options.json) {
      process.stderr.write(`${JSON.stringify(toErrorPayload(command, err))}\n`);
      process.exitCode = 1;
      return;
    }
    if (
      isFrontmatterError(err) ||
      err instanceof ExtensionLoadError ||
      err instanceof ExtensionInstallError
    ) {
      // An authoring mistake, not a crash: one readable line, no stack trace.
      console.error(`emiljs: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

/**
 * Report lint errors and warnings in the deck's own theme as non-blocking
 * warnings. The lint (and its parser) is imported lazily so a plain build
 * never loads it for a bundled theme.
 */
async function warnThemeLint(
  theme: string | string[] | undefined,
  deckDir: string,
  warn: WarningSink,
): Promise<void> {
  const { themeLintWarnings } = await import('./commands/lint-theme.js');
  for (const w of themeLintWarnings(theme, deckDir)) warn(w);
}

interface NewCliOptions extends JsonOption {
  title?: string;
  dir?: string;
}

/** What a command body reports back to `run`: files written + human lines. */
interface CommandResult {
  /** Paths written, echoed under `--json` as `{ ok: true, written }`. */
  written?: string[];
  /** Human-readable lines printed when `--json` is off. */
  lines?: string[];
  /** Extra fields merged into the `--json` result object. */
  data?: Record<string, unknown>;
}

export function createCli() {
  const cli = cac('emiljs');

  cli.option('--json', 'Emit machine-readable JSON (errors, and results)');

  // cac coerces numeric-looking option values ("--range 19" -> 19); put back
  // the text the user typed for every option that is really a string.
  const strs = <T extends object>(
    options: T,
    ...specs: (string | StringOptionSpec)[]
  ): T => restoreStrings(options, cli.rawArgs, specs);

  cli
    .command('build <input>', 'Build a deck to static HTML (md -> html)')
    .option('--out <dir>', 'Output directory', { default: 'dist' })
    .option('--mode <mode>', 'Render mode: scroll | deck | print', {
      default: 'deck',
    })
    .option('--sanitize', 'Sanitize raw HTML (untrusted input)')
    .option(
      '--theme <name>',
      'Override the document theme (bundled name, .css path, or npm package)',
    )
    .option(
      '--self-contained',
      'Emit one portable HTML file (inline CSS/JS/assets)',
    )
    .option(
      '--asset-inline-limit <bytes>',
      'Max bytes to inline per asset; larger assets stay external',
    )
    .option(
      '--no-notes',
      'Leave speaker notes (::: notes) out of the output, for a deck you share',
    )
    .option(
      '--og-image [spec]',
      'Generate + link a social card: auto (slide 1), slide-N (needs a browser)',
    )
    .option(
      '--check',
      'Warn about slides whose content overflows the slide box (needs a browser; never fails the build)',
    )
    .option(
      '--browser <path>',
      'Browser executable for the social card and --check',
    )
    .option(
      '--fetch-fonts',
      'Download provider fonts at build time so the build is offline-safe (default: off)',
    )
    .option(
      '--no-extensions',
      'Skip every third-party extension the deck lists (built-in ones still load)',
    )
    .action(
      async (
        input: string,
        cliOptions: Omit<BuildOptions, 'extensions'> &
          JsonOption & {
            browser?: string;
            fetchFonts?: boolean;
            check?: boolean;
            /** `false` is `--no-extensions`. */
            extensions?: boolean;
          },
      ) =>
        run('build', cliOptions, async () => {
          strs(
            cliOptions,
            'out',
            'mode',
            { flag: 'theme', multiple: true },
            'og-image',
            'browser',
          );
          const { extensions: extensionsFlag, ...options } = cliOptions;
          const source = readFileSync(input, 'utf8');
          const deck = parse(source);
          // Extensions load before the synchronous build, and so does the
          // built-in highlighter's async setup (the deck's `shiki` entry). The
          // sanitizing path is the untrusted one: no third-party module is
          // imported there.
          const loaded = await loadExtensions({
            entries: deck.frontmatter.extensions,
            deckDir: dirname(resolve(input)),
            source,
            frontmatter: deck.frontmatter as Record<string, unknown>,
            trusted: !options.sanitize,
            skipThirdParty: extensionsFlag === false,
            onWarning: options.onWarning,
          });
          // The network step is async and opt-in, so it runs here, ahead of the
          // synchronous build, and its result is handed in.
          const fetchedFonts = options.fetchFonts
            ? await fetchProviderFonts(deck)
            : undefined;
          const { highlighter } = loaded;
          const outFile = build(input, {
            ...options,
            fetchedFonts,
            highlighter,
            extensions: loaded.registry,
          });
          const written = [outFile];
          const lines = [`Built ${input} -> ${outFile}`];
          if (loaded.info) lines.push(loaded.info);

          // Lint a theme the deck brings itself (advisory, never fails the build).
          await warnThemeLint(
            options.theme ?? deck.frontmatter.theme,
            dirname(resolve(input)),
            options.onWarning ?? consoleSink,
          );

          // Overflow check (issue #86): warnings only, the build already shipped.
          if (options.check) {
            const warn = options.onWarning ?? consoleSink;
            const warnings = await checkDeck(input, deck, {
              browser: options.browser,
              theme: options.theme,
              sanitize: options.sanitize,
              highlighter,
              extensions: loaded.registry,
            });
            for (const w of warnings) warn(w);
          }

          // Render the linked social card, if one was requested (browser-bound).
          const fmOg = (deck.frontmatter as Record<string, unknown>).ogImage as
            string | number | boolean | undefined;
          const slide = resolveOgSlide(options.ogImage ?? fmOg);
          if (slide != null) {
            const card = await generateOgImage(outFile, {
              slide,
              browser: options.browser,
            });
            written.push(card);
            lines.push(`Generated social card -> ${card}`);
          }
          return { written, lines };
        }),
    );

  cli
    .command('dev <input>', 'Serve a deck with live reload (HMR)')
    .option('--port <n>', 'Port to serve on', { default: 5173 })
    .option('--open', 'Open the deck in a browser')
    .option(
      '--no-extensions',
      'Skip every third-party extension the deck lists (built-in ones still load)',
    )
    .action(async (input: string, options: DevOptions & JsonOption) =>
      run('dev', options, async () => {
        const server = await createDevServer(input, options);
        await server.listen();
        // Lint a theme the deck brings itself, once at startup (advisory).
        await warnThemeLint(
          parse(readFileSync(input, 'utf8')).frontmatter.theme,
          dirname(resolve(input)),
          consoleSink,
        );
        server.printUrls();
        return {};
      }),
    );

  cli
    .command(
      'export <input>',
      'Export a deck to PDF/PNG/PPTX (needs a browser)',
    )
    .option('--format <fmt>', 'Export format: pdf | png | pptx')
    .option('--range <spec>', 'Slides to export, e.g. "1-3,5" (default: all)')
    .option('--scale <n>', 'Device pixel ratio for raster output', {
      default: 1,
    })
    .option(
      '--steps',
      'PDF only: one page per step (a slide with S steps is S + 1 pages) instead of one per slide',
    )
    .option(
      '--og-image [spec]',
      'Export a social card: auto (slide 1) | slide-N',
    )
    .option('--out <path>', 'Output directory')
    .option('--browser <path>', 'Browser executable to drive (else discovered)')
    .option('--theme <name>', 'Override the document theme')
    .option(
      '--fetch-fonts',
      'Download provider fonts at build time (default: load them over the network)',
    )
    .option(
      '--no-extensions',
      'Skip every third-party extension the deck lists (built-in ones still load)',
    )
    .action(async (input: string, options: ExportOptions & JsonOption) =>
      run('export', options, async () => {
        strs(
          options,
          'format',
          'range',
          'out',
          'browser',
          { flag: 'theme', multiple: true },
          'og-image',
        );
        if (options.ogImage == null && !options.format) {
          throw new MissingFormatError(
            'export requires --format pdf|png|pptx or --og-image',
          );
        }
        if (options.format) {
          options.format = options.format.toLowerCase() as ExportFormat;
        }
        // cac turns numeric-looking values into numbers ("--range 19" -> 19).
        if (options.range != null) options.range = String(options.range);
        const written = await exportDeck(input, options);
        const lines = [
          `Exported ${written.length} file(s):`,
          ...written.map((f) => `  ${f}`),
        ];
        return { written, lines };
      }),
    );

  cli
    .command(
      'new <kind> <target>',
      'Scaffold a project: "new deck <dir>", "new theme <name>" or "new theme-package <name>"',
    )
    .option('--title <title>', 'Deck title (new deck; default: folder name)')
    .option(
      '--dir <dir>',
      'Where to write the theme CSS (new theme) or the package folder (new theme-package)',
    )
    .action((kind: string, target: string, options: NewCliOptions) =>
      run('new', options, () => {
        strs(options, 'title', 'dir');
        let written: string[];
        if (kind === 'deck') {
          written = newDeck(target, { title: options.title });
        } else if (kind === 'theme') {
          written = newTheme(target, { dir: options.dir });
        } else if (kind === 'theme-package') {
          written = newThemePackage(target, { dir: options.dir });
        } else {
          throw new Error(
            'usage: emiljs new deck <dir> | new theme <name> | new theme-package <name>',
          );
        }
        return {
          written,
          lines: [
            `Created ${written.length} file(s):`,
            ...written.map((f) => `  ${f}`),
          ],
        };
      }),
    );

  cli
    .command(
      'lint-theme <...files>',
      'Check theme CSS files: token names, slide-box limits, units, contrast and more',
    )
    .option(
      '--strict',
      'Exit non-zero on warnings too (errors always fail; info notes never do)',
    )
    .action(
      async (files: string[], options: JsonOption & { strict?: boolean }) =>
        run('lint-theme', options, async () => {
          const lint = await import('./commands/lint-theme.js');
          const results = files.map((file) => ({
            file,
            findings: lint.lintThemeFile(file),
            variants: lint.addedVariantsOfFile(file),
          }));
          const all = results.flatMap((r) => r.findings);
          if (lint.failsLint(all, options.strict === true)) {
            process.exitCode = 1;
          }
          return {
            lines: results.flatMap((r) =>
              lint.formatFindings(r.file, r.findings, r.variants),
            ),
            data: {
              files: results,
              ...lint.countFindings(all),
              passed: !lint.failsLint(all, options.strict === true),
            },
          };
        }),
    );

  cli
    .command(
      'lint-template <...files>',
      "Check a template package's layout skeletons (<name>.css or <name>.template.md) against its theme",
    )
    .option('--strict', 'Exit non-zero on warnings too (errors always fail)')
    .action(
      async (files: string[], options: JsonOption & { strict?: boolean }) =>
        run('lint-template', options, async () => {
          const lint = await import('./commands/lint-theme.js');
          const tpl = await import('./commands/lint-template.js');
          const results = files.map((file) => ({
            file,
            findings: tpl.lintTemplateFile(file),
          }));
          const all = results.flatMap((r) => r.findings);
          const strict = options.strict === true;
          if (lint.failsLint(all, strict)) process.exitCode = 1;
          return {
            lines: results.flatMap((r) =>
              lint.formatFindings(r.file, r.findings),
            ),
            data: {
              files: results,
              ...lint.countFindings(all),
              passed: !lint.failsLint(all, strict),
            },
          };
        }),
    );

  cli
    .command(
      'extensions <action> <target>',
      'See what a build includes ("extensions list <deck>", "extensions inspect <deck|name>") or scaffold one ("extensions new <name>")',
    )
    .option('--dir <dir>', 'Where to create the folder (extensions new)')
    .option(
      '--no-extensions',
      'Leave out every third-party extension the deck lists (built-in ones still show)',
    )
    .action(
      async (
        action: string,
        target: string,
        options: JsonOption & { extensions?: boolean; dir?: string },
      ) =>
        run(`extensions ${action}`, options, async () => {
          strs(options, 'dir');
          if (action === 'new') {
            const written = newExtension(target, { dir: options.dir });
            return {
              written,
              lines: [
                `Created ${written.length} file(s):`,
                ...written.map((f) => `  ${f}`),
              ],
            };
          }
          if (action !== 'list' && action !== 'inspect') {
            throw new Error(
              'usage: emiljs extensions list <deck> | inspect <deck|name> | new <name>',
            );
          }
          const report = await loadReport(target, {
            skipThirdParty: options.extensions === false,
          });
          return {
            lines:
              action === 'list' ? formatList(report) : formatInspect(report),
            data: { ...report },
          };
        }),
    );

  cli
    .command(
      'add <spec>',
      'Install an extension from GitHub into emiljs-extensions/: org/name or org/name@tag',
    )
    .option('--dir <dir>', 'Where extensions are installed', {
      default: 'emiljs-extensions',
    })
    .option('--force', 'Replace an extension that is already installed')
    .option(
      '--as <name>',
      "Install under this name instead of the repository's",
    )
    .action(
      async (
        spec: string,
        options: JsonOption & { dir: string; force?: boolean; as?: string },
      ) =>
        run('add', options, async () => {
          strs(options, 'dir', 'as');
          const result = await addExtension(spec, {
            dir: options.dir,
            force: options.force,
            as: options.as,
          });
          return {
            written: result.written,
            lines: result.lines,
            data: { name: result.name, commit: result.commit },
          };
        }),
    );

  interface GrammarCliOptions extends JsonOption {
    dir?: string;
    quarto?: boolean;
    grammarsVersion?: string;
  }
  const grammarOpts = (o: GrammarCliOptions) => ({
    dir: o.dir ?? 'grammars',
    target: o.quarto ? ('quarto' as const) : ('emiljs' as const),
    version: o.grammarsVersion,
  });

  cli
    .command(
      'grammar <action> [...args]',
      'Download Shiki grammars into the deck folder: add <lang...> | fetch <deck> | list [query]',
    )
    .option('--dir <dir>', 'Where grammars are written', {
      default: 'grammars',
    })
    .option(
      '--quarto',
      'Target the single-file build used by Quarto (only its 14 languages are built in)',
    )
    .option(
      '--grammars-version <v>',
      'tm-grammars release to download from (default: the lock file, else a pinned one)',
    )
    .action(
      async (action: string, args: string[], options: GrammarCliOptions) =>
        run('grammar', options, async () => {
          strs(options, 'dir', 'grammars-version');
          const grammar = await import('./grammar.js');
          if (action === 'list') {
            return {
              lines: await grammar.listGrammars(args[0], {
                dir: options.dir,
                version: options.grammarsVersion,
              }),
            };
          }
          if (action === 'add' && args.length > 0) {
            return grammar.addGrammars(args, grammarOpts(options));
          }
          if (action === 'fetch' && args.length === 1) {
            return grammar.fetchGrammars(args[0]!, grammarOpts(options));
          }
          throw new Error(
            'usage: emiljs grammar add <lang...> | fetch <deck> | list [query]',
          );
        }),
    );

  cli.help();
  cli.version('0.1.0');
  return cli;
}
