import { describe, expect, test } from 'vitest';
import { emit } from '../src/emit.js';
import { parse } from '../src/parse.js';
import { blockAnchors, renderDefaults, renderMarkdown } from '../src/render.js';
import { hasSlideNotes, setSlideNotes, slideNotes } from '../src/notes.js';
import { serialize } from '../src/serialize.js';

const render = (
  src: string,
  sanitize = false,
  notes?: 'hidden' | 'shown' | 'stripped',
) => renderMarkdown(src, sanitize, null, undefined, { notes });

describe('speaker notes (SPEC A42)', () => {
  test('::: notes is a hidden aside, with Markdown content', () => {
    const html = render('Body.\n\n::: notes\nSay **this**.\n\n- one\n:::\n');
    expect(html).toContain(
      '<aside class="emiljs-notes" hidden="hidden" data-emiljs-anchor="b1">',
    );
    expect(html).toContain('<strong>this</strong>');
    expect(html).toContain('<li>one</li>');
    expect(html).toContain('</aside>');
    expect(html).not.toContain('<div');
  });

  test('Quarto/Pandoc forms all work: bare word and {.notes}', () => {
    const bare = render('::: notes\nA\n:::\n');
    const braces = render('::: {.notes}\nA\n:::\n');
    expect(braces).toBe(bare);
    expect(bare).toContain('class="emiljs-notes"');
  });

  test('other authored classes and ids are kept', () => {
    const html = render('::: {.notes .extra #why}\nA\n:::\n');
    expect(html).toContain('class="emiljs-notes extra"');
    expect(html).toContain('id="why"');
  });

  test('a bare word is a class on any fenced div (Pandoc shorthand)', () => {
    expect(render('::: columns\nA\n:::\n')).toContain('class="columns"');
  });

  test('shown mode renders the aside without hidden', () => {
    const html = render('::: notes\nA\n:::\n', false, 'shown');
    expect(html).toContain('<aside class="emiljs-notes"');
    expect(html).not.toContain('hidden');
  });

  test('stripped mode removes the block and its content', () => {
    const html = render(
      'Keep.\n\n::: notes\nSecret.\n\n- also secret\n:::\n\nAfter.\n',
      false,
      'stripped',
    );
    expect(html).toContain('Keep.');
    expect(html).toContain('After.');
    expect(html).not.toContain('Secret');
    expect(html).not.toContain('secret');
    expect(html).not.toContain('aside');
  });

  test('multiple notes blocks are each emitted, in order', () => {
    const html = render(
      '::: notes\nFirst.\n:::\n\nMid.\n\n::: notes\nSecond.\n:::\n',
    );
    expect(html.indexOf('First.')).toBeLessThan(html.indexOf('Second.'));
    expect(html.match(/<aside/g)).toHaveLength(2);
  });

  test('a `***` inside a notes block does not split the slide', () => {
    const deck = parse('# A\n\n::: notes\nOne.\n\n***\n\nTwo.\n:::\n');
    expect(deck.slides).toHaveLength(1);
  });

  test('survives the sanitizing path, hidden included', () => {
    const html = render('::: notes\nA\n:::\n', true);
    expect(html).toContain('<aside class="emiljs-notes" hidden');
  });

  test('the editor anchor stream sees the authored div, not the aside', () => {
    const anchors = blockAnchors('Body.\n\n::: notes\nA\n:::\n');
    expect(anchors.map((a) => a.anchor)).toEqual(['b0', 'b1']);
  });

  test('notes round-trip through parse/serialize unchanged', () => {
    const src = '# Hi\n\n::: notes\nSay this.\n:::\n';
    expect(parse(serialize(parse(src))).slides[0]!.source).toBe(
      parse(src).slides[0]!.source,
    );
  });

  test('renderDefaults maps the document keys to a mode', () => {
    expect(renderDefaults({}).notes).toBe('hidden');
    expect(renderDefaults({ 'show-notes': true }).notes).toBe('shown');
    expect(renderDefaults({ notes: false }).notes).toBe('stripped');
    expect(renderDefaults({ notes: false, 'show-notes': true }).notes).toBe(
      'stripped',
    );
  });

  test('emit honors `show-notes` and `notes: false` from frontmatter', () => {
    const body = '# A\n\n::: notes\nN.\n:::\n';
    expect(emit(parse(body)).html).toContain('hidden="hidden"');
    expect(
      emit(parse(`---\nshow-notes: true\n---\n\n${body}`)).html,
    ).not.toContain('hidden="hidden"');
    expect(emit(parse(`---\nnotes: false\n---\n\n${body}`)).html).not.toContain(
      'N.',
    );
  });
});

