/**
 * M7.a acceptance (ROADMAP Stage 7, editor.md §3): a property change writes a
 * class/variant/token edit (not ad-hoc inline CSS) and produces a minimal
 * source diff.
 */
import { parse, serialize } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SlidePropertyEditor } from '../src/index.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

describe('SlidePropertyEditor', () => {
  test('editing the class field writes back via editSlideConfig and re-renders', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    const classInput = screen.getByLabelText('Class');
    fireEvent.change(classInput, { target: { value: 'highlight' } });
    fireEvent.blur(classInput);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1].config.class).toEqual(['highlight']);

    const section = document.querySelectorAll('section.slide')[1]!;
    expect(section.className).toContain('highlight');
  });

  test('write-back is a minimal, reviewable frontmatter diff', () => {
    let latest = parse(SRC);
    render(
      <Deck source={SRC} onChange={(d) => (latest = d)}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );

    fireEvent.change(screen.getByLabelText('Variant'), {
      target: { value: 'focus' },
    });
    fireEvent.blur(screen.getByLabelText('Variant'));

    const text = serialize(latest);
    expect(text).toMatch(/variant:\n\s*-\s*focus/);
    expect(text).not.toContain('style:');
    // Round-trips losslessly.
    expect(serialize(parse(text))).toBe(text);
    // The untouched slide's body survives verbatim.
    expect(latest.slides[1]!.source).toBe(parse(SRC).slides[1]!.source);
  });

  test('switching the slide selector edits the newly selected slide', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor />
      </Deck>,
    );

    fireEvent.change(screen.getByLabelText('Slide'), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByLabelText('Background'), {
      target: { value: 'red' },
    });
    fireEvent.blur(screen.getByLabelText('Background'));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1].config.background).toBe('red');
    expect(next.slides[0].config.background).toBeUndefined();
  });
});
