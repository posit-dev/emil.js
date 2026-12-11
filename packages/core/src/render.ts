/**
 * Shared, framework-neutral rendering primitives: the single source of truth
 * for how a parsed `Deck`/`Slide` maps onto the contract DOM's content and
 * attributes. Both the string emitter (`emit.ts`) and the React renderer
 * (`@emiljs/react`) consume these so the two renderers cannot drift (DESIGN
 * 5.5). This module is DOM-free and produces structured data, not markup: each
 * renderer turns it into strings or JSX in its own idiom.
 *
 * Markdown rendering (markdown-it + optional sanitize) lives here too, so there
 * is exactly one CommonMark implementation across renderers rather than reveal's
 * reimplemented-marked drift (RESEARCH; react.md §3).
 */
/// <reference path="./markdown-it-plugins.d.ts" />
// The triple-slash reference (allowed for this file only, eslint.config.js)
// is needed because other packages (e.g. @emiljs/runtime) path-alias
// `@emiljs/core` to this file for their own type-check, without including
// core's `src` glob — a plain sibling `.d.ts` isn't picked up in that case,
// but a triple-slash reference always is, regardless of the including
// package's `include`. (A side-effect `import` of the same file doesn't
// work instead: TS treats `declare module 'x'` in an importable module file
// as an *augmentation* of 'x', which fails for an already-untyped package.)
import * as nodeModule from 'node:module';
import MarkdownIt from 'markdown-it';
import markdownItAttrs from 'markdown-it-attrs';
import markdownItContainer from 'markdown-it-container';
import markdownItDeflist from 'markdown-it-deflist';
import markdownItSub from 'markdown-it-sub';
import markdownItSup from 'markdown-it-sup';
import markdownItTaskLists from 'markdown-it-task-lists';
import type { Options } from 'markdown-it';
import type { RenderRule } from 'markdown-it/lib/renderer.mjs';
import Token from 'markdown-it/lib/token.mjs';
import type { IOptions } from 'sanitize-html';
import { markdownItBracketedSpan } from './bracketed-span.js';
import { assertSafeToken, assertSafeValue } from './css-safety.js';
import { installFencedDivRule } from './fenced-div.js';
import { markdownItMath, type MathEnv, type RenderMath } from './math.js';
import type { BoundFenceHandler, ExtensionRegistry } from './extensions.js';
import type { Deck, ElementPosition, Slide } from './types.js';

/** What the renderer rules read off markdown-it's `env`: math, and an extension registry's fence handlers. */
interface RenderEnv extends MathEnv {
  fences?: ReadonlyMap<string, BoundFenceHandler>;
}

// A factory rather than a module-level statement list so a deck that enables an
// extension with a `markdownIt` installer gets its own instance: the installer's
// rules never leak into the shared one (see `markdownFor`).
function createMarkdownIt(): MarkdownIt {
  const md = new MarkdownIt('commonmark', { html: true, typographer: true });
  // The `commonmark` preset's rule allow-list omits several GFM/CommonMark-adjacent
  // rules entirely (not merely disabled — absent from `components.*.rules`), so
  // `typographer: true` alone does nothing until `replacements`/`smartquotes`
  // (the two core rules it gates) are explicitly re-enabled alongside `table` and
  // `strikethrough`. Quarto-parity scope (implementation/CONTENT-TYPES.md): these
  // are content Quarto's Markdown-basics docs support that emil.js should too.
  md.enable(['table', 'strikethrough', 'replacements', 'smartquotes']);
  // No built-in markdown-it rule exists for these (unlike the `md.enable(...)`
  // group above), so they're plugins rather than an options flip. Defaults are
  // used throughout: task-list checkboxes render disabled (this is static,
  // read-only slide content, not an interactive todo list).
  md.use(markdownItTaskLists);
  md.use(markdownItDeflist);
  md.use(markdownItSup);
  md.use(markdownItSub);
  // `$...$` / `$$...$$` (SPEC A36): detection only, rendering is the `renderMath` hook.
  md.use(markdownItMath);
  // `[text]{style="color: red"}` (SPEC A43): the `[text]` half; the `{...}` is
  // read onto the span by `markdown-it-attrs` below.
  md.use(markdownItBracketedSpan);
  // Unrestricted config, matching the only real-world precedent found (Quarto's
  // `apps/vscode-markdownit` registers it the same way): `markdown-it-attrs` is
  // not the attribute-key trust boundary, `sanitize()` below is. The one
  // exception, `style`, is handled by `attachBlockAnchors` merging with rather
  // than overwriting an author-set value (issue #82 plan, decision 5).
  md.use(markdownItAttrs, {});

  // Fenced-div wrapper syntax (issue #117): `::: {.panes}` … `:::` opens/closes
  // a `<div>`, colon-count-nested Pandoc-style. `markdown-it-container`'s own
  // closing-line scan already requires the close marker's colon count to be >=
  // the open's, so nested fences (`:::::` outer, `:::` inner) resolve correctly
  // with no extra bookkeeping on our side. `validate` accepts any fence line
  // (including a bare `:::` with no attributes) since this is a single generic
  // wrapper, not Quarto's named-container-per-type model; `render` skips the
  // plugin's default behavior of stamping the registered name on as a literal
  // class (would otherwise put `class="div"` on every wrapper) and just renders
  // the token normally. The fence line's trailing `{.class #id}` string needs
  // no bespoke parsing: `markdown-it-container` sets `block: true` plus `info`
  // on the opening token exactly like markdown-it's own `fence` rule does for
  // code fences, and markdown-it-attrs's "fenced code blocks" pattern matches
  // on that shape generically (`block: true` + a `{...}`-terminated `info`),
  // not on the `fence` token type specifically — so it already applies here,
  // for free, with the same unrestricted-on-the-trusted-path behavior as every
  // other element (issue #82's decision; sanitize() below is the real trust
  // boundary, not markdown-it-attrs).
  const renderContainerDiv: RenderRule = (tokens, idx, options, _env, slf) =>
    slf.renderToken(tokens, idx, options);
  md.use(markdownItContainer, 'div', {
    validate: () => true,
    render: renderContainerDiv,
  });
  // The plugin's own block rule closes a div on the first `:::` line, even one
  // inside a code fence (issue #501); swap in one whose close scan skips fences.
  installFencedDivRule(md);

  // Pandoc's bare-word shorthand: `::: notes` means `::: {.notes}` (a single
  // word with no braces is one class). This is what Pandoc and Quarto write for
  // a div with one class and nothing else. Runs before markdown-it-attrs reads
  // the `{...}` forms, which have braces and so never match.
  md.core.ruler.before('curly_attributes', 'container_bare_class', (state) => {
    for (const token of state.tokens) {
      if (token.type !== 'container_div_open') continue;
      const info = token.info.trim();
      if (/^[^\s{}]+$/.test(info)) token.attrJoin('class', info);
    }
  });

  // Pandoc's raw-block syntax (SPEC A34): a fenced block whose info string is
  // exactly `{=html}` is raw HTML, passed through verbatim like an `html_block`.
  // Unlike a bare `<div>…</div>` (CommonMark's html_block), a fence has no
  // "ends at the first blank line" rule, so the HTML may contain blank lines,
  // which is what generated HTML (highlighted code, MathML, widgets) needs.
  // Converting the token, rather than adding a renderer rule, means every
  // consumer of the token stream (block anchors, asset extraction, the sanitizer,
  // the editor's block ranges) already treats it as the raw HTML it is. This runs
  // right after `block`, before `markdown-it-attrs`, so the `{=html}` info string
  // is never read as an attribute list.
  md.core.ruler.after('block', 'emiljs_raw_html_fence', (state) => {
    for (const token of state.tokens) {
      if (token.type === 'fence' && token.info.trim() === '{=html}') {
        token.type = 'html_block';
        token.tag = '';
        token.info = '';
        token.markup = '';
        token.meta = { rawFence: true };
      }
    }
  });

  // A top-level visible raw HTML block (a `{=html}` fence or a bare block such
  // as an `<iframe>`) is anchored (SPEC A12, A34) so the editor can select and
  // move it: its raw content is wrapped in a `<div>` that carries the anchor.
  // One nested in a div or list, or with nothing to draw, has no anchor and
  // stays verbatim.
  const defaultHtmlBlock = md.renderer.rules.html_block!;
  md.renderer.rules.html_block = (tokens, idx, options, env, slf) => {
    const token = tokens[idx]!;
    const html = defaultHtmlBlock(tokens, idx, options, env, slf);
    if (!token.attrs?.length) return html;
    return `<div${slf.renderAttrs(token)}>\n${html}</div>\n`;
  };

  // markdown-it's own `renderInlineAsText` (which the default `image` rule
  // uses to compute an `<img alt="...">` value, stripping markup per the
  // CommonMark spec) has no `code_inline` case: inline code's content is
  // silently dropped rather than kept as plain text, unlike every other
  // inline token kind (bold/italic markup is similarly stripped, but the text
  // *inside* it still comes through as a nested `text` token -- inline code is
  // a single self-contained token with no nested `text` child, so there's
  // nothing else to fall back to). `![alt with \`code\` in it](src)` would
  // otherwise render as `alt="alt with  in it"`, silently losing the word.
  md.renderer.renderInlineAsText = function (tokens, options, env) {
    let result = '';
    for (const token of tokens) {
      if (token.type === 'code_inline' || token.type === 'math_inline') {
        result += token.content;
      } else if (token.children) {
        result += this.renderInlineAsText(token.children, options, env);
      } else if (
        token.type === 'text' ||
        token.type === 'html_inline' ||
        token.type === 'html_block'
      ) {
        result += token.content;
      } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
        result += '\n';
      }
    }
    return result;
  };

  // markdown-it puts a fence's attributes (its `data-emiljs-anchor`, an authored
  // `{.class}`) on the `<code>` of a plain block, but a highlighter's own
  // `<pre ...>` output is returned as-is with them dropped. Put them on that
  // `<pre>` instead, so a highlighted block is still anchored for the editor.
  const defaultFence = md.renderer.rules.fence!;
  md.renderer.rules.fence = (tokens, idx, options, env, slf) => {
    const token = tokens[idx]!;
    // An extension's fence handler (`build.fences`) runs before the highlighter; a
    // falsy return falls through. Its output replaces the whole `<pre>`, so, like
    // a top-level `{=html}` fence, it sits in a wrapper that carries the block's
    // anchor and authored attributes (a fence nested in a list has none).
    const handler = (env as RenderEnv | undefined)?.fences?.get(
      (token.info.trim().split(/[\s{]/)[0] ?? '').toLowerCase(),
    );
    const custom = handler?.(token.content);
    if (custom) {
      return token.attrs?.length
        ? `<div${slf.renderAttrs(token)}>\n${custom}\n</div>\n`
        : `${custom}\n`;
    }
    const html = defaultFence(tokens, idx, options, env, slf);
    // A plain block is `<pre><code ...attrs>`; only a highlighter's own `<pre` differs.
    if (
      !token.attrs?.length ||
      !html.startsWith('<pre') ||
      html.startsWith('<pre><code')
    ) {
      return html;
    }
    // The highlighter's `<pre>` usually has its own `class` (Shiki's `shiki
    // <theme>`); a second `class` attribute would be ignored by the browser, so
    // fold the authored classes into it instead.
    const authored = token.attrGet('class');
    const open = /^<pre\b[^>]*>/.exec(html)?.[0] ?? '';
    const existing = /\sclass="([^"]*)"/.exec(open);
    if (authored && existing) {
      // `renderAttrs` only reads `attrs`, so a bare object stands in for a Token.
      const rest = {
        attrs: token.attrs!.filter(([name]) => name !== 'class'),
      } as Token;
      const merged = open.replace(
        existing[0],
        ` class="${existing[1]} ${md.utils.escapeHtml(authored)}"`,
      );
      return `<pre${slf.renderAttrs(rest)}${merged.slice('<pre'.length)}${html.slice(open.length)}`;
    }
    return `<pre${slf.renderAttrs(token)}${html.slice('<pre'.length)}`;
  };
  return md;
}

