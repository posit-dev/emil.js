/**
 * Dev-mode introspection (issue #253): lets an AI agent driving
 * `pnpm --filter @emiljs/editor-app tauri dev` query the running app's
 * navigation/document state and grab screenshots over plain HTTP, instead of
 * the human relaying "what slide are you on" by hand. The actual HTTP server
 * lives in Rust (`src-tauri/src/introspection.rs`, dev-build-only and
 * opt-in via `EMILJS_EDITOR_INTROSPECT`); this is the frontend half of the
 * round trip: push a copy of state into it whenever it changes, and answer
 * its slide-screenshot requests by capturing the active slide's own DOM node
 * (cheaper and more useful than a full-window capture, which the Rust side
 * does natively via `xcap` with no frontend involvement).
 *
 * Both Tauri commands this calls (`report_state`, `submit_slide_screenshot`)
 * only exist in a debug build of the Tauri shell, so every `invoke` here is
 * fired-and-forgotten (`.catch(() => {})`): in a production build, or a plain
 * browser tab that isn't Tauri at all, the command doesn't exist and the
 * rejection is simply swallowed rather than surfaced as app-breaking noise.
 *
 * `POST /slide` (a co-writing agent's edit path) is the same round trip in
 * reverse: the Rust HTTP handler emits `introspect:write-slide` with the
 * target slide index and new Markdown, this module hands it to the
 * `onWriteSlide` callback `App.tsx` supplies (which splices it into
 * `sourceMarkdown` and calls the same `setDeck` a manual canvas edit would),
 * and reports the result back via `submit_slide_write` so the blocked HTTP
 * request can resolve.
 */
import { useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { toPng } from 'html-to-image';
import { isTauriRuntime } from './storage/tauriAdapter.js';

export interface IntrospectionState {
  currentIndex: number;
  slideCount: number;
  presentMode: boolean;
  currentFile: string;
  sourceMarkdown: string;
  /**
   * Just the current slide's own Markdown (computed via `@emiljs/core`'s
   * `getSlideSourceOffsets`, the same mechanism `App.tsx`'s "View source"
   * modal uses to highlight the current slide) -- exposed separately from
   * `sourceMarkdown` so a consumer never has to re-derive "which slide am I
   * on" by splitting the full deck source on `***` itself, a fragile,
   * easy-to-miscount operation (that string can also appear inside a
   * slide's own content, e.g. a code block, with no special meaning there).
   */
  currentSlideMarkdown: string;
}

/**
 * The selector for the one slide the real editing canvas currently shows.
 * Must be scoped to `[data-mode="deck"]` (the main `<Deck mode="deck">` in
 * `App.tsx`), not just `.emiljs .slide[data-emiljs-current]`: `FilmStrip.tsx`
 * renders every slide as its own mini preview, each wrapped in its own
 * `.emiljs[data-mode="scroll"]`, and slide 0's thumbnail always carries a
 * static `data-emiljs-current` (`Slide.tsx`'s `isDefaultCurrentSlide` is
 * purely index-based, not live nav state) -- an unscoped `querySelector`
 * finds that one first, not the actual current slide being edited.
 */
const CURRENT_SLIDE_SELECTOR =
  '.emiljs[data-mode="deck"] .slide[data-emiljs-current]';

interface WriteSlideEvent {
  requestId: string;
  index: number;
  markdown: string;
}

/**
 * Applies an agent-submitted slide edit to the live document, the same way a
 * manual canvas edit would (i.e. by calling `setDeck`), and reports back
 * `null` on success or an error message (e.g. an out-of-range index, or
 * Markdown that fails to parse) otherwise. Synchronous: splicing Markdown and
 * re-parsing it is cheap, and keeping this synchronous means the caller
 * doesn't have to worry about two writes racing each other.
 */
export type WriteSlideHandler = (
  index: number,
  markdown: string,
) => string | null;

export function useDevIntrospection(
  state: IntrospectionState,
  onWriteSlide: WriteSlideHandler,
): void {
  const enabled = import.meta.env.DEV && isTauriRuntime();

  useEffect(() => {
    if (!enabled) return;
    void invoke('report_state', { state }).catch(() => {});
  }, [
    enabled,
    state.currentIndex,
    state.slideCount,
    state.presentMode,
    state.currentFile,
    state.sourceMarkdown,
    state.currentSlideMarkdown,
  ]);

  useEffect(() => {
    if (!enabled) return;
    const unlistenPromise = listen<string>(
      'introspect:capture-slide',
      (event) => void captureCurrentSlide(event.payload),
    );
    return () => {
      void unlistenPromise.then((unlisten) => unlisten());
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const unlistenPromise = listen<WriteSlideEvent>(
      'introspect:write-slide',
      (event) => void handleWriteSlide(event.payload, onWriteSlide),
    );
    return () => {
      void unlistenPromise.then((unlisten) => unlisten());
    };
  }, [enabled, onWriteSlide]);
}

/** Captures `.slide[data-emiljs-current]` as a PNG and hands it back to the Rust-side HTTP handler waiting on `requestId`; the handler times out on its own if this never arrives. */
async function captureCurrentSlide(requestId: string): Promise<void> {
  const slide = document.querySelector<HTMLElement>(CURRENT_SLIDE_SELECTOR);
  if (!slide) return;
  try {
    const pngDataUrl = await toPng(slide);
    const pngBase64 = pngDataUrl.slice(pngDataUrl.indexOf(',') + 1);
    await invoke('submit_slide_screenshot', { requestId, pngBase64 });
  } catch {
    // Best-effort capture; the HTTP request on the other end simply times out.
  }
}

/** Runs `onWriteSlide` and hands its result back to the Rust-side HTTP handler waiting on `requestId`; the handler times out on its own if this never arrives. */
async function handleWriteSlide(
  event: WriteSlideEvent,
  onWriteSlide: WriteSlideHandler,
): Promise<void> {
  let error: string | null;
  try {
    error = onWriteSlide(event.index, event.markdown);
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  await invoke('submit_slide_write', {
    requestId: event.requestId,
    error,
  }).catch(() => {});
}
