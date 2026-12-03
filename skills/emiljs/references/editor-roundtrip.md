# Editing a deck the editor also edits

The emil.js editor (`packages/editor-app`) edits the same `deck.md` you do. It has no separate file format: every action is a change to the Markdown. Edit the file as usual, and keep to what the editor already writes so the two do not fight over it.

## What the editor writes

| Editor action | What lands in `deck.md` |
|---------------|-------------------------|
| Move, resize or rotate a block | `left`, `top`, `width`, `height`, `rotate` (percent of the slide, degrees) on the block's `:::` fenced div. A bare block is wrapped in a `::: {...}` div the first time it needs one |
| Reset position | Removes those attributes, and the wrapper div if nothing else is on it |
| Opacity, flip, crop on an image | `opacity=`, `flip=`, `crop=` |
| Lock or hide a block | `{locked=true}` or `{hidden=true}`; hidden keeps the block's box but does not draw it |
| Lock or hide a slide | `locked: true` or `hidden: true` in the slide's frontmatter |
| Restack a block (bring forward, send backward) | Reorders the blocks in the slide, because stacking order is source order |
| Frame an image background | `background-position: "X% Y%"` and `background-size: "W% H%"` in the slide's frontmatter |
| Resize a column or row with its splitter | `width=` on the `.column` or `.row` |
| Edit speaker notes | the slide's `::: notes` block; an emptied box removes it |
| Underline, color, highlight | an inline styled span, `[text]{style="..."}` |
| Edit the deck's layouts (template mode) | a `<deck>.template.md` next to the deck, an ordinary deck whose slides each carry `layout-name: "Name"`. When it has at least one named slide it is the deck's whole set of layouts, **replacing** the theme's, not layered on them |

## Layout templates

A deck's own layouts live in `<deck>.template.md` (`deck.md` gives `deck.template.md`). Keep these when you edit it:

- Every layout is one slide with a unique, non-empty `layout-name` (case-insensitive). The editor refuses a blank or repeated name, because the picker and the merge key on it. A slide with no name is not offered.
- The file is the whole set: removing a layout removes it from the picker (a theme's layout of the same name does not come back), and slide order is picker order.
- A layout is built from `variant`, placeholder blocks (`{placeholder="Click to add title"}`) and the `.columns`/`.column` vocabulary, like any slide ([core-syntax](core-syntax.md)).
- The file is not a deck: do not list it as one, and do not add `layout-name` to `deck.md`.
- Inserting a layout is a one-time copy, with no link back. The editor drops `layout-name` from the inserted slide, and editing the template later never changes slides already made from it. When you add a slide from a layout, copy its blocks and leave `layout-name` out, and do not try to "sync" existing slides to a changed layout.

## Rules

- Keep these attributes and blocks when you rewrite a slide. Dropping a `{locked=true}` or a position attribute undoes the author's work, and an agent that re-flows a positioned slide loses its layout.
- Do not hand-edit `.emiljs/editor.json` next to the deck. It holds the editor's guides and view settings (rulers, grid, snapping), is not part of the deck and never appears in the output.
- Prefer the vocabulary ([layout-columns-rows](layout-columns-rows.md), [layout-variants](layout-variants.md)) over positioning for new content. Use the position attributes ([layout-positioning](layout-positioning.md)) only for what is meant to be placed by hand.
- A slide is separated by `***`, never `---`, in the editor's output as in yours ([core-syntax](core-syntax.md)).

## When both are open

The desktop editor checks the file on disk before every save. If you changed `deck.md` while it was open, nothing is overwritten: its author is asked to **Reload from disk**, **Save as copy** (`deck-copy.md`) or **Overwrite**. So edit and save the file, then tell the person to reload in the editor. Do not leave a half-finished edit on disk while the editor has autosave on, because it may reload or save in the middle.

## Where the editor's behavior is documented

The user guide's **Editor** section (`docs/editor/`) describes every action and its modifier keys, and `packages/editor-app/src/shortcuts/` has the keyboard and gesture tables. They are for people, not for editing a deck, so only open them to answer how the editor behaves.