describe('reading and writing notes in a slide source', () => {
  const slide = '# Title\n\nBody.\n\n::: notes\nSay **this**.\n\n- one\n:::\n';

  test('slideNotes returns the Markdown inside the block', () => {
    expect(slideNotes(slide)).toBe('Say **this**.\n\n- one');
    expect(hasSlideNotes(slide)).toBe(true);
    expect(slideNotes('# Title\n\nBody.\n')).toBe('');
    expect(hasSlideNotes('# Title\n')).toBe(false);
  });

  test('it reads the braces form and several blocks, joined', () => {
    const src = '::: {.notes}\nOne.\n:::\n\nMid.\n\n::: notes\nTwo.\n:::\n';
    expect(slideNotes(src)).toBe('One.\n\nTwo.');
  });

  test('it ignores a notes div nested in another div', () => {
    expect(slideNotes('::::: {.box}\n::: notes\nNested.\n:::\n:::::\n')).toBe(
      '',
    );
  });

  test('an unclosed fence still yields its content', () => {
    expect(slideNotes('# T\n\n::: notes\nNever closed.\n')).toBe(
      'Never closed.',
    );
  });

  test('setSlideNotes replaces the content in place, leaving the rest alone', () => {
    const out = setSlideNotes(slide, 'New notes.');
    expect(out).toBe('# Title\n\nBody.\n\n::: notes\nNew notes.\n:::\n');
    expect(slideNotes(out)).toBe('New notes.');
  });

  test('it keeps the authored fence line, with its id and classes', () => {
    const src = '# T\n\n::: {.notes #why}\nOld.\n:::\n\nAfter.\n';
    const out = setSlideNotes(src, 'New.');
    expect(out).toBe('# T\n\n::: {.notes #why}\nNew.\n:::\n\nAfter.\n');
  });

  test('it appends a block when the slide has none, and from an empty slide', () => {
    expect(setSlideNotes('# T\n\nBody.\n', 'Hi.')).toBe(
      '# T\n\nBody.\n\n::: notes\nHi.\n:::\n',
    );
    expect(setSlideNotes('', 'Hi.')).toBe('::: notes\nHi.\n:::\n');
  });

  test('empty notes remove the block and its spacing', () => {
    expect(
      setSlideNotes('# T\n\nBody.\n\n::: notes\nGone.\n:::\n', '  \n'),
    ).toBe('# T\n\nBody.\n');
    expect(setSlideNotes('# T\n', '')).toBe('# T\n');
  });

  test('several blocks fold into the first', () => {
    const src = '::: notes\nOne.\n:::\n\nMid.\n\n::: notes\nTwo.\n:::\n';
    const out = setSlideNotes(src, 'Merged.');
    expect(out).toBe('::: notes\nMerged.\n:::\n\nMid.\n');
  });

  test('notes that contain a colon fence get a longer fence, and read back intact', () => {
    const text = 'Before.\n\n::: {.box}\nInside.\n:::\n';
    const out = setSlideNotes('# T\n', text);
    expect(out).toContain('\n:::: notes\n');
    expect(slideNotes(out)).toBe(text.trim());
    expect(parse(out).slides).toHaveLength(1);
  });

  test('written notes render as the hidden aside', () => {
    const html = renderMarkdown(setSlideNotes('# T\n', 'Speak.'), false);
    expect(html).toContain('<aside class="emiljs-notes" hidden="hidden"');
  });
});
