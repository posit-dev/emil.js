// The prose half of the generated frontmatter reference. The set of keys is
// read from the contract's JSON Schemas (document.schema.json and
// slide.schema.json); each entry here is [type label, what it does]. A test
// (packages/contract/test/frontmatter-reference.test.ts) fails when a schema
// key has no entry or an entry names a key the schema no longer has.

export const INTRO =
  'A deck has two kinds of frontmatter. The block at the very top sets options for the whole **document**. A block at the top of a slide, right after `***`, sets options for that **slide** only.';

export const DOCUMENT = {
  title: ['string', "The deck's title, used for the page title"],
  theme: [
    'string or list',
    'The theme: a bundled name (`default`, `dark`, `editorial`), a `.css` path or an npm package. A list layers themes, and the last wins',
  ],
  lang: ['BCP-47 tag', 'Language of the deck, for example `en` or `da`'],
  dir: ['`ltr` or `rtl`', 'Text direction'],
  'writing-mode': ['CSS value', 'CSS writing mode for the whole deck'],
  aspect: [
    'number',
    'Canvas aspect ratio, width over height: `1.7778` for 16:9, `1.3333` for 4:3',
  ],
  autoplay: ['number', 'Seconds between slides. The deck gets a Pause button'],
  loop: [
    'boolean',
    'Wrap from the last slide to the first, and back, instead of stopping at the ends. With `autoplay` the deck runs forever',
  ],
  'self-contained': [
    'boolean',
    '`true` builds one portable HTML file, like `--self-contained`',
  ],
  ogImage: [
    'boolean, number or string',
    'Make a social card from a slide: `auto`, `slide-N` or a number',
  ],
  extensions: [
    'list',
    'The extensions the deck uses, each a name, a path, or an object with `options`',
  ],
  fonts: [
    'list',
    'Self-hosted font files, or Google families by name and weight',
  ],
  style: [
    'map',
    'Token overrides for the whole deck, such as `accent: "#ffdf00"`',
  ],
  defaults: [
    'map',
    'Slide keys applied to every slide unless the slide sets its own',
  ],
  'callout-appearance': [
    '`default`, `simple` or `minimal`',
    'The look of every callout',
  ],
  'callout-icon': ['boolean', '`false` hides the icon on every callout'],
  notes: [
    'boolean',
    '`false` leaves every `::: notes` block out of the output',
  ],
  'show-notes': [
    'boolean',
    '`true` shows speaker notes on the slide, in every mode including print',
  ],
  vocabulary: [
    'boolean',
    '`false` turns off the bundled class vocabulary, for a theme that owns every class',
  ],
};

export const SLIDE = {
  class: ['string or list', 'CSS classes for the slide, such as `center`'],
  variant: [
    'string or list',
    'A named treatment the theme styles: `title`, `section`, `statement`, `media`, or your own',
  ],
  background: [
    'CSS image',
    'An image or gradient behind the slide, such as `url(city.jpg)`',
  ],
  'background-position': [
    '`"X% Y%"`',
    "Where the image's top-left corner sits in the slide",
  ],
  'background-size': [
    'CSS value',
    'The image\'s size, typically `"W% H%"` of the slide',
  ],
  'background-video': ['URL', 'A muted, looping video behind the content'],
  'background-iframe': ['`https` URL', 'A page embedded behind the content'],
  style: ['map', 'Token overrides for this slide. These beat a variant'],
  lang: ['BCP-47 tag', 'Language of this slide'],
  dir: ['`ltr` or `rtl`', 'Text direction of this slide'],
  'writing-mode': ['CSS value', 'Writing mode of this slide'],
  footer: [
    'string or `false`',
    'Footer text, or `false` to hide the footer block. Usually set once under `defaults`',
  ],
  date: [
    'string or `false`',
    "Date text in the footer. `auto` is today's date",
  ],
  'slide-number': ['boolean', 'Show "N / M" in the footer'],
  logo: ['path or `false`', 'A logo image, or `false` to hide it'],
  'logo-alt': ['string', "The logo's text alternative. Unset means decorative"],
  'layout-name': [
    'string',
    'Names the slide as a layout in a template deck. Never emitted',
  ],
  locked: [
    'boolean',
    'Protects the slide from accidental editing in the editor',
  ],
  hidden: [
    'boolean',
    'Keeps the slide in the source but out of deck, print and scroll output',
  ],
};
