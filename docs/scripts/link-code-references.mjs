#!/usr/bin/env node
// Post-render step for the docs site: add hover-only links from code samples to
// the generated CLI and frontmatter references (see lib/link-code-references.mjs).
// Runs over every rendered page except the two reference pages themselves.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { linkCodeReferences } from './lib/link-code-references.mjs';
import { optionId } from './lib/cli-reference.mjs';

const siteDir = resolve(dirname(fileURLToPath(import.meta.url)), '../_site');
const cliPage = join(siteDir, 'reference/cli.html');
const keysPage = join(siteDir, 'reference/frontmatter.html');

const idsOf = (html, prefix = '') =>
  [...html.matchAll(new RegExp(`<tr id="${prefix}([^"]+)"`, 'g'))].map(
    (m) => m[1],
  );

const cliHtml = readFileSync(cliPage, 'utf8');
const keysHtml = readFileSync(keysPage, 'utf8');
const cliIds = new Set(idsOf(cliHtml));
const commands = new Set(
  [...cliHtml.matchAll(/<h2 [^>]*\bid="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((id) => !['global', 'json', 'exit'].includes(id)),
);
// Options whose description is `...: a | b | c` take one of a fixed set of values.
const { createCli } = await import(
  pathToFileURL(
    join(
      dirname(fileURLToPath(import.meta.url)),
      '../../packages/cli/dist/index.js',
    ),
  ).href
);
const cli = createCli();
const choices = new Map();
for (const c of [cli.globalCommand, ...cli.commands]) {
  for (const o of c.options) {
    const m = /:\s*(\w[\w-]*(?:\s*\|\s*\w[\w-]*)+)\s*$/.exec(
      o.description ?? '',
    );
    if (m)
      choices.set(
        optionId(c.name === '@@global@@' ? 'global' : c.name, o.rawName),
        new Set(m[1].split('|').map((v) => v.trim())),
      );
  }
}
const keys = {
  document: new Set(idsOf(keysHtml, 'document-')),
  slide: new Set(idsOf(keysHtml, 'slide-')),
};

function pages(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (['site_libs', 'assets'].includes(name)) continue;
      pages(path, out);
    } else if (name.endsWith('.html') && path !== cliPage && path !== keysPage)
      out.push(path);
  }
  return out;
}

let changed = 0;
for (const file of pages(siteDir)) {
  const before = readFileSync(file, 'utf8');
  const depth = relative(siteDir, dirname(file))
    .split(sep)
    .filter(Boolean).length;
  const after = linkCodeReferences(before, {
    cliIds,
    commands,
    keys,
    choices,
    root: '../'.repeat(depth),
  });
  if (after !== before) {
    writeFileSync(file, after);
    changed++;
  }
}
console.log(`  code links: ${changed} page(s) updated`);
