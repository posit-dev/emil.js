/** Resolve workspace/package asset paths the CLI copies into build output. */
import { fileURLToPath } from 'node:url';

/** Absolute path to `@emiljs/core`'s shipped base.css. */
export function baseCssPath(): string {
  return fileURLToPath(import.meta.resolve('@emiljs/core/base.css'));
}

/** Absolute path to `@emiljs/runtime`'s standalone auto-enhance IIFE bundle. */
export function runtimeBundlePath(): string {
  return fileURLToPath(import.meta.resolve('@emiljs/runtime/auto.global.js'));
}

/** Absolute path to `@emiljs/runtime`'s step helpers bundle (for pages with no runtime, like the print page). */
export function stepsBundlePath(): string {
  return fileURLToPath(import.meta.resolve('@emiljs/runtime/steps.global.js'));
}