const md = createMarkdownIt();

/**
 * The pluggable transform slot for content core deliberately doesn't bundle
 * a renderer for (DESIGN §5.9, implementation/packages/core.md §5/§8): "core
 * is the minimal base... math/highlighting are emitter hooks... so they can
 * live in separate packages without a contract change." `highlightCode` is
 * the only member so far — see issue #191 for the matching `renderMath` hook
 * (not yet wired to any token; adding one needs `$...$` delimiter detection
 * first, tracked there) and issue #190 for the sanitize-path trust-boundary
 * question a math hook's typical inline-style-heavy output raises.
 *
 * Deliberately renderer-agnostic (`(code, lang) => string`, no bundled
 * highlighter): core takes no position on which highlighter an author uses
 * (issue #23), matching the "minimal core, opt-in everything else" stance.
 */
export interface MarkdownHooks {
  /**
   * Render a fenced code block's content to HTML. Called with the block's
   * raw (unescaped) source and its info-string language tag (`''` when the
   * fence has none). A falsy return falls back to markdown-it's own default
   * (HTML-escaped, unhighlighted) rendering, matching markdown-it's own
   * `options.highlight` contract this delegates to.
   *
   * Unlike DESIGN §5.7's raw-HTML escape hatch, this output is **not**
   * exempted from sanitizing: it goes through the same `sanitize()` pass
   * (below) as everything else, so only already-allowed tags/attributes
   * survive on the untrusted path. A typical highlighter's `<span
   * class="...">` output round-trips fine (`span`/`class` are already
   * generically allowed); anything relying on other attributes (e.g. a
   * `data-line` for line-highlighting) is silently stripped there unless
   * this sanitizer's allowlist is extended for it.
   */
  highlightCode?: (code: string, lang: string) => string | undefined;
  /**
   * Render a `$...$` (`displayMode` false) or `$$...$$` (true) formula, given
   * its TeX source without the delimiters. Return the markup, or `undefined` to
   * leave the source as literal text (a formula that does not parse). Without
   * this hook the delimiters are still recognized but every formula is emitted
   * as its source text, so a deck with no math renderer reads as it always did.
   *
   * Like `highlightCode`, the output is **not** exempt from sanitizing: it must
   * be MathML (SPEC A35) to survive the untrusted path, which drops the tags and
   * attributes of an HTML-span renderer (a span's own `style` is kept, A43).
   */
  renderMath?: RenderMath;
}

export type { RenderMath };

let defaultRenderMath: RenderMath | undefined;

/**
 * Registers the hooks content constructs without a bundled implementation
 * (see `MarkdownHooks`) delegate to. Call with `{}` to clear a previously
 * set hook and restore default (unhighlighted) rendering. This sets the
 * process-wide default on the singleton `md` instance; a host that renders
 * several decks should pass `hooks` to `renderMarkdown`/`emit` instead, which
 * win over this and share nothing between calls.
 */
export function setMarkdownHooks(hooks: MarkdownHooks): void {
  md.set({ highlight: toHighlight(hooks) });
  defaultRenderMath = hooks.renderMath;
}

function toHighlight(hooks: MarkdownHooks): Options['highlight'] {
  return hooks.highlightCode
    ? (code: string, lang: string) => hooks.highlightCode!(code, lang) ?? ''
    : null;
}

// sanitize-html (a Node/CJS module) is loaded lazily, only when the sanitizing
// (untrusted) path is used, so the common trusted path never pulls it in. The
// `node:module` import above is a namespace import, not `{ createRequire }`:
// browser bundlers (Vite, webpack) externalize Node builtins as a stub that
// throws on property access, and a named import gets destructured eagerly at
// module-load time by their CJS interop, defeating the laziness and breaking
// module load entirely for any client-side consumer (e.g. @emiljs/react in a
// browser app) even when sanitize() is never called. Reading the property off
// the namespace object defers the access to inside this function, so it's
// only ever touched on the sanitizing path, matching the comment above.
type SanitizeFn = (html: string, opts: IOptions) => string;
let _sanitize: SanitizeFn | undefined;
function sanitize(html: string): string {
  if (!_sanitize) {
    _sanitize = nodeModule.createRequire(import.meta.url)(
      'sanitize-html',
    ) as SanitizeFn;
  }
  return _sanitize(html, SANITIZE_OPTIONS).replace(
    SPAN_STYLE_STASH_RESTORE,
    '<span$1 style="',
  );
}

// A `<span>`'s `style` is not filtered at all (SPEC A43, issue #214): authors
// style inline text with `[text]{style="..."}`, any property. sanitize-html can
// only filter a `style` per named property, with no "any property" form, so the
// span's value is moved to this attribute before sanitizing (it is allowed on
// `span` alone) and moved back after. The tag in the pattern is real markup:
// sanitize-html escapes `<` in text and `>` in attribute values, so neither can
// forge a match.
const SPAN_STYLE_STASH = 'data-emiljs-span-style';
const SPAN_STYLE_STASH_RESTORE = new RegExp(
  `<span\\b([^>]*?) ${SPAN_STYLE_STASH}="`,
  'g',
);

/**
 * The SVG subset that survives sanitizing (extension system P2: a diagram an
 * extension draws, such as Graphviz's). Only inert shapes and text: no
 * `script`, `style`, `foreignObject`, `image`, `use`, `a`, `animate` or
 * `set`, and no `href` of any kind. `SVG_ATTRIBUTES` are presentation and
 * geometry only (parsed attribute names are lower case, hence `viewbox`).
 */
const SVG_TAGS = [
  'svg',
  'g',
  'title',
  'desc',
  'polygon',
  'polyline',
  'path',
  'ellipse',
  'circle',
  'rect',
  'line',
  'text',
  'tspan',
];
const SVG_ATTRIBUTES = [
  'width',
  'height',
  'viewbox',
  'xmlns',
  'transform',
  'points',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'text-anchor',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'xml:space',
  'role',
  'aria-label',
  'aria-labelledby',
  'aria-hidden',
  'focusable',
];

/**
 * Drops any SVG attribute value that can fetch a resource or run script
 * (`url(...)`, `javascript:`, `data:`): the tag and attribute allowlist alone
 * lets `fill="url(https://...)"` through.
 */
