/**
 * The template deck behind the editor's template mode (issue #345): the
 * layout-skeleton deck (SPEC A27) the "Add layout" picker lists, which the
 * author can also edit as a deck of its own.
 *
 * Two sources. The bundled one is the `default` theme's `default.template.md`
 * over `@emiljs/themes`'s `shared.template.md` baseline (static Vite `?raw`
 * imports: the browser has no `resolveTemplateDeck`, which reads the file
 * system). The deck-local one is `<deck>.template.md` next to the deck; when
 * it holds a named layout it is the deck's whole set of layouts, replacing the
 * bundled ones, so deleting or reordering a layout there sticks.
 */
import type { Deck, ExtensionRegistry } from '@emiljs/core';
import {
  mergeExtensionTemplates,
  mergeLayoutSkeletons,
  parse,
  serialize,
} from '@emiljs/core';
import DEFAULT_TEMPLATE_SOURCE from '@emiljs/themes/themes/default.template.md?raw';
import SHARED_TEMPLATE_SOURCE from '@emiljs/themes/shared.template.md?raw';
import { layoutNames } from './layoutNames.js';

/** The theme's layouts: baseline, then the deck's extensions in list order, then the theme's own. */
export function bundledTemplateDeck(extensions?: ExtensionRegistry): Deck {
  const baseline = parse(SHARED_TEMPLATE_SOURCE);
  return mergeLayoutSkeletons(
    extensions ? mergeExtensionTemplates(baseline, extensions) : baseline,
    parse(DEFAULT_TEMPLATE_SOURCE),
  );
}

/** Whether a deck holds at least one named layout (otherwise a local template is ignored, as in the CLI). */
export function hasNamedLayouts(deck: Deck): boolean {
  return layoutNames(deck.slides).length > 0;
}

/** The layouts the deck offers: its local template when it has one, else the bundled set. */
export function resolveLayouts(
  local: Deck | null,
  extensions?: ExtensionRegistry,
): Deck {
  return local && hasNamedLayouts(local)
    ? local
    : bundledTemplateDeck(extensions);
}

/**
 * The deck "Create local template" starts from: today's resolved layouts, as a
 * deck of their own. Reparsed from text so slide ids and anchors are fresh.
 */
export function seedLocalTemplate(extensions?: ExtensionRegistry): Deck {
  return parse(serialize(bundledTemplateDeck(extensions)));
}

/**
 * What template mode renders: the template's slides under the deck's own
 * document frontmatter (theme tokens, aspect, language, fonts), so a layout
 * looks as it will in the deck. The template file's own frontmatter is kept
 * aside and put back by `restoreTemplateFrontmatter`.
 */
export function withDeckLook(template: Deck, deck: Deck): Deck {
  return parse(serialize({ ...template, frontmatter: deck.frontmatter }));
}

/** The edited template with its own frontmatter back (the deck's look is for display only). */
export function restoreTemplateFrontmatter(
  edited: Deck,
  template: Deck | null,
): Deck {
  return { ...edited, frontmatter: template?.frontmatter ?? {} };
}
