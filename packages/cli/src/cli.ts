/**
 * `@emiljs/cli` — the Node command-line front-end onto the contract. Stage 1
 * ships `build` (md -> html, runtime bundled for deck mode) and `dev` (server +
 * HMR). Self-contained output and exports (PDF/PNG/PPTX) are Stage 3.
 */
import { cac } from 'cac';
import { build, type BuildOptions } from './commands/build.js';
import { createDevServer, type DevOptions } from './commands/dev.js';
import {
  exportDeck,
  type ExportFormat,
  type ExportOptions,
} from './commands/export.js';

export function createCli() {
  const cli = cac('emiljs');

  cli
    .command('build <input>', 'Build a deck to static HTML (md -> html)')
    .option('--out <dir>', 'Output directory', { default: 'dist' })
    .option('--mode <mode>', 'Render mode: scroll | deck | print', {
      default: 'deck',
    })
    .option('--sanitize', 'Sanitize raw HTML (untrusted input)')
    .option(
      '--theme <name>',
      'Override the document theme (bundled name, .scss/.css path, or npm package)',
    )
    .option(
      '--self-contained',
      'Emit one portable HTML file (inline CSS/JS/assets)',
    )
    .option(
      '--asset-inline-limit <bytes>',
      'Max bytes to inline per asset; larger assets stay external',
    )
    .action((input: string, options: BuildOptions) => {
      const outFile = build(input, options);
      console.log(`Built ${input} -> ${outFile}`);
    });

  cli
    .command('dev <input>', 'Serve a deck with live reload (HMR)')
    .option('--port <n>', 'Port to serve on', { default: 5173 })
    .option('--open', 'Open the deck in a browser')
    .action(async (input: string, options: DevOptions) => {
      const server = await createDevServer(input, options);
      await server.listen();
      server.printUrls();
    });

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
    .option('--out <path>', 'Output directory')
    .option('--browser <path>', 'Browser executable to drive (else discovered)')
    .option('--theme <name>', 'Override the document theme')
    .action(async (input: string, options: ExportOptions) => {
      if (!options.format) {
        throw new Error('export requires --format pdf|png|pptx');
      }
      options.format = options.format.toLowerCase() as ExportFormat;
      const written = await exportDeck(input, options);
      console.log(`Exported ${written.length} file(s):`);
      for (const f of written) console.log(`  ${f}`);
    });

  cli.help();
  cli.version('0.1.0');
  return cli;
}
