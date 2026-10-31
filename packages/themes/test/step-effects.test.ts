import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CLASSES } from '../src/tokens.js';

const css = readFileSync(
  new URL('../src/vocabulary.css', import.meta.url),
  'utf8',
);

describe('step effect classes (SPEC A44)', () => {
  test('are listed in the bundled vocabulary, so the schema offers them', () => {
    expect(CLASSES).toContain('fade');
    expect(CLASSES).toContain('highlight-current');
  });

  test('describe the change for a state and leave the final look as the default', () => {
    // `fade` only changes the look before its step; with no state stamped (static,
    // scroll, print) nothing applies, so the finished slide shows.
    expect(css).toMatch(
      /\.fade\[data-emiljs-step-state='before'\]\s*\{\s*opacity:\s*0;/,
    );
    expect(css).toMatch(
      /\.highlight-current\[data-emiljs-step-state='current'\]/,
    );
    // The default rule for each is a transition only, never a hidden look.
    for (const cls of ['fade', 'highlight-current']) {
      const base = new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`).exec(css)?.[1];
      expect(base).toBeDefined();
      expect(base).toContain('transition');
      expect(base).not.toMatch(/(^|[\s;])(opacity|visibility|display)\s*:/);
    }
  });

  test('use no !important, since the runtime hide rule is in a lower cascade layer', () => {
    const effects = css
      .slice(css.indexOf('/* ==== Step effects'))
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(effects).toContain('.fade');
    expect(effects).not.toContain('!important');
  });
});
