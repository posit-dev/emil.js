---
title: emil.js custom local theme fixture
lang: en
theme: ./themes/brand.scss
---

# A user's own theme

`theme:` here is a local path (`./themes/brand.scss`), not a bundled name. The
CLI compiles the SCSS with `sass` and injects the result after `base.css`, so a
deck author ships their own palette without touching `@emiljs/themes`.

***

## Layering works too

`theme: [dark, ./themes/brand.scss]` would layer this file over the bundled dark
base (last wins). Here it stands alone, relying on `base.css` for every token
fallback it does not set.
