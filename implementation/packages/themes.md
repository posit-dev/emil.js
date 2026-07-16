# `@emiljs/themes`

The theming system: the hierarchical token cascade, the bundled themes, the class/variant vocabulary (location + edge-clipping helpers, image sizing), and the generated theme-aware JSON Schema. This implements the one area of the design still under active exploration (DESIGN 5.6), so this package's spec carries the most open questions and its Stage 2 milestones are where several program-level questions resolve.

**Design basis:** DESIGN 5.6 (token cascade, four-level vocabulary, SCSS↔YAML 1:1, location/edge helpers, image sizing), 5.3 (per-slide keys, JSON Schema), 5.2 (bounding box enables position helpers).

**Depends on:** `@emiljs/core` (declares the token *property names*; themes supply *values*), `@emiljs/contract` (schema shape). **Depended on by:** `@emiljs/cli`, `@emiljs/react`, `quarto-emiljs`.

## 1. Responsibilities

1. **The token cascade:** `built-in defaults → theme → document → per-slide → per-element/inline` (DESIGN 5.6), on CSS custom properties.
2. **Bundled themes:** a baseline set, each a set of tokens + rules.
3. **Class/variant vocabulary:** `class` and `variant` resolve to plain CSS classes / `data-variant` (DESIGN 5.6). Includes the bundled **location helpers** (`top-left`…`bottom-right`, edges, content-vs-slide alignment) and **edge-clipping helpers** (full-bleed, per-side bleed, allow-overflow escape hatch), both clean only because of the hard bounding box (DESIGN 5.2, 5.6).
4. **SCSS↔YAML↔CSS-var bridge:** one vocabulary, three spellings (DESIGN 5.6). A SCSS var compiles to a CSS custom property; a YAML key at any scope resolves to that same property.
5. **Schema generation:** fill the `theme-aware.schema.json` shape from `@emiljs/contract` by enumerating the active theme's variants/layouts/classes/tokens (DESIGN 5.3, 5.6).

## 2. The cascade (DESIGN 5.6)

CSS custom properties are the substrate (they cascade for free, stay runtime-overridable, survive the no-JS baseline). Each scope narrows/overrides tokens:
- **built-in defaults:** declared by `@emiljs/core` base CSS (property names, safe fallbacks).
- **theme:** document-only (`theme:` in global frontmatter); selects the whole template system.
- **document:** top frontmatter token overrides.
- **per-slide:** `---` fence: `class`, `variant`, `layout?`, and token overrides naming the same vocabulary (e.g. `header-color:` is one line, not a CSS rule).
- **per-element/inline:** via raw HTML passthrough (DESIGN 5.7).

`class`/`variant` never emit inline style; they are class names whose styling comes from three sources (DESIGN 5.6): bundled here, shipped in an extension, or deck-local CSS.

## 3. The 1:1 vocabulary bridge (DESIGN 5.6)

The invariant: every SCSS variable a theme exposes maps *exactly* to a YAML setting name and to one CSS custom property. No parallel naming scheme. Implementation:
- Author themes in SCSS; a build step compiles each `$token` to `--token` (the SCSS-to-CSS-var bridge, DESIGN 5.2).
- The generated JSON Schema's override key set is literally the theme's variable list, so editor autocomplete (DESIGN 5.3) enumerates exactly what the theme defines.
- A lint check fails the theme build if a SCSS var, a YAML key, and a CSS custom property ever diverge.

## 4. Milestones (Stage 2)

### M2.a — Cascade engine
- [ ] Resolve the five-scope cascade to CSS custom properties.
- **Acceptance:** a per-slide `variant`/token override lands via the cascade with no raw CSS; the resolved value matches the documented precedence.

### M2.b — Bundled vocabulary
- [ ] Location helpers (full anchor grid + edges + content-vs-slide alignment).
- [ ] Edge-clipping helpers (full-bleed, per-side bleed, allow-overflow).
- [ ] Intrinsic image sizing default; opt-in fit classes.
- **Acceptance:** `top-right` renders at one exact, size-independent place on screen, in print, and in export; a `bleed-right` image is clipped at the boundary identically at every viewport size; an image's source size is its slide size unless a fit class is applied.

### M2.c — SCSS↔YAML bridge + schema
- [ ] SCSS→CSS-var compile; theme-aware schema generation; divergence lint.
- **Acceptance:** changing a header color on one slide is one YAML line naming the theme's own token; the generated schema drives valid autocomplete/validation on a sample deck.

### M2.d — Baseline themes
- [ ] Ship 2–3 bundled themes exercising the full vocabulary.
- **Acceptance:** each theme is pure tokens + rules, restyles the canvas and margin but cannot let content escape the box (DESIGN 5.2 constraint is upstream of themes).

## 5. Open questions (several resolve here, per ROADMAP §6)

- **`layout` as a distinct per-slide key vs. folded into class/variant (DESIGN 5.3/5.6):** decide in M2.b using real theme needs.
- **Override depth (DESIGN 5.6):** token-layer-only vs. raw-cascade access. Lean token-first with raw injection (DESIGN 5.7) as the escape hatch; confirm in M2.a.
- **Token vocabulary stability for third-party themes (DESIGN 5.6):** how frozen the color/type-scale/spacing/layout-slot names must be. Draft a v0 vocabulary and mark stability tiers.
- **Marp-style pure-CSS ergonomics vs. structured token file (DESIGN 5.6):** aim for both; the bridge (§3) is the mechanism.

## 6. Testing

- Cascade precedence unit tests per scope pair.
- Bounding-box helper visual tests at multiple viewport sizes (proves size-independence).
- Bridge divergence lint as a CI gate.
- Schema round-trip: generate schema from a theme, validate a deck that uses every variant/class.
