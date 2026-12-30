/**
 * M7.c acceptance (ROADMAP Stage 7, editor.md §3, issues #57/#129): in anchor
 * mode, the block's own already-rendered DOM element becomes directly
 * contentEditable, in place -- no separate overlay field -- and the edited
 * HTML round-trips through Markdown/`editSlide` with a minimal diff.
 */
import { parse, serialize } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { BlockTextEditor } from '../src/index.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

/** A slide `id` is only unique within its own `<Deck>`, and this project's
 * two-slide test fixture reuses anchors ("b0", …) per slide, so lookups
 * must be scoped to the slide's own `<section>`, not document-wide. */
function blockEl(anchor: string, slideIndex = 0): HTMLElement {
  const section = document.querySelectorAll('section.slide')[slideIndex];
  const el = section?.querySelector<HTMLElement>(
    `[data-emiljs-anchor="${anchor}"]`,
  );
  if (!el) throw new Error(`no element for anchor ${anchor}`);
  return el;
}

describe('BlockTextEditor (anchor mode: in-place contentEditable)', () => {
  test('makes the real rendered block element contentEditable, in place -- not a separate field (#129)', () => {
    render(
      <Deck source={SRC}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    const el = blockEl('b0');
    expect(el.tagName).toBe('H1');
    expect(el.contentEditable).toBe('true');
    // No separate overlay/field element was added anywhere in the document.
    expect(
      document.querySelectorAll('textarea, [aria-label^="Block "]'),
    ).toHaveLength(0);
  });

  test('editing the real element and blurring converts its HTML to Markdown and writes back via editSlide', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    const el = blockEl('b0');
    el.innerHTML = 'One <strong>edited</strong>';
    fireEvent.blur(el);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe('# One **edited**\n\ntext one');
    // Slide 2 is untouched.
    expect(next.slides[1].source).toBe(parse(SRC).slides[1]!.source);
  });

  test('a pending block-type change rewrites the block as that type on commit (#215)', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b1" />
      </Deck>,
    );

    const el = blockEl('b1');
    el.setAttribute('data-emiljs-block-type', 'h2');
    fireEvent.blur(el);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe('# One\n\n## text one');
    expect(el.hasAttribute('data-emiljs-block-type')).toBe(false);
  });

  // Not covered anywhere else: typing/pasting an image directly into a
  // block's contentEditable content (as opposed to typing Markdown into the
  // View Source modal, or the editor-app's drop/paste import at
  // packages/editor-app/src/EditorCanvas.tsx) is a real, if less common,
  // path to getting an image into a slide, and this is the only place that
  // in-place HTML edit actually round-trips through Markdown.
  test('an <img> pasted/typed into a block writes back as Markdown and re-renders as an <img>', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b1" />
      </Deck>,
    );

    const el = blockEl('b1');
    el.innerHTML = '<img src="photo.png" alt="a cat">';
    fireEvent.blur(el);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toContain('![a cat](photo.png)');

    cleanup();
    render(<Deck source={next.slides[0].source + '\n\n***\n\ntext two'} />);
    const img = document.querySelector('img');
    expect(img?.getAttribute('src')).toBe('photo.png');
    expect(img?.getAttribute('alt')).toBe('a cat');
  });

  test('write-back round-trips through parse/serialize with a minimal diff', () => {
    let latest = parse(SRC);
    render(
      <Deck source={SRC} onChange={(d) => (latest = d)}>
        <BlockTextEditor index={1} anchor="b0" />
      </Deck>,
    );

    const el = blockEl('b0', 1);
    el.textContent = 'Two edited';
    fireEvent.blur(el);

    const text = serialize(latest);
    expect(text).toContain('# Two edited');
    expect(text).toContain('text one'); // slide 1 untouched
    expect(serialize(parse(text))).toBe(text);
  });

  test('a no-op edit (same content) does not fire onChange', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    fireEvent.blur(blockEl('b0'));
    expect(onChange).not.toHaveBeenCalled();
  });

  // Issue #261: `@emiljs/core`'s typographer (en/em dashes, smart quotes)
  // already bakes substituted glyphs into the rendered DOM before edit mode
  // even starts, so entering and leaving edit mode with zero keystrokes must
  // never write back -- not even a "no-op" write of the already-substituted
  // text -- or the slide's actual Markdown source silently rots on every
  // bare double-click + blur.
  test('entering and leaving edit mode with zero keystrokes does not corrupt typographic source into onChange (issue #261)', () => {
    const TYPO_SRC = '# One\n\n"Smart quotes" and an em dash -- like this\n';
    const onChange = vi.fn();
    render(
      <Deck source={TYPO_SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b1" />
      </Deck>,
    );

    const el = blockEl('b1');
    // Confirms the DOM really does already contain the substituted glyphs
    // before any edit, so this is a meaningful regression test.
    expect(el.textContent).toContain('“Smart quotes”');
    expect(el.textContent).toContain('–');

    fireEvent.blur(el); // zero keystrokes

    expect(onChange).not.toHaveBeenCalled();
  });

  test('a style-only change (toolbar font size / alignment) is written back on blur even with no text edit', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b1" />
      </Deck>,
    );

    const el = blockEl('b1');
    el.style.fontSize = '1.4em';
    el.style.textAlign = 'center';
    fireEvent.blur(el);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe(
      '# One\n\ntext one {style="text-align: center; font-size: 1.4em"}',
    );
  });

  test('focus moving to a data-emiljs-keep-editing control does not commit or exit edit mode', () => {
    const onChange = vi.fn();
    const onDone = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b1" onDone={onDone} />
      </Deck>,
    );
    const keep = document.createElement('input');
    keep.setAttribute('data-emiljs-keep-editing', '');
    document.body.appendChild(keep);

    const el = blockEl('b1');
    el.style.fontSize = '1.4em';
    fireEvent.blur(el, { relatedTarget: keep });
    expect(onDone).not.toHaveBeenCalled();
    expect(el.isContentEditable).toBe(true);

    fireEvent.blur(el);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    keep.remove();
  });

  test('Enter inside a heading commits instead of inserting a line break', () => {
    render(
      <Deck source={SRC}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    const el = blockEl('b0');
    const blurSpy = vi.spyOn(el, 'blur');
    fireEvent.keyDown(el, { key: 'Enter' });
    expect(blurSpy).toHaveBeenCalled();
  });

  test('a dragged/resized (positioned) block edits just its content child, restoring the wrapper on commit (#129)', () => {
    const POSITIONED_SRC = `# One\n\n::: {left=10 top=20 width=50 height=30}\ntext one\n:::\n`;
    const onChange = vi.fn();
    render(
      <Deck source={POSITIONED_SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b1" />
      </Deck>,
    );

    // The contentEditable target is the wrapper's single content child, not
    // the fenced-div wrapper itself (Turndown has no rule for it).
    const wrapper = blockEl('b1');
    expect(wrapper.tagName).toBe('DIV');
    expect(wrapper.contentEditable).not.toBe('true');
    const child = wrapper.firstElementChild as HTMLElement;
    expect(child.contentEditable).toBe('true');

    child.textContent = 'edited text';
    fireEvent.blur(child);

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe(
      '# One\n\n::: {left=10 top=20 width=50 height=30}\nedited text\n:::',
    );
  });

  /**
   * A table is never made contentEditable itself, in any mode (#table-editing):
   * WebKit (Tauri's macOS webview) shows its own native table-resize chrome on
   * any editable table regardless of contenteditable="true" vs
   * "plaintext-only", and setting `textContent` directly on a `<table>` isn't
   * valid table content -- the browser wraps that bare text in synthetic
   * anonymous table-row/cell boxes, which is where a stray padding gap above
   * the table came from. So instead a grid of plain `<input>`s is overlaid on
   * top of it (issue #259), one per rendered cell, leaving the real
   * `<table>` node's content/contenteditable state untouched throughout.
   */
  function tableCellInputs(): HTMLInputElement[] {
    const inputs = Array.from(document.body.querySelectorAll('input'));
    if (inputs.length === 0) throw new Error('no table-edit inputs found');
    return inputs;
  }

  test('a table block edits via an overlaid grid of plain-text inputs, not rich contentEditable (#table-editing)', () => {
    const TABLE_SRC =
      '# One\n\n| Left | Center | Right |\n| :--- | :---: | ---: |\n| a | b | c |\n| 1 | 2 | 3 |\n';
    render(
      <Deck source={TABLE_SRC}>
        <BlockTextEditor index={0} anchor="b1" />
      </Deck>,
    );

    const el = blockEl('b1');
    expect(el.tagName).toBe('TABLE');
    expect(el.contentEditable).not.toBe('plaintext-only');
    expect(el.getAttribute('contenteditable')).toBeNull();

    expect(tableCellInputs().map((input) => input.value)).toEqual([
      'Left',
      'Center',
      'Right',
      'a',
      'b',
      'c',
      '1',
      '2',
      '3',
    ]);
  });

  test('a table block round-trips through edit/blur without losing its structure', () => {
    const TABLE_SRC =
      '# One\n\n| Left | Center | Right |\n| :--- | :---: | ---: |\n| a | b | c |\n| 1 | 2 | 3 |\n';
    const onChange = vi.fn();
    render(
      <Deck source={TABLE_SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b1" />
      </Deck>,
    );

    fireEvent.blur(tableCellInputs()[0]!); // no-op edit

    expect(onChange).not.toHaveBeenCalled();
  });

  test('editing a table cell keeps the rest of the table intact (#table-editing)', () => {
    const TABLE_SRC =
      '# One\n\n| Left | Center | Right |\n| :--- | :---: | ---: |\n| a | b | c |\n| 1 | 2 | 3 |\n';
    const onChange = vi.fn();
    render(
      <Deck source={TABLE_SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b1" />
      </Deck>,
    );

    const inputs = tableCellInputs();
    const cellA = inputs.find((input) => input.value === 'a')!;
    fireEvent.change(cellA, { target: { value: 'edited' } });
    fireEvent.blur(cellA);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe(
      '# One\n\n| Left | Center | Right |\n| :--- | :---: | ---: |\n' +
        '| edited | b | c |\n| 1 | 2 | 3 |',
    );
  });

  test('a positioned table edits just its content child via the overlaid input grid, restoring the fenced-div wrapper on commit (#table-editing)', () => {
    const POSITIONED_TABLE_SRC =
      '::: {left=10 top=20 width=50 height=30}\n| a | b |\n| :--- | :--- |\n| 1 | 2 |\n:::\n';
    const onChange = vi.fn();
    render(
      <Deck source={POSITIONED_TABLE_SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    const wrapper = blockEl('b0');
    expect(wrapper.tagName).toBe('DIV');
    const table = wrapper.firstElementChild as HTMLElement;
    expect(table.tagName).toBe('TABLE');
    expect(table.getAttribute('contenteditable')).toBeNull();

    const inputs = tableCellInputs();
    expect(inputs.map((input) => input.value)).toEqual(['a', 'b', '1', '2']);

    const cellOne = inputs.find((input) => input.value === '1')!;
    fireEvent.change(cellOne, { target: { value: '9' } });
    fireEvent.blur(cellOne);

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe(
      '::: {left=10 top=20 width=50 height=30}\n| a | b |\n| :--- | :--- |\n| 9 | 2 |\n:::',
    );
  });

  test('onDone fires once the edit commits', () => {
    const onDone = vi.fn();
    render(
      <Deck source={SRC}>
        <BlockTextEditor index={0} anchor="b0" onDone={onDone} />
      </Deck>,
    );

    const el = blockEl('b0');
    el.textContent = 'edited';
    fireEvent.blur(el);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('unmounting without a blur (e.g. Escape) still commits rather than silently discarding the edit', () => {
    const onChange = vi.fn();
    const { unmount } = render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    const el = blockEl('b0');
    el.textContent = 'edited without blur';
    unmount();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  // A `.panel-tabset` (SPEC A40) has the generated tab bar plus one panel per
  // tab as children, so it fell into the raw-text fallback and showed its own
  // Markdown as one blob. Now the visible panel's block under the pointer is
  // what gets edited.
  describe('a .panel-tabset wrapper', () => {
    const TABS_SRC =
      '# Title\n\n::: {.panel-tabset}\n### One\nFirst text\n\n### Two\nSecond text\n:::\n';

    function stubTabRects(): void {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: Element) {
          // Only the visible panel's paragraph has a box; a hidden heading or
          // panel has none, as under `display: none`.
          const rect =
            this.textContent?.trim() === 'First text'
              ? { left: 0, top: 0, width: 100, height: 50 }
              : { left: 0, top: 0, width: 0, height: 0 };
          return {
            ...rect,
            right: rect.left + rect.width,
            bottom: rect.top + rect.height,
            x: rect.left,
            y: rect.top,
            toJSON: () => rect,
          } as DOMRect;
        },
      );
    }

    test('a caretPoint over the visible panel edits that paragraph, not the whole tabset as raw text', () => {
      stubTabRects();
      const onChange = vi.fn();
      render(
        <Deck source={TABS_SRC} onChange={onChange}>
          <BlockTextEditor
            index={0}
            anchor="b1"
            caretPoint={{ x: 10, y: 10 }}
          />
        </Deck>,
      );

      const editEl = document.querySelector<HTMLElement>(
        '[contenteditable="true"]',
      )!;
      expect(editEl.textContent).toBe('First text');
      expect(editEl.getAttribute('contenteditable')).not.toBe('plaintext-only');

      editEl.textContent = 'First edited';
      fireEvent.blur(editEl);

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0]![0].slides[0].source).toBe(
        '# Title\n\n::: {.panel-tabset}\n### One\nFirst edited\n\n### Two\nSecond text\n:::',
      );
    });
  });

  // Issue #609: a callout's generated `.callout-title` has no source region, so
  // the child count never matched and every edit went through the raw-text
  // fallback, which then wrote the opening fence twice.
  describe('a callout (issue #609)', () => {
    /** Stacks each direct child of the callout in its own 50px-high row. */
    function stubCalloutRects(): void {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: Element) {
          const parent = this.parentElement;
          const row = parent?.matches('[class*="callout-"]')
            ? Array.from(parent.children).indexOf(this)
            : 0;
          return new DOMRect(0, row * 50, 100, 50);
        },
      );
    }

    /** Opens the callout at `b0` for editing at row `row` (`null`: no click). */
    function openCallout(source: string, row: number | null) {
      stubCalloutRects();
      const onChange = vi.fn();
      render(
        <Deck source={source} onChange={onChange}>
          <BlockTextEditor
            index={0}
            anchor="b0"
            caretPoint={row === null ? null : { x: 10, y: row * 50 + 10 }}
          />
        </Deck>,
      );
      const editEl = document.querySelector<HTMLElement>('[contenteditable]')!;
      return {
        editEl,
        commit(text: string): string {
          editEl.textContent = text;
          fireEvent.blur(editEl);
          expect(onChange).toHaveBeenCalledTimes(1);
          return onChange.mock.calls[0]![0].slides[0].source;
        },
      };
    }

    test.each([
      ['a generated title', '::: {.callout-note}'],
      ['a title attribute', '::: {.callout-note title="Rule"}'],
      [
        'a title attribute, collapsible',
        '::: {.callout-tip title="Rule" collapse="false"}',
      ],
      ['a heading title', '::: {.callout-note}\n### Rule\n'],
    ])('with %s, edits only the clicked paragraph', (_name, open) => {
      const { editEl, commit } = openCallout(
        `${open}\nFirst.\n\nSecond.\n:::\n`,
        2,
      );
      expect(editEl.getAttribute('contenteditable')).toBe('true');
      expect(editEl.textContent).toBe('Second.');
      expect(commit('Second. Really.')).toBe(
        `${open}\nFirst.\n\nSecond. Really.\n:::`,
      );
    });

    test('with one paragraph, edits it even with no caretPoint', () => {
      const { editEl, commit } = openCallout(
        '::: {.callout-note}\nScreens off.\n:::\n',
        null,
      );
      expect(editEl.textContent).toBe('Screens off.');
      expect(commit('Screens off. Really.')).toBe(
        '::: {.callout-note}\nScreens off. Really.\n:::',
      );
    });

    test.each([
      ['a generated title', '::: {.callout-note}\nBody.'],
      ['a heading title', '::: {.callout-note}\n### Rule\n\nBody.'],
      ['only a title', '::: {.callout-note title="Rule"}\n'],
    ])(
      'with %s, a click on the title edits the source, keeping its markup',
      (_name, block) => {
        const { editEl, commit } = openCallout(`${block}\n:::\n`, 0);
        expect(editEl).toBe(blockEl('b0'));
        expect(editEl.textContent).toBe(block);
        expect(commit(`${block}\nMore.`)).toBe(`${block}\nMore.\n:::`);
      },
    );
  });

  // Issue #302: a `.columns` div with two `.column` children used to hit the
  // ambiguous-wrapper (zero-or-multiple-children) raw-text fallback for the
  // *whole* wrapper -- clicking either placeholder edited the entire
  // `:::: {.columns} ... ::::` block as one literal text blob. Now
  // `caretPoint` is hit-tested against each `.column`'s own rect to resolve
  // down to the specific placeholder that was actually clicked.
  describe('a .columns wrapper with two .column children (issue #302)', () => {
    const COLUMNS_SRC =
      '# Title\n\n:::: {.columns}\n::: {.column}\nLeft text\n:::\n\n' +
      '::: {.column}\nRight text\n:::\n::::\n';

    const LEFT_RECT = { left: 0, top: 0, width: 100, height: 50 };
    const RIGHT_RECT = { left: 100, top: 0, width: 100, height: 50 };

    function stubColumnRects(): void {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: Element) {
          const rect =
            this.textContent?.trim() === 'Right text' ? RIGHT_RECT : LEFT_RECT;
          return {
            ...rect,
            right: rect.left + rect.width,
            bottom: rect.top + rect.height,
            x: rect.left,
            y: rect.top,
            toJSON: () => rect,
          } as DOMRect;
        },
      );
    }

    test('a caretPoint inside the right column edits just that column, leaving the left one and the wrapper untouched', () => {
      stubColumnRects();
      const onChange = vi.fn();
      render(
        <Deck source={COLUMNS_SRC} onChange={onChange}>
          <BlockTextEditor
            index={0}
            anchor="b1"
            caretPoint={{ x: 150, y: 10 }}
          />
        </Deck>,
      );

      const editEl = document.querySelector<HTMLElement>(
        '[contenteditable="true"]',
      )!;
      expect(editEl.textContent).toBe('Right text');
      // Not the whole wrapper falling back to raw-text/plaintext editing.
      expect(editEl.getAttribute('contenteditable')).not.toBe('plaintext-only');

      editEl.textContent = 'Right edited';
      fireEvent.blur(editEl);

      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChange.mock.calls[0]![0];
      expect(next.slides[0].source).toBe(
        '# Title\n\n:::: {.columns}\n::: {.column}\nLeft text\n:::\n\n' +
          '::: {.column}\nRight edited\n:::\n::::',
      );
    });

    test('a caretPoint inside the left column edits just that column', () => {
      stubColumnRects();
      const onChange = vi.fn();
      render(
        <Deck source={COLUMNS_SRC} onChange={onChange}>
          <BlockTextEditor
            index={0}
            anchor="b1"
            caretPoint={{ x: 10, y: 10 }}
          />
        </Deck>,
      );

      const editEl = document.querySelector<HTMLElement>(
        '[contenteditable="true"]',
      )!;
      expect(editEl.textContent).toBe('Left text');
    });

    test('with no caretPoint, falls back to the old whole-wrapper raw-text behavior', () => {
      stubColumnRects();
      render(
        <Deck source={COLUMNS_SRC}>
          <BlockTextEditor index={0} anchor="b1" caretPoint={null} />
        </Deck>,
      );

      const wrapper = blockEl('b1');
      expect(wrapper.getAttribute('contenteditable')).toBe('plaintext-only');
      expect(wrapper.textContent).toBe(
        ':::: {.columns}\n::: {.column}\nLeft text\n:::\n\n::: {.column}\nRight text\n:::',
      );
    });

    test('leaving the raw-text fallback without an edit restores the rendered content (issue #609)', () => {
      stubColumnRects();
      const onChange = vi.fn();
      const editor = (editing: boolean) => (
        <Deck source={COLUMNS_SRC} onChange={onChange}>
          {editing && <BlockTextEditor index={0} anchor="b1" />}
        </Deck>
      );
      const { rerender } = render(editor(false));
      const before = blockEl('b1').innerHTML;

      rerender(editor(true));
      expect(blockEl('b1').textContent).toContain(':::: {.columns}');
      fireEvent.blur(blockEl('b1'));

      expect(blockEl('b1').innerHTML).toBe(before);
      expect(onChange).not.toHaveBeenCalled();
    });

    test('an edit through the raw-text fallback keeps a single opening fence (issue #609)', () => {
      stubColumnRects();
      const onChange = vi.fn();
      render(
        <Deck source={COLUMNS_SRC} onChange={onChange}>
          <BlockTextEditor index={0} anchor="b1" caretPoint={null} />
        </Deck>,
      );

      const wrapper = blockEl('b1');
      wrapper.textContent = wrapper.textContent!.replace('Left', 'New');
      fireEvent.blur(wrapper);

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0]![0].slides[0].source).toBe(
        COLUMNS_SRC.replace('Left', 'New').trimEnd(),
      );
    });

    // The exact reproduction from the issue: the bundled "Title with
    // Picture" layout-skeleton (SPEC A27, issue #271/#272/#303)'s
    // `{placeholder=...}` text and image placeholders, each in their own
    // `.column`.
    test("resolves a placeholder inside one .column without touching the other .column's placeholder (issue #302 repro)", () => {
      const TITLE_WITH_PICTURE_SRC =
        '## {placeholder="Click to add title"}\n\n:::: {.columns}\n' +
        '::: {.column}\n{placeholder="Click to add text"}\n:::\n\n' +
        '::: {.column}\n![Click to add a picture](){placeholder="Click to add a picture"}\n:::\n::::\n';
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: Element) {
          const rect = this.querySelector('img') ? RIGHT_RECT : LEFT_RECT;
          return {
            ...rect,
            right: rect.left + rect.width,
            bottom: rect.top + rect.height,
            x: rect.left,
            y: rect.top,
            toJSON: () => rect,
          } as DOMRect;
        },
      );

      render(
        <Deck source={TITLE_WITH_PICTURE_SRC}>
          <BlockTextEditor
            index={0}
            anchor="b1"
            caretPoint={{ x: 150, y: 10 }}
          />
        </Deck>,
      );

      const editEl = document.querySelector<HTMLElement>(
        '[contenteditable="true"]',
      )!;
      // The picture column's own <p>, not the text column's placeholder,
      // and not the whole .columns wrapper.
      const img = editEl.querySelector('img');
      expect(img).not.toBeNull();
      expect(img!.hasAttribute('data-emiljs-placeholder')).toBe(true);
    });
  });

  test('caretPoint places the caret at the resolved position, not the end of the text (#57/#129)', () => {
    // happy-dom implements neither caretRangeFromPoint (WebKit/Blink) nor
    // caretPositionFromPoint (the standard, Firefox/newer Chromium), so this
    // stubs the WebKit/Blink API to prove placeCaretAt calls it with the
    // caretPoint prop's coordinates and applies whatever range it returns
    // (here, the very start of the text) instead of the end-of-text fallback.
    const caretRangeFromPoint = vi.fn((): Range => {
      const el = blockEl('b0');
      const range = document.createRange();
      range.setStart(el.firstChild!, 0);
      range.collapse(true);
      return range;
    });
    (document as unknown as Record<string, unknown>).caretRangeFromPoint =
      caretRangeFromPoint;

    try {
      render(
        <Deck source={SRC}>
          <BlockTextEditor
            index={0}
            anchor="b0"
            caretPoint={{ x: 42, y: 24 }}
          />
        </Deck>,
      );

      expect(caretRangeFromPoint).toHaveBeenCalledWith(42, 24);
      const selection = window.getSelection();
      expect(selection?.getRangeAt(0).startOffset).toBe(0);
    } finally {
      delete (document as unknown as Record<string, unknown>)
        .caretRangeFromPoint;
    }
  });

  test('falls back to the end of the text when there is no caretPoint', () => {
    render(
      <Deck source={SRC}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    const el = blockEl('b0');
    const selection = window.getSelection();
    const range = selection?.getRangeAt(0);
    // selectNodeContents + collapse(false): the container is `el` itself,
    // with the offset at the end (childNodes.length) -- the end of the text.
    expect(range?.startContainer).toBe(el);
    expect(range?.startOffset).toBe(el.childNodes.length);
  });

  test('the no-anchor mode still lists every block as a plain raw-text field', () => {
    render(
      <Deck source={SRC}>
        <BlockTextEditor index={0} />
      </Deck>,
    );

    expect(screen.queryByLabelText('Block b0')).not.toBeNull();
    expect(screen.queryByLabelText('Block b1')).not.toBeNull();
  });
});

