import { describe, expect, it } from 'vitest';
import { slideToSkeletonSource } from '../src/slideToSkeleton.js';

describe('slideToSkeletonSource', () => {
  it('blanks headings and paragraphs but keeps the columns wrappers', () => {
    const source = [
      '## Quarterly results',
      '',
      ':::: {.columns}',
      '::: {.column}',
      'Revenue grew.',
      'It was great.',
      ':::',
      '',
      '::: {.column}',
      '![Chart](chart.png)',
      ':::',
      '::::',
    ].join('\n');
    expect(slideToSkeletonSource(source)).toBe(
      [
        '## {placeholder="Click to add title"}',
        '',
        ':::: {.columns}',
        '::: {.column}',
        '{placeholder="Click to add text"}',
        ':::',
        '',
        '::: {.column}',
        '![Click to add a picture](){placeholder="Click to add a picture"}',
        ':::',
        '::::',
      ].join('\n'),
    );
  });

  it('collapses quotes and code fences and keeps other attributes', () => {
    const source = [
      '### Sub {.accent}',
      '',
      '> a',
      '> b',
      '',
      '```r',
      'x <- 1',
      '```',
    ].join('\n');
    expect(slideToSkeletonSource(source)).toBe(
      [
        '### {.accent placeholder="Click to add heading"}',
        '',
        '> {placeholder="Click to add quote"}',
        '',
        '{placeholder="Click to add text"}',
      ].join('\n'),
    );
  });
});
