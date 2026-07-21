/**
 * Theme-aware JSON Schema generation (DESIGN 5.3, 5.6). Fills the shape-only
 * `theme-aware.schema.json` template from `@emiljs/contract` with a concrete
 * theme's vocabulary, so editors offer completion/validation scoped to the
 * active theme: `style:` keys are constrained to the theme's token names, and
 * `class` to its class vocabulary. `variant` is a token list (string or array,
 * like `class`); it is enum-constrained only when the theme declares a variant
 * vocabulary, otherwise left open (the bundled themes declare none).
 */
import { themeAwareSchema } from '@emiljs/contract';
import { CLASSES, TOKENS } from './tokens.js';

export interface ThemeVocabulary {
  /** `style:` token names (defaults to the bundled `TOKENS` registry). */
  tokens?: readonly string[];
  /** Class names (defaults to the bundled `CLASSES` vocabulary). */
  classes?: readonly string[];
  /**
   * Variant names. When non-empty, `variant` is constrained to a string-or-list
   * of these; empty leaves `variant` an open string-or-list. The bundled themes
   * declare none (the library ships no variant vocabulary).
   */
  variants?: readonly string[];
}

/**
 * Produce a concrete theme-aware schema instance. `style` keys are restricted
 * to `tokens` (values stay open); `class` array items to `classes`. `variant`
 * is a token list (string or array, like `class`), enum-restricted to the
 * theme's `variants` only when supplied — so decks stay valid under a bundled
 * theme, which declares no variant vocabulary.
 */
export function generateThemeSchema(vocab: ThemeVocabulary = {}): object {
  const tokens = vocab.tokens ?? TOKENS;
  const classes = vocab.classes ?? CLASSES;
  const variants = vocab.variants ?? [];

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
