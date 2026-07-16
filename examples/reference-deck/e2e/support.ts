import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Mode } from '@emiljs/core';

const distDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');

/** file:// URL for a built mode artifact. */
export function artifactUrl(mode: Mode): string {
  return pathToFileURL(join(distDir, `${mode}.html`)).href;
}
