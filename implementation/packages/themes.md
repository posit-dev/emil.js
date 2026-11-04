# `@emiljs/themes`

The theming system: the hierarchical token cascade, the bundled themes, the class/variant vocabulary (location + edge-clipping helpers, image sizing), and the generated theme-aware JSON Schema. This implements the one area of the design still under active exploration (DESIGN 5.6), so this package's spec carries the most open questions and its Stage 2 milestones are where several program-level questions resolve.

**Design basis:** DESIGN 5.6 (token cascade, four-level vocabulary, CSS↔YAML 1:1, location/edge helpers, image sizing), 5.3 (per-slide keys, JSON Schema), 5.2 (bounding box enables position helpers).

**Depends on:** `@emiljs/core` (declares the token *property names*; themes supply *values*), `@emiljs/contract` (schema shape). **Depended on by:** `@emiljs/cli`, `@emiljs/react`, `quarto-emiljs`.

## 1. Responsibilities

1. **The token cascade:** `built-in defaults → theme → document → per-slide → per-element/inline` (DESIGN 5.6), on CSS custom properties.
2. **Bundled themes:** a baseline set, each a set of tokens + rules.
3. **Class/variant vocabulary:** `class` and `variant` resolve to plain CSS classes / `data-variant` (DESIGN 5.6). Includes the bundled **location helpers** (`top-left`…`bottom-right`, edges, content-vs-slide alignment) and **edge-clipping helpers** (full-bleed, per-side bleed, allow-overflow escape hatch), both clean only because of the hard bounding box (DESIGN 5.2, 5.6).
4. **YAML↔CSS-var bridge:** one vocabulary, two spellings (DESIGN 5.6). Themes are authored as plain CSS (no compile step); a YAML key at any scope resolves to the same `--emiljs-<stem>` custom property a theme file declares directly.
5. **Schema generation:** fill the `theme-aware.schema.json` shape from `@emiljs/contract` by enumerating the active theme's classes/tokens (and `variant` names when the theme declares them) (DESIGN 5.3, 5.6).

## 2. The cascade (DESIGN 5.6)

CSS custom properties are the substrate (they cascade for free, stay runtime-overridable, survive the static baseline). Each scope narrows/overrides tokens:
- **built-in defaults:** declared by `@emiljs/core` base CSS (property names, safe fallbacks).
- **theme:** document-only (`theme:` in global frontmatter); selects the whole template system.
- **document:** top frontmatter token overrides.
- **per-slide:** `---` fence: `class`, `variant` (list-valued; `layout` was folded into it), and token overrides naming the same vocabulary (e.g. `header-color:` is one line, not a CSS rule).
- **per-element/inline:** via raw HTML passthrough (DESIGN 5.7).

`class`/`variant` never emit inline style; they are class names whose styling comes from three sources (DESIGN 5.6): bundled here, shipped in an extension, or deck-local CSS.

## 3. The 1:1 vocabulary bridge (DESIGN 5.6)