const dropFetchingSvgValues: NonNullable<IOptions['transformTags']>[string] = (
  tagName,
  attribs,
) => ({
  tagName,
  attribs: Object.fromEntries(
    Object.entries(attribs).filter(
      ([, value]) => !/url\s*\(|javascript:|data:/i.test(value),
    ),
  ),
});

/** The inline styles the contextual text toolbar may set on a text block (alignment, and the size scale as a single-digit `em` multiple). */
const TEXT_BLOCK_STYLES = {
  'text-align': [/^(left|right|center)$/],
  'font-size': [/^\d(\.\d+)?em$/],
};

/**
 * The MathML subset that survives sanitizing (issue #190): Pandoc's `mathml`
 * output and hand-written presentation MathML. Deliberately absent: `maction`
 * (interactive), `mglyph`/`malignmark`, `annotation-xml` (embeds arbitrary
 * markup) and every link/handler attribute. `annotation` stays, as it is plain
 * text (the TeX source, which screen readers can use).
 */
const MATHML_TAGS = [
  'math',
  'semantics',
  'annotation',
  'mrow',
  'mi',
  'mn',
  'mo',
  'mtext',
  'mspace',
  'ms',
  'msup',
  'msub',
  'msubsup',
  'mfrac',
  'msqrt',
  'mroot',
  'mover',
  'munder',
  'munderover',
  'mmultiscripts',
  'mprescripts',
  'none',
  'mtable',
  'mtr',
  'mtd',
  'mstyle',
  'mpadded',
  'menclose',
  'merror',
  'mphantom',
];

/** Presentation attributes MathML elements may carry (all inert, no URLs). */
const MATHML_ATTRIBUTES = [
  'display',
  'displaystyle',
  'mathvariant',
  'encoding',
  'stretchy',
  'symmetric',
  'form',
  'fence',
  'separator',
  'accent',
  'accentunder',
  'largeop',
  'movablelimits',
  'lspace',
  'rspace',
  'width',
  'height',
  'depth',
  'linethickness',
  'columnalign',
  'rowalign',
  'columnspacing',
  'rowspacing',
  'columnlines',
  'rowlines',
  'frame',
  'notation',
  'scriptlevel',
  'mathsize',
  'mathcolor',
  'mathbackground',
];

const SANITIZE_OPTIONS: IOptions = {
  allowedTags: [
    ...MATHML_TAGS,
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'blockquote',
    'ul',
    'ol',
    'li',
    'hr',
    'pre',
    'code',
    'em',
    'strong',
    'del',
    'a',
    'img',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    // Table column/row sizing (SPEC A48): `<colgroup><col style="--emiljs-col-w">`.
    'colgroup',
    'col',
    'span',
    'br',
    // `div` (issue #117's fenced-div wrapper) needs `class`/`id` from the
    // existing `'*'` allowedAttributes entry below to survive `--sanitize`.
    'div',
    // `figure`/`figcaption` (issue #83): the other structural wrapper an
    // author or importer needs alongside `div` for arrangement/captioning.
    // `section` is deliberately not in this list: the emitter's own
    // slide-per-`<section>` contract (SPEC, `emit.ts`) means an author- or
    // import-supplied `<section>` inside slide content would be structurally
    // ambiguous with the slide boundary itself, not just an extra tag to
    // allow.
    'figure',
    'figcaption',
    // Definition lists (markdown-it-deflist) and superscript/subscript
    // (markdown-it-sup/-sub): Quarto-parity content, implementation/CONTENT-TYPES.md.
    'dl',
    'dt',
    'dd',
    'sup',
    'sub',
    // Task-list checkboxes (markdown-it-task-lists): rendered disabled, see
    // the `input` allowedAttributes entry below.
    'input',
    // Media embeds (Quarto-parity, implementation/CONTENT-TYPES.md): raw HTML
    // only (DESIGN §5.7's escape hatch) — no markdown syntax authors either.
    // `iframe` carries a real security surface (arbitrary third-party origin,
    // clickjacking, script execution) beyond the other tags here; see the
    // `allowedSchemesByTag`/`transformTags` entries below for its policy.
    'video',
    'source',
    'iframe',
    // Collapsible callouts (SPEC A39): native disclosure, no script.
    'details',
    'summary',
    // Speaker notes (SPEC A42): `::: notes` renders as a hidden `aside`.
    'aside',
    ...SVG_TAGS,
  ],
  allowedAttributes: {
    '*': [
      'class',
      'id',
      'data-step',
      // `at`, `count`, `for` and `reveal` become known `data-step-*` names;
      // anything else under the prefix is the author's own per-step payload.
      'data-step-*',
      // An extension's own attributes, `data-ext-<name>` (SPEC A46). Only the
      // namespace is allowed: the tags and values around them still have to pass.
      'data-ext-*',
      'data-emiljs-anchor',
      'data-emiljs-positioned',
      'data-emiljs-hidden',
      'data-emiljs-placeholder',
      'data-emiljs-placeholder-text',
      'data-callout-appearance',
      'data-callout-icon',
      'data-role',
      'style',
    ],
    details: ['open'],
    aside: ['hidden'],
    // An extension's diagram wrapper: `<figure role="img" aria-label="...">`.
    figure: ['role', 'aria-label'],
    ...Object.fromEntries(SVG_TAGS.map((tag) => [tag, SVG_ATTRIBUTES])),
    a: ['href', 'title'],
    img: ['src', 'alt', 'title'],
    // markdown-it-task-lists always renders `type="checkbox" disabled`
    // (static, read-only content, not an interactive control); `checked` is
    // present only for `- [x]` items.
    input: ['type', 'checked', 'disabled'],
    video: ['src', 'controls', 'autoplay', 'loop', 'muted', 'poster'],
    source: ['src', 'type'],
    ...Object.fromEntries(MATHML_TAGS.map((tag) => [tag, MATHML_ATTRIBUTES])),
    // `sandbox` is listed here so the value `transformTags` (below) forces
    // survives the attribute-name filter this list applies; the author's own
    // `sandbox=` value (if any) is discarded, not merged with it. `allow=` is
    // deliberately not permitted at all — an arbitrary Permissions-Policy
    // string (`allow="camera; microphone; geolocation *"`) is real attack
    // surface with no forced-safe-default equivalent to `sandbox`'s.
    iframe: ['src', 'width', 'height', 'title', 'allowfullscreen', 'sandbox'],
    span: [SPAN_STYLE_STASH],
  },
  // `iframe` embeds an arbitrary third-party origin (issue #187 tracks the
  // background-video/-iframe variant of this same policy): restrict its `src`
  // to `https` (blocks `javascript:`/`data:`/plain `http:`) and force a fixed,
  // non-author-overridable `sandbox` policy via `transformTags` below, rather
  // than trusting the author's own `sandbox=` value or allowing arbitrary
  // origins. `video`/`source` carry no comparable risk (no script execution
  // from an embedded origin) and get no equivalent scheme restriction.
  allowedSchemesByTag: { iframe: ['https'] },
  transformTags: {
    ...Object.fromEntries(
      SVG_TAGS.map((tag) => [tag, dropFetchingSvgValues] as const),
    ),
    span: (tagName, attribs) => {
      const { style, ...rest } = attribs;
      return {
        tagName,
        attribs: style ? { ...rest, [SPAN_STYLE_STASH]: style } : rest,
      };
    },
    iframe: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        sandbox: IFRAME_SANDBOX,
      },
    }),
  },
  // `style` above is allowed only insofar as it matches these properties: a
  // narrow allowlist, not a general style escape hatch. The `--emiljs-pos-*`
  // values (SPEC A13) are always ours (validated and formatted from the
  // author's left/top/width/height attribute values by processAttributeTokens
  // below), never raw CSS passed through verbatim, but the regex keeps the
  // sanitizing path's guarantee intact even if that ever changes. `text-align`
  // on table cells is markdown-it's own GFM-table-alignment output (`| :--- |
  // ---: |`), not author-controlled CSS, so it gets the same narrow-regex
  // treatment rather than being dropped by the general sanitizing pass.
  allowedStyles: {
    '*': {
      '--emiljs-pos-x': [/^-?\d+(\.\d+)?%$/],
      '--emiljs-pos-y': [/^-?\d+(\.\d+)?%$/],
      '--emiljs-pos-w': [/^-?\d+(\.\d+)?%$/],
      '--emiljs-pos-h': [/^-?\d+(\.\d+)?%$/],
      '--emiljs-pos-r': [/^-?\d+(\.\d+)?deg$/],
      '--emiljs-pos-o': [/^(0(\.\d+)?|1(\.0+)?)$/],
      '--emiljs-pos-flip-x': [/^-1$/],
      '--emiljs-pos-flip-y': [/^-1$/],
      '--emiljs-pos-crop-sx': [/^\d+(\.\d+)?$/],
      '--emiljs-pos-crop-sy': [/^\d+(\.\d+)?$/],
      '--emiljs-pos-crop-ox': [/^\d+(\.\d+)?%$/],
      '--emiljs-pos-crop-oy': [/^\d+(\.\d+)?%$/],
      '--emiljs-col-w': [/^\d+(\.\d+)?%$/],
      '--emiljs-row-h': [/^\d+(\.\d+)?$/],
    },
    th: { 'text-align': [/^(left|right|center)$/] },
    td: { 'text-align': [/^(left|right|center)$/] },
    // The contextual text-formatting toolbar's alignment buttons (set via
    // `@emiljs/editor`'s `elementToMarkdown`, as a `markdown-it-attrs`
    // `style="text-align: …"` attribute on the block's own line) -- same
    // narrow-regex treatment as the table cell entries above, not a general
    // style escape hatch. `font-size` is the toolbar's size-scale buttons: a
    // single-digit em multiple (e.g. `1.4em`), never an absolute unit.
    p: TEXT_BLOCK_STYLES,
    h1: TEXT_BLOCK_STYLES,
    h2: TEXT_BLOCK_STYLES,
    h3: TEXT_BLOCK_STYLES,
    h4: TEXT_BLOCK_STYLES,
    h5: TEXT_BLOCK_STYLES,
    h6: TEXT_BLOCK_STYLES,
    blockquote: TEXT_BLOCK_STYLES,
  },
  // Drop <script>/<style> content entirely rather than leaving the text behind.
  nonTextTags: ['script', 'style', 'textarea', 'noscript'],
};

/** Format a position percentage (SPEC A13) as a CSS percentage value. */
function pct(n: number): string {
  return `${n}%`;
}

/** Format a rotation (SPEC A13) as a CSS degrees value. */
function deg(n: number): string {
  return `${n}deg`;
}

/** Format an opacity (SPEC A13) as a CSS unitless value. */
function opacity(n: number): string {
  return `${n}`;
}

/**
 * Resolve a crop rectangle (SPEC A13, issue #209) into the `transform: scale(...)`
 * pivoting around the kept region's own center that `vocabulary.css` applies
 * to the image itself: scaling around that region's own center keeps it fixed
 * in place while the rest of the image zooms away from it symmetrically, so
 * no separate translation is needed. `ox`/`oy` are each `50` (inert, since the
 * matching scale factor is `1`) when that axis has no crop at all, avoiding a
 * division by zero.
 */
function cropTransform(crop: { l: number; t: number; r: number; b: number }): {
  sx: number;
  sy: number;
  ox: number;
  oy: number;
} {
  const { l, t, r, b } = crop;
  return {
    sx: 100 / (100 - l - r),
    sy: 100 / (100 - t - b),
    ox: l + r > 0 ? (100 * l) / (l + r) : 50,
    oy: t + b > 0 ? (100 * t) / (t + b) : 50,
  };
}

/**
 * Build the `--emiljs-pos-*` inline declaration for a block's parsed position
 * (SPEC A13), omitting axes the author didn't set so each keeps its normal
 * in-flow value via the vocabulary CSS's `var(…, auto)` fallback.
 *
 * `flip` (issue #210) is the one axis that isn't emitted as a single
 * `--emiljs-pos-*` property carrying its own authored value verbatim: a
 * mirror is a boolean-per-axis CSS concept (`scaleX(-1)`/`scaleY(-1)`), not a
 * number/unit the vocabulary CSS can derive from an enum string, so
 * `horizontal`/`vertical`/`both` fan out into up to two `-1` custom
 * properties here instead, one per `transform: scale*()` function the
 * vocabulary CSS applies.
 */
function positionStyle(position: ElementPosition): string {
  const decls: string[] = [];
  if (position.x != null) decls.push(`--emiljs-pos-x: ${pct(position.x)}`);
  if (position.y != null) decls.push(`--emiljs-pos-y: ${pct(position.y)}`);
  if (position.w != null) decls.push(`--emiljs-pos-w: ${pct(position.w)}`);
  if (position.h != null) decls.push(`--emiljs-pos-h: ${pct(position.h)}`);
  if (position.r != null) decls.push(`--emiljs-pos-r: ${deg(position.r)}`);
  if (position.o != null) decls.push(`--emiljs-pos-o: ${opacity(position.o)}`);
  if (position.f === 'horizontal' || position.f === 'both') {
    decls.push(`--emiljs-pos-flip-x: -1`);
  }
  if (position.f === 'vertical' || position.f === 'both') {
    decls.push(`--emiljs-pos-flip-y: -1`);
  }
  if (position.c) {
    const { sx, sy, ox, oy } = cropTransform(position.c);
    decls.push(`--emiljs-pos-crop-sx: ${sx}`);
    decls.push(`--emiljs-pos-crop-sy: ${sy}`);
    decls.push(`--emiljs-pos-crop-ox: ${pct(ox)}`);
    decls.push(`--emiljs-pos-crop-oy: ${pct(oy)}`);
  }
  return decls.join('; ');
}

/**
 * The Markdown attribute names authors set (SPEC A13) and the `ElementPosition`
 * field each maps to. Named for readability in source (`left`/`top`/`width`/
 * `height`) rather than matching the internal short field names or the
 * `--emiljs-pos-*` custom-property suffixes 1:1.
 */
const POSITION_ATTRS = {
  left: 'x',
  top: 'y',
  width: 'w',
  height: 'h',
} as const satisfies Record<string, keyof ElementPosition>;

/**
 * `left`/`top` place a block's near edge and may go negative -- a block
 * bleeding off the canvas's top/left edge is exactly as valid as one
 * bleeding off the bottom/right (issue #327), where `width`/`height` alone
 * (uncapped relative to the opposite edge) already let the *far* edge land
 * past 100. `width`/`height` are sizes, which can never be negative, so they
 * keep the original `[0, 100]` bound.
 */
const POSITION_MIN: Record<keyof typeof POSITION_ATTRS, number> = {
  left: -Infinity,
  top: -Infinity,
  width: 0,
  height: 0,
};

/** Attribute names removed when fragments were renamed to steps (SPEC A8). */
const REMOVED_FRAGMENT_ATTRS = [
  'data-fragment',
  'data-fragment-index',
  'fragment-index',
];

/**
 * The bare keys a step element takes (SPEC A8, A45), the `data-step-*`
 * attribute each becomes, and what a valid value looks like. A key on a block
 * that is not a step is left alone, since `at`, `count`, `for` and `reveal` are
 * ordinary words. `for` is checked separately (`isSelectorLike`): core has no
 * DOM to parse a selector against, and a target that resolves to nothing is a
 * runtime warning, not a build error, since the target can be generated.
 */
const STEP_KEYS: Record<string, { attr: string; check: RegExp }> = {
  at: { attr: 'data-step-at', check: /^\d+$/ },
  count: { attr: 'data-step-count', check: /^[1-9]\d*$/ },
  for: { attr: 'data-step-for', check: /^[\s\S]*$/ },
  reveal: { attr: 'data-step-reveal', check: /^none$/ },
};

const STEP_KEY_RULES: Record<string, string> = {
  at: 'must be a non-negative integer',
  count: 'must be a positive integer',
  for: 'must be a CSS selector',
  reveal: 'must be "none"',
};

