// The prose half of the generated frontmatter reference. The set of keys is
// read from the contract's JSON Schemas (document.schema.json and
// slide.schema.json); each entry here is [type label, what it does]. A test
// (packages/contract/test/frontmatter-reference.test.ts) fails when a schema
// key has no entry or an entry names a key the schema no longer has.
//
// Both strings are inline Markdown: `code` spans and [text](href) links. Link
// to the page that explains the key, relative to docs/reference/. Say what the
// key does, its default, what it emits, and how it interacts with other keys,
// and check each claim against the schema (the source of truth) or SPEC.md.

export const INTRO =
  'A deck has two kinds of frontmatter. The block at the very top sets options for the whole **document**. A block at the top of a slide, right after `***`, sets options for that **slide** only. For a guided tour of the common keys, see [Deck options](../guide/deck-options.qmd).';

export const DOCUMENT = {
  title: [
    'string',
    "The deck's title. It becomes the page `<title>` and the document metadata",
  ],
  theme: [
    'string or list',
    'The theme for the whole deck: a bundled name (`default`, `dark`, `editorial`, `solarized-dark`, `solarized-light`, `nord`, `catppuccin-latte`, `catppuccin-mocha`, `dracula`), a path to a `.css` file, or an npm package. A list layers several themes in order, and the last one wins. A slide cannot change the theme. See [Themes](themes.qmd)',
  ],
  lang: [
    'BCP-47 tag',
    'Language of the deck, such as `en` or `da`. Defaults to `en`. It is set as `lang` on the deck so screen readers pick the right pronunciation, and a slide can override it with its own [`lang`](#slide-lang). See [International by default](../guide/accessibility.qmd#international-by-default)',
  ],
  dir: [
    '`ltr` or `rtl`',
    'Base text direction. Defaults to `ltr`. Use `rtl` for a right-to-left language such as Arabic or Hebrew. A slide can override it with its own [`dir`](#slide-dir)',
  ],
  'writing-mode': [
    '`horizontal-tb`, `vertical-rl` or `vertical-lr`',
    'CSS writing mode for the whole deck. Left unset, the deck uses the browser default, `horizontal-tb`. A slide can override it with its own [`writing-mode`](#slide-writing-mode)',
  ],
  aspect: [
    'number',
    'Canvas aspect ratio, width over height: `1.7778` for 16:9 (the default), `1.3333` for 4:3. The same ratio sets the on-screen canvas and the printed page size, so a PDF matches the screen. See [The Stable Canvas](../guide/stable-canvas.qmd#aspect-ratio)',
  ],
  autoplay: [
    'boolean or number',
    'Advance the deck by itself. A number is the seconds each slide stays up, `true` uses the runtime default and `false` (the default) turns it off. The deck gets a Pause button, and autoplay backs off when the viewer prefers reduced motion. See the [timed autoplay example](../examples/index.qmd#timed-autoplay)',
  ],
  loop: [
    'boolean',
    'Wrap from the last slide to the first, and from the first back to the last, instead of stopping at the ends. Defaults to `false`. With `autoplay` the deck runs forever. It changes behavior only, not the markup',
  ],
  'self-contained': [
    'boolean',
    '`true` builds one portable HTML file with the CSS, script and assets inlined, the same as the [`--self-contained`](cli.qmd#build-self-contained) flag. Defaults to `false`',
  ],
  ogImage: [
    'boolean, number or string',
    'Make a social card (Open Graph image) from one slide and link it in the page head. `true` or `auto` uses slide 1, and `slide-N` or a bare number picks slide N. Rendering the card needs a browser installed at build time. The [`--og-image`](cli.qmd#build-og-image) flag does the same from the command line',
  ],
  extensions: [
    'list',
    'The extensions this deck turns on, in order, where a later one wins a conflict. Each entry is a name (a built-in or a folder under `emiljs-extensions/`), a `./` path relative to the deck, or an object with `name` or `src` plus `options`. An entry that cannot be found fails the build. See [Extensions](../guide/extensions.qmd#turn-one-on)',
  ],
  fonts: [
    'list',
    'Fonts to load. An entry is either a self-hosted family (`family` and `src`, one or more `.woff2` files, with optional `weight`, `style` and `display`) or a Google family (`family` and `provider: google`, with optional `weights`, `style` and `display`). Declaring a family registers it. To use it, name it in a font token such as `font-family` under [`style`](#document-style). See [Fonts](#fonts) below',
  ],
  style: [
    'map',
    'Token overrides for the whole deck, such as `accent: "#78E2D6"`. Each key is a [style token](tokens.qmd#token-vocabulary), set as a `--emiljs-*` custom property. A slide can override it for itself with its own [`style`](#slide-style)',
  ],
  defaults: [
    'map',
    'Slide keys applied to every slide, such as `footer`, `logo` or `variant`. A slide that sets the same key wins, and `hidden` is never inherited. See [Setting a key for every slide](#defaults)',
  ],
  'callout-appearance': [
    '`default`, `simple` or `minimal`',
    "The look of every callout: `default` has a colored header and icon, `simple` drops the header background, and `minimal` is a colored rule only. A callout's own `appearance` attribute wins. See [Callouts](classes.qmd#callouts)",
  ],
  'callout-icon': [
    'boolean',
    "`false` hides the icon on every callout. A callout's own `icon` attribute wins. See [Callouts](classes.qmd#callouts)",
  ],
  notes: [
    'boolean',
    "`false` removes every `::: notes` block from the output, for a deck you share without the speaker's notes. Absent or `true` keeps them, hidden from the audience unless [`show-notes`](#document-show-notes) is on. See [Speaker notes](../guide/supported-markdown.qmd#speaker-notes-backgrounds-and-other-presentation-mechanics)",
  ],
  'show-notes': [
    'boolean',
    "`true` shows each slide's speaker notes below its content, in every mode including print. Absent or `false` keeps them hidden. See [Speaker notes](../guide/supported-markdown.qmd#speaker-notes-backgrounds-and-other-presentation-mechanics)",
  ],
  vocabulary: [
    'boolean',
    'The bundled class vocabulary (location grid, edge clipping, image fit) is on by default. `false` leaves it out, for a theme that wants to own every class. It applies to the CLI only. See [Class vocabulary](classes.qmd)',
  ],
};

