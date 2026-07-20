---
title: emil.js layered (additive) theme fixture
lang: en
theme: [dark, ./themes/brand.scss]
---

# Layered themes

`theme:` is a list, so sources are injected in order (all after `base.css`) and
the last one wins. Here the bundled `dark` base loads first, then the local
`./themes/brand.scss` overrides the tokens it sets.

***

## What each layer contributes

`brand.scss` sets `bg`/`fg`/`accent`, so those come from the local file. Every
token it does not set (typography, spacing, code, ...) still comes from the
`dark` base showing through underneath.
