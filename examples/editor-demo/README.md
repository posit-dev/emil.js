# `@emiljs-examples/editor-demo`

A local playground for trying `@emiljs/editor`'s `SlidePropertyEditor` (Stage 7, M7.a), `BlockTextEditor` (M7.c), and `DragResizeOverlay` (M7.b) against a live `@emiljs/react` deck. Not published, not part of any CI gate.

## Run it

```sh
pnpm --filter @emiljs-examples/editor-demo dev
```

Open the printed URL (typically `http://localhost:5173`). Edit a slide's `class`/`variant`/`background` fields, edit its text blocks directly, or drag/resize a block's dashed handle box on the slide itself -- the "Live serialized source" panel on the right shows the `@emiljs/core.serialize` output updating with each write-back, so you can see the diff every edit produces.
