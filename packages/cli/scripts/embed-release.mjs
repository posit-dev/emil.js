// Assemble the release artifact for the embeddable build (`dist/emiljs-build.mjs`)
// into `dist/embed-release/`: the bundle, its SHA-256, a `VERSION` file, emil.js's
// LICENSE, and `LICENSE-3RD-PARTY.txt` covering every npm package bundled into it.
//
// The third-party list is read from the bundle itself: esbuild leaves a
// `// <path>/node_modules/<pkg>/...` comment above every module it inlines, so
// the license bundle cannot drift from what actually shipped.
//
// Run after `pnpm --filter @emiljs/cli build`: `node scripts/embed-release.mjs`.
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cliDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(cliDir, '../..');
const bundle = join(cliDir, 'dist', 'emiljs-build.mjs');
const outDir = join(cliDir, 'dist', 'embed-release');

if (!existsSync(bundle)) {
  console.error(`Missing ${bundle}; run the cli build first.`);
  process.exit(1);
}

const source = readFileSync(bundle, 'utf8');
const { version } = JSON.parse(
  readFileSync(join(cliDir, 'package.json'), 'utf8'),
);

// Package root directories of every inlined module under node_modules.
const roots = new Set();
for (const [, path] of source.matchAll(/^\/\/ (\S*node_modules\/\S+)$/gm)) {
  const at = path.lastIndexOf('node_modules/');
  const rest = path.slice(at + 'node_modules/'.length).split('/');
  const name = rest[0].startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0];
  roots.add(join(cliDir, path.slice(0, at), 'node_modules', name));
}

const sections = [];
for (const root of [...roots].sort()) {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const licenseFile = readdirSync(root).find((f) =>
    /^(licen[sc]e|copying)([.-]|$)/i.test(f),
  );
  const text = licenseFile
    ? readFileSync(join(root, licenseFile), 'utf8').trim()
    : `(no license file shipped; package.json declares: ${pkg.license ?? 'unknown'})`;
  sections.push(
    `${pkg.name}@${pkg.version} (${pkg.license ?? 'see below'})\n${'-'.repeat(60)}\n${text}`,
  );
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
copyFileSync(bundle, join(outDir, 'emiljs-build.mjs'));
copyFileSync(join(repoRoot, 'LICENSE'), join(outDir, 'LICENSE'));
writeFileSync(
  join(outDir, 'LICENSE-3RD-PARTY.txt'),
  `emiljs-build.mjs bundles the following packages.\n\n${sections.join('\n\n\n')}\n`,
);
writeFileSync(join(outDir, 'VERSION'), `${version}\n`);
const sha = createHash('sha256').update(readFileSync(bundle)).digest('hex');
writeFileSync(
  join(outDir, 'emiljs-build.mjs.sha256'),
  `${sha}  emiljs-build.mjs\n`,
);

console.log(`emiljs-build ${version} (${roots.size} third-party packages)`);
console.log(`sha256 ${sha}`);
console.log(`wrote ${outDir}`);
