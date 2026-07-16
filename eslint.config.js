// @ts-check
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**'],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      // Prefer `import type` so type-only edges never pull runtime code across
      // package boundaries.
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports' },
      ],
    },
  },
  {
    // Reserves the Stage 1 invariant (ROADMAP §3): the runtime enhances a DOM
    // core already emitted and must not carry `@emiljs/core` runtime code, so
    // only `import type` from core is allowed. Harmless in Stage 0 (no runtime
    // package yet); documents intent up front.
    files: ['packages/runtime/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@emiljs/core',
              message:
                'Only `import type` from @emiljs/core is allowed in @emiljs/runtime (see ROADMAP §3).',
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  },
);
