/**
 * The app's own UI strings (issue #169), on top of the shared layer in
 * `@emiljs/editor`: the editor package owns the keys for its components, this
 * file owns the keys for the shell (menu bar, sidebar, dialogs, save state).
 * Both register into one catalog per locale, so `useT<AppMessageKey>()` resolves
 * either set, falls back to English per key, and never throws on a gap.
 *
 * The locale is the `locale` app preference (`auto` by default, which follows
 * the browser/OS language list; a BCP 47 tag such as `da` pins it).
 */
import {
  I18nProvider,
  negotiateLocale,
  registerMessages,
  useT as useEditorT,
  type Translator,
} from '@emiljs/editor';
import { usePref } from './appPrefs.js';

export const appEn = {
  // MenuBar
  'menubar.toolbar': 'Editor toolbar',
  'menubar.style': 'Style',
  'menubar.moreStyle': 'More style options',
  'menubar.actions': 'Actions',
  'menubar.moreActions': 'More actions',
  'menubar.selectHint': 'Select an element to format it',

  // Browser-only bar buttons
  'app.sidebar': 'Sidebar',
  'app.viewSource': 'View source',
  'app.present': 'Present',
  'app.checkOverflow': 'Check overflow',
  'app.shortcuts': 'Shortcuts',
  'app.shortcutsTooltip': 'Keyboard shortcuts',

  // Save state
  'save.clean': 'Saved',
  'save.dirty': 'Unsaved changes',
  'save.saving': 'Saving...',
  'save.error': 'Save failed',
  'save.conflict': 'File changed on disk',

  // Sidebar
  'sidebar.view': 'Sidebar view',
  'sidebar.slides': 'Slides',
  'sidebar.elements': 'Elements',
  'overflow.paneLabel': 'Overflow check',
  'overflow.resize': 'Resize overflow pane',

  // Dialogs and toasts
  'folderPicker.label': 'Choose deck file',
  'folderPicker.title': 'This folder has several decks -- choose one to open',
  'dialog.cancel': 'Cancel',
  'dialog.close': 'Close',
  'toast.dismiss': 'Dismiss',
  'assets.title': 'Asset check',
  'assets.none': 'No missing or orphaned assets found.',
  'assets.missing': 'Referenced but missing ({count})',
  'assets.orphaned': 'Unreferenced in folder ({count})',
  'assets.delete': 'Delete unused files',
  'assets.deleteOne': 'Delete 1 file',
  'assets.deleteMany': 'Delete {count} files',
  'assets.deleteWarning':
    'Unused files are deleted from the folder and cannot be restored.',

  // Template mode (issue #345)
  'template.toggle': 'Editing',
  'template.slides': 'Slides',
  'template.layouts': 'Template',
  'template.needFolder': 'Open a deck folder to edit its template',
  'template.banner': 'Editing the layouts in {file}',
  'template.back': 'Back to slides',
  'template.createTitle': 'Create a template for this deck?',
  'template.createBody':
    'This deck uses the built-in layouts. Editing them creates {file} next to the deck with a copy of every built-in layout. From then on the deck offers only the layouts in that file.',
  'template.create': 'Create template',
  'template.saveAsTitle': 'Save slide as layout',
  'template.saveAsName': 'Layout name',
  'template.saveAs': 'Save layout',
  'template.saveAsMenu': 'Save as layout...',
  'template.saved': 'Saved the layout "{name}" to {file}',
  'template.empty': 'A layout needs a name',
  'template.duplicate': 'Another layout has this name',
} as const;

export type AppMessageKey = keyof typeof appEn;

export const appDa: Partial<Record<AppMessageKey, string>> = {
  'menubar.toolbar': 'Editorværktøjslinje',
  'menubar.style': 'Stil',
  'menubar.moreStyle': 'Flere stilindstillinger',
  'menubar.actions': 'Handlinger',
  'menubar.moreActions': 'Flere handlinger',
  'menubar.selectHint': 'Vælg et element for at formatere det',

  'app.sidebar': 'Sidepanel',
  'app.viewSource': 'Vis kilde',
  'app.present': 'Præsentér',
  'app.checkOverflow': 'Tjek overløb',
  'app.shortcuts': 'Genveje',
  'app.shortcutsTooltip': 'Tastaturgenveje',

  'save.clean': 'Gemt',
  'save.dirty': 'Ugemte ændringer',
  'save.saving': 'Gemmer...',
  'save.error': 'Kunne ikke gemme',
  'save.conflict': 'Filen er ændret på disken',

  'sidebar.view': 'Sidepanelvisning',
  'sidebar.slides': 'Slides',
  'sidebar.elements': 'Elementer',
  'overflow.paneLabel': 'Overløbstjek',
  'overflow.resize': 'Ændr størrelsen på overløbspanelet',

  'folderPicker.label': 'Vælg deckfil',
  'folderPicker.title': 'Denne mappe indeholder flere decks -- vælg et at åbne',
  'dialog.cancel': 'Annuller',
  'dialog.close': 'Luk',
  'toast.dismiss': 'Afvis',
  'assets.title': 'Tjek af ressourcer',
  'assets.none': 'Ingen manglende eller ubrugte ressourcer fundet.',
  'assets.missing': 'Refereret, men mangler ({count})',
  'assets.orphaned': 'Ikke refereret i mappen ({count})',
  'assets.delete': 'Slet ubrugte filer',
  'assets.deleteOne': 'Slet 1 fil',
  'assets.deleteMany': 'Slet {count} filer',
  'assets.deleteWarning':
    'Ubrugte filer slettes fra mappen og kan ikke gendannes.',

  'template.toggle': 'Redigerer',
  'template.slides': 'Slides',
  'template.layouts': 'Skabelon',
  'template.needFolder': 'Åbn en deckmappe for at redigere dens skabelon',
  'template.banner': 'Redigerer layouts i {file}',
  'template.back': 'Tilbage til slides',
  'template.createTitle': 'Opret en skabelon til dette deck?',
  'template.createBody':
    'Dette deck bruger de indbyggede layouts. Når du redigerer dem, oprettes {file} ved siden af deck-filen med en kopi af alle indbyggede layouts. Derefter tilbyder deck-filen kun de layouts, der står i den fil.',
  'template.create': 'Opret skabelon',
  'template.saveAsTitle': 'Gem slide som layout',
  'template.saveAsName': 'Layoutnavn',
  'template.saveAs': 'Gem layout',
  'template.saveAsMenu': 'Gem som layout...',
  'template.saved': 'Gemte layoutet "{name}" i {file}',
  'template.empty': 'Et layout skal have et navn',
  'template.duplicate': 'Et andet layout har dette navn',
};

registerMessages('en', appEn);
registerMessages('da', appDa);

/** The translator for the app's own keys (the editor's keys resolve through it too). */
export function useT(): Translator<AppMessageKey> {
  return useEditorT<AppMessageKey>();
}

/** Provides the locale chosen by the `locale` preference (default: the browser's). */
export function AppI18n({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const [pref] = usePref<string>('locale', 'auto');
  const locale =
    pref === 'auto'
      ? negotiateLocale(
          typeof navigator === 'undefined' ? undefined : navigator.languages,
        )
      : pref;
  return <I18nProvider locale={locale}>{children}</I18nProvider>;
}
