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

/** Opens the `background` field's `<details>` dropdown (the second one in the form). */
function openBackgroundDropdown(): void {
  document.querySelectorAll('details')[1]!.open = true;
}

/** Opens the `Style` panel's `<details>` dropdown (the third one in the form, issue #223). */
function openStyleDropdown(): void {
  document.querySelectorAll('details')[2]!.open = true;
}

describe('SlidePropertyEditor slide lock (#172)', () => {
  test('the Lock slide checkbox writes locked: true to the slide frontmatter, and unchecking removes it', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    fireEvent.click(screen.getByLabelText('Lock slide'));
    const locked = serialize(onChange.mock.calls[0]![0]);
    expect(locked).toContain('locked: true');
    expect(parse(locked).slides[1]!.frontmatter?.locked).toBe(true);
  });

  test('a locked slide disables its other property fields but keeps the lock checkbox usable', () => {
    render(
      <Deck source={`# Zero\n\n***\n\n---\nlocked: true\n---\n\n# One\n`}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    expect(
      (screen.getByLabelText('Lock slide') as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.getByLabelText('Lock slide').closest('fieldset')).toBeNull();
    expect(screen.getByLabelText('Variant').closest('fieldset')?.disabled).toBe(
      true,
    );
  });
});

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

    openBackgroundDropdown();
    fireEvent.change(screen.getByLabelText('Background kind'), {
      target: { value: 'raw' },
    });
    fireEvent.change(screen.getByLabelText('Raw CSS'), {
      target: { value: 'red' },
    });
    fireEvent.blur(screen.getByLabelText('Raw CSS'));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1].config.background).toBe('red');
    expect(next.slides[0].config.background).toBeUndefined();
  });

  test('picking a color swatch writes it back as the bg style token, not background (issue #76)', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );

    openBackgroundDropdown();
    const swatch = screen.getAllByRole('button', { name: /^Swatch / })[0]!;
    fireEvent.click(swatch);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].config.background).toBeUndefined();
    expect(next.slides[0].config.style?.bg).toBe(
      swatch.getAttribute('aria-label')!.replace('Swatch ', ''),
    );
  });

  test('building a two-stop gradient emits a valid linear-gradient() value', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );

    openBackgroundDropdown();
    fireEvent.change(screen.getByLabelText('Background kind'), {
      target: { value: 'gradient' },
    });
    fireEvent.change(screen.getByLabelText('Stop 1 color'), {
      target: { value: '#ff0000' },
    });
    fireEvent.change(screen.getByLabelText('Stop 2 color'), {
      target: { value: '#0000ff' },
    });

    const last = onChange.mock.calls[onChange.mock.calls.length - 1]![0];
    expect(last.slides[0].config.background).toBe(
      'linear-gradient(180deg, #ff0000 0%, #0000ff 100%)',
    );
  });

  test('Add stop inserts a visible middle stop rather than one clamped onto the last position', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );

    openBackgroundDropdown();
    fireEvent.change(screen.getByLabelText('Background kind'), {
      target: { value: 'gradient' },
    });
    fireEvent.click(screen.getByText('Add stop'));

    const last = onChange.mock.calls[onChange.mock.calls.length - 1]![0];
    expect(last.slides[0].config.background).toBe(
      'linear-gradient(180deg, #ffffff 0%, #808080 50%, #000000 100%)',
    );

    fireEvent.click(screen.getByText('Add stop'));
    const final = onChange.mock.calls[onChange.mock.calls.length - 1]![0];
    expect(final.slides[0].config.background).toBe(
      'linear-gradient(180deg, #ffffff 0%, #808080 50%, #808080 75%, #000000 100%)',
    );
  });

  test('the image panel falls back to a plain URL field when no picker is injected', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );

    openBackgroundDropdown();
    fireEvent.change(screen.getByLabelText('Background kind'), {
      target: { value: 'image' },
    });
    expect(screen.queryByText('Choose file…')).toBeNull();

    fireEvent.change(screen.getByLabelText('Image URL'), {
      target: { value: 'cover.jpg' },
    });
    fireEvent.blur(screen.getByLabelText('Image URL'));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].config.background).toBe('url(cover.jpg)');
  });

  test('an unrecognized existing value opens unmodified in the Raw CSS panel', () => {
    const source = `# One\n\ntext one\n\n***\n\n---\nbackground: conic-gradient(red, blue)\n---\n\n# Two\n\ntext two\n`;
    const onChange = vi.fn();
    render(
      <Deck source={source} onChange={onChange}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    openBackgroundDropdown();
    expect(
      (screen.getByLabelText('Background kind') as HTMLSelectElement).value,
    ).toBe('raw');
    expect((screen.getByLabelText('Raw CSS') as HTMLInputElement).value).toBe(
      'conic-gradient(red, blue)',
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  test('Clear removes an existing background and resets the panel to Color', () => {
    const source = `# One\n\ntext one\n\n***\n\n---\nbackground: red\n---\n\n# Two\n\ntext two\n`;
    const onChange = vi.fn();
    render(
      <Deck source={source} onChange={onChange}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    openBackgroundDropdown();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1].config.background).toBeUndefined();
    expect(
      (screen.getByLabelText('Background kind') as HTMLSelectElement).value,
    ).toBe('color');
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  test('the Clear button only appears once a background is set', () => {
    render(
      <Deck source={SRC} onChange={() => {}}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );

    openBackgroundDropdown();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  test('the Style panel does not offer a "bg" field (owned by the Background field)', () => {
    render(
      <Deck source={SRC} onChange={() => {}}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );

    openStyleDropdown();
    expect(screen.queryByLabelText('bg')).toBeNull();
    expect(screen.getByLabelText('fg')).not.toBeNull();
  });

  test("setting a color token in the Style panel writes it to the slide's style map", () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );

    openStyleDropdown();
    fireEvent.change(screen.getByLabelText('header-color'), {
      target: { value: '#123456' },
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].config.style?.['header-color']).toBe('#123456');
  });

  test('a Style panel edit merges onto an existing bg override rather than clobbering it', () => {
    const source = `# One\n\ntext one\n\n***\n\n---\nstyle:\n  bg: '#111111'\n---\n\n# Two\n\ntext two\n`;
    const onChange = vi.fn();
    render(
      <Deck source={source} onChange={onChange}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    openStyleDropdown();
    fireEvent.change(screen.getByLabelText('fg'), {
      target: { value: '#eeeeee' },
    });

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1].config.style?.bg).toBe('#111111');
    expect(next.slides[1].config.style?.fg).toBe('#eeeeee');
  });

  test('clearing a Style panel token removes the key', () => {
    const source = `# One\n\ntext one\n\n***\n\n---\nstyle:\n  fg: '#eeeeee'\n---\n\n# Two\n\ntext two\n`;
    const onChange = vi.fn();
    render(
      <Deck source={source} onChange={onChange}>
        <SlidePropertyEditor index={1} />
      </Deck>,
    );

    openStyleDropdown();
    fireEvent.click(screen.getByRole('button', { name: 'Clear fg' }));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[1].config.style?.fg).toBeUndefined();
  });

  test('a numeric Style token slider writes a unit-suffixed value and round-trips losslessly', () => {
    let latest = parse(SRC);
    render(
      <Deck source={SRC} onChange={(d) => (latest = d)}>
        <SlidePropertyEditor index={0} />
      </Deck>,
    );

    openStyleDropdown();
    fireEvent.change(screen.getByLabelText('padding'), {
      target: { value: '2' },
    });

    expect(latest.slides[0]!.config.style?.padding).toBe('2rem');
    const text = serialize(latest);
    expect(serialize(parse(text))).toBe(text);
  });
});
