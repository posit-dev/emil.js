/**
 * The contextual image toolbar (plan: contextual-formatting-toolbar, phase
 * 2). An image block is never made meaningfully `contentEditable` in a way
 * that matters here (see `ContextualToolbar`: the image toolbar shows
 * whenever an image is selected, `editing` or not), so unlike the other two
 * toolbars this one is a self-sufficient `useEmilDeck` consumer -- the same
 * pattern `AddElementMenu`/`ElementList` use -- reading/writing the block's
 * Markdown source directly rather than operating on live DOM/selection
 * state.
 *
 * Scope is deliberately narrower than "everything an image block could
 * have": replacing the image file and editing alt text are the two actions
 * meaningfully different from what `DragResizeOverlay`'s drag/resize handles
 * already cover (size/position). Alignment/float is left for later --
 * there's no class vocabulary for it in the bundled theme yet, and adding
 * one is a themes-package decision, not a toolbar-wiring one.
 *
 * A dragged/resized image is wrapped in a fenced div (issue #117, SPEC A13):
 * `blockText` then returns the *wrapper's* multi-line text
 * (`::: {...}\n![alt](src)\n:::`), not just the image line, so this reads
 * and writes only the inner line via `wrapBlockText`, the same as
 * `BlockTextEditor` already does for a wrapped block's content.
 *
 * An unfilled image placeholder (SPEC A26, issue #271) is also "an image
 * block" here -- `readImageBlock`'s shared parse matches its empty `src`
 * too -- so the file picker doubles as "Add image" for a placeholder
 * instead of disabling itself (issue #318).
 *
 * Issue #148: alt text (standard CommonMark `![alt](src)`, round-trips
 * independently of placeholder status per SPEC A26) is edited via a
 * first-class inline field here, not a blocking `window.prompt` -- a
 * labelled text input, always visible in the toolbar rather than needing a
 * click to even discover it exists. Uncontrolled (`defaultValue`, commit on
 * blur, same pattern `@emiljs/editor`'s `SlidePropertyEditor` text fields
 * already use) rather than a controlled `value`, so typing isn't fought by a
 * render loop; `key={anchor}` remounts it (resetting to the new block's
 * current `alt`) when the selected image changes, since switching which
 * block is selected doesn't itself commit anything. Right after a
 * placeholder is filled (`isPlaceholder` flips `true` -> `false` for the
 * same anchor, not merely a selection change to an already-filled image),
 * it's auto-focused: that's the moment a real `alt` choice first becomes
 * possible, and it's the most natural next thing to fill in.
 *
 * The replace/add-image button opens `ImagePicker.tsx`'s shared
 * library-or-import flow (issue #162) rather than always going straight to
 * the native file dialog: an existing deck-folder asset can be reused here
 * too.
 *
 * Opacity (issue #208) is a third control here, a slider, rather than an
 * on-canvas handle like `DragResizeOverlay`'s drag/resize/rotate gestures:
 * there's no direct-manipulation gesture for it, so it belongs in the same
 * top-menu-area toolbar as the replace-image button and alt-text field, not
 * on the image itself. Reads/writes the block's own `opacity=` attribute
 * (SPEC A13) via `@emiljs/editor`'s `readOpacityAttr`/`setOpacityAttr`,
 * independent of `wrapped`/`parsed` (an image's `opacity` lives on its
 * fenced-div wrapper, if any, not inside the `![alt](src)` line itself).
 *
 * Flip (issue #210) is a fourth control, for the same reason opacity is: no
 * on-canvas handle, so it lives here. Two independent `aria-pressed` toggle
 * buttons (horizontal/vertical), rather than a single `flip` `<select>`
 * mirroring the attribute's three non-`none` values 1:1, since the author's
 * mental model is "mirror this axis" per axis, not picking from an opaque
 * enum -- `commitFlip` folds the two booleans back into the single
 * `FlipValue` `setFlipAttr` expects (`'both'` when both are pressed).
 *
 * Crop (issue #209) is a fifth control, but the opposite shape from the
 * other three: unlike opacity/flip, it *is* inherently spatial, so rather
 * than a slider/toggle here it's a button that enters a distinct on-canvas
 * mode (`cropping`/`onCroppingChange`, controlled by the same ancestor that
 * owns `selected`/`editing`, `@emiljs/editor-app`'s `App.tsx`) where
 * `EditorCanvas` swaps in `@emiljs/editor`'s `CropOverlay` for
 * `DragResizeOverlay`'s own handles. This button only starts/stops that
 * mode; the crop rectangle itself is read/written entirely by `CropOverlay`.
 */
import { useEffect, useRef } from 'react';
import {
  readFlipAttr,
  readOpacityAttr,
  setFlipAttr,
  setOpacityAttr,
  type FlipValue,
} from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';
import {
  readAsDataUrl,
  readImageBlock,
  writeImageBlock,
} from './imageBlock.js';
import { useImagePicker } from './ImagePicker.js';
import { BAR_ROWS, OverflowBar } from './overflow/bar.js';
import type { StorageAdapter } from './storage/adapter.js';
import { importImageFile } from './storage/tauriAdapter.js';