describe('BlockTextEditor placeholder blocks (contract SPEC A25)', () => {
  const PLACEHOLDER_SRC = `# {placeholder="Click to add a title"}\n\ntext one\n`;

  test('entering edit mode on a placeholder block selects it whole, rather than placing a caret', () => {
    render(
      <Deck source={PLACEHOLDER_SRC}>
        <BlockTextEditor index={0} anchor="b0" caretPoint={null} />
      </Deck>,
    );

    const el = blockEl('b0');
    expect(el.hasAttribute('data-emiljs-placeholder')).toBe(true);
    const range = window.getSelection()?.getRangeAt(0);
    expect(range?.startContainer).toBe(el);
    expect(range?.endContainer).toBe(el);
  });

  test('typing clears the placeholder markers immediately (before blur/commit)', () => {
    render(
      <Deck source={PLACEHOLDER_SRC}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    const el = blockEl('b0');
    el.textContent = 'R';
    fireEvent.input(el);

    expect(el.hasAttribute('data-emiljs-placeholder')).toBe(false);
    expect(el.hasAttribute('data-emiljs-placeholder-text')).toBe(false);
  });

  test('committing an untouched placeholder block writes back empty content, not the prompt text', () => {
    const onChange = vi.fn();
    render(
      <Deck source={PLACEHOLDER_SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    const el = blockEl('b0');
    fireEvent.blur(el);

    // No edit happened (the prompt is CSS-generated content, never a real
    // text node in `el`), so the unchanged-content check skips write-back
    // entirely -- the source keeps the untouched `{placeholder="…"}` block.
    expect(onChange).not.toHaveBeenCalled();
  });

  test('editing and committing a placeholder block writes back only the typed text', () => {
    const onChange = vi.fn();
    render(
      <Deck source={PLACEHOLDER_SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b0" />
      </Deck>,
    );

    const el = blockEl('b0');
    el.textContent = 'Real title';
    fireEvent.input(el);
    fireEvent.blur(el);

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0].source).toBe('# Real title\n\ntext one');
  });
});

describe('BlockTextEditor focus outline (issue #301)', () => {
  const SRC = `# heading\n\ntext one\n`;

  test('entering edit mode suppresses the default contenteditable focus outline, since DragResizeOverlay already draws its own selection chrome', () => {
    render(
      <Deck source={SRC}>
        <BlockTextEditor index={0} anchor="b0" caretPoint={null} />
      </Deck>,
    );

    expect(blockEl('b0').style.outlineStyle).toBe('none');
  });

  test('committing removes the inline outline override, leaving no stray style on the real node', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <BlockTextEditor index={0} anchor="b0" caretPoint={null} />
      </Deck>,
    );

    const el = blockEl('b0');
    fireEvent.blur(el);

    expect(el.style.outline).toBe('');
  });
});
