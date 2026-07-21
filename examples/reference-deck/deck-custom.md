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

***

---
variant: focus
---

# A focus slide

`variant: focus` is a name the library knows nothing about. This theme
(`brand.scss`) defines what it means: a specific focus background, coordinated
text color, and larger centered text. The library only emits
`data-variant="focus"`; the treatment is entirely the author's.

***

---
variant: focus
style:
  bg: "#7c2d12"
---

# Focus, but `style` wins

This slide is also `variant: focus`, but a per-slide `style:` override sets `bg`
to a rust color. Because `style:` lands as an inline `--emiljs-bg` on the
section, it beats the variant rule's background: precedence is automatic.