/** A non-empty string with balanced brackets, parentheses and quotes: what a CSS selector needs at minimum. */
function isSelectorLike(selector: string): boolean {
  if (!selector.trim()) return false;
  const pairs: Record<string, string> = { ']': '[', ')': '(' };
  const stack: string[] = [];
  let quote: string | null = null;
  for (const ch of selector) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '[' || ch === '(') {
      stack.push(ch);
    } else if (ch in pairs && stack.pop() !== pairs[ch]) {
      return false;
    }
  }
  return !quote && stack.length === 0;
}

function hasClass(token: Token, name: string): boolean {
  return (token.attrGet('class') ?? '').split(/\s+/).includes(name);
}

function markStep(token: Token): void {
  if (token.attrGet('data-step') == null && !hasClass(token, 'step')) {
    token.attrSet('data-step', '');
  }
}

/** The index of the token that closes the open token at `open`. */
function closeIndex(tokens: Token[], open: number): number {
  const level = tokens[open]!.level;
  for (let j = open + 1; j < tokens.length; j++) {
    const t = tokens[j]!;
    if (t.nesting === -1 && t.level === level) return j;
  }
  return tokens.length;
}

/** Make each direct item of the list opening at `open` a step. */
function stepListItems(tokens: Token[], open: number): void {
  const itemLevel = tokens[open]!.level + 1;
  const end = closeIndex(tokens, open);
  for (let j = open + 1; j < end; j++) {
    const t = tokens[j]!;
    if (t.type === 'list_item_open' && t.level === itemLevel) markStep(t);
  }
}

const LIST_OPEN = new Set(['bullet_list_open', 'ordered_list_open']);

/**
 * The `.incremental` sugar (issue #185): a list carrying the class makes each
 * of its items a step, and a fenced div carrying it makes each of its direct
 * children a step, except that a list child contributes its items rather than
 * itself, so `::: incremental` around a list and around plain paragraphs both
 * reveal one item at a time. An element the author already marked `.step` keeps
 * its own marking (so `{.step at=2}` still pins a number). The class stays on
 * the element as a styling hook.
 */
function expandIncremental(tokens: Token[]): void {
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (!hasClass(token, 'incremental')) continue;
    if (LIST_OPEN.has(token.type)) {
      stepListItems(tokens, i);
    } else if (token.type === 'container_div_open') {
      const childLevel = token.level + 1;
      const end = closeIndex(tokens, i);
      for (let j = i + 1; j < end; j++) {
        const child = tokens[j]!;
        if (
          child.level !== childLevel ||
          child.nesting === -1 ||
          child.type === 'inline'
        ) {
          continue;
        }
        if (LIST_OPEN.has(child.type)) stepListItems(tokens, j);
        else markStep(child);
      }
    }
  }
}

const REMOVED_FRAGMENT_MESSAGE =
  '`.fragment` was renamed to `.step` (and `data-fragment-index` to `at`, as in `{.step at=2}`)';

/**
 * `markdown-it-attrs` only assigns literal attributes; it has no concept of a
 * magic class or reserved key. This walks every token after parse and:
 * - translates the `.step` shorthand class into `data-step` (SPEC A8), rather
 *   than passing `step` through as a real CSS class, and the bare `at`,
 *   `count`, `for` and `reveal` keys on a step into `data-step-at`,
 *   `data-step-count`, `data-step-for` and `data-step-reveal` (each validated,
 *   and so is its raw `data-step-*` form);
 * - rejects the removed fragment spellings (`.fragment`, `data-fragment`,
 *   `data-fragment-index`, `fragment-index`) with a migration error rather than
 *   letting a stale deck silently stop stepping;
 * - translates `left`/`top`/`width`/`height`/`rotate`/`opacity`/`flip`/`crop`
 *   (SPEC A13) into `data-emiljs-positioned="true"` plus the corresponding
 *   `--emiljs-pos-*` style declarations, rather than passing them through as
 *   literal attributes. Merges with (doesn't overwrite) an author-set `style=` attr:
 *   the author's value is appended after the position declarations, so it
 *   wins on any overlapping property while the rest of the position still
 *   applies (issue #82 plan, decision 5).
 * - translates `placeholder` (SPEC A25) on a text block into
 *   `data-emiljs-placeholder="true"` plus `data-emiljs-placeholder-text`, but
 *   only when the block has no literal content of its own — a block with
 *   both the attribute and real content silently drops the attribute
 *   (content always wins over a prompt that was never cleared). A26 does the
 *   same for an image block (`![alt](){placeholder="…"}`), except
 *   `markdown-it-attrs` attaches that trailing `{...}` to the image token
 *   itself rather than the wrapping paragraph, and emptiness is the image's
 *   `src` rather than its rendered text (its `alt` is real, author-facing
 *   content, independent of placeholder status) — handled in a second pass
 *   below rather than sharing the text-block branch.
 */
function processAttributeTokens(tokens: Token[]): void {
  expandIncremental(tokens);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const classAttr = token.attrGet('class');
    if (classAttr) {
      const classes = classAttr.split(/\s+/).filter(Boolean);
      if (classes.includes('fragment')) {
        throw new Error(REMOVED_FRAGMENT_MESSAGE);
      }
      const stepIndex = classes.indexOf('step');
      if (stepIndex !== -1) {
        classes.splice(stepIndex, 1);
        token.attrSet('data-step', '');
        if (classes.length) {
          token.attrSet('class', classes.join(' '));
        } else {
          // `classAttr` was truthy, so `token.attrs` is known to exist and
          // contain a `class` entry to remove.
          const attrs = token.attrs!;
          attrs.splice(
            attrs.findIndex(([name]) => name === 'class'),
            1,
          );
        }
      }
    }

    for (const removed of REMOVED_FRAGMENT_ATTRS) {
      if (token.attrGet(removed) != null) {
        throw new Error(REMOVED_FRAGMENT_MESSAGE);
      }
    }

    const isStep = token.attrGet('data-step') != null;
    for (const [key, { attr, check }] of Object.entries(STEP_KEYS)) {
      const bare = isStep ? token.attrGet(key) : null;
      if (bare != null) {
        token.attrSet(attr, bare);
        const attrs = token.attrs!;
        attrs.splice(
          attrs.findIndex(([name]) => name === key),
          1,
        );
      }
      const value = token.attrGet(attr);
      if (value != null && !check.test(value)) {
        throw new Error(`${key} ${STEP_KEY_RULES[key]}, got "${value}"`);
      }
    }
    const stepFor = token.attrGet('data-step-for');
    if (stepFor != null && !isSelectorLike(stepFor)) {
      throw new Error(`for must be a CSS selector, got "${stepFor}"`);
    }

    const position: ElementPosition = {};
    let hasPosition = false;
    for (const attr of Object.keys(
      POSITION_ATTRS,
    ) as (keyof typeof POSITION_ATTRS)[]) {
      const field = POSITION_ATTRS[attr];
      const raw = token.attrGet(attr);
      if (raw == null) continue;
      const n = Number(raw);
      const min = POSITION_MIN[attr];
      if (!Number.isFinite(n) || n < min || n > 100) {
        const range = min === 0 ? '0-100' : 'at most 100';
        throw new Error(`${attr} must be a number (${range}), got "${raw}"`);
      }
      position[field] = n;
      hasPosition = true;
      const attrs = token.attrs!;
      attrs.splice(
        attrs.findIndex(([name]) => name === attr),
        1,
      );
    }

    const rotateAttr = token.attrGet('rotate');
    if (rotateAttr != null) {
      const n = Number(rotateAttr);
      if (!Number.isFinite(n)) {
        throw new Error(
          `rotate must be a number (degrees), got "${rotateAttr}"`,
        );
      }
      position.r = n;
      hasPosition = true;
      const attrs = token.attrs!;
      attrs.splice(
        attrs.findIndex(([name]) => name === 'rotate'),
        1,
      );
    }
    const opacityAttr = token.attrGet('opacity');
    if (opacityAttr != null) {
      const n = Number(opacityAttr);
      if (!Number.isFinite(n) || n < 0 || n > 1) {
        throw new Error(`opacity must be a number (0-1), got "${opacityAttr}"`);
      }
      position.o = n;
      hasPosition = true;
      const attrs = token.attrs!;
      attrs.splice(
        attrs.findIndex(([name]) => name === 'opacity'),
        1,
      );
    }
    const flipAttr = token.attrGet('flip');
    if (flipAttr != null) {
      if (
        flipAttr !== 'horizontal' &&
        flipAttr !== 'vertical' &&
        flipAttr !== 'both'
      ) {
        throw new Error(
          `flip must be "horizontal", "vertical", or "both", got "${flipAttr}"`,
        );
      }
      position.f = flipAttr;
      hasPosition = true;
      const attrs = token.attrs!;
      attrs.splice(
        attrs.findIndex(([name]) => name === 'flip'),
        1,
      );
    }
    const cropAttr = token.attrGet('crop');
    if (cropAttr != null) {
      const parts = cropAttr.split(',').map(Number);
      if (
        parts.length !== 4 ||
        parts.some((n) => !Number.isFinite(n) || n < 0 || n > 100)
      ) {
        throw new Error(
          `crop must be four comma-separated numbers (0-100), got "${cropAttr}"`,
        );
      }
      const [l, t, r, b] = parts as [number, number, number, number];
      if (l + r >= 100 || t + b >= 100) {
        throw new Error(
          `crop insets must leave part of the image visible (left+right and top+bottom must each be below 100), got "${cropAttr}"`,
        );
      }
      position.c = { l, t, r, b };
      hasPosition = true;
      const attrs = token.attrs!;
      attrs.splice(
        attrs.findIndex(([name]) => name === 'crop'),
        1,
      );
    }

    // `locked` (issue #172) is an editor-only hint (the editor refuses to
    // move/edit/delete a locked block); it has no rendered meaning, so it is
    // stripped here rather than leaking into the output as a stray attribute.
    if (token.attrGet('locked') != null) {
      const attrs = token.attrs!;
      attrs.splice(
        attrs.findIndex(([name]) => name === 'locked'),
        1,
      );
    }

    // `hidden` (issue #173) marks a block as not shown: it becomes
    // `data-emiljs-hidden="true"`, which base.css turns into
    // `visibility: hidden` so the block keeps its box and nothing reflows.
    const hiddenAttr = token.attrGet('hidden');
    if (hiddenAttr != null) {
      const attrs = token.attrs!;
      attrs.splice(
        attrs.findIndex(([name]) => name === 'hidden'),
        1,
      );
      if (hiddenAttr === 'true') token.attrSet('data-emiljs-hidden', 'true');
    }

    if (hasPosition) {
      token.attrSet('data-emiljs-positioned', 'true');
      const posStyle = positionStyle(position);
      const authorStyle = token.attrGet('style');
      token.attrSet(
        'style',
        authorStyle ? `${posStyle}; ${authorStyle}` : posStyle,
      );
    }

    const placeholderAttr = token.attrGet('placeholder');
    if (placeholderAttr != null) {
      const attrs = token.attrs!;
      attrs.splice(
        attrs.findIndex(([name]) => name === 'placeholder'),
        1,
      );
      const inlineToken = tokens[i + 1];
      // `inline.content` is the token's raw (pre-children-parse) source text,
      // which still includes the literal `{...}` attribute syntax when the
      // block has no other content (markdown-it-attrs strips it from the
      // parsed `children` text, not from `.content` itself) — check the
      // rendered children text instead, the same text the renderer emits.
      const isEmpty =
        inlineToken?.type === 'inline' &&
        (inlineToken.children ?? [])
          .map((child) => child.content)
          .join('')
          .trim() === '';
      if (isEmpty) {
        token.attrSet('data-emiljs-placeholder', 'true');
        token.attrSet('data-emiljs-placeholder-text', placeholderAttr);
      }
    }

    // A26: `markdown-it-attrs` attaches a trailing `{...}` directly after an
    // image (`![alt](){placeholder="…"}`) to the image token itself, not to
    // the wrapping paragraph — unlike the text-block case above, so this
    // can't share that branch. Scan this block's inline children (if any)
    // for an image carrying `placeholder`.
    if (token.type === 'inline') {
      for (const child of token.children ?? []) {
        if (child.type !== 'image') continue;
        const imagePlaceholderAttr = child.attrGet('placeholder');
        if (imagePlaceholderAttr == null) continue;
        const childAttrs = child.attrs!;
        childAttrs.splice(
          childAttrs.findIndex(([name]) => name === 'placeholder'),
          1,
        );
        // Emptiness is the image's `src`, not its `alt`: `alt` is real,
        // author-facing content (the prompt shown as placeholder chrome is
        // the separate `placeholder=` value), so a non-empty `alt` must not
        // itself disqualify the placeholder.
        if (!child.attrGet('src')) {
          child.attrSet('data-emiljs-placeholder', 'true');
          child.attrSet('data-emiljs-placeholder-text', imagePlaceholderAttr);
        }
      }
    }
  }
}

