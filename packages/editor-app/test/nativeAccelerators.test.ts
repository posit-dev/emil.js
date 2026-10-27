import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nativeAccelerators } from '../src/shortcuts/registry.js';

const TAURI_SRC = join(import.meta.dirname, '../src-tauri/src');
const GENERATED = join(TAURI_SRC, 'accelerators.rs');
const MAIN = join(TAURI_SRC, 'main.rs');

function rustString(value: string): string {
  return JSON.stringify(value);
}

/** The Rust source for `accelerator(id)`, generated from the registry. */
export function generate(): string {
  const arms = nativeAccelerators()
    .map(([id, accel]) => `        ${rustString(id)} => ${rustString(accel)},`)
    .join('\n');
  return `// Generated from \`src/shortcuts/registry.ts\` (issue #373): do not edit by hand.
// Regenerate with
//   UPDATE_ACCELERATORS=1 pnpm --filter @emiljs/editor-app exec vitest run test/nativeAccelerators.test.ts
// \`nativeAccelerators.test.ts\` fails when this file is stale.

/// The accelerator for the native menu item \`id\`, or \`None\` when it has none.
pub fn accelerator(id: &str) -> Option<&'static str> {
    Some(match id {
${arms}
        _ => return None,
    })
}
`;
}

describe('native menu accelerators', () => {
  it('src-tauri/src/accelerators.rs is up to date with the registry', () => {
    const expected = generate();
    if (process.env.UPDATE_ACCELERATORS) writeFileSync(GENERATED, expected);
    expect(readFileSync(GENERATED, 'utf8')).toBe(expected);
  });

  it('main.rs takes every accelerator from the registry', () => {
    const main = readFileSync(MAIN, 'utf8');
    // A hand-written `Some("CmdOrCtrl+...")` would be a second source of truth.
    expect(main.match(/Some\("[^"]*(CmdOrCtrl|Alt|Shift)[^"]*"\)/g)).toBeNull();
  });

  it('main.rs looks up every menu id the registry gives an accelerator', () => {
    const main = readFileSync(MAIN, 'utf8');
    for (const [id] of nativeAccelerators()) {
      expect(main, id).toContain(`"${id}"`);
    }
  });
});
