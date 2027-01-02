import { blockAnchors, parse, renderMarkdown, serialize } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CropOverlay, readCropAttr, setCropAttr } from '../src/index.js';

afterEach(cleanup);
afterEach(() => vi.restoreAllMocks());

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

function mountCrop(source: string) {
  const done = vi.fn();
  let saved = '';
  render(
    <Deck
      source={source}
      onChange={(deck) => {
        saved = serialize(deck);
      }}
    >
      <CropOverlay anchor="b0" onDone={done} />
    </Deck>,
  );
  return () => {
    fireEvent.click(screen.getByRole('button', { name: 'Confirm crop' }));
    expect(done).toHaveBeenCalledOnce();
    expect(saved).not.toBe('');
    return parse(saved).slides[0]!.source;
  };
}

test.each(['hidden=true', 'top=bad'])(
  'confirming keeps a tab and %s inside the title (#607)',
  (suffix) => {
    const title = `title=x\t${suffix}`;
    const source = `::: {crop="25,0,25,0" ${title}}\n![x](a.png)\n:::\n`;
    const confirm = mountCrop(source);
    const next = confirm();
    expect(next).toContain(title);
    expect(renderMarkdown(next, false)).toBe(renderMarkdown(source, false));
  },
);

test.each(['title=5\\" crop=25,0,25,0', 'crop=25,0,25,0 title=5\\"'])(
  'saves a dragged crop beside an escaped quote in %s (#607)',
  (attrs) => {
    const source = `::: {${attrs}}\n![x](a.png)\n:::\n`;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 100, 100),
    );

    const confirm = mountCrop(source);
    const handle = screen.getByRole('button', { name: 'Crop handle w' });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 25, clientY: 50 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 35, clientY: 50 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    const next = confirm();
    expect(next).toContain('title=5\\"');
    expect(renderMarkdown(next, false)).toBe(
      renderMarkdown(source.replace('25,0,25,0', '35,0,25,0'), false),
    );
  },
);

test.each([
  ['flip=both crop=25,0,25,0\t', 'flip=both'],
  ['hidden=true crop=25,0,25,0\u00a0', 'hidden=true'],
  ['flip=both crop=25,0,25,0\u00a0 top=5', 'flip=both top=5'],
  ['crop="25,0,25,0"\t top=5', 'top=5'],
  ['crop="25,0,25,0"\u00a0 top=5', 'top=5'],
])('keeps trailing whitespace with the crop in %j (#607)', (attrs, kept) => {
  const source = `::: {${attrs}}\n![x](a.png)\n:::\n`;
  const [block] = blockAnchors(source);
  expect(readCropAttr(source, block!)).toEqual({ l: 25, t: 0, r: 25, b: 0 });
  const confirm = mountCrop(source);
  expect(renderMarkdown(confirm(), false)).toBe(renderMarkdown(source, false));
  const next = setCropAttr(source, block!, { l: 5, t: 0, r: 5, b: 0 });
  expect(renderMarkdown(next, false)).toBe(
    renderMarkdown(source.replace('25,0,25,0', '5,0,5,0'), false),
  );
  expect(setCropAttr(source, block!, null)).toBe(
    `::: {${kept}}\n![x](a.png)\n:::\n`,
  );
});
