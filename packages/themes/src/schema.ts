/**
 * Theme-aware JSON Schema generation (DESIGN 5.3, 5.6). Fills the shape-only
 * `theme-aware.schema.json` template from `@emiljs/contract` with a concrete
 * theme's vocabulary, so editors offer completion/validation scoped to the
 * active theme: `style:` keys are constrained to the theme's token names, and
 * `class` to its class vocabulary. `variants`/`layouts` stay open until Stage 2b.
 */
import { themeAwareSchema } from '@emiljs/contract';
import { CLASSES, TOKENS } from './tokens.js';

export interface ThemeVocabulary {
  /** `style:` token names (defaults to the bundled `TOKENS` registry). */
  tokens?: readonly string[];
  /** Class names (defaults to the bundled `CLASSES` vocabulary). */
  classes?: readonly string[];
  /** Variant names; empty leaves `variant` unconstrained (Stage 2b fills this). */
  variants?: readonly string[];
  /** Layout names; empty leaves `layout` unconstrained (Stage 2b fills this). */
  layouts?: readonly string[];
}

/**
 * Produce a concrete theme-aware schema instance. `style` keys are restricted
 * to `tokens` (values stay open); `class` array items to `classes`. `variant`
 * and `layout` are only enum-restricted when the theme supplies names, so decks
 * using them stay valid before Stage 2b defines the vocabulary.
 */
export function generateThemeSchema(vocab: ThemeVocabulary = {}): object {
  const tokens = vocab.tokens ?? TOKENS;
  const classes = vocab.classes ?? CLASSES;
  const variants = vocab.variants ?? [];
  const layouts = vocab.layouts ?? [];

  const schema = structuredClone(themeAwareSchema) as Record<string, unknown>;
  // A generated instance, not the reusable template: drop the template's $id so
  // it never collides with the template when both are registered in one ajv.
  delete schema.$id;

  schema.$defs = {
    tokens: { enum: [...tokens] },
    classes: { enum: [...classes] },
    variants: { enum: [...variants] },
    layouts: { enum: [...layouts] },
  };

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
    variant:
      variants.length > 0 ? { $ref: '#/$defs/variants' } : { type: 'string' },
    layout:
      layouts.length > 0 ? { $ref: '#/$defs/layouts' } : { type: 'string' },
  };

  return schema;
}
