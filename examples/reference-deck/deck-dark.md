---
title: emil.js dark theme fixture
lang: en
theme: dark
---

# Dark theme

Selected with `theme: dark` (document-only). A whole-theme dark treatment, not a
per-slide `variant`. (`variant` is a theme-defined per-slide hook; the library
bundles no variant vocabulary, so a whole-theme dark palette is its own theme.)
The palette comes entirely from the bundled theme CSS injected after `base.css`.

***

---
style:
  accent: "#f59e0b"
---

## An accent override

`style:` still lands as an inline `--emiljs-*` declaration on the slide, so it
wins over the theme's own accent through the cascade. The token only shows where
something consumes it, e.g. the <span class="accent">accent-colored span</span>
below.

<p class="accent">This paragraph uses the bundled <code>accent</code> class, so
it renders in the overridden amber, not the theme's blue.</p>
