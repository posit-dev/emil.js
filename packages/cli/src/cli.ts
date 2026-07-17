/**
 * `@emiljs/cli` — the Node command-line front-end onto the contract. Stage 1
 * ships `build` (md -> html, runtime bundled for deck mode) and `dev` (server +
 * HMR). Self-contained output and exports (PDF/PNG/PPTX) are Stage 3.
 */
import { pathToFileURL } from 'node:url';
import { cac } from 'cac';
import { build, type BuildOptions } from './commands/build.js';
import { createDevServer, type DevOptions } from './commands/dev.js';

export function createCli() {
  const cli = cac('emiljs');

  cli
    .command('build <input>', 'Build a deck to static HTML (md -> html)')
    .option('--out <dir>', 'Output directory', { default: 'dist' })
    .option('--mode <mode>', 'Render mode: scroll | deck | print', {
      default: 'deck',
    })
    .option('--sanitize', 'Sanitize raw HTML (untrusted input)')
    .option('--theme <name>', 'Theme name (passthrough until Stage 2)')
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

  cli.help();
  cli.version('0.1.0');
  return cli;
}

// Run only when invoked as the binary, not when imported by tests.
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  createCli().parse();
}