The invariant: every CSS custom property a theme exposes maps *exactly* to a YAML setting name. No parallel naming scheme, and no compile step in between (SCSS was tried and dropped — see §4's M2.c note). Implementation:
- Author themes directly in CSS; a theme file declares `--emiljs-<stem>` custom properties as plain values.
- The generated JSON Schema's override key set is literally the theme's declared property list, so editor autocomplete (DESIGN 5.3) enumerates exactly what the theme defines.
- A lint check fails the theme build if a theme's `--emiljs-*` usage and the registry ever diverge.

## 4. Milestones (Stage 2)

### M2.a — Token cascade (CSS-native, no JavaScript engine) ✅
- [x] Expose the cascade as the per-slide/document `style:` key, emitted as inline `--emiljs-*` declarations that cascade natively over `base.css` + theme CSS. (Reframed from a JS "cascade engine": CSS custom properties cascade for free, so core only merges `defaults` and emits `style` tokens at the right scope — no `cascade.ts`.)
- **Acceptance (met):** a per-slide/document `style` token override lands via the cascade with no raw CSS; the resolved value matches the documented precedence (per-slide over document over theme over `base.css` fallback). `variant` styling landed in Stage 2b (M2.e).

- [x] Element-scoped token vocabulary (issue #19): per-level heading properties, `link-hover`, code/pre, blockquote, list and `strong`/`em` slots, all `unstable` fallback slots (see STATUS.md). Inline-element slots default to `inherit` rather than `fg`.

### M2.b — Bundled vocabulary ✅
- [x] Location helpers (full anchor grid + edges + content-vs-slide alignment, `pin-slide` modifier).
- [x] Edge-clipping helpers (full-bleed, per-side bleed, allow-overflow).
- [x] Intrinsic image sizing default; opt-in fit classes (`fit-contain`/`fit-cover`/`fit-slide`).
- [x] `aside` class: smaller, lighter text pinned to the slide bottom (issue #265).
- [x] Callout classes (`callout-note`/`-tip`/`-warning`/`-caution`/`-important`): colors, icons, title, `appearance` variants, collapse chevron (issue #266, SPEC A39).
- **Acceptance (met):** `top-right` renders at one exact, size-independent place on screen, in print, and in export; a `bleed-right` image is clipped at the boundary identically at every viewport size; an image's source size is its slide size unless a fit class is applied. Verified by Playwright geometry tests at multiple viewports in CI gates.

### M2.c — YAML↔CSS-var bridge + schema ✅
- [x] Originally an SCSS→CSS-var compile (`sass` build step; `$emiljs-<stem>` + `$emiljs-tokens` registry → `--emiljs-<stem>` via `emit-tokens`). **Later removed** (see STATUS.md's "SCSS removed; themes are plain CSS" note): bundled themes are now authored directly as plain CSS (`src/base/rules.css` + `src/themes/*.css`), with no compile step; `@emiljs/cli`'s theme resolver always injects the shared rules + default token values first. Theme-aware schema generation (`$defs.classes` + `$defs.tokens`) and the divergence lint (`--emiljs-*` usage subset of `src/tokens.ts` registry, as a pre-build unit test) are unchanged in behavior, just no longer read compiled Sass output.
- **Acceptance (met):** changing a header color on one slide is one YAML line naming the theme's own token; the generated schema drives valid autocomplete/validation on a sample deck (schema round-trip test: generate → validate a deck using every class + `style` token, rejects unknowns).

### M2.d — Baseline themes ✅
- [x] Ship 3 bundled themes exercising the token + class vocabulary (`default` light, a separate `dark` theme selected via `theme: dark`, `editorial` exercising the typography tokens); CLI resolves `theme:` and injects compiled CSS after `base.css`.
- **Acceptance (met):** each theme is pure tokens + rules, restyles the canvas and margin but cannot let content escape the box — asserted in `test/bridge.test.ts` (no theme sets overflow/position/geometry on `.emiljs .slide`), the DESIGN 5.2 constraint being upstream of themes. An e2e confirms the rendered palette actually changes per theme.

### M2.e — Variant mechanism (Stage 2b) ✅
- [x] `variant` becomes a list-valued per-slide key mirroring `class` (`@emiljs/contract` + `@emiljs/core`); emitted as one space-separated `data-variant`; `layout`/`data-layout`/`$defs/layouts` removed.
- [x] Schema generator constrains `variant` to a theme's declared names when supplied, else leaves it open; the library bundles no variant vocabulary.
- [x] Reference-deck e2e proves the mechanism via an author theme (`focus` recolors + centers + enlarges), including `style`-over-variant precedence and the bundled-theme no-op.
- **Acceptance (met):** a per-slide `variant` yields an author theme's treatment with no raw CSS; a per-slide `style:` override still beats a variant; the schema validates/rejects variant names per the active theme.

## 5. Open questions (several resolve here, per ROADMAP §6)

- **`layout` as a distinct per-slide key vs. folded into class/variant (DESIGN 5.3/5.6):** **Resolved (Stage 2b): `layout` is removed and folded into a list-valued `variant`.** A spatial-arrangement variant is just another theme-defined `data-variant` name. Whether to ship a bundled baseline variant vocabulary and spatial-arrangement variants are parked (not blocking) in [#28](https://github.com/EmilHvitfeldt/emil.js/issues/28).
- **Override depth (DESIGN 5.6):** token-layer-only vs. raw-cascade access. **Resolved (token-first):** `style:` resolves only to the theme's exposed `--emiljs-*` properties (enforced by the schema's `tokens.propertyNames`); raw CSS is the HTML-passthrough escape hatch (DESIGN 5.7).
- **Token vocabulary stability for third-party themes (DESIGN 5.6):** **Resolved:** a v0 name registry with stability tiers (stable / unstable / reserved) ships in `README.md`; the 1:1 rule is enforced by the divergence lint.
- **Marp-style pure-CSS ergonomics vs. structured token file (DESIGN 5.6):** **Resolved:** both, via the bridge (§3) — authors get one-line `style:` token overrides while themes are authored as structured CSS token declarations + rules.

## 6. Testing

- Cascade precedence unit tests per scope pair.
- Bounding-box helper visual tests at multiple viewport sizes (proves size-independence).
- Bridge divergence lint as a CI gate.
- Schema round-trip: generate schema from a theme, validate a deck that uses every variant/class.