/**
 * Wraps an image-only paragraph (A26's "paragraph whose sole content is a
 * Markdown image") immediately followed by a `{.caption}`-marked paragraph
 * into a single `<figure>`/`<figcaption>` top-level block (SPEC A29, issue
 * #85). `.caption` is consumed -- stripped from the resulting figcaption's
 * own class list, the same substitution A13/A25 already perform for their
 * own attribute keys -- rather than passed through as a literal class, since
 * its whole job here is to mark which of the two paragraphs is the caption,
 * not to style it. `alt` (on the image itself) and the figcaption text are
 * deliberately different, unmerged things: `alt` keeps describing the image
 * for assistive tech exactly as before this wrapping existed, while the
 * figcaption is the sighted, displayed caption -- a block carrying only one
 * of the two is just as valid as one carrying both.
 *
 * Runs before `processAttributeTokens`/`attachBlockAnchors`: the merged
 * `<figure>` becomes the one top-level, anchored block (A12) in the image
 * paragraph's place, with the `<figcaption>` nested one level deeper and not
 * anchored itself, the same rule A12 already applies to list items and
 * blockquote children.
 */
function wrapImageCaptions(tokens: Token[]): void {
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i]!;
    if (open.type !== 'paragraph_open') continue;
    const inline = tokens[i + 1];
    const close = tokens[i + 2];
    if (inline?.type !== 'inline' || close?.type !== 'paragraph_close') {
      continue;
    }
    const content = (inline.children ?? []).filter(
      (child) => !(child.type === 'text' && child.content.trim() === ''),
    );
    if (content.length !== 1 || content[0]!.type !== 'image') continue;

    const captionOpen = tokens[i + 3];
    if (
      captionOpen?.type !== 'paragraph_open' ||
      captionOpen.level !== open.level
    ) {
      continue;
    }
    const captionClassAttr = captionOpen.attrGet('class');
    const classes = captionClassAttr
      ? captionClassAttr.split(/\s+/).filter(Boolean)
      : [];
    const captionIdx = classes.indexOf('caption');
    if (captionIdx === -1) continue;
    const captionInline = tokens[i + 4];
    const captionClose = tokens[i + 5];
    if (
      captionInline?.type !== 'inline' ||
      captionClose?.type !== 'paragraph_close'
    ) {
      continue;
    }

    classes.splice(captionIdx, 1);
    if (classes.length) {
      captionOpen.attrSet('class', classes.join(' '));
    } else {
      // `captionClassAttr` was truthy, so `captionOpen.attrs` is known to
      // exist and contain a `class` entry to remove.
      const attrs = captionOpen.attrs!;
      attrs.splice(
        attrs.findIndex(([name]) => name === 'class'),
        1,
      );
    }

    const innerLevel = open.level + 1;
    const figureMapEnd = captionOpen.map?.[1];
    open.type = 'figure_open';
    open.tag = 'figure';
    inline.level = innerLevel;
    captionOpen.type = 'figcaption_open';
    captionOpen.tag = 'figcaption';
    captionOpen.level = innerLevel;
    captionInline.level = innerLevel;
    captionClose.type = 'figcaption_close';
    captionClose.tag = 'figcaption';
    captionClose.level = innerLevel;
    close.type = 'figure_close';
    close.tag = 'figure';
    if (open.map && figureMapEnd != null) {
      open.map = [open.map[0], figureMapEnd];
    }
    // `close` (the image paragraph's own close token, originally the third of
    // these six tokens) needs to move to the end -- `<figcaption>` nests
    // *inside* `<figure>`, so `</figure>` comes after `</figcaption>`, not
    // before `<figcaption>` the way the image paragraph's own close token was
    // originally positioned.
    tokens.splice(i + 2, 1);
    tokens.splice(i + 5, 0, close);
  }
}

const CALLOUT_TITLES = {
  note: 'Note',
  tip: 'Tip',
  warning: 'Warning',
  caution: 'Caution',
  important: 'Important',
} as const;
const CALLOUT_APPEARANCES = ['default', 'simple', 'minimal'] as const;

/** Deck-wide callout defaults (the `callout-appearance`/`callout-icon` document keys, SPEC A39). */
export interface CalloutDefaults {
  appearance?: (typeof CALLOUT_APPEARANCES)[number];
  icon?: boolean;
}

/**
 * How speaker notes (`::: notes`, SPEC A42) are emitted: `hidden` (the
 * default) keeps them in the DOM behind the `hidden` attribute, `shown` renders
 * them on the slide (the `show-notes` document key), `stripped` leaves them out
 * of the output entirely (`notes: false`).
 */
export type NotesMode = 'hidden' | 'shown' | 'stripped';

/** Deck-wide render defaults: the callout keys (SPEC A39) and the notes mode (SPEC A42). */
export interface RenderDefaults extends CalloutDefaults {
  notes?: NotesMode;
}

/** The deck-wide render defaults a document's frontmatter sets, shared by every renderer. */
export function renderDefaults(frontmatter: {
  'callout-appearance'?: CalloutDefaults['appearance'];
  'callout-icon'?: boolean;
  notes?: boolean;
  'show-notes'?: boolean;
}): RenderDefaults {
  return {
    appearance: frontmatter['callout-appearance'],
    icon: frontmatter['callout-icon'],
    notes:
      frontmatter.notes === false
        ? 'stripped'
        : frontmatter['show-notes']
          ? 'shown'
          : 'hidden',
  };
}

/**
 * Speaker notes (SPEC A42): a fenced div with the class `notes` becomes
 * `<aside class="emiljs-notes" hidden>`, Quarto's and reveal.js's `.notes`
 * syntax. The `notes` class is replaced by `emiljs-notes` (other authored
 * classes stay); `hidden` is left off when the deck shows its notes, and in
 * `stripped` mode the block is removed along with its content.
 *
 * Only `renderMarkdown` runs this, like `transformCallouts`: the editor's
 * inspection and anchor token streams see the authored div.
 */
function transformNotes(tokens: Token[], mode: NotesMode): void {
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i]!;
    if (open.type !== 'container_div_open') continue;
    const classes = (open.attrGet('class') ?? '').split(/\s+/).filter(Boolean);
    if (!classes.includes('notes')) continue;
    let close = -1;
    for (let j = i + 1; j < tokens.length; j++) {
      if (
        tokens[j]!.type === 'container_div_close' &&
        tokens[j]!.level === open.level
      ) {
        close = j;
        break;
      }
    }
    if (close === -1) continue;
    if (mode === 'stripped') {
      tokens.splice(i, close - i + 1);
      i--;
      continue;
    }
    open.tag = 'aside';
    tokens[close]!.tag = 'aside';
    open.attrSet(
      'class',
      classes.map((c) => (c === 'notes' ? 'emiljs-notes' : c)).join(' '),
    );
    // `hidden="hidden"`, not a bare `hidden`: sanitize-html drops an empty-valued
    // `hidden` and the notes would then show on the sanitizing path.
    if (mode === 'hidden') open.attrSet('hidden', 'hidden');
  }
}

/**
 * Quarto's callouts (SPEC A39, issue #266): a fenced div whose class is
 * `callout-note|tip|warning|caution|important` gets a generated title element
 * as its first child and its `title`/`collapse`/`appearance`/`icon` attributes
 * consumed, the same attribute-to-semantics substitution A13/A25 perform.
 *
 * - Title: the `title` attribute, else the div's first-child heading (removed
 *   from the body, as Quarto does), else the type's name. Rendered as
 *   `<div class="callout-title">`.
 * - `collapse="true"|"false"`: the div becomes a `<details>` (closed/`open`)
 *   and the title a `<summary>`, so it works with no script.
 * - `appearance` (`default|simple|minimal`, or the deck default): emitted as
 *   `data-callout-appearance` when not `default`. `icon="false"` (or the deck
 *   default): emitted as `data-callout-icon="false"`. Themes style both.
 * - A `minimal` callout with no explicit title and no `collapse` has no title
 *   element, matching Quarto.
 *
 * Only `renderMarkdown` runs this: the inspection/anchor token streams keep the
 * authored heading so the editor can still map and edit it.
 */
function transformCallouts(tokens: Token[], defaults: CalloutDefaults): void {
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i]!;
    if (open.type !== 'container_div_open') continue;
    const classes = (open.attrGet('class') ?? '').split(/\s+/);
    const type = (
      Object.keys(CALLOUT_TITLES) as (keyof typeof CALLOUT_TITLES)[]
    ).find((t) => classes.includes(`callout-${t}`));
    if (!type) continue;
    const take = (name: string): string | null => {
      const value = open.attrGet(name);
      if (value != null) {
        const attrs = open.attrs!;
        attrs.splice(
          attrs.findIndex(([n]) => n === name),
          1,
        );
      }
      return value;
    };
    const titleAttr = take('title');
    const collapse = take('collapse');
    const appearanceAttr = take('appearance');
    const iconAttr = take('icon');
    if (collapse != null && collapse !== 'true' && collapse !== 'false') {
      throw new Error(`collapse must be "true" or "false", got "${collapse}"`);
    }
    if (
      appearanceAttr != null &&
      !(CALLOUT_APPEARANCES as readonly string[]).includes(appearanceAttr)
    ) {
      throw new Error(
        `appearance must be one of ${CALLOUT_APPEARANCES.join(', ')}, got "${appearanceAttr}"`,
      );
    }
    if (iconAttr != null && iconAttr !== 'true' && iconAttr !== 'false') {
      throw new Error(`icon must be "true" or "false", got "${iconAttr}"`);
    }
    const appearance = appearanceAttr ?? defaults.appearance ?? 'default';
    const icon =
      iconAttr != null ? iconAttr === 'true' : (defaults.icon ?? true);
    if (appearance !== 'default') {
      open.attrSet('data-callout-appearance', appearance);
    }
    if (!icon) open.attrSet('data-callout-icon', 'false');

    let close = -1;
    for (let j = i + 1; j < tokens.length; j++) {
      if (
        tokens[j]!.type === 'container_div_close' &&
        tokens[j]!.level === open.level
      ) {
        close = j;
        break;
      }
    }
    if (close === -1) continue;

    // The first-child heading is the title unless a `title` attribute wins.
    let titleInline: Token | undefined;
    const first = tokens[i + 1];
    if (
      titleAttr == null &&
      first?.type === 'heading_open' &&
      first.level === open.level + 1
    ) {
      titleInline = tokens[i + 2];
      tokens.splice(i + 1, 3);
      close -= 3;
    }
    const hasTitle = titleAttr != null || titleInline != null;
    const collapsible = collapse != null;
    if (collapsible) {
      open.tag = 'details';
      tokens[close]!.tag = 'details';
      if (collapse === 'false') open.attrSet('open', '');
    }
    if (!hasTitle && !collapsible && appearance === 'minimal') continue;

    if (!titleInline) {
      titleInline = md.parseInline(titleAttr ?? CALLOUT_TITLES[type], {})[0]!;
    }
    const tag = collapsible ? 'summary' : 'div';
    const level = open.level + 1;
    const titleOpen = new Token('callout_title_open', tag, 1);
    titleOpen.attrSet('class', 'callout-title');
    titleOpen.block = true;
    titleOpen.level = level;
    titleInline.level = level + 1;
    const titleClose = new Token('callout_title_close', tag, -1);
    titleClose.block = true;
    titleClose.level = level;
    tokens.splice(i + 1, 0, titleOpen, titleInline, titleClose);
  }
}

