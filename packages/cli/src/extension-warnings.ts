/**
 * Kept apart from `extensions.ts` (which dynamically imports Shiki through the
 * loader) so the embedded single-file build can import it without splitting.
 */
import type { ExtensionRegistry } from '@emiljs/core';
import type { WarningSink } from './warnings.js';

/** Forwards what extension hooks reported (`ctx.warn`) after `from` as build warnings. */
export function forwardExtensionWarnings(
  registry: ExtensionRegistry | undefined,
  from: number,
  warn: WarningSink,
): void {
  if (!registry) return;
  for (const message of registry.warnings.slice(from)) {
    warn({ code: 'EXTENSION_WARNING', message });
  }
}