export const SLIDE = {
  class: [
    'string or list',
    'CSS classes for the slide, such as `center`, written as a space-separated string or a list. Most come from the bundled [class vocabulary](classes.qmd). To pick a look that a theme defines, use [`variant`](#slide-variant)',
  ],
  variant: [
    'string or list',
    'A named treatment for the slide, written as a string or a list. The theme decides what each name looks like, so one the theme does not style does nothing. The bundled starter set is `title`, `section`, `content`, `statement` and `media`, and a theme can add its own. It becomes a `data-variant` attribute on the slide. See [Variants](variants.qmd)',
  ],
  background: [
    'CSS value',
    'A color, gradient or image behind the slide, such as `url(city.jpg)` or `linear-gradient(...)`, written as you would in CSS. It is clipped to the slide box. Frame an image with [`background-position`](#slide-background-position) and [`background-size`](#slide-background-size). For motion, see [`background-video`](#slide-background-video)',
  ],
  'background-position': [
    '`"X% Y%"`',
    'Where the top-left corner of the [`background`](#slide-background) image sits, as a percentage of the slide, such as `"-10% 5%"`. Unlike CSS, it is measured against the slide, not against the space left over, so the image can hang off an edge. The editor writes it when you drag a background',
  ],
  'background-size': [
    'CSS value',
    'Size of the [`background`](#slide-background) image, typically `"W% H%"` of the slide, such as `"120% 120%"`. Any CSS `background-size` value works. The editor writes it when you resize a background. See [Backgrounds](../editor/backgrounds.qmd)',
  ],
  'background-video': [
    'path or URL',
    'A muted, looping, autoplaying video behind the content. Give a path relative to the deck or an `http` or `https` URL. It is decorative and never has controls, and it scales to cover the slide. It is hidden in print, where the slide falls back to its [`background`](#slide-background). Use one of this or [`background-iframe`](#slide-background-iframe), not both',
  ],
  'background-iframe': [
    '`https` URL',
    'A live web page embedded behind the content, for example a map or a demo. Only `https` URLs are allowed, and the frame is sandboxed and cannot be clicked. It is hidden in print, where the slide falls back to its [`background`](#slide-background). Use one of this or [`background-video`](#slide-background-video), not both',
  ],
  style: [
    'map',
    'Token overrides for this slide only, such as `header-color: "#2563eb"`. Each key is a [style token](tokens.qmd#token-vocabulary). These beat both the theme and any [`variant`](#slide-variant), and they beat a deck-wide [`style`](#document-style)',
  ],
  lang: [
    'BCP-47 tag',
    'Language of this slide, overriding the deck-level [`lang`](#document-lang). A screen reader switches pronunciation for it, which suits a slide quoting another language',
  ],
  dir: [
    '`ltr` or `rtl`',
    'Text direction of this slide, overriding the deck-level [`dir`](#document-dir)',
  ],
  'writing-mode': [
    '`horizontal-tb`, `vertical-rl` or `vertical-lr`',
    'Writing mode of this slide, overriding the deck-level [`writing-mode`](#document-writing-mode). Use a vertical mode for text such as traditional Japanese or Chinese',
  ],
  footer: [
    'string or `false`',
    'Footer text. It is usually set once under [`defaults`](#defaults). `false` hides the whole footer block, including the [`date`](#slide-date) and the [`slide-number`](#slide-slide-number). Where the footer sits and how it looks is up to the theme. See [The footer, the slide number and the logo](../guide/writing-a-theme.qmd#the-footer-the-slide-number-and-the-logo)',
  ],
  date: [
    'string or `false`',
    "A date shown in the footer block. `auto` is today's date, worked out once at build time and formatted for the slide's language. It does not tick. Any other text is shown as written. `false` hides just the date and leaves the [`footer`](#slide-footer) and [`slide-number`](#slide-slide-number) alone",
  ],
  'slide-number': [
    'boolean',
    'Show a visible "N / M" counter in the footer block. Screen readers hear "Slide N of M" either way, so this only changes what sighted viewers see',
  ],
  logo: [
    'path or `false`',
    'A logo image, given as a path relative to the deck, a URL, or a `theme:` reference. It is usually set once under [`defaults`](#defaults). `false` hides it on a slide. Give it a text alternative with [`logo-alt`](#slide-logo-alt)',
  ],
  'logo-alt': [
    'string',
    'The text alternative for the [`logo`](#slide-logo), such as `Acme Corp`. Left unset, the logo is treated as decoration and screen readers skip it, since a logo is branding and not content',
  ],
  'layout-name': [
    'string',
    "Names this slide as a reusable layout. It is read only in a template deck (a theme's `template.md` or your own `<deck>.template.md`), where the editor lists it in its layout picker. It never changes what a slide looks like. See [Layout skeletons](../guide/building-a-template-package.qmd#layout-skeletons-template.md)",
  ],
  locked: [
    'boolean',
    'Protects the slide from accidental edits in the editor: its blocks cannot be moved, edited or deleted, and elements cannot be added. It has no effect on the built deck. See [Lock slide](../editor/slides.qmd)',
  ],
  hidden: [
    'boolean',
    'Keeps the slide in the source but leaves it out of the deck, print and scroll output. Unlike other slide keys it is never inherited from [`defaults`](#defaults), so setting it there does nothing. See [Notes and presenting](../editor/notes-and-presenting.qmd)',
  ],
};