/**
 * Table column widths and row heights (SPEC A48, issue #580): a fenced div
 * whose only block child is a pipe table may carry `col-widths` and
 * `row-heights`, each a list of percentages written space-separated
 * (`"49 35 16"`; commas and square brackets are read too, so Quarto's
 * `[49,35,16]` form works). Both are consumed from the div (never emitted
 * literally, the substitution A13/A39 perform). Widths become a `<colgroup>`
 * of `<col>`s carrying `--emiljs-col-w`, heights a unitless `--emiljs-row-h`
 * (percent of the table's height) on each `<tr>`; the lists are normalized to
 * total 100. `col-widths="auto"` or `"false"` means no widths.
 */
function parseSizeList(name: string, value: string, count: number): number[] {
  const body = value
    .trim()
    .replace(/^\[([^\]]*)\]$/, '$1')
    .trim();
  const parts = body === '' ? [] : body.split(/[\s,]+/);
  const nums = parts.map(Number);
  if (!nums.length || nums.some((n) => !Number.isFinite(n) || n <= 0)) {
    throw new Error(
      `${name} must be a list of positive numbers like "49 35 16", got "${value}"`,
    );
  }
  if (nums.length !== count) {
    throw new Error(
      `${name} has ${nums.length} values but the table has ${count}`,
    );
  }
  const total = nums.reduce((a, b) => a + b, 0);
  return nums.map((n) => Math.round((n / total) * 1e6) / 1e4);
}

function transformTableSizing(tokens: Token[]): void {
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i]!;
    if (open.type !== 'container_div_open') continue;
    const take = (name: string): string | null => {
      const value = open.attrGet(name);
      if (value != null) {
        const attrs = open.attrs!;
        attrs.splice(
          attrs.findIndex(([n]) => n === name),
          1,
        );
      }
      return value;
    };
    const colAttr = take('col-widths');
    const rowAttr = take('row-heights');
    if (colAttr == null && rowAttr == null) continue;
    const noCols = colAttr != null && /^\s*(auto|false)\s*$/.test(colAttr);
    if ((colAttr == null || noCols) && rowAttr == null) continue;

    let close = -1;
    for (let j = i + 1; j < tokens.length; j++) {
      if (
        tokens[j]!.type === 'container_div_close' &&
        tokens[j]!.level === open.level
      ) {
        close = j;
        break;
      }
    }
    const table = tokens[i + 1];
    const tableClose = tokens[close - 1];
    const soleTable =
      close !== -1 &&
      table?.type === 'table_open' &&
      tableClose?.type === 'table_close' &&
      !tokens
        .slice(i + 2, close - 1)
        .some((t) => t.type === 'table_close' && t.level === table.level);
    if (!soleTable) {
      throw new Error(
        'col-widths and row-heights need a fenced div whose only content is a table',
      );
    }
    const inTable = tokens.slice(i + 1, close);
    const rows = inTable.filter((t) => t.type === 'tr_open');
    // Columns are the cells of the first row (the header row).
    let cellCount = 0;
    for (let j = inTable.indexOf(rows[0]!) + 1; j < inTable.length; j++) {
      const t = inTable[j]!;
      if (t.type === 'tr_close') break;
      if (t.type === 'th_open' || t.type === 'td_open') cellCount++;
    }

    if (colAttr != null && !noCols) {
      const widths = parseSizeList('col-widths', colAttr, cellCount);
      const group = new Token('colgroup_open', 'colgroup', 1);
      group.block = true;
      group.level = table.level + 1;
      const cols = widths.map((w) => {
        const col = new Token('col', 'col', 0);
        col.block = true;
        col.level = table.level + 2;
        col.attrSet('style', `--emiljs-col-w: ${w}%`);
        return col;
      });
      const groupClose = new Token('colgroup_close', 'colgroup', -1);
      groupClose.block = true;
      groupClose.level = table.level + 1;
      tokens.splice(i + 2, 0, group, ...cols, groupClose);
    }
    if (rowAttr != null) {
      const heights = parseSizeList('row-heights', rowAttr, rows.length);
      rows.forEach((tr, k) =>
        tr.attrSet('style', `--emiljs-row-h: ${heights[k]}`),
      );
    }
  }
}

/**
 * Quarto's tabsets (SPEC A40): a fenced div with the class `panel-tabset`
 * splits at the headings of its first direct-child heading level, and each
 * heading plus the content up to the next one is wrapped in a generated
 * `<div class="emiljs-tabpanel">`. The heading stays inside its panel, so with
 * no script (or in print) the tabset reads as stacked, headed sections; the
 * runtime turns the headings into a tablist. Content before the first heading
 * stays where it is, and a tabset with no heading is an ordinary div. Headings
 * of other levels, and those inside nested divs (including nested tabsets), are
 * panel content.
 *
 * Only `renderMarkdown` runs this, like `transformCallouts`: the editor's
 * inspection and anchor token streams see the authored structure.
 */
function transformTabsets(tokens: Token[]): void {
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i]!;
    if (open.type !== 'container_div_open') continue;
    if (!(open.attrGet('class') ?? '').split(/\s+/).includes('panel-tabset')) {
      continue;
    }
    let close = -1;
    for (let j = i + 1; j < tokens.length; j++) {
      if (
        tokens[j]!.type === 'container_div_close' &&
        tokens[j]!.level === open.level
      ) {
        close = j;
        break;
      }
    }
    if (close === -1) continue;

    const level = open.level + 1;
    const headings: number[] = [];
    let tag: string | undefined;
    for (let j = i + 1; j < close; j++) {
      const token = tokens[j]!;
      if (token.type !== 'heading_open' || token.level !== level) continue;
      tag ??= token.tag;
      if (token.tag === tag) headings.push(j);
    }
    // Back to front, so the indices still to be visited stay valid.
    let end = close;
    for (const start of headings.reverse()) {
      const panelClose = new Token('tabpanel_close', 'div', -1);
      panelClose.block = true;
      panelClose.level = level;
      const panelOpen = new Token('tabpanel_open', 'div', 1);
      panelOpen.attrSet('class', 'emiljs-tabpanel');
      panelOpen.block = true;
      panelOpen.level = level;
      tokens.splice(end, 0, panelClose);
      tokens.splice(start, 0, panelOpen);
      end = start;
    }
  }
}

/**
 * Retags `~~strikethrough~~`'s `s_open`/`s_close` tokens from `<s>`
 * (markdown-it's default) to `<del>`: GFM/Pandoc strikethrough is
 * semantically "deleted text", `<del>` is the matching HTML element, and it
 * reuses the sanitizer's existing `del` allow-list entry instead of adding a
 * second, near-duplicate tag. Recurses into `token.children` because
 * `s_open`/`s_close` are inline tokens nested under a block's `inline` token,
 * not top-level in the array `md.parse()` returns.
 */
function retagStrikethrough(tokens: Token[]): void {
  for (const token of tokens) {
    if (
      token.tag === 's' &&
      (token.type === 's_open' || token.type === 's_close')
    ) {
      token.tag = 'del';
    }
    if (token.children) retagStrikethrough(token.children);
  }
}

/**
 * Tags recurring, nameable content with `data-role` (Grammar of Slides,
 * phase 1): the same name an author's content lands in (by position or
 * element type, no new Markdown syntax) is also the CSS hook a theme styles
 * it through (`[data-role="…"]`, mirroring `data-variant`'s "populate vs.
 * locate" pattern). Positional inference (`title`/`subtitle`) is soft: an
 * author who doesn't want a heading/paragraph treated this way always has
 * the raw-HTML escape hatch, since this only tags markdown-it's own
 * heading/paragraph/blockquote tokens, never rewrites content.
 *
 * - `title`: the slide's first top-level heading, but only on a
 *   `title`/`section`-variant slide (an ordinary heading elsewhere stays a
 *   plain `h1`-`h6`, no role).
 * - `subtitle`: the top-level paragraph immediately following that heading,
 *   if any.
 * - `quote`: every top-level blockquote.
 * - `attribution`: a blockquote's own last top-level paragraph, but only
 *   when the blockquote has more than one paragraph (a single-paragraph
 *   blockquote is quote text, not an attribution of it).
 */
function attachContentRoles(tokens: Token[], variant: string | null): void {
  const variants = variant ? variant.split(' ') : [];
  const isHeroVariant =
    variants.includes('title') || variants.includes('section');

  let titleTagged = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token.level !== 0) continue;

    if (
      isHeroVariant &&
      !titleTagged &&
      token.type === 'heading_open' &&
      token.nesting === 1
    ) {
      token.attrSet('data-role', 'title');
      titleTagged = true;
      // Skip past this heading's inline content and its `heading_close` to
      // reach the next top-level token (markdown-it emits
      // `heading_open, inline, heading_close` as a triple).
      const closeIdx = tokens.findIndex(
        (t, k) => k > i && t.type === 'heading_close' && t.level === 0,
      );
      const next = closeIdx !== -1 ? tokens[closeIdx + 1] : undefined;
      if (next?.type === 'paragraph_open' && next.level === 0) {
        next.attrSet('data-role', 'subtitle');
      }
      continue;
    }

    if (token.type === 'blockquote_open' && token.nesting === 1) {
      token.attrSet('data-role', 'quote');
      const childLevel = token.level + 1;
      let lastParagraphOpen: Token | undefined;
      let paragraphCount = 0;
      for (let j = i + 1; j < tokens.length; j++) {
        const child = tokens[j]!;
        if (child.type === 'blockquote_close' && child.level === token.level)
          break;
        if (child.type === 'paragraph_open' && child.level === childLevel) {
          paragraphCount++;
          lastParagraphOpen = child;
        }
      }
      if (paragraphCount > 1 && lastParagraphOpen) {
        lastParagraphOpen.attrSet('data-role', 'attribution');
      }
    }
  }
}

/** A slide's top-level block, anchored by source line range (contract SPEC A12). */
export interface BlockAnchor {
  /** Positional, slide-scoped id (`b0`, `b1`, …), in source order. */
  anchor: string;
  /** 0-based, inclusive-exclusive source line range within the slide body. */
  startLine: number;
  endLine: number;
}

