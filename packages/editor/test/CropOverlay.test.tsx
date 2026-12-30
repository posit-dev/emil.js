import { blockAnchors, renderMarkdown } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CropOverlay, readCropAttr } from '../src/index.js';

afterEach(cleanup);

test.each([
  ['crop=25,0,25,0" top=5 title="x"', 'top=5 title="x"'],
  ['crop="25,0,25,0 top=5 title="x"', 'top=5 title="x"'],
  ['title="a crop=1,2,3,4 example', 'title="a crop=1,2,3,4 example'],
  ['crop="49.999,0,50,0"', 'crop=49.999,0,50,0'],
  ['crop="0,49.999,0,50"', 'crop=0,49.999,0,50'],
])(
  'confirming %s preserves the image and its other attributes (#607)',
  (attrs, expected) => {
    const source = `::: {${attrs}}\n![x](a.png)\n:::\n`;
    const done = vi.fn();
    let next = source;
    render(
      <Deck
        source={source}
        onChange={(deck) => {
          next = deck.slides[0]!.source;
        }}
      >
        <CropOverlay anchor="b0" onDone={done} />
      </Deck>,
    );
    fireEvent.keyDown(screen.getByRole('group', { name: 'Crop b0' }), {
      key: 'Enter',
    });
    expect(done).toHaveBeenCalledOnce();
    expect(next.trim()).toBe(`::: {${expected}}\n![x](a.png)\n:::`);
    expect(readCropAttr(next, blockAnchors(next)[0]!)).toEqual(
      readCropAttr(source, blockAnchors(source)[0]!),
    );
    if (expected.startsWith('crop=')) {
      expect(renderMarkdown(next, false)).toBe(renderMarkdown(source, false));
    }
  },
);
