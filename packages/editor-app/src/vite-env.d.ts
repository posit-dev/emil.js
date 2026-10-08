/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set to `1` to keep the unsaved-changes close guard on under `tauri dev` (`closeGuard.ts`); exposed by vite.config.ts's `envPrefix`. */
  readonly EMILJS_EDITOR_CLOSE_GUARD?: string;
}

/** The dev-only scratch deck folder's absolute path, injected by vite.config.ts's `define`. */
declare const __DEV_DECK_FOLDER__: string;

/** The showcase deck's own folder (source of its sibling assets), injected by vite.config.ts's `define`. */
declare const __SHOWCASE_DECK_FOLDER__: string;