export function ImageToolbar({
  anchor,
  adapter,
  cropping,
  onCroppingChange,
}: {
  anchor: string;
  /** The open deck folder's storage adapter, if any -- somewhere to copy a replacement image file into (mirrors `EditorCanvas`'s drop/paste import; falls back to a `data:` URL without one). */
  adapter?: StorageAdapter | null;
  /** Whether this image is currently in `CropOverlay`'s on-canvas crop gesture (issue #209), shared with `EditorCanvas`. */
  cropping: boolean;
  onCroppingChange: (cropping: boolean) => void;
}): React.JSX.Element {
  const { deck, index, editSlide } = useEmilDeck();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const altInputRef = useRef<HTMLInputElement | null>(null);
  const prevRef = useRef<{ anchor: string; isPlaceholder: boolean } | null>(
    null,
  );
  const { dialog: imageLibraryDialog, request: requestImage } =
    useImagePicker(adapter);

  const slide = deck.slides[index];
  const block = slide?.blocks.find((b) => b.anchor === anchor);
  const { wrapped, parsed } =
    slide && block
      ? readImageBlock(slide.source, block)
      : { wrapped: false, parsed: null };
  // An unfilled placeholder (SPEC A26) parses with an empty `src`: it's
  // still "an image block" (the file picker should offer to fill it), but
  // there's no real `alt` to edit yet -- that only becomes meaningful once
  // it's filled.
  const isPlaceholder = parsed?.src === '';
  const opacity = slide && block ? readOpacityAttr(slide.source, block) : 1;
  const flip = slide && block ? readFlipAttr(slide.source, block) : 'none';
  const flippedX = flip === 'horizontal' || flip === 'both';
  const flippedY = flip === 'vertical' || flip === 'both';

  // Issue #148: focus the alt-text field the moment this exact block's
  // placeholder gets filled (not on every selection change to an
  // already-filled image, which would steal focus right after the user just
  // clicked to select it).
  useEffect(() => {
    const prev = prevRef.current;
    if (
      prev &&
      prev.anchor === anchor &&
      prev.isPlaceholder &&
      !isPlaceholder
    ) {
      altInputRef.current?.focus();
    }
    prevRef.current = { anchor, isPlaceholder };
  }, [anchor, isPlaceholder]);

  function commit(alt: string, src: string): void {
    if (!slide || !block) return;
    const next = writeImageBlock(slide.source, block, wrapped, alt, src);
    if (next !== slide.source) editSlide(index, next);
  }

  async function replaceImage(file: File): Promise<void> {
    if (!parsed) return;
    const src = adapter
      ? await importImageFile(adapter, file, file.type)
      : await readAsDataUrl(file);
    // Replacing a placeholder clears its prompt-labeled `alt` rather than
    // carrying it over as if it were a real accessible-name choice; a
    // genuine replace (the image already had real `alt` text) keeps it.
    commit(isPlaceholder ? '' : parsed.alt, src);
  }

  function openFilePicker(): void {
    if (!parsed) return;
    requestImage({
      onChoose: (path) => commit(isPlaceholder ? '' : parsed.alt, path),
      onImportNew: () => fileInputRef.current?.click(),
    });
  }

  function commitOpacity(value: number): void {
    if (!slide || !block) return;
    const next = setOpacityAttr(slide.source, block, value);
    if (next !== slide.source) editSlide(index, next);
  }

  function commitFlip(nextX: boolean, nextY: boolean): void {
    if (!slide || !block) return;
    const value: FlipValue =
      nextX && nextY
        ? 'both'
        : nextX
          ? 'horizontal'
          : nextY
            ? 'vertical'
            : 'none';
    const next = setFlipAttr(slide.source, block, value);
    if (next !== slide.source) editSlide(index, next);
  }

  return (
    <>
      <OverflowBar
        role="toolbar"
        aria-label="Image formatting"
        data-anchor={anchor}
        moreLabel="More image formatting"
        rows={BAR_ROWS}
      >
        <button type="button" disabled={!parsed} onClick={openFilePicker}>
          {isPlaceholder ? 'Add image' : 'Replace image'}
        </button>
        <label
          style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}
        >
          Alt text
          <input
            key={anchor}
            ref={altInputRef}
            type="text"
            aria-label="Alt text"
            disabled={!parsed || isPlaceholder}
            defaultValue={parsed?.alt ?? ''}
            onBlur={(e) => {
              if (!parsed) return;
              commit(e.target.value, parsed.src);
            }}
          />
        </label>
        <label
          style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}
        >
          Opacity
          <input
            key={anchor}
            type="range"
            aria-label="Opacity"
            min={0}
            max={1}
            step={0.05}
            disabled={!parsed || isPlaceholder}
            defaultValue={opacity}
            onChange={(e) => commitOpacity(Number(e.target.value))}
          />
        </label>
        <button
          type="button"
          aria-pressed={flippedX}
          disabled={!parsed || isPlaceholder}
          onClick={() => commitFlip(!flippedX, flippedY)}
        >
          Flip horizontal
        </button>
        <button
          type="button"
          aria-pressed={flippedY}
          disabled={!parsed || isPlaceholder}
          onClick={() => commitFlip(flippedX, !flippedY)}
        >
          Flip vertical
        </button>
        <button
          type="button"
          aria-pressed={cropping}
          disabled={!parsed || isPlaceholder}
          onClick={() => onCroppingChange(!cropping)}
        >
          Crop
        </button>
      </OverflowBar>
      {/* Not controls: the picker's hidden input and its dialog stay out of the overflowing row. */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void replaceImage(file);
        }}
      />
      {imageLibraryDialog}
    </>
  );
}
