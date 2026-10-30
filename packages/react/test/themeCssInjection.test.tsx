/**
 * `<Deck>`'s CSS auto-injection (issue #74's "does react/Quarto get the same
 * layer?" question): unlike `@emiljs/cli`, which always injects the full
 * theme stack, `@emiljs/react` previously emitted no CSS at all. `<Deck>` now
 * upserts the same always-loaded layer the CLI's `alwaysLoadedCss()` does
 * (`base.css` + shared rules + default tokens + the bundled class
 * vocabulary) as a `<style id="emiljs-theme-css">` tag in `document.head`,
 * respecting `vocabulary: false`. This is a client-side effect (Deck.tsx's
 * `injectThemeCss`), so it must never appear in `renderToStaticMarkup`
 * output -- that would break the conformance oracle's byte-for-byte parity
 * guarantee with the vanilla emitter (react/README.md).
 */
import { act, cleanup, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { Deck, useEmilDeck } from '../src/index.js';

afterEach(() => {
  cleanup();
  document.getElementById('emiljs-theme-css')?.remove();
});

const SRC = '# One\n';

// Distinct markers for each of the four always-loaded layers, in the order
// `alwaysLoadedCss` concatenates them: base.css, themes/base/rules.css,
// themes/themes/default.css, vocabulary.css.
// `DEFAULT_MARKER` must be a token base.css does not also declare a fallback
// for (it declares fallbacks for most default.css tokens, e.g. `--emiljs-bg`,
// so those can't disambiguate the two layers); `--emiljs-accent` is
// default.css-only.
const BASE_MARKER = '--emiljs-aspect: 1.7778';
const RULES_MARKER = '.emiljs .slide .emiljs-surface {';
const DEFAULT_MARKER = '--emiljs-accent: #536e56';
const VOCABULARY_MARKER = '.emiljs .slide.top-left';
// Accent tokens only the named bundled theme file assigns (a background marker
// would also match base.css's own `prefers-color-scheme: dark` block).
const DARK_MARKER = '--emiljs-accent: #8da98f';
const EDITORIAL_MARKER = '--emiljs-accent: #b45309';

let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

describe('theme CSS injection', () => {
  test('mounting a Deck upserts a single style tag with every always-loaded layer', () => {
    render(<Deck source={SRC} />);

    const styles = document.querySelectorAll('#emiljs-theme-css');
    expect(styles).toHaveLength(1);
    const css = styles[0]!.textContent ?? '';
    expect(css).toContain(BASE_MARKER);
    expect(css).toContain(RULES_MARKER);
    expect(css).toContain(DEFAULT_MARKER);
    expect(css).toContain(VOCABULARY_MARKER);
  });

  test('layers are concatenated in cascade order: base, rules, default tokens, then vocabulary', () => {
    render(<Deck source={SRC} />);

    const css = document.getElementById('emiljs-theme-css')!.textContent!;
    const positions = [
      BASE_MARKER,
      RULES_MARKER,
      DEFAULT_MARKER,
      VOCABULARY_MARKER,
    ].map((marker) => css.indexOf(marker));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  test('vocabulary: false omits the bundled vocabulary but keeps base.css/rules/default tokens', () => {
    render(<Deck source={'---\nvocabulary: false\n---\n\n# One\n'} />);

    const css = document.getElementById('emiljs-theme-css')!.textContent ?? '';
    expect(css).toContain(BASE_MARKER);
    expect(css).toContain(RULES_MARKER);
    expect(css).toContain(DEFAULT_MARKER);
    expect(css).not.toContain(VOCABULARY_MARKER);
  });

  test('toggling vocabulary off/on after mount updates the already-injected style tag', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );
    expect(document.getElementById('emiljs-theme-css')!.textContent).toContain(
      VOCABULARY_MARKER,
    );

    act(() => ctx!.editDocConfig({ vocabulary: false }));
    expect(
      document.getElementById('emiljs-theme-css')!.textContent,
    ).not.toContain(VOCABULARY_MARKER);

    act(() => ctx!.editDocConfig({ vocabulary: undefined }));
    expect(document.getElementById('emiljs-theme-css')!.textContent).toContain(
      VOCABULARY_MARKER,
    );
  });

  // A bundled `theme:` name is applied in the browser too (the editor's Global
  // style picker writes one): its tokens layer on top of the default ones.
  test('a bundled theme in the frontmatter is layered after the default tokens', () => {
    render(<Deck source={'---\ntheme: dark\n---\n\n# One\n'} />);

    const css = document.getElementById('emiljs-theme-css')!.textContent!;
    expect(css).toContain(DARK_MARKER);
    expect(css.lastIndexOf(DEFAULT_MARKER)).toBeLessThan(
      css.indexOf(DARK_MARKER),
    );
  });

  test('choosing a theme after mount swaps it, and going back to default removes it', () => {
    render(
      <Deck source={SRC}>
        <Capture />
      </Deck>,
    );
    const css = () => document.getElementById('emiljs-theme-css')!.textContent!;
    expect(css()).not.toContain(DARK_MARKER);

    act(() => ctx!.editDocConfig({ theme: 'dark' }));
    expect(css()).toContain(DARK_MARKER);

    act(() => ctx!.editDocConfig({ theme: 'editorial' }));
    expect(css()).not.toContain(DARK_MARKER);
    expect(css()).toContain(EDITORIAL_MARKER);

    act(() => ctx!.editDocConfig({ theme: 'default' }));
    expect(css()).not.toContain(EDITORIAL_MARKER);
  });

  test('a layered theme list applies each bundled name in order, last wins', () => {
    render(<Deck source={'---\ntheme: [dark, editorial]\n---\n\n# One\n'} />);

    const css = document.getElementById('emiljs-theme-css')!.textContent!;
    expect(css.indexOf(DARK_MARKER)).toBeGreaterThan(-1);
    expect(css.indexOf(EDITORIAL_MARKER)).toBeGreaterThan(
      css.indexOf(DARK_MARKER),
    );
  });

  test('a local path or package name is skipped (still the consumer to supply)', () => {
    render(<Deck source={'---\ntheme: ./brand.css\n---\n\n# One\n'} />);

    const css = document.getElementById('emiljs-theme-css')!.textContent!;
    expect(css).toContain(DEFAULT_MARKER);
    expect(css).not.toContain(DARK_MARKER);
    expect(css).not.toContain(EDITORIAL_MARKER);
  });

  test('two mounted Decks share one style tag rather than duplicating it', () => {
    render(
      <>
        <Deck source={SRC} />
        <Deck source={SRC} />
      </>,
    );

    expect(document.querySelectorAll('#emiljs-theme-css')).toHaveLength(1);
  });

  test('unmounting a Deck leaves the style tag in place (no flash-of-unstyled-content for the next one)', () => {
    const { unmount } = render(<Deck source={SRC} />);

    unmount();

    expect(document.getElementById('emiljs-theme-css')).not.toBeNull();
  });

  test('renderToStaticMarkup never emits the injected style tag (SSR stays contract-only)', () => {
    const html = renderToStaticMarkup(<Deck source={SRC} />);

    expect(html).not.toContain('emiljs-theme-css');
    expect(html).not.toContain('<style');
  });
});
