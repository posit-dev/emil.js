/**
 * Logo authoring (issue #324): the document panel writes `defaults.logo`/
 * `defaults['logo-alt']`; the slide panel overrides (`logo`), opts out
 * (`logo: false`), or falls back to inheriting the document logo.
 */
import { parse, serialize } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DocumentThemeEditor, SlidePropertyEditor } from '../src/index.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;
const WITH_LOGO = `---\ndefaults:\n  logo: assets/mark.png\n  logo-alt: Acme mark\n---\n\n${SRC}`;

function openAll(): void {
  for (const d of document.querySelectorAll('details')) d.open = true;
}

describe('document logo', () => {
  test('typing a path writes defaults.logo', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DocumentThemeEditor />
      </Deck>,
    );
    openAll();
    const input = screen.getByLabelText('Logo image path or URL');
    fireEvent.change(input, { target: { value: 'assets/mark.png' } });
    fireEvent.blur(input);

    const next = onChange.mock.calls[0]![0];
    expect(next.frontmatter.defaults?.logo).toBe('assets/mark.png');
    expect(next.slides[0].config.logo).toBe('assets/mark.png');
  });

  test('the host picker result is committed, and alt text is added', () => {
    const onPickLogo = vi.fn().mockResolvedValue('assets/picked.png');
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DocumentThemeEditor onPickLogo={onPickLogo} />
      </Deck>,
    );
    openAll();
    fireEvent.click(screen.getByRole('button', { name: 'Choose image…' }));
    return vi.waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0]![0].frontmatter.defaults.logo).toBe(
        'assets/picked.png',
      );
    });
  });

  test('editing alt text keeps the logo and sets logo-alt', () => {
    const onChange = vi.fn();
    render(
      <Deck source={WITH_LOGO} onChange={onChange}>
        <DocumentThemeEditor />
      </Deck>,
    );
    openAll();
    const alt = screen.getByLabelText('Logo alt text');
    fireEvent.change(alt, { target: { value: 'New alt' } });
    fireEvent.blur(alt);

    const defaults = onChange.mock.calls[0]![0].frontmatter.defaults;
    expect(defaults.logo).toBe('assets/mark.png');
    expect(defaults['logo-alt']).toBe('New alt');
  });

  test('removing the logo drops defaults entirely when nothing else is in it', () => {
    const onChange = vi.fn();
    render(
      <Deck source={WITH_LOGO} onChange={onChange}>
        <DocumentThemeEditor />
      </Deck>,
    );
    openAll();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));

    const next = onChange.mock.calls[0]![0];
    expect(next.frontmatter.defaults).toBeUndefined();
    expect(serialize(next)).not.toContain('logo');
  });

  test('removing the logo keeps unrelated defaults', () => {
    const source = `---\ndefaults:\n  logo: a.png\n  footer: Hi\n---\n\n${SRC}`;
    const onChange = vi.fn();
    render(
      <Deck source={source} onChange={onChange}>
        <DocumentThemeEditor />
      </Deck>,
    );
    openAll();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));

    expect(onChange.mock.calls[0]![0].frontmatter.defaults).toEqual({
      footer: 'Hi',
    });
  });
});

describe('slide logo', () => {
  function renderSlide(source: string, onChange = vi.fn()) {
    render(
      <Deck source={source} onChange={onChange}>
        <SlidePropertyEditor />
      </Deck>,
    );
    openAll();
    return onChange;
  }

  test('an inheriting slide reports the document logo', () => {
    renderSlide(WITH_LOGO);
    expect(screen.getByText('Using assets/mark.png')).toBeTruthy();
  });

  test('"Hidden" writes logo: false on just that slide', () => {
    const onChange = renderSlide(WITH_LOGO);
    fireEvent.change(screen.getByLabelText('Logo'), {
      target: { value: 'hidden' },
    });

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].frontmatter.logo).toBe(false);
    expect(next.slides[0].config.logo).toBe(false);
    expect(next.slides[1].config.logo).toBe('assets/mark.png');
  });

  test('a custom slide logo overrides and does not inherit the document alt', () => {
    const onChange = renderSlide(WITH_LOGO);
    fireEvent.change(screen.getByLabelText('Logo'), {
      target: { value: 'custom' },
    });
    const input = screen.getByLabelText('Logo image path or URL');
    fireEvent.change(input, { target: { value: 'assets/other.png' } });
    fireEvent.blur(input);

    const slide = onChange.mock.calls[0]![0].slides[0];
    expect(slide.config.logo).toBe('assets/other.png');
    expect(slide.config['logoAlt']).toBe('');
  });

  test('"Same as document" clears the slide override', () => {
    const source = `---\ndefaults:\n  logo: assets/mark.png\n---\n\n---\nlogo: false\n---\n\n# One\n\n***\n\n# Two\n`;
    expect(parse(source).slides[0]!.config.logo).toBe(false);
    const onChange = renderSlide(source);
    fireEvent.change(screen.getByLabelText('Logo'), {
      target: { value: 'inherit' },
    });

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].frontmatter?.logo).toBeUndefined();
    expect(next.slides[0].config.logo).toBe('assets/mark.png');
  });
});
