/**
 * The parity gate (react.md §3, the single most important test in the package):
 * the React renderer must produce the identical contract DOM as the vanilla
 * emitter for every shared `@emiljs/contract` fixture, across all modes. We
 * server-render `<Deck>` to a string and feed it through the *same* conformance
 * oracle `@emiljs/core` uses, so the two renderers are provably interchangeable.
 *
 * Rendering to a string here also demonstrates the SSR/SSG story (react.md §6):
 * the same component tree emits the static artifact at build time, not only via
 * client hydration.
 */
import { runConformance } from '@emiljs/contract/conformance';
import type { Mode } from '@emiljs/contract';
import { renderToStaticMarkup } from 'react-dom/server';
import { Deck } from '../src/index.js';

runConformance((source: string, mode: Mode) =>
  renderToStaticMarkup(<Deck source={source} mode={mode} />),
);
