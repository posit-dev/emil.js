# Showcase deck

The "show everything" tech-demo/debugging deck (issue #250): one deck that tries to exercise most of what emil.js can do, rather than one construct per reference-deck fixture. It also doubles as `@emiljs/editor-app`'s default `tauri dev` deck -- `packages/editor-app/src/App.tsx` imports `deck.md` directly via a Vite `?raw` import, so the editor's starter content and this showcase never drift apart.

## Keep this deck current

Whenever a new author-facing Markdown/frontmatter construct lands (a new `SPEC.md` letter, `style:` token, bundled class, or layout variant), add a slide here demonstrating it. If something is still unimplemented, it belongs in the "Deliberately not demonstrated here" slide near the end instead, with the tracking issue number.

## Build

```
pnpm --filter @emiljs-examples/showcase-deck build
```

## Test

```
pnpm --filter @emiljs-examples/showcase-deck build
pnpm --filter @emiljs-examples/showcase-deck test:e2e
```
