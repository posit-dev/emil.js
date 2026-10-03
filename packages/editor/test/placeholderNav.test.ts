import { describe, expect, test } from 'vitest';
import {
  nextPlaceholder,
  placeholderEditTarget,
  placeholdersInSlide,
} from '../src/placeholderNav.js';

function slideFrom(html: string): HTMLElement {
  const section = document.createElement('section');
  section.innerHTML = html;
  document.body.appendChild(section);
  return section;
}

describe('placeholdersInSlide', () => {
  test('finds top-level and nested placeholders in document order', () => {
    const section = slideFrom(`
      <h1 data-emiljs-anchor="b0" data-emiljs-placeholder="true">title</h1>
      <div data-emiljs-anchor="b1" class="columns">
        <div class="column"><p data-emiljs-placeholder="true">left</p></div>
        <div class="column"><p data-emiljs-placeholder="true">right</p></div>
      </div>
      <p data-emiljs-anchor="b2">already filled</p>
    `);
    const placeholders = placeholdersInSlide(section);
    expect(placeholders).toHaveLength(3);
    expect(placeholders[0]?.tagName).toBe('H1');
    expect(placeholders[1]?.textContent).toBe('left');
    expect(placeholders[2]?.textContent).toBe('right');
  });

  test('returns an empty list for a slide with no placeholders', () => {
    const section = slideFrom('<p data-emiljs-anchor="b0">real content</p>');
    expect(placeholdersInSlide(section)).toEqual([]);
  });
});

describe('nextPlaceholder', () => {
  test('starts from the first placeholder when nothing is current', () => {
    const section = slideFrom(`
      <p data-emiljs-anchor="b0" data-emiljs-placeholder="true">a</p>
      <p data-emiljs-anchor="b1" data-emiljs-placeholder="true">b</p>
    `);
    const placeholders = placeholdersInSlide(section);
    expect(nextPlaceholder(placeholders, null, 1)).toBe(placeholders[0]);
  });

  test('starts from the last placeholder for direction -1 with nothing current', () => {
    const section = slideFrom(`
      <p data-emiljs-anchor="b0" data-emiljs-placeholder="true">a</p>
      <p data-emiljs-anchor="b1" data-emiljs-placeholder="true">b</p>
    `);
    const placeholders = placeholdersInSlide(section);
    expect(nextPlaceholder(placeholders, null, -1)).toBe(placeholders[1]);
  });

  test('wraps around past the last placeholder', () => {
    const section = slideFrom(`
      <p data-emiljs-anchor="b0" data-emiljs-placeholder="true">a</p>
      <p data-emiljs-anchor="b1" data-emiljs-placeholder="true">b</p>
    `);
    const placeholders = placeholdersInSlide(section);
    expect(nextPlaceholder(placeholders, placeholders[1]!, 1)).toBe(
      placeholders[0],
    );
  });

  test('wraps around before the first placeholder with Shift+Tab', () => {
    const section = slideFrom(`
      <p data-emiljs-anchor="b0" data-emiljs-placeholder="true">a</p>
      <p data-emiljs-anchor="b1" data-emiljs-placeholder="true">b</p>
    `);
    const placeholders = placeholdersInSlide(section);
    expect(nextPlaceholder(placeholders, placeholders[0]!, -1)).toBe(
      placeholders[1],
    );
  });

  test('returns null for an empty placeholder list', () => {
    expect(nextPlaceholder([], null, 1)).toBeNull();
  });
});

describe('placeholderEditTarget', () => {
  test('resolves a top-level placeholder to its own anchor', () => {
    const section = slideFrom(
      '<h1 data-emiljs-anchor="b0" data-emiljs-placeholder="true">title</h1>',
    );
    const [placeholder] = placeholdersInSlide(section);
    const target = placeholderEditTarget(placeholder!);
    expect(target?.anchor).toBe('b0');
    expect(target?.point).toEqual({
      x: expect.any(Number),
      y: expect.any(Number),
    });
  });

  test('resolves a nested placeholder to its enclosing wrapper anchor', () => {
    const section = slideFrom(`
      <div data-emiljs-anchor="b1" class="columns">
        <div class="column"><p data-emiljs-placeholder="true">left</p></div>
      </div>
    `);
    const [placeholder] = placeholdersInSlide(section);
    const target = placeholderEditTarget(placeholder!);
    expect(target?.anchor).toBe('b1');
  });

  test('returns null when no ancestor carries a block anchor', () => {
    const section = slideFrom('<p data-emiljs-placeholder="true">orphan</p>');
    const [placeholder] = placeholdersInSlide(section);
    expect(placeholderEditTarget(placeholder!)).toBeNull();
  });
});
