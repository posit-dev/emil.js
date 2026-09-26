---
title: emil.js layered (additive) theme fixture
lang: en
theme: [dark, ./themes/brand.css]
---

# Layered themes

`theme:` is a list, so sources are injected in order (all after `base.css`) and
the last one wins. Here the bundled `dark` base loads first, then the local
`./themes/brand.css` overrides the tokens it sets.

***

## What each layer contributes

`brand.css` sets `bg`/`fg`/`accent`, so those come from the local file. Every
token it does not set (typography, spacing, code, ...) still comes from the
`dark` base showing through underneath (dark is itself palette-only, layered
over `@emiljs/themes`'s always-loaded shared rules + default token values).
