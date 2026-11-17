/**
 * The canvas editor app (plan Phase 2/3): a live @emiljs/react deck with the
 * selection-driven canvas (EditorCanvas).
 *
 * Open folder/Save (Phase 3) only appear under the Tauri desktop shell
 * (`isTauriRuntime`): a plain browser tab has no folder-scoped storage
 * adapter yet (that's a later phase's File System Access API/OPFS work), so
 * the source stays the hardcoded starter deck there, same as before Phase 3.
 *
 * Under `tauri dev` specifically (`import.meta.env.DEV`), a one-time startup
 * effect below empties and re-seeds a fixed, repo-local scratch folder
 * (`__DEV_DECK_FOLDER__`, injected by vite.config.ts) and adopts it as the
 * storage adapter automatically -- so testing drop/paste image import
 * (issues #151/#163) doesn't require clicking "Open folder" every single
 * session, and copied-in files land somewhere inspectable in Finder rather
 * than an ephemeral OS temp dir. Emptied first so a previous run's files
 * never bleed into the next. Production builds never do this.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { mkdir, remove } from '@tauri-apps/plugin-fs';
import type { Deck as DeckModel } from '@emiljs/core';
import {
  DECK_FILENAME,
  getSlideSourceOffsets,
  insertSlideAfter as insertSlideAfterInDeck,
  localTemplateFileName,
  parse,
  serialize,
} from '@emiljs/core';
import {
  DocumentThemeEditor,
  SlidePropertyEditor,
  useLoadedVariants,
} from '@emiljs/editor';
import { Deck, useEmilDeck } from '@emiljs/react';
import './editor.css';
import './deck-embed.css';
import './sidebar-tabs.css';
import './notes-pane.css';
import './find-panel.css';
import './token-fields.css';
import { AddElementMenu } from './AddElementMenu.js';
import { CanvasViewport } from './CanvasViewport.js';
import { ContextualToolbar } from './ContextualToolbar.js';
import { useDeckExtensions } from './deckExtensions.js';
import { useDeckHighlighter } from './deckHighlight.js';
import { useDevIntrospection } from './devIntrospection.js';
import { EditorCanvas } from './EditorCanvas.js';
import { ElementList } from './ElementList.js';
import { FilmStrip } from './FilmStrip.js';
import { FindPanel, type FindRequest } from './FindPanel.js';
import { OverflowCheck } from './OverflowCheck.js';
import { useImagePicker } from './ImagePicker.js';
import { LayoutPicker } from './LayoutPicker.js';
import { MenuBar } from './MenuBar.js';
import { BarItem, BarTargetContext } from './overflow/bar.js';
import { SlideFieldItem } from './overflow/SlideFieldItem.js';
import { useChoiceMenu, useMenuEnabled, useMenuEvents } from './nativeMenu.js';
import { APPEARANCE_LABELS, APPEARANCES, useAppearance } from './appearance.js';
import { NotesPane } from './NotesPane.js';
import { useCommandHandlers } from './shortcuts/dispatcher.js';
import { Tooltip } from './shortcuts/Tooltip.js';
import { setAppFullscreen } from './presentMode.js';
import { applyDeckFonts } from './storage/deckFonts.js';
import type { AssetAudit } from './storage/deckFolder.js';
import {
  copyDeckAssets,
  copyProjectFiles,
  copyDeckFileName,
  deckExists,
  findAssetIssues,
  listDeckFiles,
  NEW_DECK_SOURCE,
  openDeckFolder,
  saveDeckFolder,
} from './storage/deckFolder.js';
import { layoutNames, uniqueLayoutName } from './layoutNames.js';
import {
  restoreTemplateFrontmatter,
  seedLocalTemplate,
  withDeckLook,
} from './templateDeck.js';
import { CreateTemplateDialog, SaveAsLayoutDialog } from './TemplateDialogs.js';
import { slideToSkeletonSource } from './slideToSkeleton.js';
import { folderLabel, normalizeSession, recentKey } from './storage/recents.js';
import type { RecentEntry } from './storage/recents.js';
import {
  adapterForPath,
  isTauriRuntime,
  pickBackgroundImage,
  pickFolder,
  pickNewFolder,
  pickPdfToSave,
  pickZipToImport,
  pickZipToSave,
  resolveOpenedPath,
  TauriStorageAdapter,
  writeBytesAt,
} from './storage/tauriAdapter.js';
import {
  exportProjectZip,
  importProjectZip,
  readProjectZip,
  ZipImportError,
} from './storage/zipProject.js';
import { UndoRedoControls } from './UndoRedoControls.js';
import { isCloseGuardEnabled, useCloseGuard } from './closeGuard.js';
import { DEFAULT_VIEWPORT, type Viewport } from './viewport.js';
import { useDiscardGuard } from './useDiscardGuard.js';
import type { DiscardContext } from './useDiscardGuard.js';
import { ConflictDialog } from './ConflictDialog.js';
import { getAppPrefs, usePref } from './appPrefs.js';
import { SidebarDock } from './SidebarDock.js';
import { PaneDock, SourceDock, SourcePane } from './SourcePane.js';
import { useT, type AppMessageKey } from './i18n.js';
import { ShortcutsDialog } from './ShortcutsDialog.js';
import { SlidePalette } from './SlidePalette.js';
import { LaunchScreen } from './LaunchScreen.js';
import { useRecents } from './useRecents.js';
import { useDocumentPersistence } from './useDocumentPersistence.js';
import type { SaveState } from './useDocumentPersistence.js';
import { formatWindowTitle, setWindowTitle } from './windowTitle.js';
// The canvas editor's default demo deck is the repo's canonical "show
// everything" showcase deck (issue #250), not a separate hardcoded string:
// importing its Markdown directly (Vite's `?raw` loader) keeps the two from
// drifting apart, the same way examples/reference-deck's decks stay in sync
// with their own e2e fixtures.
import INITIAL_SOURCE from '../../../examples/showcase-deck/deck.md?raw';

/** Soft dark-gray editing backdrop (issue #135), instead of the stark pure black letterbox. */
const EDITOR_BACKDROP = '#2b2b2f';

function noopViewportChange(): void {}

/**
 * Keeps "which slide the user is on" alive across a present-mode toggle, in
 * both directions. The toggle force-remounts `<Deck>` (see the big comment on
 * `deckSeed`/`enterPresentMode` in `App`), which always starts navigation
 * back at slide 0, so on mount this jumps straight to `initialIndex` instead.
 * `EditorCanvas` (unmounted in present mode, per its own `useEmilDeck`-backed
 * `onIndexChange`) is the only other thing that reports index changes
 * upward, so this also reports them continuously itself, covering the
 * present-mode gap (and harmlessly duplicating `EditorCanvas`'s own report
 * outside present mode). Renders nothing; it only exists to call
 * `useEmilDeck()` from inside `<Deck>`.
 */
function PresentNavSync({
  initialIndex,
  onIndexChange,
}: {
  initialIndex: number;
  onIndexChange: (index: number) => void;
}): null {
  const { index, go } = useEmilDeck();
  useEffect(() => {
    if (initialIndex > 0) go(initialIndex);
    // Intentionally once per mount only (a fresh `<Deck>` instance each
    // time, per its `key`): re-running on every `index`/`go` change would
    // fight the user's own in-present-mode navigation.
  }, []);
  useEffect(() => {
    onIndexChange(index);
  }, [index, onIndexChange]);
  return null;
}

/** The `tauri dev` scratch folder is re-seeded on every launch, so it is never worth remembering (recents, session restore). */
function isDevScratchFolder(root: string): boolean {
  return (
    typeof __DEV_DECK_FOLDER__ !== 'undefined' && root === __DEV_DECK_FOLDER__
  );
}

/** Message key of the menu-bar label for the save state: text plus a marker, never color alone. */
const SAVE_STATE_KEYS: Record<SaveState, AppMessageKey> = {
  clean: 'save.clean',
  dirty: 'save.dirty',
  saving: 'save.saving',
  error: 'save.error',
  conflict: 'save.conflict',
};

const SAVE_STATE_SEVERITY: SaveState[] = [
  'conflict',
  'error',
  'saving',
  'dirty',
  'clean',
];

/** The one save state to show for the deck and its template: the more pressing of the two. */
function combineSaveStates(a: SaveState, b: SaveState): SaveState {
  return SAVE_STATE_SEVERITY.find((s) => s === a || s === b) ?? 'clean';
}

