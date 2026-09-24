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

/** Opens the `class` field's `<details>` dropdown so its checkboxes/input are interactable. */
function openClassDropdown(): void {
  document.querySelector('details')!.open = true;
}

describe('SlidePropertyEditor', () => {
  test('checking a bundled class writes back via editSlideConfig and re-renders', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    openClassDropdown();
    fireEvent.click(screen.getByLabelText('top-left'));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1].config.class).toEqual(['top-left']);

    const section = document.querySelectorAll('section.slide')[1]!;
    expect(section.className).toContain('top-left');
  });

  test('checking multiple classes writes back all of them', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    openClassDropdown();
    fireEvent.click(screen.getByLabelText('top-left'));
    fireEvent.click(screen.getByLabelText('bottom-right'));

    const next = onChange.mock.calls[onChange.mock.calls.length - 1]![0];
    expect(next.slides[1].config.class).toEqual(['top-left', 'bottom-right']);
  });

  test('an unlisted class survives through the "Other classes" escape hatch', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    openClassDropdown();
    const extraInput = screen.getByLabelText('Other classes');
    fireEvent.change(extraInput, { target: { value: 'highlight' } });
    fireEvent.blur(extraInput);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1].config.class).toEqual(['highlight']);
  });

  test('switching slides resets the class select and the extra field', () => {
    const source = `# One\n\ntext one\n\n***\n\n---\nclass: top-left\n---\n\n# Two\n\ntext two\n`;
    render(
      <Deck source={source} onChange={() => {}}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    openClassDropdown();
    expect(
      (screen.getByLabelText('top-left') as HTMLInputElement).checked,
    ).toBe(true);

    fireEvent.change(screen.getByLabelText('Slide'), {
      target: { value: '0' },
    });

    openClassDropdown();
    expect(
      (screen.getByLabelText('top-left') as HTMLInputElement).checked,
    ).toBe(false);
    expect(
      (screen.getByLabelText('Other classes') as HTMLInputElement).value,
    ).toBe('');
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
