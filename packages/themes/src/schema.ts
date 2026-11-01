/**
 * Theme-aware JSON Schema generation (DESIGN 5.3, 5.6). Fills the shape-only
 * `theme-aware.schema.json` template from `@emiljs/contract` with a concrete
 * theme's vocabulary, so editors offer completion/validation scoped to the
 * active theme: `style:` keys are constrained to the theme's token names, and
 * `class` to its class vocabulary. `variant` is a token list (string or array,
 * like `class`); it is enum-constrained only when the theme declares a variant
 * vocabulary — the bundled themes now declare the `LAYOUT_VARIANTS` starter
 * set (Grammar of Slides phase 2), but a custom theme may still declare none
 * to leave `variant` open.
 */
import { themeAwareSchema } from '@emiljs/contract';
import { CLASSES, LAYOUT_VARIANTS, TOKENS } from './tokens.js';

export interface ThemeVocabulary {
  /** `style:` token names (defaults to the bundled `TOKENS` registry). */
  tokens?: readonly string[];
  /** Class names (defaults to the bundled `CLASSES` vocabulary). */
  classes?: readonly string[];
  /**
   * Variant names (defaults to the bundled `LAYOUT_VARIANTS` starter set).
   * When non-empty, `variant` is constrained to a string-or-list of these;
   * pass `[]` explicitly to leave `variant` an open string-or-list instead
   * (e.g. for a custom theme that declares its own, unbundled vocabulary).
   */
  variants?: readonly string[];
}

/**
 * Fold a deck's extensions' class and variant names (the registry's
 * `vocabulary`) into a theme vocabulary, so the generated schema, the editor's
 * completion and the class lint accept what the deck's extensions provide. The
 * extension names are added to the base set (the bundled one when `vocab` leaves
 * it unset), without duplicates. `layouts` is accepted for the registry's shape
 * and ignored here: no schema constrains a layout name.
 */
export function mergeExtensionVocabulary(
  vocab: ThemeVocabulary,
  extension: {
    classes?: readonly string[];
    variants?: readonly string[];
    layouts?: readonly string[];
  },
): ThemeVocabulary {
  const union = (
    base: readonly string[],
    added: readonly string[] | undefined,
  ): string[] => [...new Set([...base, ...(added ?? [])])];
  return {
    ...vocab,
    classes: union(vocab.classes ?? CLASSES, extension.classes),
    // An explicit empty `variants` leaves `variant` open; keep it open.
    variants:
      vocab.variants?.length === 0
        ? []
        : union(vocab.variants ?? LAYOUT_VARIANTS, extension.variants),
  };
}

/**
 * Produce a concrete theme-aware schema instance. `style` keys are restricted
 * to `tokens` (values stay open); `class` array items to `classes`. `variant`
 * is a token list (string or array, like `class`), enum-restricted to
 * `variants` (the bundled starter set by default) unless the caller opts out
 * with an explicit empty list.
 */
export function generateThemeSchema(vocab: ThemeVocabulary = {}): object {
  const tokens = vocab.tokens ?? TOKENS;
  const classes = vocab.classes ?? CLASSES;
  const variants = vocab.variants ?? LAYOUT_VARIANTS;

  const schema = structuredClone(themeAwareSchema) as Record<string, unknown>;
  // A generated instance, not the reusable template: drop the template's $id so
  // it never collides with the template when both are registered in one ajv.
  delete schema.$id;

  schema.$defs = {
    tokens: { enum: [...tokens] },
    classes: { enum: [...classes] },
    variants: { enum: [...variants] },
  };

  // `variant` items are the theme's variant enum when declared, else open.
  const variantItem =
    variants.length > 0 ? { $ref: '#/$defs/variants' } : { type: 'string' };

  schema.properties = {
    class: {
      anyOf: [
        { type: 'string' },
        { type: 'array', items: { $ref: '#/$defs/classes' } },
      ],
    },
    // Keys must be theme tokens (the 1:1 rule, schema-enforced); values open.
    style: {
      type: 'object',
      propertyNames: { $ref: '#/$defs/tokens' },
      additionalProperties: true,
    },
    variant: {
      anyOf: [variantItem, { type: 'array', items: variantItem }],
    },
  };

  return schema;
}
