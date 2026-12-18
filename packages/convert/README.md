# @emiljs/convert

Converters that read another deck format and write emil.js source. This is import and migration, not compatibility: the output is ordinary emil.js Markdown that you then edit. The package depends on nothing in the renderer.

Today it has one converter, for Keynote. The reveal.js, Slidev and Marp converters in `implementation/packages/convert.md` are not built yet.

## Keynote (`.key`)

```ts
import { convertKeynote } from '@emiljs/convert';

const result = convertKeynote('talk.key', 'out/');
// out/deck.md, out/deck.template.md, out/keynote.css, out/assets/
```

`convertKeynote(input, outDir, options?)` opens the file, converts it and writes the deck. `convertKey(openKey(path), { title, outDir })` does the same from an already opened package. Both return `{ doc, slides, layouts, notes }`.

The `.key` file is read directly (a zip of snappy-compressed protobuf), with no Keynote install needed. It needs the `unzip` command on the path.

The output is static: Keynote's text styles become one class per style in `keynote.css`, layouts become the deck-local `deck.template.md`, and objects are positioned in percent of the slide.

### What converts

- Slide order, size (a non-16:9 deck sets `aspect`) and skipped slides (`hidden: true`).
- Title and body placeholders, free text boxes (at their own frame), and their paragraph styles: size, weight, italic, alignment, colour or gradient fill, tracking, vertical anchor and insets.
- Paragraphs, with a class per paragraph style, and soft line breaks.
- Character runs: bold and italic as Markdown emphasis, and a size, colour, gradient, tracking or other weight as a bracketed span with a `.kn-run-N` class.
- Underline, strikethrough, superscript, subscript, a baseline shift, all caps and small caps, as a span class (or the paragraph's class when the whole paragraph has it), and links as Markdown links.
- Bullet and numbered lists, nested by list level, with the number format (`1.`, `1)`, `(1)`, `I.`, `i.`, `A.`, `a.`), a custom bullet character and a bullet colour. An image bullet is a plain bullet. A paragraph with a list level but no list is indented. Anything approximated is a line in `ConvertResult.notes`.
- Override styles: a paragraph, character or list style that only changes some properties is filled in from the style it overrides.
- Images, with alt text, frame, mask and clipping to the slide.
- Slide and layout backgrounds, solid or gradient.
- Layouts, as a skeleton slide each with `layout-name` and placeholders.

### Not converted yet

Shapes, tables, paragraph spacing and line height, font families, title-case capitalisation, speaker notes, transitions and builds. The plan is that each of these gets a line in a `report.md` and is left out, never flattened to an image. The report is not written yet, and `ConvertResult.notes` is the list it will be built from.

## Fixtures and the fidelity harness

`test/fixtures/keynote/` holds real `.key` files, Keynote's own PNG export of each, and a snapshot of the converter output. `pnpm test` converts every fixture and compares it to its snapshot, and checks the slide count against the exported PNGs. Refresh the snapshots after an intended change with `UPDATE_EXPECTED=1 pnpm test`. A snapshot freezes current output, including known gaps, so a diff means behaviour changed, not that it is right.

`scripts/keynote/` compares a converted deck with Keynote's own rendering. Neither script is a CI gate.

```sh
pnpm --filter @emiljs/convert build
pnpm --filter @emiljs/cli build
node packages/convert/scripts/keynote/baseline.mjs /tmp/keynote-baseline
```

`baseline.mjs` runs `compare.mjs` over every fixture that has committed exports, so it needs no Keynote. It builds each converted deck with the CLI, screenshots each slide with Playwright and prints a normalised RMSE per slide (0 identical, 1 opposite). RMSE is weak on mostly white slides, so look at the `NN-side-by-side.png` files it writes. `compare.mjs <in.key> <work-dir>` on its own drives Keynote through `osascript` to export the PNGs, on macOS only.

The fixtures were authored in Keynote with the scripts in `test/fixtures/keynote/make/` (`node test/fixtures/keynote/make/build-fixtures.mjs`, macOS with Keynote). That opens and saves documents in Keynote, so run it only when a fixture needs to change.
