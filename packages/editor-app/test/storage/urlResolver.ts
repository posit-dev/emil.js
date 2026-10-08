/**
 * A `UrlResolver` test double mirroring what the desktop adapter produces
 * (`asset://localhost/<root>/<path>`), so the resolvers' tests need no Tauri
 * IPC bridge and no module mocks.
 */
import type { UrlResolver } from '../../src/storage/adapter.js';

export function resolverFor(root: string, suffix = ''): UrlResolver {
  return {
    resolveUrl: async (path) => `asset://localhost/${root}/${path}${suffix}`,
  };
}