export function App(): React.JSX.Element {
  const { t } = useT();
  const [deck, setDeck] = useState<DeckModel>(() => parse(INITIAL_SOURCE));
  const [adapter, setAdapter] = useState<TauriStorageAdapter | null>(null);
  const [currentFile, setCurrentFile] = useState<string>(DECK_FILENAME);
  // Template mode (issue #345): the deck's own `<deck>.template.md`, edited as
  // a deck of its own. `deck` below is always the main deck; `templateDeck` is
  // the template, `null` until the deck has one. `editTarget` is which of the
  // two the canvas, filmstrip and element list are showing.
  const [templateDeck, setTemplateDeck] = useState<DeckModel | null>(null);
  const [editTarget, setEditTarget] = useState<'slides' | 'template'>('slides');
  const inTemplate = editTarget === 'template' && templateDeck !== null;
  const [createTemplatePrompt, setCreateTemplatePrompt] = useState(false);
  // The slide to copy into the template as a layout, while its name is asked.
  const [saveAsLayoutFor, setSaveAsLayoutFor] = useState<number | null>(null);
  const [templateConflictPrompt, setTemplateConflictPrompt] = useState(false);
  // Each side's current slide, kept while the other is showing.
  const slidesIndexRef = useRef(0);
  const templateIndexRef = useRef(0);
  const [folderPicker, setFolderPicker] = useState<{
    adapter: TauriStorageAdapter;
    files: string[];
    /** Unsaved changes were already dealt with before the picker opened. */
    confirmed: boolean;
  } | null>(null);
  // Sibling decks in the open folder, for the deck switcher (issue #351).
  const [deckFiles, setDeckFiles] = useState<string[]>([]);
  // A save dialog is open (Save As, New deck): autosave must not write to the
  // old file while the user is deciding where the deck should live.
  const [choosingLocation, setChoosingLocation] = useState(false);
  // Launch screen (issue #167): shown instead of the demo deck in the desktop
  // app until a deck is opened. `pending` while the last session is being
  // reopened (issue #353). Never in `tauri dev`, which seeds its own scratch
  // folder, and never in a browser tab, which has no folders to open.
  const [launch, setLaunch] = useState<'pending' | 'shown' | 'hidden'>(() =>
    isTauriRuntime() && !import.meta.env.DEV ? 'pending' : 'hidden',
  );
  const recentDecks = useRecents();
  // `recentKey`s of recents found not to exist, checked in the background.
  const [missingRecents, setMissingRecents] = useState<ReadonlySet<string>>(
    new Set(),
  );
  // Bumped to remount `<Deck>` at `currentIndex` (session restore).
  const [deckEpoch, setDeckEpoch] = useState(0);
  const [assetAudit, setAssetAudit] = useState<AssetAudit | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  // The bar's rows: the left section's (styling controls; `EditorCanvas` still
  // calls it `navBarEl`), the middle section's (the contextual toolbar) and the
  // right section's (history, actions, view buttons, the add menus). Components
  // join a section's row with `BarItem`.
  const [navBarEl, setNavBarEl] = useState<HTMLDivElement | null>(null);
  const [contextEl, setContextEl] = useState<HTMLDivElement | null>(null);
  const [rightEl, setRightEl] = useState<HTMLDivElement | null>(null);
  const [notesEl, setNotesEl] = useState<HTMLDivElement | null>(null);
  const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
  // Issue #165: the source editor docked beside the canvas.
  const [showSidebar, setShowSidebar] = usePref('sidebar-open', true);
  const [showSource, setShowSource] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  // Issue #155: the Cmd/Ctrl+K go-to-slide palette.
  const [showPalette, setShowPalette] = useState(false);
  // File > Check Overflow...: a nonce, bumped per request; null while closed.
  const [overflowRequest, setOverflowRequest] = useState<number | null>(null);
  const [sourceEl, setSourceEl] = useState<HTMLDivElement | null>(null);
  const [overflowEl, setOverflowEl] = useState<HTMLDivElement | null>(null);
  // Issue #143: deck-wide find and replace. `null` is closed.
  const [findRequest, setFindRequest] = useState<FindRequest | null>(null);
  const openFind = useCallback((replace: boolean): void => {
    setFindRequest((prev) => ({ replace, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);
  const [presentMode, setPresentMode] = useState(false);
  // Issue #131: canvas zoom/pan, reset to 100% centered by the Reset view button.
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT);
  const [sidebarView, setSidebarView] = useState<'slides' | 'elements'>(
    'slides',
  );
  const [selected, setSelectedAnchor] = useState<string | null>(null);
  // Issue #248: index of the selected `.column`/`.row` child within the
  // selected `.columns`/`.rows` wrapper, if any. Always scoped to `selected`,
  // so changing the block selection (even to the same anchor) clears it.
  const [selectedChild, setSelectedChild] = useState<number | null>(null);
  const setSelected = useCallback((anchor: string | null) => {
    setSelectedAnchor(anchor);
    setSelectedChild(null);
  }, []);
  const [editing, setEditing] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [adjustingBackground, setAdjustingBackground] = useState(false);
  // The variants the loaded theme CSS styles (issue #552), for the Variant
  // dropdown: the bundled starter set plus whatever the page's CSS adds.
  const variants = useLoadedVariants();
  const [currentIndex, setCurrentIndex] = useState(0);
  const devDeckSetupRef = useRef(false);
  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The deck's `fonts:` (SPEC A31, issue #227) registered in the editor's own
  // document so declared families render in the canvas. Keyed on the
  // serialized declarations, not the array identity, which changes on every
  // reparse: re-applying per keystroke would churn the provider `<link>`s.
  const fontsKey = JSON.stringify(deck.frontmatter.fonts ?? []);
  const folderRoot = adapter?.root ?? null;
  useEffect(() => {
    void applyDeckFonts(deck.frontmatter.fonts, adapter);
    // `fontsKey` stands in for `deck.frontmatter.fonts` (see above).
  }, [fontsKey, adapter]);

  const imagePicker = useImagePicker(adapter);
  /**
   * The logo controls' image source (issue #324): offer the folder's existing
   * assets first (the shared library dialog, #162), falling back to the native
   * file dialog for a new one. Undefined without a folder, so the panels show
   * their plain path/URL field instead.
   */
  const pickLogo = useMemo(
    () =>
      adapter
        ? () =>
            new Promise<string | null>((resolve) => {
              imagePicker.request({
                onChoose: resolve,
                onImportNew: () => {
                  void pickBackgroundImage(adapter).then(resolve);
                },
                onCancel: () => resolve(null),
              });
            })
        : undefined,
    // `request` closes over the adapter already; its identity changes every
    // render, so key off the adapter alone.
    [adapter],
  );

  /** Show a transient toast notification; it auto-clears after `durationMs` (issue #225) instead of sticking around forever. */
  const showStatus = useCallback((message: string, durationMs = 4000): void => {
    if (statusTimeoutRef.current !== null) {
      clearTimeout(statusTimeoutRef.current);
    }
    setStatus(message);
    statusTimeoutRef.current = setTimeout(() => {
      statusTimeoutRef.current = null;
      setStatus(null);
    }, durationMs);
  }, []);

  const dismissStatus = useCallback((): void => {
    if (statusTimeoutRef.current !== null) {
      clearTimeout(statusTimeoutRef.current);
      statusTimeoutRef.current = null;
    }
    setStatus(null);
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimeoutRef.current !== null) {
        clearTimeout(statusTimeoutRef.current);
      }
    };
  }, []);

  /**
   * The `<Deck>` instance is force-remounted (via `key`, below) on every
   * present-mode toggle rather than updated in place: switching the fit
   * calculation between the embedded (shrunk, container-relative) and
   * present-mode (full, fixed-viewport-relative) scale -- whichever of
   * `.deck-embed`/`.present-mode` or now `--deck-fit-shrink` drives it --
   * reproducibly left some slides' text blocks laid out at their *previous*
   * mode's width instead of the current one (issue #294, confirmed via this
   * app's own dev introspection server: `getComputedStyle` reported the
   * surface's padding updated correctly, but a child `<p>`'s measured width
   * stayed stuck at the old value). That's a WebKit layout-invalidation bug
   * in this specific combination (container-query-driven custom property +
   * `transform: scale` + percentage padding), not something fixable by
   * forcing a reflow from here (tried: toggling `display` on the stale
   * element alone fixed it, but the same toggle one element further up, or
   * alongside a sibling's own toggle, did not -- not a dependable workaround).
   * A full remount sidesteps it unconditionally: fresh DOM, fresh layout, no
   * stale box to inherit. `deckSeed` snapshots the live-edited `deck` right
   * before the toggle so the new instance starts from the latest edits (it's
   * also `<Deck>`'s `source` prop the rest of the time, e.g. on opening a
   * folder, same as a plain `source` state would be), and `RestoreIndex`
   * (below) jumps the fresh instance back to the slide the user was on. The
   * one accepted
   * regression: `<Deck>`'s own undo/redo history resets on toggle, since
   * that stack lives inside the remounted instance -- presenting isn't an
   * editing action, so losing "undo into before I presented" is a reasonable
   * trade for correct layout.
   */
  const [deckSeed, setDeckSeed] = useState<DeckModel>(deck);
  /** What the canvas starts from right now: the deck, or in template mode the template under the deck's look. */
  const currentSeed = (): DeckModel =>
    inTemplate && templateDeck ? withDeckLook(templateDeck, deck) : deck;

  // Highlighting, on by default (issues #407, #418): the highlight hook is global and the slides are
  // memoized, so when the registration changes the `<Deck>` is remounted from
  // the live deck (like the present-mode toggle above) to re-render them.
  const hasCode = useMemo(
    () =>
      deck.slides.some((slide) => /^[ \t]*(?:`{3,}|~{3,})/m.test(slide.source)),
    [deck],
  );
  const highlightEpoch = useDeckHighlighter(
    deck.frontmatter,
    showStatus,
    hasCode,
  );
  useEffect(() => {
    if (highlightEpoch === 0) return;
    setDeckSeed(currentSeed());
    setDeckEpoch((epoch) => epoch + 1);
    // Only a change of the registration remounts; `deck` is read as it is then.
  }, [highlightEpoch]);

  // The deck's extensions (first-party `graphviz`, and local ones from the deck's folder); the slides
  // are memoized, so a change of the registry remounts `<Deck>` the same way.
  const { registry: extensionRegistry, epoch: extensionEpoch } =
    useDeckExtensions(deck.frontmatter, showStatus, adapter ?? undefined);
  useEffect(() => {
    if (extensionEpoch === 0) return;
    setDeckSeed(currentSeed());
    setDeckEpoch((epoch) => epoch + 1);
  }, [extensionEpoch]);

  /** Enter present mode (issue #134): hides the editing chrome and asks the OS/browser for real fullscreen, best-effort. */
  const enterPresentMode = useCallback((): void => {
    // The template is layouts, not something to present (issue #345).
    if (inTemplate) return;
    setDeckSeed(deck);
    setPresentMode(true);
    void setAppFullscreen(true);
  }, [deck, inTemplate]);

  /** Exit present mode back to the editing canvas, restoring the previous (non-fullscreen) window/viewport state. */
  const exitPresentMode = useCallback((): void => {
    setDeckSeed(deck);
    setPresentMode(false);
    void setAppFullscreen(false);
  }, [deck]);

  // Cmd/Ctrl+F in a plain browser tab, which has no native menu to carry the
  // accelerator (in the Tauri app the Edit menu item delivers it instead), and
  // `?` for the keyboard shortcuts cheat sheet (issue #144). The dispatcher
  // (`shortcuts/dispatcher.ts`) already skips the Tauri case.
  useCommandHandlers({
    find: () => {
      if (presentMode) return false;
      openFind(false);
    },
    findReplace: () => {
      if (presentMode) return false;
      openFind(true);
    },
    shortcuts: () => {
      if (presentMode) return false;
      setShowShortcuts(true);
    },
    goToSlide: () => {
      if (presentMode) return false;
      setShowPalette(true);
    },
  });

  // Escape is the only way out once the menu bar is hidden (issue #134's exit
  // affordance requirement) -- no separate visible exit button, same as any
  // other presenter tool (Keynote, Google Slides, browser fullscreen itself).
  useEffect(() => {
    if (!presentMode) return;
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') exitPresentMode();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presentMode, exitPresentMode]);

  const sourceMarkdown = useMemo(() => serialize(deck), [deck]);
  // Autosave (issue #145) is on by default and remembered across launches. It
  // waits for the stored choice to load so a user who turned it off is never
  // autosaved in the meantime, and holds off in present mode (the deck is
  // remounted) and while the folder chooser is mid-decision.
  const [autosaveChoice, setAutosaveChoice, autosaveLoaded] = usePref(
    'autosave',
    true,
  );
  const autosaveOn = autosaveChoice && autosaveLoaded;
  // View > Appearance (issue #168): the chrome's light/dark look.
  const [appearance, setAppearance] = useAppearance();
  const [conflictPrompt, setConflictPrompt] = useState(false);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const persistence = useDocumentPersistence({
    deck,
    source: sourceMarkdown,
    adapter,
    fileName: currentFile,
    autosave: autosaveOn,
    autosavePaused: presentMode || folderPicker !== null || choosingLocation,
    onConflict: () => setConflictPrompt(true),
    onAutosaveError: (message) =>
      showStatus(`Autosave failed: ${message}`, 10_000),
  });
  const { markSaved } = persistence;

  // The template file saves like the deck: its own dirty/conflict state,
  // autosave and on-disk check (issue #345). With no template there is no
  // adapter to write to, so it stays clean.
  const templateFile = localTemplateFileName(currentFile);
  const templateSource = useMemo(
    () => (templateDeck ? serialize(templateDeck) : ''),
    [templateDeck],
  );
  const [resolvingTemplateConflict, setResolvingTemplateConflict] =
    useState(false);
  const templatePersistence = useDocumentPersistence({
    deck: templateDeck ?? deck,
    source: templateSource,
    adapter: templateDeck ? adapter : null,
    fileName: templateFile,
    autosave: autosaveOn,
    autosavePaused: presentMode || folderPicker !== null || choosingLocation,
    onConflict: () => setTemplateConflictPrompt(true),
    onAutosaveError: (message) =>
      showStatus(`Autosave failed: ${message}`, 10_000),
  });
  const { markSaved: markTemplateSaved } = templatePersistence;
  const anyDirty = persistence.isDirty || templatePersistence.isDirty;
  const combinedSaveState = combineSaveStates(
    persistence.saveState,
    templatePersistence.saveState,
  );

  // Set when the author creates a template, so a read of the template file
  // that was started earlier and finishes later ("no such file") cannot wipe it.
  const templateCreatedRef = useRef(false);

  // Read the open deck's template when a deck is opened (or none, in which
  // case the bundled layouts stand).
  useEffect(() => {
    templateCreatedRef.current = false;
    if (!adapter) {
      setTemplateDeck(null);
      markTemplateSaved('');
      return;
    }
    let cancelled = false;
    void openDeckFolder(adapter, templateFile).then((loaded) => {
      if (cancelled || templateCreatedRef.current) return;
      if (loaded) {
        setTemplateDeck(loaded.deck);
        markTemplateSaved(serialize(loaded.deck), loaded.text);
      } else {
        setTemplateDeck(null);
        markTemplateSaved('');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [adapter, templateFile, markTemplateSaved]);

  /**
   * Show the deck's slides or its template (issue #345). `<Deck>` is
   * remounted on the switch (like the present-mode toggle) so each side has
   * its own undo history and starts from its own latest content; the slide
   * the user was on is remembered per side.
   */
  function switchTo(
    target: 'slides' | 'template',
    template: DeckModel | null = templateDeck,
  ): void {
    if (target === editTarget) return;
    if (target === 'template') {
      if (!template) return;
      slidesIndexRef.current = currentIndex;
      setDeckSeed(withDeckLook(template, deck));
      setCurrentIndex(
        Math.min(templateIndexRef.current, template.slides.length - 1),
      );
    } else {
      templateIndexRef.current = currentIndex;
      setDeckSeed(deck);
      setCurrentIndex(Math.min(slidesIndexRef.current, deck.slides.length - 1));
    }
    setSelected(null);
    setEditing(false);
    setCropping(false);
    setAdjustingBackground(false);
    setEditTarget(target);
    setDeckEpoch((epoch) => epoch + 1);
  }

  /** The toggle: the first edit of the built-in layouts asks before creating the template file. */
  function handleEditTarget(target: 'slides' | 'template'): void {
    if (target === 'slides') {
      switchTo('slides');
    } else if (!adapter) {
      showStatus(t('template.needFolder'));
    } else if (templateDeck) {
      switchTo('template');
    } else {
      setCreateTemplatePrompt(true);
    }
  }

  function handleCreateTemplate(): void {
    const seeded = seedLocalTemplate(extensionRegistry);
    // The file does not exist yet, so it counts as unsaved until it is written.
    templateCreatedRef.current = true;
    markTemplateSaved(null);
    setTemplateDeck(seeded);
    setCreateTemplatePrompt(false);
    switchTo('template', seeded);
  }

  // The names "Save as layout" must not reuse: the template's, or the bundled
  // layouts' when the template is about to be created from them.
  const saveAsTakenNames = useMemo(
    () =>
      saveAsLayoutFor === null
        ? []
        : layoutNames(
            (templateDeck ?? seedLocalTemplate(extensionRegistry)).slides,
          ),
    [saveAsLayoutFor, templateDeck, extensionRegistry],
  );

  /** "Save as layout": copy a slide into the template under the name just chosen. */
  function handleSaveAsLayout(name: string): void {
    const slide =
      saveAsLayoutFor === null ? undefined : deck.slides[saveAsLayoutFor];
    setSaveAsLayoutFor(null);
    if (!slide) return;
    const base = templateDeck ?? seedLocalTemplate(extensionRegistry);
    // A layout is a skeleton: the slide's own lock and hidden flags do not carry over.
    const frontmatter = Object.fromEntries(
      Object.entries(slide.frontmatter ?? {}).filter(
        ([key]) => key !== 'locked' && key !== 'hidden',
      ),
    );
    const draft = insertSlideAfterInDeck(
      base,
      base.slides.length - 1,
      { ...frontmatter, 'layout-name': name },
      slideToSkeletonSource(slide.source),
    );
    if (!templateDeck) {
      templateCreatedRef.current = true;
      markTemplateSaved(null);
    }
    setTemplateDeck(parse(serialize(draft), extensionRegistry));
    showStatus(t('template.saved', { name, file: templateFile }));
  }

  useEffect(() => {
    void setWindowTitle(
      formatWindowTitle({
        fileName: currentFile,
        folderRoot,
        dirty: anyDirty,
      }),
    );
  }, [currentFile, folderRoot, anyDirty]);

  const currentSlideMarkdown = useMemo(() => {
    const offsets = getSlideSourceOffsets(deck);
    const start = offsets[currentIndex] ?? 0;
    const end = offsets[currentIndex + 1] ?? sourceMarkdown.length;
    // Ends at the next slide's own offset, so (short of the last slide) this
    // still carries the `\n\n***\n\n` separator serialize() joins slides
    // with (serialize.ts): strip it back off rather than hardcode its exact
    // length here, which would couple this to that internal literal.
    return sourceMarkdown
      .slice(start, end)
      .replace(/\n*\*\*\*\s*$/, '')
      .trim();
  }, [sourceMarkdown, deck, currentIndex]);

  useDevIntrospection({
    currentIndex,
    slideCount: deck.slides.length,
    presentMode,
    currentFile,
    sourceMarkdown,
    currentSlideMarkdown,
    dirty: anyDirty,
    saveState: combinedSaveState,
  });

  // Escape closes the source pane (issue #474). Capture phase and
  // `stopPropagation` so the canvas's own window-level Escape handler
  // (EditorCanvas.tsx) doesn't also deselect the block the user had selected.
  // Focus is never moved into the dialog, so closing leaves it where it was.
  useEffect(() => {
    if (!showSource) return;
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setShowSource(false);
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [showSource]);

  // Dev-only (see module doc comment): empty and re-seed the scratch deck
  // folder, then adopt it, exactly once. No dependency array (this effect
  // runs every render like several in EditorCanvas.tsx) -- `devDeckSetupRef`
  // is what actually makes it one-time; StrictMode's double-invoke in dev
  // would otherwise race two `remove`+`mkdir` calls against each other.
  useEffect(() => {
    if (devDeckSetupRef.current || !import.meta.env.DEV || !isTauriRuntime()) {
      return;
    }
    devDeckSetupRef.current = true;
    void (async () => {
      try {
        await remove(__DEV_DECK_FOLDER__, { recursive: true }).catch(() => {});
        await mkdir(__DEV_DECK_FOLDER__, { recursive: true });
        const devAdapter = new TauriStorageAdapter(__DEV_DECK_FOLDER__);
        await saveDeckFolder(devAdapter, deck);
        // The scratch folder starts out holding exactly this deck.
        markSaved(serialize(deck));
        // The showcase deck's assets (examples/showcase-deck/assets/*) live
        // outside the scratch folder `saveDeckFolder` just wrote `deck.md`
        // into, so copy them in too -- otherwise the deck's `<img>`/background
        // references resolve against a folder that never had them (#255).
        await copyDeckAssets(
          new TauriStorageAdapter(__SHOWCASE_DECK_FOLDER__),
          devAdapter,
          deck,
        );
        setAdapter(devAdapter);
        // Silent on success (this runs on every `tauri dev` launch, so a
        // status message here would just be permanent menu-bar noise); the
        // folder being adopted is already implied by drop/paste working.
      } catch (err) {
        // Surfaced rather than left as a silent unhandled rejection: this
        // whole path only runs under `tauri dev`, so a failure here (e.g. a
        // missing fs permission) should be visible immediately, not
        // discovered indirectly via drop/paste falling back to base64.
        setStatus(
          `Dev scratch folder setup failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    })();
  });

  /** Load `filename` out of `picked` and adopt both as the current folder/deck (issue #226: a folder may hold several sibling decks). */
  async function openFolderFile(
    picked: TauriStorageAdapter,
    filename: string,
    alreadyConfirmed: boolean,
  ): Promise<DeckModel | null> {
    const loaded = await openDeckFolder(picked, filename);
    // Loading a deck replaces the open one, so unsaved edits need a chance to
    // be saved first. `handleOpenFolder` already asked before the picker when
    // a folder was open; this covers the one case it can't, an unsaved deck
    // with no folder yet (picking a folder is how it gets a home), where
    // there is only something to lose if the folder has a deck to load. A
    // folder with no such file keeps the current deck, so there is no prompt.
    if (loaded && !alreadyConfirmed && !(await confirmLeave('open'))) {
      return null;
    }
    // Back to the slides before the deck is replaced (issue #345).
    switchTo('slides');
    setAdapter(picked);
    setCurrentFile(filename);
    if (loaded) {
      setDeckSeed(loaded.deck);
      setDeck(loaded.deck);
      markSaved(serialize(loaded.deck), loaded.text);
      recordRecent(picked.root, filename);
      showStatus(`Opened ${filename} in ${picked.label}`);
    } else {
      // No such file in the picked folder yet: keep whatever deck is already
      // open (e.g. the demo deck) and just adopt the folder as somewhere to
      // save it / copy dropped-in assets into. The file doesn't exist, so
      // the deck counts as unsaved and Save can create it.
      markSaved(null);
      showStatus(
        `${picked.label} has no ${filename} yet -- using the current deck`,
      );
    }
    return loaded?.deck ?? null;
  }

  /** Remember a deck for the recents list; the dev scratch folder never is. */
  function recordRecent(root: string, file: string): void {
    if (!isDevScratchFolder(root)) recentDecks.record(root, file);
  }

  async function handleOpenFolder(): Promise<void> {
    // Ask before the picker opens, not after, so the answer comes before
    // choosing a folder. With no folder open there is nowhere to save to, and
    // opening one is how an unsaved deck gets saved, so that case is asked
    // after picking instead (see `openFolderFile`).
    let confirmed = false;
    if (adapter) {
      if (!(await confirmLeave('open'))) return;
      confirmed = true;
    }
    const picked = await pickFolder();
    if (!picked) return;
    await openPickedFolder(picked, confirmed);
  }

  /** Open a chosen folder: its only deck directly, or the chooser when it holds several. */
  async function openPickedFolder(
    picked: TauriStorageAdapter,
    confirmed: boolean,
  ): Promise<void> {
    const files = await listDeckFiles(picked);
    if (files.length > 1) {
      setFolderPicker({ adapter: picked, files, confirmed });
      return;
    }
    await openFolderFile(picked, files[0] ?? DECK_FILENAME, confirmed);
  }

  /** Issue #354: open a file or folder the OS handed to the app, through the same guard and flow as Open folder. */
  async function handleOpenPath(path: string): Promise<void> {
    const target = await resolveOpenedPath(path);
    if (!target) {
      showStatus(
        `Cannot open ${path}: only deck (.md) files and folders can be opened`,
        8000,
      );
      return;
    }
    if (!(await confirmLeave('open'))) return;
    if (target.file) {
      await openFolderFile(target.adapter, target.file, true);
    } else {
      await openPickedFolder(target.adapter, true);
    }
  }

  async function handlePickDeckFile(filename: string): Promise<void> {
    if (!folderPicker) return;
    const { adapter: picked, confirmed } = folderPicker;
    setFolderPicker(null);
    await openFolderFile(picked, filename, confirmed);
  }

  /** Issue #167: reopen a recent deck, unless its folder or file has gone away. */
  async function handleOpenRecent(entry: RecentEntry): Promise<void> {
    if (!(await confirmLeave('open'))) return;
    const target = adapterForPath(entry.path);
    if (!(await deckExists(target, entry.file))) {
      setMissingRecents((prev) => new Set(prev).add(recentKey(entry)));
      showStatus(
        `${entry.file} was not found in ${entry.path}; remove it from recents if it is gone`,
        8000,
      );
      return;
    }
    await openFolderFile(target, entry.file, true);
  }

  // The launch screen opens a deck by one of the paths above; once one is
  // adopted the screen has done its job.
  // (While `pending`, the restore effect below settles the state itself.)
  useEffect(() => {
    if (adapter && launch === 'shown') setLaunch('hidden');
  }, [adapter, launch]);

  // Issue #354: a path the OS asked the app to open before the window was
  // ready (double-clicked deck, Open With) is waiting in the shell. Asking for
  // it also tells the shell to emit later ones as `editor-open-path` events.
  // Must run before the restore effect below, which prefers it to the last session.
  const pendingOpen = useRef<Promise<string | null> | null>(null);
  // Read when the promise below settles, after later renders, not the first one's closure.
  const openPathRef = useRef(handleOpenPath);
  useEffect(() => {
    openPathRef.current = handleOpenPath;
  });
  useEffect(() => {
    if (!isTauriRuntime()) return;
    pendingOpen.current ??= invoke<string | null>('take_pending_open')
      .then((path) => path ?? null)
      .catch(() => null);
    // While `pending`, the restore effect below takes it instead.
    if (launch === 'pending') return;
    void pendingOpen.current.then((path) => {
      if (path) void openPathRef.current(path);
    });
  }, []);

  // Issue #353: on launch, reopen the last session's deck and slide. A folder
  // or file that has gone away falls back to the launch screen, not an error.
  useEffect(() => {
    if (launch !== 'pending') return;
    let cancelled = false;
    void (async () => {
      let restored = false;
      try {
        const requested = await pendingOpen.current;
        if (requested) {
          await handleOpenPath(requested);
          return;
        }
        const session = normalizeSession(await getAppPrefs().get('session'));
        if (!session || isDevScratchFolder(session.path)) return;
        const target = adapterForPath(session.path);
        if (!(await deckExists(target, session.file))) return;
        const opened = await openFolderFile(target, session.file, true);
        if (!opened || cancelled) return;
        restored = true;
        setCurrentIndex(Math.min(session.index, opened.slides.length - 1));
        setSidebarView(session.sidebar);
        setDeckEpoch((epoch) => epoch + 1);
      } catch {
        // Fall through to the launch screen.
      } finally {
        if (!cancelled) setLaunch(restored ? 'hidden' : 'shown');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [launch]);

  // Remember where the user is, for the next launch (debounced: the slide
  // index changes on every navigation).
  useEffect(() => {
    if (!adapter || isDevScratchFolder(adapter.root)) return;
    const root = adapter.root;
    const timer = setTimeout(() => {
      void getAppPrefs()
        .set('session', {
          path: root,
          file: currentFile,
          index: currentIndex,
          sidebar: sidebarView,
        })
        .catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [adapter, currentFile, currentIndex, sidebarView]);

  // Check, off the startup path, which recents no longer exist, so the launch
  // screen can mark them instead of failing on click.
  const recentList = recentDecks.recents;
  useEffect(() => {
    if (launch !== 'shown') return;
    let cancelled = false;
    void Promise.all(
      recentList.map(async (entry) =>
        (await deckExists(adapterForPath(entry.path), entry.file))
          ? null
          : recentKey(entry),
      ),
    ).then((keys) => {
      if (!cancelled) {
        setMissingRecents(new Set(keys.filter((key) => key !== null)));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [launch, recentList]);

  // Keep the deck switcher's list current: after opening a folder, switching,
  // and once a save has created or renamed a file.
  const isClean = persistence.saveState === 'clean';
  useEffect(() => {
    if (!adapter) {
      setDeckFiles([]);
      return;
    }
    let cancelled = false;
    void listDeckFiles(adapter)
      .then((files) => {
        if (!cancelled) setDeckFiles(files);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [adapter, currentFile, isClean]);

  /** Issue #351: switch to another deck in the open folder, saving or discarding unsaved edits first. */
  async function handleSwitchDeck(filename: string): Promise<void> {
    if (!adapter || filename === currentFile) return;
    if (!(await confirmLeave('switch'))) return;
    await openFolderFile(adapter, filename, true);
  }

  /**
   * Ask for a new project folder (native save dialog; the name is a folder).
   * Null when cancelled, or when the folder already has content, which is
   * refused with a toast rather than merged into.
   */
  async function chooseNewFolder(
    defaultName: string,
  ): Promise<TauriStorageAdapter | null> {
    const root = adapter?.root.replace(/[\\/]+$/, '');
    const parent = root?.replace(/[\\/][^\\/]*$/, '');
    setChoosingLocation(true);
    let target: TauriStorageAdapter | null;
    try {
      target = await pickNewFolder(defaultName, parent);
    } finally {
      setChoosingLocation(false);
    }
    if (!target) return null;
    // A folder that does not exist yet cannot be listed: that is the good case.
    const existing = await target.listTopLevelFiles().catch(() => []);
    if (existing.length > 0) {
      showStatus(
        `${target.label} already has files in it; choose a new folder name`,
        8000,
      );
      return null;
    }
    return target;
  }

  /** Issue #351: copy the open project (deck, assets, style sheets) into a new folder and carry on editing there. */
  async function handleSaveAs(): Promise<void> {
    const name =
      (adapter?.root.split(/[\\/]/).filter(Boolean).pop() ?? 'deck') + '-copy';
    const target = await chooseNewFolder(name);
    if (!target) return;
    switchTo('slides');
    try {
      if (adapter) await copyProjectFiles(adapter, target);
      await saveDeckFolder(target, deck, currentFile);
      // The deck's template goes with it (`copyProjectFiles` leaves out `.md`).
      if (templateDeck)
        await saveDeckFolder(target, templateDeck, templateFile);
    } catch (err) {
      showStatus(
        `Save failed: ${err instanceof Error ? err.message : String(err)}`,
        10_000,
      );
      return;
    }
    setAdapter(target);
    markSaved(serialize(deck));
    if (templateDeck) markTemplateSaved(serialize(templateDeck));
    setConflictPrompt(false);
    setTemplateConflictPrompt(false);
    recordRecent(target.root, currentFile);
    showStatus(`Saved ${currentFile} to a new folder, ${target.label}`);
  }

  /** Issue #351: start a blank deck in a new project folder. */
  async function handleNewDeck(): Promise<void> {
    if (!(await confirmLeave('new'))) return;
    const target = await chooseNewFolder('untitled-deck');
    if (!target) return;
    const blank = parse(NEW_DECK_SOURCE);
    try {
      await saveDeckFolder(target, blank, DECK_FILENAME);
    } catch (err) {
      showStatus(
        `Could not create the deck: ${err instanceof Error ? err.message : String(err)}`,
        10_000,
      );
      return;
    }
    switchTo('slides');
    setAdapter(target);
    setCurrentFile(DECK_FILENAME);
    setDeckSeed(blank);
    setDeck(blank);
    setCurrentIndex(0);
    setSelected(null);
    markSaved(serialize(blank));
    setConflictPrompt(false);
    recordRecent(target.root, DECK_FILENAME);
    showStatus(`Created ${DECK_FILENAME} in ${target.label}`);
  }

  /** Issue #114: write the open project (decks, assets, style sheets, editor config) to a zip the user names. */
  async function handleExportZip(): Promise<void> {
    if (!adapter) return;
    // The zip is made from what is on disk, so unsaved edits go in first.
    if (anyDirty && !(await saveAndReport())) return;
    const name = folderLabel(adapter.root);
    const root = adapter.root.replace(/[\\/]+$/, '');
    const parent = root.replace(/[\\/][^\\/]*$/, '');
    setChoosingLocation(true);
    let dest: string | null;
    try {
      dest = await pickZipToSave(`${name}.zip`, parent);
    } finally {
      setChoosingLocation(false);
    }
    if (!dest) return;
    try {
      await writeBytesAt(dest, await exportProjectZip(adapter, name));
    } catch (err) {
      showStatus(
        `Export failed: ${err instanceof Error ? err.message : String(err)}`,
        10_000,
      );
      return;
    }
    showStatus(`Exported ${name} to ${dest}`, 8000);
  }

  /**
   * Issue #146: File > Export PDF. Asks where to save, then the shell renders
   * the saved deck through `@emiljs/cli`'s `exportDeck()` straight to that file.
   */
  async function handleExportPdf(): Promise<void> {
    if (!adapter) return;
    // The export reads the deck from disk, so unsaved edits go in first.
    if (anyDirty && !(await saveAndReport())) return;
    const root = adapter.root.replace(/[\\/]+$/, '');
    const sep = root.includes('\\') ? '\\' : '/';
    const name = currentFile.replace(/\.[^.]*$/, '');
    setChoosingLocation(true);
    let dest: string | null;
    try {
      dest = await pickPdfToSave(`${name}.pdf`, root);
    } finally {
      setChoosingLocation(false);
    }
    if (!dest) return;
    showStatus('Rendering PDF...', 60_000);
    try {
      await invoke('export_pdf', {
        deckPath: `${root}${sep}${currentFile}`,
        outPath: dest,
      });
    } catch (err) {
      showStatus(
        `PDF export failed: ${err instanceof Error ? err.message : String(err)}`,
        10_000,
      );
      return;
    }
    showStatus(`Exported ${name}.pdf to ${dest}`, 8000);
  }

  /** Issue #114: unpack a project zip into a new folder and open it. */
  async function handleImportZip(): Promise<void> {
    if (!(await confirmLeave('open'))) return;
    setChoosingLocation(true);
    let picked: Awaited<ReturnType<typeof pickZipToImport>>;
    try {
      picked = await pickZipToImport();
    } finally {
      setChoosingLocation(false);
    }
    if (!picked) return;
    // Check the archive before asking where to put it, so a bad zip fails early.
    try {
      readProjectZip(picked.bytes);
    } catch (err) {
      showStatus(
        err instanceof ZipImportError
          ? err.message
          : `Could not read the zip: ${err instanceof Error ? err.message : String(err)}`,
        10_000,
      );
      return;
    }
    const target = await chooseNewFolder(picked.name.replace(/\.zip$/i, ''));
    if (!target) return;
    try {
      await importProjectZip(picked.bytes, target);
    } catch (err) {
      showStatus(
        `Import failed: ${err instanceof Error ? err.message : String(err)}`,
        10_000,
      );
      return;
    }
    await openPickedFolder(target, true);
  }

  /**
   * Save the deck and, when it has one, its template (issue #345), and report
   * the outcome as a toast; true when it is safe to carry on as if saved
   * (written, or nothing to write).
   */
  async function saveAndReport(): Promise<boolean> {
    if (!adapter) return false;
    const result = await persistence.save();
    const templateResult = templateDeck
      ? await templatePersistence.save()
      : ({ status: 'unchanged' } as const);
    const written = [
      result.status === 'saved' ? currentFile : null,
      templateResult.status === 'saved' ? templateFile : null,
    ].filter((name) => name !== null);
    const failure = [result, templateResult].find((r) => r.status === 'error');
    if (failure && failure.status === 'error') {
      // Longer than the usual toast: the user needs time to read why it
      // failed. The menu bar's "Save failed" label stays until it's retried.
      showStatus(`Save failed: ${failure.message}`, 10_000);
    } else if (written.length > 0) {
      showStatus(`Saved to ${written.join(' and ')} in ${adapter.label}`);
    } else if (
      result.status === 'unchanged' &&
      templateResult.status === 'unchanged'
    ) {
      showStatus('No changes to save');
    }
    // A conflict is the dialog's to resolve (opened by the hook's `onConflict`).
    const settled = (r: { status: string }): boolean =>
      r.status === 'saved' || r.status === 'unchanged';
    return settled(result) && settled(templateResult);
  }

  async function handleSave(): Promise<void> {
    await saveAndReport();
  }

  /** Conflict dialog: replace the file on disk with the editor's version. */
  async function resolveOverwrite(): Promise<void> {
    if (!adapter) return;
    setResolvingConflict(true);
    const result = await persistence.save({ overwrite: true });
    setResolvingConflict(false);
    if (result.status === 'error') {
      showStatus(`Save failed: ${result.message}`, 10_000);
      return;
    }
    setConflictPrompt(false);
    showStatus(`Overwrote ${currentFile} in ${adapter.label}`);
  }

  /** Conflict dialog: drop the editor's unsaved changes and load what is on disk now. */
  async function resolveReload(): Promise<void> {
    if (!adapter) return;
    setResolvingConflict(true);
    const loaded = await openDeckFolder(adapter, currentFile);
    setResolvingConflict(false);
    if (!loaded) {
      showStatus(
        `Could not read ${currentFile} from disk (it may have been deleted); use Overwrite or Save as copy`,
        10_000,
      );
      return;
    }
    // In template mode the canvas is showing the template; the deck is picked
    // up from state when the author goes back to the slides.
    if (!inTemplate) setDeckSeed(loaded.deck);
    setDeck(loaded.deck);
    markSaved(serialize(loaded.deck), loaded.text);
    setConflictPrompt(false);
    showStatus(`Reloaded ${currentFile} from disk`);
  }

  /** Template conflict dialog: replace the file on disk with the editor's version. */
  async function resolveTemplateOverwrite(): Promise<void> {
    if (!adapter) return;
    setResolvingTemplateConflict(true);
    const result = await templatePersistence.save({ overwrite: true });
    setResolvingTemplateConflict(false);
    if (result.status === 'error') {
      showStatus(`Save failed: ${result.message}`, 10_000);
      return;
    }
    setTemplateConflictPrompt(false);
    showStatus(`Overwrote ${templateFile} in ${adapter.label}`);
  }

  /** Template conflict dialog: drop the editor's unsaved layout changes and load what is on disk now. */
  async function resolveTemplateReload(): Promise<void> {
    if (!adapter) return;
    setResolvingTemplateConflict(true);
    const loaded = await openDeckFolder(adapter, templateFile);
    setResolvingTemplateConflict(false);
    if (!loaded) {
      showStatus(
        `Could not read ${templateFile} from disk (it may have been deleted); use Overwrite or Save as copy`,
        10_000,
      );
      return;
    }
    setTemplateDeck(loaded.deck);
    markTemplateSaved(serialize(loaded.deck), loaded.text);
    if (inTemplate) {
      setDeckSeed(withDeckLook(loaded.deck, deck));
      setDeckEpoch((epoch) => epoch + 1);
    }
    setTemplateConflictPrompt(false);
    showStatus(`Reloaded ${templateFile} from disk`);
  }

  /** Template conflict dialog: keep both, writing the editor's layouts next to the file on disk. */
  async function resolveTemplateSaveCopy(): Promise<void> {
    if (!adapter || !templateDeck) return;
    setResolvingTemplateConflict(true);
    try {
      const deckCopy = copyDeckFileName(
        currentFile,
        await adapter.listTopLevelFiles(),
      );
      const name = localTemplateFileName(deckCopy);
      await saveDeckFolder(adapter, templateDeck, name);
      setTemplateConflictPrompt(false);
      showStatus(
        `Saved a copy as ${name}; ${templateFile} on disk is unchanged`,
        8000,
      );
    } catch (err) {
      showStatus(
        `Save failed: ${err instanceof Error ? err.message : String(err)}`,
        10_000,
      );
    } finally {
      setResolvingTemplateConflict(false);
    }
  }

  /** Conflict dialog: keep both, writing the editor's version next to the file on disk. */
  async function resolveSaveCopy(): Promise<void> {
    if (!adapter) return;
    setResolvingConflict(true);
    try {
      const name = copyDeckFileName(
        currentFile,
        await adapter.listTopLevelFiles(),
      );
      await saveDeckFolder(adapter, deck, name);
      setConflictPrompt(false);
      // The original is still changed on disk, so the deck stays unsaved and
      // autosave stays paused; a later Save raises the dialog again.
      showStatus(
        `Saved a copy as ${name}; ${currentFile} on disk is unchanged`,
        8000,
      );
    } catch (err) {
      showStatus(
        `Save failed: ${err instanceof Error ? err.message : String(err)}`,
        10_000,
      );
    } finally {
      setResolvingConflict(false);
    }
  }

  /**
   * Leaving the open deck (opening another folder, closing, quitting): with
   * autosave on, write the pending changes first and only ask when that did
   * not work (a conflict, a failed write), instead of prompting on every exit.
   */
  async function confirmLeave(context: DiscardContext): Promise<boolean> {
    if (autosaveOn && adapter && anyDirty) {
      const result = await persistence.save({ notifyConflict: false });
      const templateResult = templateDeck
        ? await templatePersistence.save({ notifyConflict: false })
        : ({ status: 'unchanged' } as const);
      const settled = (r: { status: string }): boolean =>
        r.status === 'saved' || r.status === 'unchanged';
      if (settled(result) && settled(templateResult)) return true;
    }
    return confirmDiscard(context);
  }

  // Issue #322: opening another folder, closing the window and quitting all
  // ask first when the deck has unsaved changes. The leave-the-app half is
  // off in dev builds (see `closeGuard.ts`); in-app navigation always asks.
  const { confirmDiscard, dialog: discardDialog } = useDiscardGuard({
    isDirty: anyDirty,
    canSave: adapter !== null,
    fileName: currentFile,
    save: saveAndReport,
  });
  useCloseGuard({
    enabled: isCloseGuardEnabled(import.meta.env),
    isDirty: anyDirty,
    confirmDiscard: confirmLeave,
  });

  // The native menus (`src-tauri/src/main.rs`) forward their clicks as app
  // events, same as Edit > Undo/Redo (`UndoRedoControls.tsx`); the toolbar
  // buttons for these actions only exist in the browser, which has no menu.
  useMenuEvents({
    'editor-open-folder': () => void handleOpenFolder(),
    'editor-save': () => void handleSave(),
    'editor-save-as': () => void handleSaveAs(),
    'editor-new-deck': () => void handleNewDeck(),
    'editor-open-recent': (index) => {
      const entry = recentDecks.recents[index as number];
      if (entry) void handleOpenRecent(entry);
    },
    'editor-open-path': (path) => void handleOpenPath(path as string),
    'editor-clear-recents': () => recentDecks.clear(),
    'editor-export-zip': () => void handleExportZip(),
    'editor-export-pdf': () => void handleExportPdf(),
    'editor-import-zip': () => void handleImportZip(),
    'editor-check-assets': () => void handleCheckAssets(),
    'editor-check-overflow': () => {
      if (!presentMode) setOverflowRequest((n) => (n ?? 0) + 1);
    },
    'editor-switch-deck': (index) => {
      const file = deckFiles[index as number];
      if (file) void handleSwitchDeck(file);
    },
    'editor-autosave': () => setAutosaveChoice(!autosaveChoice),
    'editor-appearance': (index) => {
      const next = APPEARANCES[index as number];
      if (next) setAppearance(next);
    },
    'editor-view-source': () => setShowSource((open) => !open),
    'editor-shortcuts': () => {
      if (!presentMode) setShowShortcuts((open) => !open);
    },
    'editor-find': () => {
      if (!presentMode) openFind(false);
    },
    'editor-find-replace': () => {
      if (!presentMode) openFind(true);
    },
    'editor-present': () => {
      if (!presentMode) enterPresentMode();
    },
    'editor-sidebar-slides': () => {
      setSidebarView('slides');
      setShowSidebar(true);
    },
    'editor-sidebar-elements': () => {
      setSidebarView('elements');
      setShowSidebar(true);
    },
    'editor-toggle-sidebar': () => setShowSidebar(!showSidebar),
  });
  const hasFolder = adapter !== null;
  useMenuEnabled(
    'editor-save',
    hasFolder && anyDirty && combinedSaveState !== 'saving',
  );
  useMenuEnabled('editor-export-zip', hasFolder);
  useMenuEnabled('editor-export-pdf', hasFolder);
  useMenuEnabled('editor-check-assets', hasFolder);
  useChoiceMenu(
    'appearance',
    APPEARANCES.map((choice) => ({
      label: APPEARANCE_LABELS[choice],
      checked: choice === appearance,
    })),
  );
  useEffect(() => {
    if (!isTauriRuntime()) return;
    void invoke('set_autosave_checked', { checked: autosaveChoice }).catch(
      () => {},
    );
  }, [autosaveChoice]);
  // File > Switch Deck: the decks in the open folder, the current one checked.
  // With a single deck there is nothing to switch to, so the list is empty and
  // the submenu shows its placeholder.
  useChoiceMenu(
    'decks',
    deckFiles.length < 2
      ? []
      : deckFiles.map((file) => ({
          label: file,
          checked: file === currentFile,
        })),
  );
  // File > Open Recent (issue #167), once the list has loaded.
  useChoiceMenu(
    'recent',
    recentDecks.loaded
      ? recentDecks.recents.map((entry) => ({
          label:
            entry.file === DECK_FILENAME
              ? entry.label
              : `${entry.label} / ${entry.file}`,
        }))
      : null,
  );

  /** Issue #176: diff the deck's asset references against the open folder's actual files, surfaced as a dialog. */
  async function handleCheckAssets(): Promise<void> {
    if (!adapter) return;
    const files = await adapter.listFiles();
    setConfirmingDelete(false);
    setAssetAudit(findAssetIssues(deck, files));
  }

  /** Issue #356: delete the audit's unreferenced files (the dialog asks first), then re-scan. */
  async function handleDeleteOrphans(): Promise<void> {
    if (!adapter || !assetAudit) return;
    setConfirmingDelete(false);
    try {
      for (const file of assetAudit.orphaned) await adapter.deleteFile(file);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
    setAssetAudit(findAssetIssues(deck, await adapter.listFiles()));
  }

  return (
    <div className="ed-chrome">
      {!presentMode && (
        <MenuBar
          leftRef={setNavBarEl}
          contextRef={setContextEl}
          rightRef={setRightEl}
        />
      )}
      {!presentMode && rightEl && (
        <>
          {/* The desktop app has these in its native menus (View > ..., File > ...); only the browser, which has no menu, gets buttons. They are the first things to go into the right section's "..." menu. */}
          {!isTauriRuntime() && (
            <>
              <BarItem id="sidebar" order={31} keep={14} target={rightEl}>
                <button
                  type="button"
                  aria-pressed={showSidebar}
                  onClick={() => setShowSidebar(!showSidebar)}
                >
                  {t('app.sidebar')}
                </button>
              </BarItem>
              <BarItem id="view-source" order={32} keep={13} target={rightEl}>
                <button
                  type="button"
                  aria-pressed={showSource}
                  onClick={() => setShowSource((open) => !open)}
                >
                  {t('app.viewSource')}
                </button>
              </BarItem>
              <BarItem id="present" order={33} keep={12} target={rightEl}>
                <button type="button" onClick={enterPresentMode}>
                  {t('app.present')}
                </button>
              </BarItem>
              <BarItem
                id="check-overflow"
                order={35}
                keep={10}
                target={rightEl}
              >
                <button
                  type="button"
                  onClick={() => setOverflowRequest((n) => (n ?? 0) + 1)}
                >
                  {t('app.checkOverflow')}
                </button>
              </BarItem>
              <BarItem id="shortcuts" order={34} keep={11} target={rightEl}>
                <Tooltip label={t('app.shortcutsTooltip')} command="shortcuts">
                  <button type="button" onClick={() => setShowShortcuts(true)}>
                    {t('app.shortcuts')}
                  </button>
                </Tooltip>
              </BarItem>
            </>
          )}

          {/* Template mode (issue #345): switch what the canvas edits, the deck's slides or its template of layouts. */}
          <BarItem id="edit-target" order={20} keep={45} target={rightEl}>
            <div
              role="group"
              aria-label={t('template.toggle')}
              className="ed-edit-target"
            >
              <button
                type="button"
                aria-pressed={!inTemplate}
                onClick={() => handleEditTarget('slides')}
              >
                {t('template.slides')}
              </button>
              <button
                type="button"
                aria-pressed={inTemplate}
                disabled={!adapter}
                title={adapter ? undefined : t('template.needFolder')}
                onClick={() => handleEditTarget('template')}
              >
                {t('template.layouts')}
              </button>
            </div>
          </BarItem>

          {isTauriRuntime() && (
            <BarItem id="save-state" order={30} keep={40} target={rightEl}>
              <span
                role="status"
                data-save-state={combinedSaveState}
                style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}
              >
                <span aria-hidden="true">
                  {combinedSaveState === 'clean' ? '✓' : '●'}
                </span>{' '}
                {t(SAVE_STATE_KEYS[combinedSaveState])}
              </span>
            </BarItem>
          )}
        </>
      )}

      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        {!presentMode && showSidebar && (
          <SidebarDock>
            <div
              role="tablist"
              aria-label={t('sidebar.view')}
              className="sidebar-tablist"
            >
              <button
                type="button"
                role="tab"
                aria-selected={sidebarView === 'slides'}
                onClick={() => setSidebarView('slides')}
                className="sidebar-tab"
              >
                {t('sidebar.slides')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarView === 'elements'}
                onClick={() => setSidebarView('elements')}
                className="sidebar-tab"
              >
                {t('sidebar.elements')}
              </button>
            </div>
            <div ref={setSidebarEl} className="ed-sidebar-body" />
          </SidebarDock>
        )}

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minWidth: 0,
            minHeight: 0,
          }}
        >
          {!presentMode && inTemplate && (
            <div role="status" className="ed-template-banner">
              <span>{t('template.banner', { file: templateFile })}</span>
              <button type="button" onClick={() => handleEditTarget('slides')}>
                {t('template.back')}
              </button>
            </div>
          )}
          <CanvasViewport
            view={presentMode ? DEFAULT_VIEWPORT : viewport}
            onChange={presentMode ? noopViewportChange : setViewport}
            controls={!presentMode}
            style={
              presentMode
                ? {
                    position: 'fixed',
                    inset: 0,
                    background: '#000',
                    zIndex: 1000,
                  }
                : {
                    flex: 1,
                    padding: '1.5rem',
                    background: EDITOR_BACKDROP,
                  }
            }
          >
            {/* One constant class (`deck-fit`) in both modes, not a class swap
              (issue #294, deck-embed.css's doc comment): only
              `--deck-fit-shrink` differs via inline style. */}
            <div
              className="deck-fit"
              data-editing={presentMode ? undefined : ''}
              style={
                {
                  '--deck-fit-shrink': presentMode ? 1 : 0.75,
                  '--deck-fit-backdrop': presentMode
                    ? undefined
                    : EDITOR_BACKDROP,
                  '--deck-fit-slide-shadow': presentMode
                    ? undefined
                    : '0 0 0 1px rgba(255, 255, 255, 0.12), 0 0 2.5rem rgba(255, 255, 255, 0.1)',
                } as CSSProperties
              }
            >
              <Deck
                key={`${presentMode ? 'present' : 'editor'}-${deckEpoch}`}
                source={deckSeed}
                mode="deck"
                extensions={extensionRegistry}
                options={
                  presentMode
                    ? undefined
                    : // The presenter view is for presenting; `S` while editing is a typo.
                      { transition: false, presenter: false }
                }
                onChange={(next) =>
                  inTemplate
                    ? // The canvas shows the template under the deck's look; the file keeps its own frontmatter.
                      setTemplateDeck(
                        restoreTemplateFrontmatter(next, templateDeck),
                      )
                    : setDeck(next)
                }
              >
                <PresentNavSync
                  initialIndex={currentIndex}
                  onIndexChange={setCurrentIndex}
                />
                {!presentMode && (
                  <>
                    <EditorCanvas
                      navBarEl={navBarEl}
                      actionsEl={rightEl}
                      contextEl={contextEl}
                      selected={selected}
                      onSelectChange={setSelected}
                      selectedChild={selectedChild}
                      onSelectedChildChange={setSelectedChild}
                      editing={editing}
                      onEditingChange={setEditing}
                      cropping={cropping}
                      onCroppingChange={setCropping}
                      adjustingBackground={adjustingBackground}
                      onAdjustingBackgroundChange={setAdjustingBackground}
                      onIndexChange={setCurrentIndex}
                      adapter={adapter}
                    />
                    <FindPanel
                      request={findRequest}
                      onClose={() => setFindRequest(null)}
                      onSelectChange={setSelected}
                    />
                    <OverflowCheck
                      request={overflowRequest}
                      panelEl={overflowEl}
                      onRecheck={() => setOverflowRequest((n) => (n ?? 0) + 1)}
                      onClose={() => setOverflowRequest(null)}
                      adapter={adapter}
                    />
                    <SlidePalette
                      open={showPalette}
                      onClose={() => setShowPalette(false)}
                    />
                    <FilmStrip
                      sidebarEl={sidebarView === 'slides' ? sidebarEl : null}
                      layoutMode={inTemplate}
                      onSaveAsLayout={
                        adapter
                          ? (index) => setSaveAsLayoutFor(index)
                          : undefined
                      }
                    />
                    <ElementList
                      sidebarEl={sidebarView === 'elements' ? sidebarEl : null}
                      selected={selected}
                      onSelectChange={setSelected}
                      selectedChild={selectedChild}
                      onSelectedChildChange={setSelectedChild}
                    />
                    {/* In template mode the filmstrip's Add is the way to add a layout. */}
                    {!inTemplate && (
                      <LayoutPicker
                        menuEl={rightEl}
                        extensions={extensionRegistry}
                        localTemplate={templateDeck}
                      />
                    )}
                    <AddElementMenu
                      menuEl={rightEl}
                      onSelectChange={setSelected}
                      adapter={adapter}
                      selected={selected}
                      selectedChild={selectedChild}
                    />
                    <UndoRedoControls historyEl={rightEl} />
                    <NotesPane notesEl={notesEl} />
                    {showSource && <SourcePane sourceEl={sourceEl} />}
                    <ContextualToolbar
                      contextEl={contextEl}
                      selected={selected}
                      selectedChild={selectedChild}
                      editing={editing}
                      cropping={cropping}
                      onCroppingChange={setCropping}
                      adapter={adapter}
                    />
                    {navBarEl && (
                      <BarTargetContext.Provider value={navBarEl}>
                        {/* The deck's look is shown under the template for display only, so its controls would edit nothing that is saved. */}
                        {!inTemplate && (
                          <BarItem id="global-style" order={0} keep={60}>
                            <DocumentThemeEditor onPickLogo={pickLogo} />
                          </BarItem>
                        )}
                        {/* The slide's fields are placed into the bar one by one (`SlideFieldItem`), so the form they leave behind has nothing to show. */}
                        <div hidden>
                          <SlidePropertyEditor
                            showSlidePicker={false}
                            variants={variants}
                            fieldWrapper={SlideFieldItem}
                            onPickLogo={pickLogo}
                            adjustingBackground={adjustingBackground}
                            onAdjustingBackgroundChange={setAdjustingBackground}
                            onPickBackgroundImage={
                              adapter
                                ? () => pickBackgroundImage(adapter)
                                : undefined
                            }
                          />
                        </div>
                      </BarTargetContext.Provider>
                    )}
                  </>
                )}
              </Deck>
            </div>
          </CanvasViewport>
          {!presentMode && <div ref={setNotesEl} />}
        </div>

        {!presentMode && showSource && <SourceDock elRef={setSourceEl} />}
        {!presentMode && overflowRequest !== null && (
          <PaneDock
            elRef={setOverflowEl}
            label={t('overflow.paneLabel')}
            resizeLabel={t('overflow.resize')}
            prefKey="overflow-pane-width"
          />
        )}
      </div>

      {launch !== 'hidden' && (
        <LaunchScreen
          loading={launch === 'pending'}
          recents={recentDecks.recents}
          missing={missingRecents}
          onNewDeck={() => void handleNewDeck()}
          onOpenFolder={() => void handleOpenFolder()}
          onOpenRecent={(entry) => void handleOpenRecent(entry)}
          onRemoveRecent={recentDecks.remove}
          onClearRecents={recentDecks.clear}
          onTryDemo={() => setLaunch('hidden')}
        />
      )}

      {imagePicker.dialog}

      {discardDialog}
      {showShortcuts && !presentMode && (
        <ShortcutsDialog onClose={() => setShowShortcuts(false)} />
      )}

      {conflictPrompt && adapter && (
        <ConflictDialog
          fileName={currentFile}
          busy={resolvingConflict}
          onOverwrite={() => void resolveOverwrite()}
          onReload={() => void resolveReload()}
          onSaveCopy={() => void resolveSaveCopy()}
          onCancel={() => setConflictPrompt(false)}
        />
      )}

      {templateConflictPrompt && adapter && (
        <ConflictDialog
          fileName={templateFile}
          busy={resolvingTemplateConflict}
          onOverwrite={() => void resolveTemplateOverwrite()}
          onReload={() => void resolveTemplateReload()}
          onSaveCopy={() => void resolveTemplateSaveCopy()}
          onCancel={() => setTemplateConflictPrompt(false)}
        />
      )}

      {createTemplatePrompt && (
        <CreateTemplateDialog
          file={templateFile}
          onCreate={handleCreateTemplate}
          onCancel={() => setCreateTemplatePrompt(false)}
        />
      )}

      {saveAsLayoutFor !== null && deck.slides[saveAsLayoutFor] && (
        <SaveAsLayoutDialog
          initialName={uniqueLayoutName('New layout', saveAsTakenNames)}
          takenNames={saveAsTakenNames}
          onSave={handleSaveAsLayout}
          onCancel={() => setSaveAsLayoutFor(null)}
        />
      )}

      {folderPicker && (
        <div
          role="dialog"
          aria-label={t('folderPicker.label')}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--ed-overlay)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            // Above the launch screen, which this can be opened from.
            zIndex: 1000,
          }}
          onClick={() => setFolderPicker(null)}
        >
          <div
            style={{
              background: 'var(--ed-surface)',
              borderRadius: '8px',
              padding: '1.5rem',
              width: 'min(480px, 90vw)',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2 style={{ fontSize: '1rem', margin: 0 }}>
                {t('folderPicker.title')}
              </h2>
              <button type="button" onClick={() => setFolderPicker(null)}>
                {t('dialog.cancel')}
              </button>
            </div>
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                overflow: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.25rem',
              }}
            >
              {folderPicker.files.map((file) => (
                <li key={file}>
                  <button
                    type="button"
                    onClick={() => void handlePickDeckFile(file)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '0.5rem',
                    }}
                  >
                    {file}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {assetAudit && (
        <div
          role="dialog"
          aria-label={t('assets.title')}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--ed-overlay)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={() => setAssetAudit(null)}
        >
          <div
            style={{
              background: 'var(--ed-surface)',
              borderRadius: '8px',
              padding: '1.5rem',
              width: 'min(480px, 90vw)',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              overflow: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2 style={{ fontSize: '1rem', margin: 0 }}>
                {t('assets.title')}
              </h2>
              <button type="button" onClick={() => setAssetAudit(null)}>
                {t('dialog.close')}
              </button>
            </div>
            {assetAudit.missing.length === 0 &&
            assetAudit.orphaned.length === 0 ? (
              <p style={{ margin: 0 }}>{t('assets.none')}</p>
            ) : (
              <>
                {assetAudit.missing.length > 0 && (
                  <section>
                    <h3 style={{ fontSize: '0.9rem', margin: '0 0 0.4rem' }}>
                      {t('assets.missing', {
                        count: assetAudit.missing.length,
                      })}
                    </h3>
                    <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
                      {assetAudit.missing.map((ref) => (
                        <li key={ref} style={{ fontFamily: 'monospace' }}>
                          {ref}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {assetAudit.orphaned.length > 0 && (
                  <section>
                    <h3 style={{ fontSize: '0.9rem', margin: '0 0 0.4rem' }}>
                      {t('assets.orphaned', {
                        count: assetAudit.orphaned.length,
                      })}
                    </h3>
                    <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
                      {assetAudit.orphaned.map((file) => (
                        <li key={file} style={{ fontFamily: 'monospace' }}>
                          {file}
                        </li>
                      ))}
                    </ul>
                    {confirmingDelete ? (
                      <div style={{ marginTop: '0.6rem' }}>
                        <p style={{ margin: '0 0 0.4rem' }}>
                          {t('assets.deleteWarning')}
                        </p>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <button
                            type="button"
                            onClick={() => void handleDeleteOrphans()}
                          >
                            {assetAudit.orphaned.length === 1
                              ? t('assets.deleteOne')
                              : t('assets.deleteMany', {
                                  count: assetAudit.orphaned.length,
                                })}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmingDelete(false)}
                          >
                            {t('dialog.cancel')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        style={{ marginTop: '0.6rem' }}
                        onClick={() => setConfirmingDelete(true)}
                      >
                        {t('assets.delete')}
                      </button>
                    )}
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {status && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: '1.5rem',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            background: '#333',
            color: '#fff',
            padding: '0.6rem 1rem',
            borderRadius: '6px',
            fontSize: '0.85rem',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
            zIndex: 1000,
          }}
        >
          <span>{status}</span>
          <button
            type="button"
            onClick={dismissStatus}
            aria-label={t('toast.dismiss')}
            style={{
              background: 'none',
              border: 'none',
              color: '#fff',
              cursor: 'pointer',
              fontSize: '1rem',
              lineHeight: 1,
              padding: 0,
            }}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
