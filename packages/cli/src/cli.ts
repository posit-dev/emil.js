/**
 * `@emiljs/cli` — the Node command-line front-end onto the contract. Stage 1
 * ships `build` (md -> html, runtime bundled for deck mode) and `dev` (server +
 * HMR). Self-contained output and exports (PDF/PNG/PPTX) are Stage 3.
 *
 * Phase E registers the command surface; Phase G fills in the actions.
 */
import { pathToFileURL } from 'node:url';
import { cac } from 'cac';

const NOT_YET = (cmd: string) => () => {
  throw new Error(`emiljs ${cmd}: not implemented yet (Stage 1 Phase G)`);
};

export function createCli() {
  const cli = cac('emiljs');

  cli
    .command('build <input>', 'Build a deck to static HTML (md -> html)')
    .option('--out <dir>', 'Output directory', { default: 'dist' })
    .option('--mode <mode>', 'Render mode: scroll | deck | print', {
      default: 'scroll',
    })
    .option('--sanitize', 'Sanitize raw HTML (untrusted input)')
    .option('--theme <name>', 'Theme name (passthrough until Stage 2)')
    .action(NOT_YET('build'));

  cli
    .command('dev <input>', 'Serve a deck with live reload (HMR)')
    .option('--port <n>', 'Port to serve on', { default: 5173 })
    .option('--open', 'Open the deck in a browser')
    .action(NOT_YET('dev'));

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
