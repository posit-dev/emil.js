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
    // A triple-slash reference is the only way to make an ambient `.d.ts`
    // shim for an untyped dependency (markdown-it-plugins.d.ts) travel with
    // render.ts into every package that path-aliases `@emiljs/core` to
    // source for its own type-check, without editing each of their
    // tsconfig `include` lists (see render.ts's comment at the reference).
    files: ['packages/core/src/render.ts'],
    rules: {
      '@typescript-eslint/triple-slash-reference': 'off',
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
