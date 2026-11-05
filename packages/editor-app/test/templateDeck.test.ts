import { describe, expect, test } from 'vitest';
import { parse, serialize } from '@emiljs/core';
import { layoutNames } from '../src/layoutNames.js';
import {
  bundledTemplateDeck,
  resolveLayouts,
  restoreTemplateFrontmatter,
  seedLocalTemplate,
  withDeckLook,
} from '../src/templateDeck.js';

const LOCAL = '---\n---\n\n---\nlayout-name: "Only"\n---\n\n# Only layout\n';

describe('resolveLayouts', () => {
  test('is the bundled set when there is no local template', () => {
    const names = layoutNames(resolveLayouts(null).slides);
    expect(names).toContain('Title');
    expect(names).toContain('Two Content');
  });

  test('is the local template alone when it has a named layout', () => {
    expect(layoutNames(resolveLayouts(parse(LOCAL)).slides)).toEqual(['Only']);
  });

  test('ignores a local template with no named layout', () => {
    const names = layoutNames(resolveLayouts(parse('# Not a layout\n')).slides);
    expect(names).toContain('Title');
  });
});

describe('seedLocalTemplate', () => {
  test('starts from every bundled layout, in order', () => {
    expect(layoutNames(seedLocalTemplate().slides)).toEqual(
      layoutNames(bundledTemplateDeck().slides),
    );
  });

  test('survives a round trip through the file format', () => {
    const seed = seedLocalTemplate();
    expect(layoutNames(parse(serialize(seed)).slides)).toEqual(
      layoutNames(seed.slides),
    );
  });
});

describe('withDeckLook / restoreTemplateFrontmatter', () => {
  test('renders the template under the deck frontmatter and puts its own back', () => {
    const template = parse(LOCAL);
    const deck = parse('---\nlang: da\naspect: 1.5\n---\n\n# Deck\n');
    const shown = withDeckLook(template, deck);
    expect(shown.frontmatter.lang).toBe('da');
    expect(layoutNames(shown.slides)).toEqual(['Only']);
    const restored = restoreTemplateFrontmatter(shown, template);
    expect(restored.frontmatter).toEqual(template.frontmatter);
    expect(layoutNames(restored.slides)).toEqual(['Only']);
  });
});
