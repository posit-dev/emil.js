/**
 * Document-scope theme editing (issue #223): `DocumentThemeEditor` writes
 * `theme`/`style` back via `editDocConfig` and re-renders the live preview
 * (which reads `deck.frontmatter.style` on the `.emiljs` container, SPEC A3).
 */
import { parse, serialize } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DocumentThemeEditor } from '../src/index.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

function openThemePopover(): void {
  document.querySelector('details')!.open = true;
}

describe('DocumentThemeEditor', () => {
  test('picking a bundled theme writes it back via editDocConfig', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DocumentThemeEditor />
      </Deck>,
    );

    openThemePopover();
    fireEvent.change(screen.getByLabelText('Theme'), {
      target: { value: 'dark' },
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.frontmatter.theme).toBe('dark');
  });

  test('setting a color token writes it to document-scope style and previews on the container', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DocumentThemeEditor />
      </Deck>,
    );

    openThemePopover();
    fireEvent.change(screen.getByLabelText('accent'), {
      target: { value: '#ff00ff' },
    });

    const next = onChange.mock.calls[0]![0];
    expect(next.frontmatter.style?.accent).toBe('#ff00ff');
    const root = document.querySelector<HTMLElement>('.emiljs')!;
    expect(root.style.getPropertyValue('--emiljs-accent')).toBe('#ff00ff');
  });

  test('a numeric token slider writes a unit-suffixed value', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DocumentThemeEditor />
      </Deck>,
    );

    openThemePopover();
    fireEvent.change(screen.getByLabelText('font-size'), {
      target: { value: '1.5' },
    });

    const next = onChange.mock.calls[0]![0];
    expect(next.frontmatter.style?.['font-size']).toBe('1.5rem');
  });

  test('clearing a set token removes the key', () => {
    const source = `---\nstyle:\n  accent: '#ff00ff'\n---\n\n${SRC}`;
    const onChange = vi.fn();
    render(
      <Deck source={source} onChange={onChange}>
        <DocumentThemeEditor />
      </Deck>,
    );

    openThemePopover();
    fireEvent.click(screen.getByRole('button', { name: 'Clear accent' }));

    const next = onChange.mock.calls[0]![0];
    expect(next.frontmatter.style?.accent).toBeUndefined();
  });

  test('write-back round-trips losslessly through serialize/parse', () => {
    let latest = parse(SRC);
    render(
      <Deck source={SRC} onChange={(d) => (latest = d)}>
        <DocumentThemeEditor />
      </Deck>,
    );

    openThemePopover();
    fireEvent.change(screen.getByLabelText('Theme'), {
      target: { value: 'editorial' },
    });

    const text = serialize(latest);
    expect(serialize(parse(text))).toBe(text);
  });
});
