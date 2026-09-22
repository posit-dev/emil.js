/**
 * M7.c acceptance (ROADMAP Stage 7, editor.md §3): edited text round-trips
 * through parse/serialize with a minimal diff.
 */
import { parse, serialize } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { BlockTextEditor } from '../src/index.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

describe('BlockTextEditor', () => {
  test('editing a block field writes back via editSlide and re-renders', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} />
      </Deck>,
    );

    const field = screen.getByLabelText('Block b1');
    fireEvent.change(field, { target: { value: 'edited text' } });
    fireEvent.blur(field);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe('# One\n\nedited text');
    // Slide 2's content is untouched.
    expect(next.slides[1].source).toBe(parse(SRC).slides[1]!.source);

    const section = document.querySelectorAll('section.slide')[0]!;
    expect(section.textContent).toContain('edited text');
  });

  test('write-back is a minimal, reviewable diff that round-trips', () => {
    let latest = parse(SRC);
    render(
      <Deck source={SRC} onChange={(d) => (latest = d)}>
        <BlockTextEditor index={1} />
      </Deck>,
    );

    fireEvent.change(screen.getByLabelText('Block b0'), {
      target: { value: '# Two edited' },
    });
    fireEvent.blur(screen.getByLabelText('Block b0'));

    const text = serialize(latest);
    expect(text).toContain('# Two edited');
    expect(text).toContain('text one'); // slide 1 untouched
    expect(serialize(parse(text))).toBe(text);
  });

  test('a no-op edit (same text) does not fire onChange', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} />
      </Deck>,
    );

    const field = screen.getByLabelText('Block b0');
    fireEvent.blur(field);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('a multi-line replacement splices correctly and re-renders', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} />
      </Deck>,
    );

    const field = screen.getByLabelText('Block b0');
    fireEvent.change(field, { target: { value: 'Line one\nLine two' } });
    fireEvent.blur(field);

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe('Line one\nLine two\n\ntext one');
  });

  test('an anchor prop restricts the editor to a single block field', () => {
    render(
      <Deck source={SRC}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    expect(screen.queryByLabelText('Block b0')).not.toBeNull();
    expect(screen.queryByLabelText('Block b1')).toBeNull();
  });

  test('onDone fires after the field blurs and writes back', () => {
    const onDone = vi.fn();
    render(
      <Deck source={SRC}>
        <BlockTextEditor index={0} anchor="b0" onDone={onDone} />
      </Deck>,
    );

    const field = screen.getByLabelText('Block b0');
    fireEvent.change(field, { target: { value: 'edited' } });
    fireEvent.blur(field);

    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
