import { FrontmatterYamlError } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import {
  ERROR_CODES,
  EmiljsError,
  ExtensionInstallError,
  ExtensionLoadError,
  InvalidOgImageError,
  InvalidRangeError,
  MissingFormatError,
  StepsFormatError,
  ThemeNotFoundError,
  toErrorPayload,
} from '../src/errors.js';
import { parseRange } from '../src/export/range.js';

describe('ERROR_CODES', () => {
  test('has an entry for every error class and every code toErrorPayload can map to', () => {
    const classes = [
      ThemeNotFoundError,
      InvalidRangeError,
      InvalidOgImageError,
      MissingFormatError,
      StepsFormatError,
      ExtensionLoadError,
      ExtensionInstallError,
    ];
    for (const Cls of classes) {
      expect(ERROR_CODES).toHaveProperty(new Cls('x').code);
    }
    for (const code of [
      'FRONTMATTER_YAML_INVALID',
      'DOCUMENT_FRONTMATTER_INVALID',
      'SLIDE_FRONTMATTER_INVALID',
      'INTERNAL_ERROR',
    ]) {
      expect(ERROR_CODES).toHaveProperty(code);
    }
    expect(toErrorPayload('build', new Error('boom')).error.code).toBe(
      'INTERNAL_ERROR',
    );
  });
});

describe('typed errors', () => {
  test('carry a stable machine code', () => {
    expect(new ThemeNotFoundError('nope').code).toBe('THEME_NOT_FOUND');
    expect(new InvalidOgImageError('nope').code).toBe('INVALID_OG_IMAGE');
  });

  test('parseRange throws a typed INVALID_RANGE error', () => {
    try {
      parseRange('1-x', 5);
      expect.unreachable('parseRange should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(EmiljsError);
      expect((err as EmiljsError).code).toBe('INVALID_RANGE');
    }
  });
});

describe('toErrorPayload', () => {
  test('renders a typed error with input + location', () => {
    const err = new ThemeNotFoundError('cannot resolve', {
      input: 'deck.md',
      location: { line: 3, column: 8 },
    });
    expect(toErrorPayload('build', err)).toEqual({
      ok: false,
      command: 'build',
      error: {
        code: 'THEME_NOT_FOUND',
        message: 'cannot resolve',
        input: 'deck.md',
        location: { line: 3, column: 8 },
      },
    });
  });

  test('maps core frontmatter errors to stable codes', () => {
    const doc = toErrorPayload(
      'build',
      new Error('Invalid document frontmatter: /x'),
    );
    expect(doc.error.code).toBe('DOCUMENT_FRONTMATTER_INVALID');
    const slide = toErrorPayload(
      'build',
      new Error('Invalid frontmatter on slide 2: /y'),
    );
    expect(slide.error.code).toBe('SLIDE_FRONTMATTER_INVALID');
  });

  test('maps a frontmatter YAML error to a code and a deck location', () => {
    const payload = toErrorPayload(
      'build',
      new FrontmatterYamlError('Missing closing "quote', 3, 10),
    );
    expect(payload.error.code).toBe('FRONTMATTER_YAML_INVALID');
    expect(payload.error.location).toEqual({ line: 3, column: 10 });
  });

  test('falls back to INTERNAL_ERROR for unknown throws', () => {
    expect(toErrorPayload('export', 'boom').error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'boom',
    });
  });
});
