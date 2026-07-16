/**
 * The frontmatter JSON Schemas, imported as data so downstream tooling
 * (validation, editor autocomplete) can consume them without file-system
 * access. The `.json` files under `schemas/` remain the canonical artifacts.
 */
import documentSchema from '../schemas/document.schema.json' with { type: 'json' };
import slideSchema from '../schemas/slide.schema.json' with { type: 'json' };
import themeAwareSchema from '../schemas/theme-aware.schema.json' with { type: 'json' };

export { documentSchema, slideSchema, themeAwareSchema };

/** All contract schemas keyed by their `$id`, for registering with a validator. */
export const schemas = {
  [documentSchema.$id]: documentSchema,
  [slideSchema.$id]: slideSchema,
  [themeAwareSchema.$id]: themeAwareSchema,
} as const;
