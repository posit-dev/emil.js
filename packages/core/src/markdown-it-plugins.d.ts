/**
 * Ambient declarations for markdown-it plugins with no upstream `@types`
 * package and no bundled `.d.ts` (checked: none of the four ship types).
 * Narrowed to the `PluginSimple` shape, the only one of these four calls.
 * A regular module (imported for its side effect by `render.ts`) rather than
 * a bare `.d.ts`, so the declarations travel with `render.ts` into any
 * package's compilation, not just ones that include core's `src` glob.
 */
declare module 'markdown-it-task-lists' {
  import type { PluginSimple } from 'markdown-it';
  const plugin: PluginSimple;
  export default plugin;
}

declare module 'markdown-it-deflist' {
  import type { PluginSimple } from 'markdown-it';
  const plugin: PluginSimple;
  export default plugin;
}

declare module 'markdown-it-sup' {
  import type { PluginSimple } from 'markdown-it';
  const plugin: PluginSimple;
  export default plugin;
}

declare module 'markdown-it-sub' {
  import type { PluginSimple } from 'markdown-it';
  const plugin: PluginSimple;
  export default plugin;
}
