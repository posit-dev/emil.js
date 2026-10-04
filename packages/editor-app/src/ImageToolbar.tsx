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
 * The button opens `ImagePicker.tsx`'s shared library-or-import flow (issue
 * #162) rather than always going straight to the native file dialog: an
 * existing deck-folder asset can be reused here too.
 */
import { useRef } from 'react';
import { useEmilDeck } from '@emiljs/react';
import {
  readAsDataUrl,
  readImageBlock,
  writeImageBlock,
} from './imageBlock.js';
import { useImagePicker } from './ImagePicker.js';
import type { StorageAdapter } from './storage/adapter.js';
import { importImageFile } from './storage/tauriAdapter.js';

export function ImageToolbar({
  anchor,
  adapter,
}: {
  anchor: string;
  /** The open deck folder's storage adapter, if any -- somewhere to copy a replacement image file into (mirrors `EditorCanvas`'s drop/paste import; falls back to a `data:` URL without one). */
  adapter?: StorageAdapter | null;
}): React.JSX.Element {
  const { deck, index, editSlide } = useEmilDeck();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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

  function commit(alt: string, src: string): void {
    if (!slide || !block) return;
    const next = writeImageBlock(slide.source, block, wrapped, alt, src);
    if (next !== slide.source) editSlide(index, next);
  }

  function editAltText(): void {
    if (!parsed) return;
    const next = window.prompt('Alt text', parsed.alt);
    if (next == null) return;
    commit(next, parsed.src);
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

  return (
    <div
      role="toolbar"
      aria-label="Image formatting"
      data-anchor={anchor}
      style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}
    >
      <button type="button" disabled={!parsed} onClick={openFilePicker}>
        {isPlaceholder ? 'Add image' : 'Replace image'}
      </button>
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
      <button
        type="button"
        disabled={!parsed || isPlaceholder}
        onClick={editAltText}
      >
        Edit alt text
      </button>
      {imageLibraryDialog}
    </div>
  );
}