/**
 * Tag each top-level block token with `data-emiljs-anchor` (SPEC A12) and
 * return the anchor/line-range map, so the DOM (via the attribute) and the
 * parsed model (via this return value) agree on the same positional ids.
 * "Top-level" is markdown-it's `level === 0`: a block directly inside the
 * slide body, not nested in a list/blockquote/table. Position attributes
 * (SPEC A13) are handled earlier, in `processAttributeTokens`, since they're
 * authored inline on the token itself rather than looked up by anchor.
 */
function attachBlockAnchors(tokens: Token[]): BlockAnchor[] {
  const blocks: BlockAnchor[] = [];
  for (const token of tokens) {
    if (!isAnchoredBlock(token)) continue;
    const anchor = `b${blocks.length}`;
    token.attrSet('data-emiljs-anchor', anchor);
    blocks.push({ anchor, startLine: token.map![0], endLine: token.map![1] });
  }
  return blocks;
}

/** Whether `token` opens a top-level block that gets a `data-emiljs-anchor` (SPEC A12). */
function isAnchoredBlock(token: Token): boolean {
  // Raw HTML blocks (the DESIGN §5.7 trust-boundary escape hatch) render
  // their content verbatim, with no element of their own to attach an
  // attribute to, so a visible one (a `{=html}` fence or a bare block such as
  // an `<iframe>`) renders inside an anchored wrapper `<div>`. One with
  // nothing to see (a comment, a `<style>`) stays verbatim and unanchored.
  if (token.type === 'html_block' && isInvisibleHtml(token.content)) {
    return false;
  }
  return token.level === 0 && token.nesting !== -1 && !!token.map;
}

/** Whether a raw HTML block draws nothing: empty, only comments, or a `<style>`/`<script>`/`<link>`/`<meta>`/`<template>` block. */
function isInvisibleHtml(content: string): boolean {
  const rest = content.replace(/<!--[\s\S]*?-->/g, '').trim();
  return rest === '' || /^<(style|script|link|meta|template)\b/i.test(rest);
}

/**
 * Render a slide's Markdown body to a contract-content HTML string. `variant`
 * is the slide's own `data-variant` value (`slideVariant`'s return, threaded
 * straight through by both renderers), consulted only for the `title`-role's
 * variant-scoped positional inference (`attachContentRoles`); it is not
 * otherwise rendered here (the `<section>` itself already carries it).
 * `hooks` apply to this call only and win, member by member, over the ones
 * `setMarkdownHooks` registered; nothing is written to shared state.
 * `extensions` is a registry from `createExtensionRegistry` (SPEC A46): its
 * fence handlers run before the highlighter, its hooks sit below `hooks` (which
 * still win, member by member), its markdown-it installers get a private parser
 * and its `transformHtml` steps run last, before the sanitizer, so on the
 * untrusted path all extension output is sanitized like everything else.
 */
export function renderMarkdown(
  source: string,
  doSanitize: boolean,
  variant: string | null = null,
  hooks?: MarkdownHooks,
  callouts: RenderDefaults = {},
  extensions?: ExtensionRegistry,
): string {
  const parser = extensions ? markdownFor(extensions) : md;
  const effective: MarkdownHooks | undefined = extensions
    ? {
        ...extensions.hooks,
        ...(hooks?.highlightCode && { highlightCode: hooks.highlightCode }),
        ...(hooks?.renderMath && { renderMath: hooks.renderMath }),
      }
    : hooks;
  const tokens = parser.parse(source, {});
  wrapImageCaptions(tokens);
  transformCallouts(tokens, callouts);
  transformTableSizing(tokens);
  transformTabsets(tokens);
  processAttributeTokens(tokens);
  // After `processAttributeTokens`, which consumes an authored `hidden` (SPEC
  // A13) and would drop the one set here.
  transformNotes(tokens, callouts.notes ?? 'hidden');
  retagStrikethrough(tokens);
  attachBlockAnchors(tokens);
  attachContentRoles(tokens, variant);
  // The shared parser carries the `setMarkdownHooks` default in its own options;
  // a private one is built without it, so it is carried over here.
  const options = {
    ...parser.options,
    highlight: effective?.highlightCode
      ? toHighlight(effective)
      : md.options.highlight,
  };
  const env: RenderEnv = {
    renderMath: effective?.renderMath ?? defaultRenderMath,
  };
  if (extensions?.fences.size) env.fences = extensions.fences;
  let html = parser.renderer.render(tokens, options, env);
  for (const transform of extensions?.transforms ?? []) html = transform(html);
  return doSanitize ? sanitize(html) : html;
}

// A deck that enables an extension with a `markdownIt` installer gets a private
// parser (the installer's rules must not leak into the shared one or into another
// deck). One per registry, built on first use.
const privateParsers = new WeakMap<ExtensionRegistry, MarkdownIt>();
function markdownFor(extensions: ExtensionRegistry): MarkdownIt {
  if (!extensions.markdownIt.length) return md;
  let parser = privateParsers.get(extensions);
  if (!parser) {
    parser = createMarkdownIt();
    for (const install of extensions.markdownIt) install(parser);
    privateParsers.set(extensions, parser);
  }
  return parser;
}

/**
 * The block anchor/line-range map for a slide body (contract SPEC A12). Pass the
 * deck's `extensions` registry so the blocks are computed from the same token
 * stream `renderMarkdown` renders (an extension's `markdownIt` rules apply).
 */
export function blockAnchors(
  source: string,
  extensions?: ExtensionRegistry,
): BlockAnchor[] {
  const tokens = (extensions ? markdownFor(extensions) : md).parse(source, {});
  wrapImageCaptions(tokens);
  processAttributeTokens(tokens);
  return attachBlockAnchors(tokens);
}

/** An image in a slide body, with the source lines it sits on. */
export interface SlideImage {
  /** The alt text as authored (the label between `![` and `]`). */
  alt: string;
  /** The resolved `src`; empty for an unfilled picture placeholder (SPEC A26). */
  src: string;
  /** 0-based, inclusive-exclusive source line range of the paragraph holding the image. */
  startLine: number;
  endLine: number;
  /** This image's position among the images in that same paragraph (0-based). */
  index: number;
}

/** A heading in a slide body. */
export interface SlideHeading {
  /** 1 to 6. */
  level: number;
  /** The heading's text content. */
  text: string;
  /** 0-based, inclusive-exclusive source line range. */
  startLine: number;
  endLine: number;
  /** An underlined (`===` / `---`) heading rather than an ATX `#` one. */
  setext: boolean;
}

