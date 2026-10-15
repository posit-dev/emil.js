import {
  BUNDLED_THEMES,
  CLASSES,
  LAYOUT_VARIANTS,
  TOKEN_DEFS,
  fallbackChain,
} from '../src/tokens.js';

/**
 * Renders `skills/emiljs/references/theme-vocabulary.md` from the vocabulary
 * registry (`src/tokens.ts`), the single source of truth. The agent skill pack
 * (issue #435) ships this file; `skill-pack.test.ts` fails when the committed
 * copy is stale and regenerates it with `UPDATE_SKILL_PACK=1`.
 */
export function renderThemeVocabulary(): string {
  const groups = ['color', 'typography', 'spacing'] as const;
  const tokenSections = groups.map((group) => {
    const rows = TOKEN_DEFS.filter((t) => t.group === group).map((t) => {
      const chain = fallbackChain(t.name).slice(1);
      const falls = chain.length
        ? chain.map((c) => `\`${c}\``).join(' → ')
        : '';
      return `| \`${t.name}\` | ${t.tier} | ${falls} |`;
    });
    return [
      `### ${group[0]!.toUpperCase()}${group.slice(1)}`,
      '',
      '| Token | Stability | Falls through to |',
      '|-------|-----------|------------------|',
      ...rows,
      '',
    ].join('\n');
  });

  return [
    '# Theme vocabulary',
    '',
    '<!-- Generated from packages/themes/src/tokens.ts. Do not edit by hand: run',
    '     UPDATE_SKILL_PACK=1 pnpm --filter @emiljs/themes test skill-pack -->',
    '',
    'Every valid name. Anything not listed here is rejected by the theme-aware schema (tokens, bundled classes) or has no bundled styling (variants).',
    '',
    '## Bundled themes',
    '',
    'Select with `theme: <name>` in the document frontmatter.',
    '',
    BUNDLED_THEMES.map((t) => `- \`${t}\``).join('\n'),
    '',
    '## Layout variants',
    '',
    'Set with `variant: <name>` on a slide. See [layout-variants](layout-variants.md).',
    '',
    LAYOUT_VARIANTS.map((v) => `- \`${v}\``).join('\n'),
    '',
    '## Classes',
    '',
    'Set with `class:` on a slide or `{.name}` on an element. See [layout-variants](layout-variants.md) and [layout-columns-rows](layout-columns-rows.md).',
    '',
    CLASSES.map((c) => `- \`${c}\``).join('\n'),
    '',
    '## Style tokens',
    '',
    'Set under `style:` at document or slide level. The name is a hyphenated stem, and an unset token falls through to the one on the right. See [style-tokens](style-tokens.md).',
    '',
    ...tokenSections,
  ].join('\n');
}
