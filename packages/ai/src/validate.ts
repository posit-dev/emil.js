/**
 * Schema-checked output (DESIGN 5.3, pillar 1). The theme-aware schema from
 * `@emiljs/themes` constrains a slide's `class`, `variant` and `style:` keys to
 * the active theme's vocabulary, so a skill that invents a class or a token is
 * caught here rather than shipping a deck that silently styles nothing.
 * Structural frontmatter validity is `@emiljs/core`'s `parse`, which a skill
 * result always passes through; this adds the vocabulary check on top.
 */
import type { Deck } from '@emiljs/core';
import { generateThemeSchema } from '@emiljs/themes';
import type { ThemeVocabulary } from '@emiljs/themes';
import _Ajv2020 from 'ajv/dist/2020.js';

// ajv ships a CJS default export; under NodeNext this is the documented interop.
const Ajv2020 = _Ajv2020 as unknown as typeof _Ajv2020.default;

export interface VocabularyIssue {
  /** 0-based slide index, or `null` for the document's `defaults` or `style:`. */
  slide: number | null;
  /** JSON pointer into the slide's `class`/`variant`/`style` keys. */
  path: string;
  message: string;
}

const VOCABULARY_KEYS = ['class', 'variant', 'style'] as const;

function pickVocabulary(
  frontmatter: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of VOCABULARY_KEYS) {
    if (frontmatter && key in frontmatter) out[key] = frontmatter[key];
  }
  return out;
}

/** A validator for one theme vocabulary. Build it once and reuse it across slides. */
export function createVocabularyValidator(vocab: ThemeVocabulary = {}) {
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(
    generateThemeSchema(vocab),
  );

  const check = (
    frontmatter: Record<string, unknown> | null | undefined,
    slide: number | null,
  ): VocabularyIssue[] => {
    if (validate(pickVocabulary(frontmatter))) return [];
    return (validate.errors ?? []).map((e) => ({
      slide,
      path: e.instancePath || '/',
      message: e.message ?? 'invalid',
    }));
  };

  return {
    /**
     * Issues in the listed slides (default: every slide), plus the document's
     * `defaults` and `style:` when `includeDefaults` is set (default: only
     * when checking every slide).
     */
    validateDeck(
      deck: Deck,
      slides?: readonly number[],
      includeDefaults: boolean = slides === undefined,
    ): VocabularyIssue[] {
      const defaults = deck.frontmatter.defaults as
        Record<string, unknown> | undefined;
      const style = deck.frontmatter.style;
      const indexes = slides ?? deck.slides.map((_, i) => i);
      return [
        ...(includeDefaults
          ? [
              ...check(defaults, null),
              // The document's own `style:` takes the same token names.
              ...check(style ? { style } : undefined, null),
            ]
          : []),
        ...indexes.flatMap((i) => check(deck.slides[i]?.frontmatter, i)),
      ];
    },
  };
}

/** One-off convenience over `createVocabularyValidator`. */
export function validateDeckVocabulary(
  deck: Deck,
  vocab: ThemeVocabulary = {},
): VocabularyIssue[] {
  return createVocabularyValidator(vocab).validateDeck(deck);
}