/** The authored position of a top-level block (SPEC A13), in percent of the canvas. */
export interface SlideBlockPosition {
  /** The block's anchor (`b0`, `b1`, ...), as in `BlockAnchor`. */
  anchor: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

/** One run of inline Markdown (a paragraph, heading, list item or table cell's text), as authored. */
export interface SlideText {
  /** The run's Markdown source with its block markers removed (`## `, `- `, `> `, `| `). */
  content: string;
  /**
   * 0-based, inclusive-exclusive source line range to look for `content` in.
   * A table cell has no range of its own, so it gets its row's.
   */
  startLine: number;
  endLine: number;
}

/** One item of a top-level list: where a long list can be cut. */
export interface SlideListItem {
  /** The list block's anchor (`b0`, `b1`, ...), as in `BlockAnchor`. */
  anchor: string;
  /** 0-based, inclusive-exclusive source line range, including any nested content. */
  startLine: number;
  endLine: number;
}

/** What a top-level block is, as far as a tool choosing a layout needs to know. */
export type SlideBlockKind =
  | 'heading'
  | 'paragraph'
  /** A paragraph that holds nothing but images. */
  | 'image'
  /** An image with a caption (SPEC A29). */
  | 'figure'
  | 'blockquote'
  | 'list'
  | 'code'
  | 'table'
  /** A fenced-div wrapper (SPEC A14). */
  | 'div'
  | 'other';

/** A top-level block of a slide body, with its kind. */
export interface SlideBlock {
  /** The block's anchor (`b0`, `b1`, ...), as in `BlockAnchor`. */
  anchor: string;
  kind: SlideBlockKind;
  /** 0-based, inclusive-exclusive source line range. */
  startLine: number;
  endLine: number;
  /** Headings: 1 to 6. */
  level?: number;
  /** The classes the block carries from its `{...}` attributes (a `div`'s `.columns`, say). */
  classes: string[];
}

export interface SlideInspection {
  /** The top-level blocks, in source order, as `blockAnchors` numbers them. */
  blocks: SlideBlock[];
  images: SlideImage[];
  headings: SlideHeading[];
  /** Every run of inline text, in source order. */
  texts: SlideText[];
  /** Only blocks that carry a position attribute. */
  positions: SlideBlockPosition[];
  /** The direct items of every top-level list, in source order. */
  listItems: SlideListItem[];
}

const POSITION_DECL = /--emiljs-pos-([xywh]):\s*(-?[\d.]+)%/g;

/** The plain text of an inline token. Read from its children, not `content`, which still holds a trailing `{...}` attribute span. */
function inlineText(token: Token | undefined): string {
  return (token?.children ?? [])
    .filter((c) => c.type === 'text' || c.type === 'code_inline')
    .map((c) => c.content)
    .join('')
    .trim();
}

/**
 * What a slide body contains that a tool needs to find by meaning rather than
 * by text: its images, headings and block positions, with source line ranges.
 * Reads the same token stream as `renderMarkdown`, so it agrees with the
 * rendered DOM about what is an image or a heading (code fences, raw HTML and
 * the `{...}` attribute syntax are all handled by the real parser) instead of
 * a tool re-deriving that with its own pattern matching.
 */
export function inspectSlide(
  source: string,
  extensions?: ExtensionRegistry,
): SlideInspection {
  const tokens = (extensions ? markdownFor(extensions) : md).parse(source, {});
  wrapImageCaptions(tokens);
  processAttributeTokens(tokens);

  const images: SlideImage[] = [];
  const headings: SlideHeading[] = [];
  const positions: SlideBlockPosition[] = [];
  const texts: SlideText[] = [];
  const listItems: SlideListItem[] = [];
  const blocks: SlideBlock[] = [];
  let blockCount = 0;
  let lastMap: [number, number] | null = null;
  let listAnchor: string | null = null;

  tokens.forEach((token, i) => {
    if (token.type !== 'inline' && token.map) lastMap = token.map;
    if (isAnchoredBlock(token)) {
      const anchor = `b${blockCount++}`;
      const block: SlideBlock = {
        anchor,
        kind: blockKind(tokens, i),
        startLine: token.map![0],
        endLine: token.map![1],
        classes: (token.attrGet('class') ?? '').split(/\s+/).filter(Boolean),
      };
      if (block.kind === 'heading') block.level = Number(token.tag.slice(1));
      blocks.push(block);
      if (
        token.type === 'bullet_list_open' ||
        token.type === 'ordered_list_open'
      ) {
        listAnchor = anchor;
      }
      const style = token.attrGet('style');
      if (style) {
        const position: SlideBlockPosition = { anchor };
        for (const m of style.matchAll(POSITION_DECL)) {
          position[m[1] as 'x' | 'y' | 'w' | 'h'] = Number(m[2]);
        }
        if (Object.keys(position).length > 1) positions.push(position);
      }
    }
    if (
      token.type === 'list_item_open' &&
      token.level === 1 &&
      token.map &&
      listAnchor
    ) {
      listItems.push({
        anchor: listAnchor,
        startLine: token.map[0],
        endLine: token.map[1],
      });
    }
    if (token.level === 0 && token.type.endsWith('_list_close'))
      listAnchor = null;
    if (token.type === 'heading_open' && token.map) {
      headings.push({
        level: Number(token.tag.slice(1)),
        text: inlineText(tokens[i + 1]),
        startLine: token.map[0],
        endLine: token.map[1],
        setext: !token.markup.startsWith('#'),
      });
    }
    if (token.type === 'inline') {
      const map = token.map ?? lastMap;
      if (map && token.content.trim() !== '') {
        texts.push({
          content: token.content,
          startLine: map[0],
          endLine: map[1],
        });
      }
    }
    if (token.type === 'inline' && token.map && token.children) {
      let index = 0;
      for (const child of token.children) {
        if (child.type !== 'image') continue;
        images.push({
          alt: child.content,
          src: child.attrGet('src') ?? '',
          startLine: token.map[0],
          endLine: token.map[1],
          index: index++,
        });
      }
    }
  });

  return { blocks, images, headings, texts, positions, listItems };
}

/** The kind of the top-level block that opens at `tokens[i]`. */
function blockKind(tokens: Token[], i: number): SlideBlockKind {
  const token = tokens[i]!;
  switch (token.type) {
    case 'heading_open':
      return 'heading';
    case 'paragraph_open': {
      const inline = (tokens[i + 1]?.children ?? []).filter(
        (c) =>
          !(c.type === 'softbreak' || (c.type === 'text' && !c.content.trim())),
      );
      return inline.length > 0 && inline.every((c) => c.type === 'image')
        ? 'image'
        : 'paragraph';
    }
    case 'figure_open':
      return 'figure';
    case 'blockquote_open':
      return 'blockquote';
    case 'bullet_list_open':
    case 'ordered_list_open':
      return 'list';
    case 'fence':
      return 'code';
    case 'table_open':
      return 'table';
    case 'container_div_open':
      return 'div';
    default:
      return 'other';
  }
}

/**
 * A fenced-div wrapper's (SPEC A14) own direct children, as their own line
 * ranges within `source` -- used by `@emiljs/editor`'s `BlockTextEditor`
 * (issue #302) to resolve a click inside a wrapper with more than one
 * element child (ambiguous for A12's single-anchor-per-top-level-block
 * scheme) down to the specific child that was actually clicked, instead of
 * only ever falling back to raw-source editing of the whole wrapper.
 *
 * Children are *not* given their own `data-emiljs-anchor` (A12/A14's
 * contract is unchanged: nested content still isn't anchored in the
 * rendered DOM) -- this is purely a source-text lookup the editor package
 * consults at edit time, keyed to DOM position by array index/source order
 * rather than by attribute, since rendering is deterministic in order.
 *
 * Works by re-parsing `block`'s own line range in isolation: a fenced div's
 * body is always valid standalone Markdown (never dependent on surrounding
 * context), so this reuses the exact same tokenizer/plugin stack as the
 * main parse, just scoped to the substring, and reads off the resulting
 * top-level (`token.level === 1`, one level deeper than the substring's own
 * level-0 wrapper) children's `token.map`, offset by `block.startLine` so
 * the result lines up with `source`'s own line numbers rather than the
 * substring's.
 */
export function nestedTextRegions(
  source: string,
  block: BlockAnchor,
  extensions?: ExtensionRegistry,
): Array<{ startLine: number; endLine: number }> {
  const lines = source.split('\n').slice(block.startLine, block.endLine);
  const tokens = (extensions ? markdownFor(extensions) : md).parse(
    lines.join('\n'),
    {},
  );
  const regions: Array<{ startLine: number; endLine: number }> = [];
  for (const token of tokens) {
    if (token.type === 'html_block') continue;
    if (token.level === 1 && token.nesting !== -1 && token.map) {
      regions.push({
        startLine: block.startLine + token.map[0],
        endLine: block.startLine + token.map[1],
      });
    }
  }
  return regions;
}

/** One inline custom-property declaration as an ordered [property, value] pair. */
export type StyleEntry = readonly [property: string, value: string];

/** The `style:` tokens that hold a length, and so accept the `%` shorthand (SPEC A11). */
const LENGTH_TOKENS: ReadonlySet<string> = new Set([
  'font-size',
  'padding',
  'gap',
  'radius',
  'logo-size',
]);

/**
 * A bare percentage on a length token is a share of the slide's fixed basis
 * (`1.55%` is `calc(var(--emiljs-basis) * 0.0155)`), so it is the same size at
 * every viewport and in print. Every other value passes through verbatim.
 */
function tokenValue(key: string, value: unknown): string {
  const text = String(value);
  const m = /^\s*(-?\d+(?:\.\d+)?)%\s*$/.exec(text);
  if (!m || !LENGTH_TOKENS.has(key)) return text;
  // Shift the decimal point rather than dividing, so 1.55 gives 0.0155, not 0.015500000000000002.
  const fraction = Number(`${m[1]}e-2`);
  return `calc(var(--emiljs-basis) * ${fraction})`;
}

/**
 * Token overrides authored under the `style:` key become `--emiljs-<name>`
 * custom-property declarations (the cascade substrate, DESIGN 5.6). The theme,
 * not core, supplies each property's meaning.
 */
function tokenEntries(
  style: Record<string, unknown> | undefined,
): StyleEntry[] {
  if (!style) return [];
  return Object.entries(style).map(([key, value]) => {
    assertSafeToken(key, value);
    return [`--emiljs-${key}`, tokenValue(key, value)] as StyleEntry;
  });
}

/** Parse a `background-position` frontmatter value (`"X% Y%"`) to unitless slide-percent numbers; `null` when absent or malformed. */
export function parseBackgroundPosition(
  value: string | undefined,
): { x: number; y: number } | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%\s*$/.exec(value ?? '');
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
}

/**
 * A slide's inline style declarations, in contract order: the resolved
 * `writing-mode` (issue #81) first, since it reorients the slide's block/inline
 * axes that everything else below is laid out against, then the per-slide
 * background (`--slide-bg`, SPEC A3), then `style:` token overrides.
 */
export function slideStyleEntries(slide: Slide): StyleEntry[] {
  const entries: StyleEntry[] = [];
  if (slide.config.writingMode) {
    entries.push(['writing-mode', slide.config.writingMode]);
  }
  if (slide.config.background) {
    assertSafeValue('background', slide.config.background);
    entries.push(['--slide-bg', slide.config.background]);
    const pos = parseBackgroundPosition(slide.config.backgroundPosition);
    if (pos) {
      entries.push(['--slide-bg-x', String(pos.x)]);
      entries.push(['--slide-bg-y', String(pos.y)]);
    }
    if (slide.config.backgroundSize) {
      assertSafeValue('background-size', slide.config.backgroundSize);
      entries.push(['--slide-bg-size', slide.config.backgroundSize]);
    }
  }
  entries.push(...tokenEntries(slide.config.style));
  return entries;
}

/**
 * Document-scope inline style declarations on the container: base
 * `writing-mode` (issue #81) first, then canvas `aspect` (as
 * `--emiljs-aspect`), then document-scope `style:` token overrides (the top
 * of the cascade, DESIGN 5.6).
 */
export function containerStyleEntries(deck: Deck): StyleEntry[] {
  const entries: StyleEntry[] = [];
  if (deck.frontmatter['writing-mode']) {
    entries.push(['writing-mode', deck.frontmatter['writing-mode']]);
  }
  if (deck.frontmatter.aspect != null) {
    entries.push(['--emiljs-aspect', String(deck.frontmatter.aspect)]);
  }
  entries.push(...tokenEntries(deck.frontmatter.style));
  return entries;
}

/** The full class list for a slide's `<section>` (the base `slide` class first). */
export function slideClasses(slide: Slide): string[] {
  return ['slide', ...slide.config.class];
}

/** The space-separated `data-variant` value, or null when the slide has none. */
export function slideVariant(slide: Slide): string | null {
  return slide.config.variant.length ? slide.config.variant.join(' ') : null;
}

/** The `aria-label` for a slide at a 0-based index within a deck of `total`. */
export function slideAriaLabel(index: number, total: number): string {
  return `Slide ${index + 1} of ${total}`;
}

/** A slide's resolved footer/date/slide-number chrome (SPEC A24), or the parts of it that are active. */
export interface FooterContent {
  text?: string;
  date?: string;
  number?: string;
}

/**
 * Resolve a slide's footer/date/slide-number chrome (SPEC A24). `lang` is the
 * slide's already-resolved effective language (its own `lang` override, or
 * else the deck's), used only to format `date: "auto"`. `footer: false` opts
 * the whole block out regardless of `date`/`slide-number` (the per-slide
 * opt-out the issue's acceptance criterion calls for, matching how a real
 * deck's title/section slides drop the whole footer bar, not just its text);
 * `date: false` suppresses only the date, leaving `footer`/`slide-number`
 * alone. Returns `null` when nothing ends up active, so callers emit no
 * `.emiljs-footer` element at all rather than an empty one.
 */
export function footerContent(
  slide: Slide,
  index: number,
  total: number,
  lang: string,
): FooterContent | null {
  const { footer, date, slideNumber } = slide.config;
  if (footer === false) return null;
  const text = footer ?? undefined;
  const dateText = date
    ? date === 'auto'
      ? new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(new Date())
      : date
    : undefined;
  const number = slideNumber ? `${index + 1} / ${total}` : undefined;
  if (text == null && dateText == null && number == null) return null;
  return { text, date: dateText, number };
}

/** A slide's generated background media layer (SPEC A37): a muted looping `video` or a sandboxed `iframe`. */
export interface BackgroundMedia {
  kind: 'video' | 'iframe';
  src: string;
}

/** The one forced `sandbox` value for every iframe, authored (SPEC A21) or background (SPEC A37). */
export const IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-popups allow-presentation';

/** Resolve a slide's `background-video`/`background-iframe` (SPEC A37), or `null` when neither is set. */
export function backgroundMedia(slide: Slide): BackgroundMedia | null {
  const { backgroundVideo, backgroundIframe } = slide.config;
  if (backgroundVideo) return { kind: 'video', src: backgroundVideo };
  if (backgroundIframe) return { kind: 'iframe', src: backgroundIframe };
  return null;
}

/** A slide's resolved logo chrome (SPEC A30): the `src`/`alt` of its `img.emiljs-logo`, or `null` when no logo is active. */
export interface LogoContent {
  src: string;
  alt: string;
}

/**
 * Resolve a slide's logo chrome (SPEC A30). `logo: false` (or unset) opts the
 * slide out entirely. `src` is passed through verbatim — resolved by the
 * caller the same way any other image `src` is (deck-relative path, or the
 * `theme:` scheme, SPEC A28), not by this function. `alt` defaults to `""`
 * (decorative) when `logo-alt` is unset: a logo is branding chrome, not
 * content, so the contract's default is "skip it for assistive tech" rather
 * than requiring authored alt text (contrast A26/A29's content images).
 */
export function logoContent(slide: Slide): LogoContent | null {
  const { logo, logoAlt } = slide.config;
  if (!logo) return null;
  return { src: logo, alt: logoAlt ?? '' };
}

/**
 * Whether a slide at `index` carries `data-emiljs-current` by default (SPEC
 * A22): the first slide, always, in every render mode. This gives "current"
 * one definition whether or not the runtime ever loads — deck mode's CSS
 * keys visibility off this single marker, moved by the runtime as the user
 * navigates, rather than off a `:first-of-type` fallback that competes with
 * a theme's own `display` (issue #75). Not otherwise rendered by this
 * boolean itself; `emit`/`Slide` set the attribute when it's true.
 */
export function isDefaultCurrentSlide(index: number): boolean {
  return index === 0;
}
