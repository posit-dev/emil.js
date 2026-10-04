/**
 * Issue #162: list the image assets already present in an open deck folder,
 * so a caller can offer "reuse an existing asset" instead of always sending
 * the author back through the native OS file dialog (`ImagePicker.tsx`'s
 * `useImagePicker` hook is the consumer). Filters `StorageAdapter.listFiles`
 * (every file in the folder, recursively) down to known image extensions --
 * the same set `tauriAdapter.ts`'s `pickBackgroundImage` restricts its own
 * dialog filter to -- rather than assuming everything lives under `assets/`,
 * since a hand-edited deck can reference an image from anywhere in the folder.
 */
import type { StorageAdapter } from './adapter.js';

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']);

export function isImageAssetPath(path: string): boolean {
  const dot = path.lastIndexOf('.');
  if (dot === -1) return false;
  return IMAGE_EXTENSIONS.has(path.slice(dot + 1).toLowerCase());
}

/** Mime type for an image path's extension, used to label a thumbnail blob. */
export function imageMimeType(path: string): string {
  const dot = path.lastIndexOf('.');
  const ext = dot === -1 ? '' : path.slice(dot + 1).toLowerCase();
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    default:
      return 'application/octet-stream';
  }
}

/** Every image file already in the folder (recursively), sorted. */
export async function listImageAssets(
  adapter: StorageAdapter,
): Promise<string[]> {
  const files = await adapter.listFiles();
  return files.filter(isImageAssetPath).sort();
}
