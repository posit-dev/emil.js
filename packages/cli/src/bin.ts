/** The `emiljs` executable. Kept separate from the library entry so importing
 * the API never triggers argv parsing. */
import { createCli } from './cli.js';

createCli().parse();
