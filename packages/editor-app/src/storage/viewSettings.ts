/**
 * The canvas view toggles (issues #147, #170, #137): rulers, grid, snap to grid,
 * the grid step, showing guides and smart guides. Two layers, the second over the first:
 *
 * - App preferences (`appPrefs.ts`: localStorage in a browser tab, the app's
 *   own store on the desktop) are the editor-wide default, and the only place
 *   a change is saved while no deck folder is open.
 * - With a folder open, a change is saved under the `view` key of that
 *   folder's `.emiljs/editor.json` (never in `deck.md`) and then overrides the
 *   app preference for that folder, field by field. A field never changed in
 *   this folder keeps following the app preference.
 */
import { useCallback, useEffect, useState } from 'react';
import { usePref } from '../appPrefs.js';
import type { StorageAdapter } from './adapter.js';
import { loadEditorConfig, updateEditorConfig } from './editorConfig.js';

export interface ViewSettings {
  rulers: boolean;
  grid: boolean;
  snapToGrid: boolean;
  /** Show custom guides and snap to them. */
  guides: boolean;
  /** Snap to the slide's and other blocks' edges and centers, and to equal spacing. */
  smartGuides: boolean;
  /** Grid spacing, in canvas units. */
  gridStep: number;
}

/**
 * Rulers, grid and snapping are opt-in. Guides are on since there are none
 * until you add one, and smart guides are on since they need no setup.
 */
export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  rulers: false,
  grid: false,
  snapToGrid: false,
  guides: true,
  smartGuides: true,
  gridStep: 80,
};

/** The `editor.json` key the settings are stored under. */
export const VIEW_CONFIG_KEY = 'view';

/** The valid fields of a parsed config value; anything missing or malformed is simply left out. */
export function parseViewSettings(value: unknown): Partial<ViewSettings> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const v = value as Record<string, unknown>;
  const out: Partial<ViewSettings> = {};
  for (const key of [
    'rulers',
    'grid',
    'snapToGrid',
    'guides',
    'smartGuides',
  ] as const) {
    if (typeof v[key] === 'boolean') out[key] = v[key];
  }
  if (
    typeof v.gridStep === 'number' &&
    Number.isFinite(v.gridStep) &&
    v.gridStep > 0
  ) {
    out.gridStep = v.gridStep;
  }
  return out;
}

/**
 * The view settings, plus a function to change some of them. Reads the open
 * folder's overrides when the folder changes; a change made before that read
 * finishes is kept over what was stored.
 */
export function useViewSettings(
  adapter: StorageAdapter | null | undefined,
): [settings: ViewSettings, update: (patch: Partial<ViewSettings>) => void] {
  const [rulers, setRulers] = usePref(
    'view-rulers',
    DEFAULT_VIEW_SETTINGS.rulers,
  );
  const [grid, setGrid] = usePref('view-grid', DEFAULT_VIEW_SETTINGS.grid);
  const [snapToGrid, setSnapToGrid] = usePref(
    'view-snap-to-grid',
    DEFAULT_VIEW_SETTINGS.snapToGrid,
  );
  const [guides, setGuides] = usePref(
    'view-guides',
    DEFAULT_VIEW_SETTINGS.guides,
  );
  const [smartGuides, setSmartGuides] = usePref(
    'view-smart-guides',
    DEFAULT_VIEW_SETTINGS.smartGuides,
  );
  const [gridStep, setGridStep] = usePref(
    'view-grid-step',
    DEFAULT_VIEW_SETTINGS.gridStep,
  );
  const [overrides, setOverrides] = useState<Partial<ViewSettings>>({});

  useEffect(() => {
    setOverrides({});
    if (!adapter) return;
    let cancelled = false;
    void loadEditorConfig(adapter).then((config) => {
      if (cancelled) return;
      setOverrides((changedSinceOpen) => ({
        ...parseViewSettings(config[VIEW_CONFIG_KEY]),
        ...changedSinceOpen,
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [adapter]);

  const update = useCallback(
    (patch: Partial<ViewSettings>): void => {
      if (adapter) {
        setOverrides((prev) => ({ ...prev, ...patch }));
        void updateEditorConfig(adapter, (config) => ({
          ...config,
          [VIEW_CONFIG_KEY]: {
            ...parseViewSettings(config[VIEW_CONFIG_KEY]),
            ...patch,
          },
        }));
        return;
      }
      if (patch.rulers !== undefined) setRulers(patch.rulers);
      if (patch.grid !== undefined) setGrid(patch.grid);
      if (patch.snapToGrid !== undefined) setSnapToGrid(patch.snapToGrid);
      if (patch.guides !== undefined) setGuides(patch.guides);
      if (patch.smartGuides !== undefined) setSmartGuides(patch.smartGuides);
      if (patch.gridStep !== undefined) setGridStep(patch.gridStep);
    },
    [
      adapter,
      setRulers,
      setGrid,
      setSnapToGrid,
      setGuides,
      setSmartGuides,
      setGridStep,
    ],
  );

  return [
    { rulers, grid, snapToGrid, guides, smartGuides, gridStep, ...overrides },
    update,
  ];
}
