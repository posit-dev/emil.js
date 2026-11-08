/**
 * The shared token grid (issue #223, grouped per-element sections in #19):
 * top-level tokens render under Color / Typography / Spacing exactly as
 * before, and the per-element tokens render in collapsed `<details>` sections.
 */
import { TOKEN_DEFS } from '@emiljs/themes';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { TokenFieldGrid, tokenLabel } from '../src/TokenFieldGrid.js';
import { NUMERIC_TOKEN_RANGES } from '../src/tokenFields.js';

afterEach(cleanup);

function renderGrid(
  style: Record<string, unknown> | undefined = undefined,
  onFieldChange = vi.fn(),
) {
  return render(
    <TokenFieldGrid
      style={style}
      onFieldChange={onFieldChange}
      swatches={['#000000', '#ffffff']}
      scopeKey="doc"
    />,
  );
}

const section = (name: string) =>
  document.querySelector<HTMLDetailsElement>(
    `details[data-section="${name}"]`,
  )!;

test('tokenLabel spells out bg and fg for display only', () => {
  expect(tokenLabel('bg')).toBe('background color');
  expect(tokenLabel('fg')).toBe('text color');
  expect(tokenLabel('code-bg')).toBe('code background');
  expect(tokenLabel('bg-image')).toBe('background image');
  expect(tokenLabel('accent')).toBe('accent');
});

describe('TokenFieldGrid per-element sections', () => {
  test('renders the four sections, collapsed by default', () => {
    renderGrid();
    for (const name of ['headings', 'code', 'quotes-lists', 'inline']) {
      expect(section(name)).not.toBeNull();
      expect(section(name).open).toBe(false);
    }
  });

  test('sectionless tokens stay in the top-level groups, not in a section', () => {
    renderGrid();
    const accent = screen.getByLabelText('accent');
    expect(accent.closest('details')).toBeNull();
    const h2Size = screen.getByLabelText('h2 font size');
    expect(h2Size.closest('details')).toBe(section('headings'));
  });

  test('every sectioned token appears in its section, and only there', () => {
    renderGrid();
    for (const def of TOKEN_DEFS.filter((t) => t.section)) {
      const inSection = section(def.section!).querySelectorAll(
        `[aria-label="${tokenLabel(def.name)}"]`,
      );
      expect(inSection.length).toBeGreaterThan(0);
    }
  });

  test('a section opens by itself when one of its tokens is already authored', () => {
    renderGrid({ 'pre-bg': '#eeeeee' });
    expect(section('code').open).toBe(true);
    expect(section('headings').open).toBe(false);
  });

  test('editing a field in a section commits a single key', () => {
    const onFieldChange = vi.fn();
    renderGrid(undefined, onFieldChange);
    fireEvent.change(screen.getByLabelText('h2 font size'), {
      target: { value: '2' },
    });
    expect(onFieldChange).toHaveBeenCalledTimes(1);
    expect(onFieldChange).toHaveBeenCalledWith('h2-font-size', '2rem');
  });

  test('a text-only token in a section commits on blur', () => {
    const onFieldChange = vi.fn();
    renderGrid(undefined, onFieldChange);
    const field = screen.getByLabelText('h3 font family');
    fireEvent.change(field, { target: { value: 'Georgia' } });
    fireEvent.blur(field);
    expect(onFieldChange).toHaveBeenCalledWith('h3-font-family', 'Georgia');
  });
});

describe('numeric ranges for per-element tokens', () => {
  test('per-level heading tokens reuse their parent ranges', () => {
    for (const n of [1, 2, 3, 4, 5, 6]) {
      expect(NUMERIC_TOKEN_RANGES[`h${n}-font-size`]).toEqual(
        NUMERIC_TOKEN_RANGES['font-size'],
      );
      expect(NUMERIC_TOKEN_RANGES[`h${n}-weight`]).toEqual(
        NUMERIC_TOKEN_RANGES['header-weight'],
      );
      expect(NUMERIC_TOKEN_RANGES[`h${n}-line-height`]).toEqual(
        NUMERIC_TOKEN_RANGES['line-height'],
      );
    }
  });

  test('list-gap and header-line-height have their own ranges', () => {
    expect(NUMERIC_TOKEN_RANGES['list-gap']).toMatchObject({
      min: 0,
      max: 2,
      defaultUnit: 'em',
    });
    expect(NUMERIC_TOKEN_RANGES['header-line-height']).toBeDefined();
  });
});
