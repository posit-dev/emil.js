import { describe, expect, test } from 'vitest';
import {
  DECK_FILENAME,
  extractAssetRefs,
  isLocalTemplateFile,
  localTemplateFileName,
} from '../src/folder.js';
import { parse } from '../src/parse.js';

describe('DECK_FILENAME', () => {
  test('names the folder-deck convention', () => {
    expect(DECK_FILENAME).toBe('deck.md');
  });
});

describe('extractAssetRefs', () => {
  test('collects a per-slide background url()', () => {
    const deck = parse(
      `# Intro\n\n***\n\n---\nbackground: url(assets/city.jpg)\n---\n\n# Cover\n`,
    );
    expect(extractAssetRefs(deck)).toEqual(['assets/city.jpg']);
  });

  test('collects a document defaults background', () => {
    const deck = parse(
      `---\ndefaults:\n  background: url(bg/base.png)\n---\n\n# One\n`,
    );
    expect(extractAssetRefs(deck)).toEqual(['bg/base.png']);
  });

  test('collects a Markdown image reference', () => {
    const deck = parse(`# One\n\n![a cat](images/cat.png)\n`);
    expect(extractAssetRefs(deck)).toEqual(['images/cat.png']);
  });

  test('collects raw HTML src/href/poster attributes', () => {
    const deck = parse(
      `# One\n\n<video src="clips/a.mp4" poster="clips/a.jpg"></video>\n<a href="notes/one.pdf">notes</a>\n`,
    );
    expect(extractAssetRefs(deck)).toEqual([
      'clips/a.jpg',
      'clips/a.mp4',
      'notes/one.pdf',
    ]);
  });

  test('collects srcset entries', () => {
    const deck = parse(
      `# One\n\n<img src="a.png" srcset="a-1x.png 1x, a-2x.png 2x">\n`,
    );
    expect(extractAssetRefs(deck)).toEqual(['a-1x.png', 'a-2x.png', 'a.png']);
  });

  test('collects a style token override that is a url()', () => {
    const deck = parse(
      `---\nstyle:\n  hero-image: url(hero/main.jpg)\n---\n\n# One\n`,
    );
    expect(extractAssetRefs(deck)).toEqual(['hero/main.jpg']);
  });

  test('excludes external references: scheme, protocol-relative, root-relative, fragment', () => {
    const deck = parse(
      `# One\n\n<img src="https://example.com/a.png">\n<img src="//cdn.example.com/b.png">\n<img src="/absolute/c.png">\n<a href="#section">jump</a>\n<a href="mailto:x@example.com">mail</a>\n`,
    );
    expect(extractAssetRefs(deck)).toEqual([]);
  });

  test('excludes data: URIs', () => {
    const deck = parse(`# One\n\n<img src="data:image/png;base64,AAAA">\n`);
    expect(extractAssetRefs(deck)).toEqual([]);
  });

  test('dedupes and sorts across slides', () => {
    const deck = parse(
      `# One\n\n![](shared.png)\n\n***\n\n# Two\n\n![](shared.png)\n\n![](zzz.png)\n`,
    );
    expect(extractAssetRefs(deck)).toEqual(['shared.png', 'zzz.png']);
  });

  test('collects a local theme: path (.css)', () => {
    const deck = parse(`---\ntheme: ./theme.css\n---\n\n# One\n`);
    expect(extractAssetRefs(deck)).toEqual(['./theme.css']);
  });

  test('collects each local path in a theme: list, ignoring bundled/package names', () => {
    const deck = parse(
      `---\ntheme: [dark, ./local.css, some-npm-theme]\n---\n\n# One\n`,
    );
    expect(extractAssetRefs(deck)).toEqual(['./local.css']);
  });

  test('excludes an absolute theme: path', () => {
    const deck = parse(`---\ntheme: /opt/themes/x.css\n---\n\n# One\n`);
    expect(extractAssetRefs(deck)).toEqual([]);
  });

  test('collects local font src files from fonts:, ignoring theme: and remote refs', () => {
    const deck = parse(
      `---\nfonts:\n  - family: A\n    src: [fonts/a.woff2, theme:b.woff2, https://x.test/c.woff2]\n  - family: D\n    src: fonts/d.woff2\n---\n\n# One\n`,
    );
    expect(extractAssetRefs(deck)).toEqual(['fonts/a.woff2', 'fonts/d.woff2']);
  });

  test('collects a local background-video, ignoring remote URLs (SPEC A37)', () => {
    const deck = parse(
      `---\ndefaults:\n  background-video: media/d.mp4\n---\n\n# One\n\n***\n\n---\nbackground-video: https://x.test/v.mp4\n---\n\n# Two\n`,
    );
    expect(extractAssetRefs(deck)).toEqual(['media/d.mp4']);
  });

  test('returns an empty list for a deck with no assets', () => {
    const deck = parse(`# One\n\nplain text\n`);
    expect(extractAssetRefs(deck)).toEqual([]);
  });
});

describe('localTemplateFileName / isLocalTemplateFile', () => {
  test('names the deck-local template next to the deck', () => {
    expect(localTemplateFileName()).toBe('deck.template.md');
    expect(localTemplateFileName('talk.md')).toBe('talk.template.md');
    expect(localTemplateFileName('talk')).toBe('talk.template.md');
  });

  test('tells a template from a deck', () => {
    expect(isLocalTemplateFile('deck.template.md')).toBe(true);
    expect(isLocalTemplateFile('deck.md')).toBe(false);
  });
});
