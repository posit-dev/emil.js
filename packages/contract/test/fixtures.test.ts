import { describe, expect, test } from 'vitest';
import {
  fixtureExtension,
  listFixtures,
  loadFixture,
  loadFixtures,
} from '../src/fixtures.js';
import { normalize } from '../src/normalizer.js';

describe('fixtures are consumable by an external runner', () => {
  test('ships the expected fixtures', () => {
    expect(listFixtures()).toEqual([
      '01-single-slide',
      '02-two-slides',
      '03-per-slide-frontmatter',
      '04-steps',
      '05-per-slide-background',
      '06-per-slide-style',
      '07-background-and-style',
      '08-document-style-and-aspect',
      '09-element-scoped-style',
      '10-variant-list',
      '11-element-position',
      '12-fenced-div',
      '13-nested-fenced-div',
      '14-tables',
      '15-strikethrough',
      '16-task-lists',
      '17-definition-lists',
      '18-superscript-subscript',
      '19-aside',
      '20-callout',
      '22-video',
      '23-iframe',
      '24-content-role-style-override',
      '25-per-slide-lang-dir',
      '26-writing-mode',
      '27-footer-date-slide-number',
      '28-columns',
      '29-rows',
      '30-columns-in-row',
      '31-placeholder-block',
      '32-placeholder-image-empty-src',
      '33-placeholder-image-nonempty-src',
      '34-layout-name-frontmatter',
      '35-figure-caption',
      '36-logo',
      '37-element-rotation',
      '38-element-opacity',
      '39-element-flip',
      '40-element-crop',
      '41-locked',
      '42-hidden',
      '43-raw-html-fence',
      '44-math-unhooked',
      '45-background-video-iframe',
      '46-callout-title',
      '47-callout-collapse',
      '48-callout-appearance',
      '49-panel-tabset',
      '50-speaker-notes',
      '51-speaker-notes-shown',
      '52-speaker-notes-stripped',
      '53-bracketed-span',
      '54-step-numbering',
      '55-step-constructs',
      '56-extension-fence',
      '57-table-sizing',
    ]);
  });

  test('a fixture that needs an extension says which, in requires.json', () => {
    expect(loadFixture('56-extension-fence').requires).toEqual({
      extensions: [fixtureExtension.name],
    });
    expect(loadFixture('01-single-slide').requires).toBeUndefined();
  });

  test.each(loadFixtures())('$name has all six files loadable', (fx) => {
    expect(fx.input.length).toBeGreaterThan(0);
    for (const mode of ['scroll', 'deck', 'print'] as const) {
      expect(fx.expected[mode]).toContain('class="emiljs"');
      // expected HTML is well-formed enough to normalize deterministically
      expect(normalize(normalize(fx.expected[mode]))).toBe(
        normalize(fx.expected[mode]),
      );
    }
    expect(fx.schemaResults.slides.length).toBeGreaterThan(0);
    expect(fx.a11y).toHaveProperty('axe');
  });

  test('mode files differ only by data-mode in Stage 0', () => {
    const fx = loadFixture('02-two-slides');
    const strip = (html: string) =>
      normalize(html.replace(/data-mode="[^"]*"/, 'data-mode'));
    expect(strip(fx.expected.deck)).toBe(strip(fx.expected.scroll));
    expect(strip(fx.expected.print)).toBe(strip(fx.expected.scroll));
  });
});
