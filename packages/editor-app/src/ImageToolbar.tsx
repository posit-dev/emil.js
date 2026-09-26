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
 */
import { useRef } from 'react';
import {
  blockText,
  isFencedWrapper,
  replaceBlockText,
  wrapBlockText,
} from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';
import type { StorageAdapter } from './storage/adapter.js';
import { importImageFile } from './storage/tauriAdapter.js';

/** This project's own `![alt](src)` image markdown, including the `<...>`-wrapped destination form `EditorCanvas`'s own drop/paste insert uses for paths containing spaces. */
const IMAGE_MARKDOWN = /^!\[([^\]]*)\]\(<?([^)>]+)>?\)$/;

function parseImageMarkdown(text: string): { alt: string; src: string } | null {
  const match = text.trim().match(IMAGE_MARKDOWN);
  if (!match) return null;
  return { alt: match[1] ?? '', src: match[2] ?? '' };
}

function imageMarkdown(alt: string, src: string): string {
  const destination = /\s/.test(src) ? `<${src}>` : src;
  return `![${alt}](${destination})`;
}

/** A `data:` URL embedding of `file`'s bytes, for use when there's no deck folder to copy it into (mirrors `EditorCanvas`'s identical helper). */
function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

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

  const slide = deck.slides[index];
  const block = slide?.blocks.find((b) => b.anchor === anchor);
  const wrapped = !!slide && !!block && isFencedWrapper(slide.source, block);
  const innerText =
    slide && block
      ? wrapped
        ? blockText(slide.source, block).split('\n').slice(1).join('\n')
        : blockText(slide.source, block)
      : null;
  const parsed = innerText != null ? parseImageMarkdown(innerText) : null;

  function commit(alt: string, src: string): void {
    if (!slide || !block) return;
    const nextInner = imageMarkdown(alt, src);
    const nextBlockText = wrapped
      ? wrapBlockText(slide.source, block, nextInner)
      : nextInner;
    const next = replaceBlockText(slide.source, block, nextBlockText);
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
    commit(parsed.alt, src);
  }

  return (
    <div
      role="toolbar"
      aria-label="Image formatting"
      data-anchor={anchor}
      style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}
    >
      <button
        type="button"
        disabled={!parsed}
        onClick={() => fileInputRef.current?.click()}
      >
        Replace image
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
      <button type="button" disabled={!parsed} onClick={editAltText}>
        Edit alt text
      </button>
    </div>
  );
}
