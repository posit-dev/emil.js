// Static Keynote (.key) -> emil.js deck converter.
// Layers: iwa.ts (reader + object index), fields.ts and schema.ts (explicit field paths), and this
// file (model + emitter, still one pass for now).
// Reads, per slide: its layout (template slide), the layout's placeholder geometry and text
// styles (alignment, size, weight, colour, gradient fill, vertical anchor), slide text, empty
// placeholders (emitted as `placeholder="..."` blocks, SPEC A25), free text boxes, images with
// frames, and the slide background fill.
// Not handled yet: shapes, tables, per-run text styling, transitions, builds, speaker notes,
// real font families.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { num, ref, str, sub, subs } from './fields.js';
import { openKey, type KeyPackage, type Message } from './iwa.js';
import {
  KIND,
  TYPE,
  altTextOf,
  backgroundImageCss,
  colorCss,
  fillCss,
  firstParagraphStyle,
  frameAttrs,
  frameOf,
  imageDataId,
  readDocument,
  storageText,
  textRefs,
  visibleWindow,
  weightOf,
  type DocumentInfo,
  type Fill,
  type Frame,
  type SlideEntry,
} from './schema.js';

const CANVAS_W = 1280; // emil.js canvas basis (--emiljs-basis); font sizes scale by this ratio
const OBJECT_REPLACEMENT = '￼'; // slide-number / inline-object marker

const round2 = (n: number): number => Math.round(n * 100) / 100;
const clean = (s: string | undefined): string =>
  (s ?? '').replaceAll(OBJECT_REPLACEMENT, '').trim();
const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const attrSafe = (s: string): string => s.split('\n')[0]!.replaceAll('"', "'");

export interface ConvertOptions {
  /** Deck title (frontmatter `title`). */
  title: string;
  /** Directory the deck is written into. */
  outDir: string;
  /** Name quoted in the generated CSS header. Defaults to the title. */
  sourceName?: string;
}

export interface ConvertResult {
  doc: DocumentInfo;
  slides: number;
  layouts: number;
  /** One line per thing that could not be converted, for the report. Nothing fills it yet. */
  notes: string[];
}

interface TextStyle {
  align: string;
  valign: string;
  css: string[];
  textClass: string | undefined;
  boxClass: string;
}

interface Slot {
  id: number;
  kind?: number | undefined;
  storage: number | undefined;
  geometry: Frame | undefined;
  prompt: string;
  style: TextStyle;
}

interface TextBox extends Slot {
  text: string;
}

interface ImageInfo {
  file: string | undefined;
  alt: string;
  frame: Frame | undefined;
  mask: Frame | undefined;
}

interface Layout {
  id: number;
  name: string;
  background: Fill | undefined;
  bodyPrompt: string;
  shown: Set<number>;
  byKind: Record<number, Slot>;
  textBoxes: TextBox[];
  images: (ImageInfo & { id: number })[];
}

/** Convert an opened key package. Writes deck.md, deck.template.md, keynote.css and assets/. */
export function convertKey(
  key: KeyPackage,
  { title, outDir, sourceName = title }: ConvertOptions,
): ConvertResult {
  const doc = readDocument(key);
  const slide = { width: doc.width, height: doc.height };
  const SCALE = CANVAS_W / slide.width;
  const cssRules = new Map<string, string[]>(); // class name -> declarations, written to keynote.css
  const layoutCache = new Map<number, Layout>();
  const notes: string[] = [];

  // ---- text styles ----
  /**
   * Resolve a paragraph style + shape style into classes. The text class is named after the
   * Keynote paragraph style ("Title Small" -> .kn-title-small); the box class encodes the
   * shape's vertical anchor and the paragraph alignment. Both land in keynote.css.
   */
  function textStyle(
    paraId: number | undefined,
    shapeId: number | undefined,
  ): TextStyle {
    const out: TextStyle = {
      align: 'left',
      valign: 'flex-start',
      css: [],
      textClass: undefined,
      boxClass: '',
    };
    const para = paraId ? key.message(paraId) : undefined;
    if (para) {
      const styleName = str(sub(para, 1), 1) ?? `style-${paraId}`;
      out.textClass = `kn-${slug(styleName)}`;
      const chars = sub(para, 11);
      const props = sub(para, 12);
      out.align =
        (
          { 0: 'left', 1: 'right', 2: 'center', 3: 'justify' } as Record<
            number,
            string
          >
        )[num(props, 1, 4)] ?? 'left';
      const size = num(chars, 3);
      if (size) out.css.push(`font-size:${round2(size * SCALE)}px`);
      const font = str(chars, 5) ?? '';
      const weight = weightOf(font, num(chars, 1));
      if (weight !== 400) out.css.push(`font-weight:${weight}`);
      if (num(chars, 2)) out.css.push('font-style:italic');
      const tracking = num(chars, 27);
      if (tracking) out.css.push(`letter-spacing:${round2(tracking)}em`);
      out.css.push('line-height:1.2', 'margin:0');
      const fill = chars?.[46]?.[0] ? fillCss(sub(chars, 46)) : undefined;
      if (fill?.gradient) {
        out.css.push(
          `background:${fill.gradient}`,
          '-webkit-background-clip:text',
          'background-clip:text',
          '-webkit-text-fill-color:transparent',
          'color:transparent',
        );
      } else {
        const color = fill?.color ?? colorCss(sub(chars, 7));
        if (color) out.css.push(`color:${color}`);
      }
      cssRules.set(out.textClass, out.css);
    }
    const shape = shapeId ? key.message(shapeId) : undefined;
    let vname = 'top';
    if (shape) {
      const v = num(sub(shape, 11), 2, 0); // vertical alignment: 0 top, 1 middle, 2 bottom
      out.valign =
        (
          { 0: 'flex-start', 1: 'center', 2: 'flex-end' } as Record<
            number,
            string
          >
        )[v] ?? 'flex-start';
      vname =
        ({ 0: 'top', 1: 'middle', 2: 'bottom' } as Record<number, string>)[v] ??
        'top';
    }
    out.boxClass = `kn-box-${vname}-${out.align}`;
    cssRules.set(out.boxClass, [
      'display:flex',
      'flex-direction:column',
      `justify-content:${out.valign}`,
      `text-align:${out.align}`,
    ]);
    return out;
  }

  const storageOf = (id: number | undefined): Message | undefined =>
    id ? key.message(id) : undefined;

  /** Style (paragraph + shape) and text of a text-bearing object payload. */
  function textOf(type: number, m: Message | undefined) {
    const refs = textRefs(type, m);
    const storage = storageOf(refs.storage);
    return {
      ...refs,
      text: clean(storageText(storage)),
      style: textStyle(firstParagraphStyle(storage), refs.shapeStyle),
    };
  }

  /** An image drawable: data file, alt text, frame, and its mask (type 3006, frame in the image's own coordinates). */
  function readImage(m: Message | undefined): ImageInfo {
    const dataId = imageDataId(m);
    const file = key.dataFiles.find((n) =>
      n.endsWith(`-${dataId}${n.slice(n.lastIndexOf('.'))}`),
    );
    const maskId = ref(m, 5);
    const maskObj = key.get(maskId);
    return {
      file,
      alt: altTextOf(m),
      frame: frameOf(TYPE.image, m),
      mask:
        maskObj?.type === TYPE.imageMask
          ? frameOf(TYPE.imageMask, key.message(maskId))
          : undefined,
    };
  }

  function slideBackground(root: Message | undefined): Fill | undefined {
    const style = key.message(ref(root, 1));
    const fill = sub(sub(style, 11), 1);
    return fill ? fillCss(fill) : undefined;
  }

  // What the layout (template slide) defines: its name and background, placeholder frames, prompts
  // and styles by kind, free text boxes (frame, style, prompt text) and photo frames.
  function readLayout(id: number): Layout {
    const cached = layoutCache.get(id);
    if (cached) return cached;
    const objs = key.fileObjects(key.get(id)?.file);
    const root = key.message(id);
    const byKind: Record<number, Slot> = {};
    const textBoxes: TextBox[] = [];
    const images: (ImageInfo & { id: number })[] = [];
    for (const o of objs)
      for (const [n, p] of o.payloads.entries()) {
        const m = key.message(o.id, n);
        if (p.type === TYPE.placeholder) {
          const t = textOf(p.type, m);
          byKind[t.kind ?? 0] = {
            id: o.id,
            kind: t.kind,
            storage: t.storage,
            geometry: frameOf(p.type, m),
            prompt: t.text.split('\n')[0]!,
            style: t.style,
          };
        } else if (p.type === TYPE.shape) {
          const geometry = frameOf(p.type, m);
          if (geometry)
            textBoxes.push({
              id: o.id,
              geometry,
              ...textOf(p.type, m),
              prompt: '',
            });
        } else if (p.type === TYPE.image) {
          images.push({ id: o.id, ...readImage(m) });
        }
      }
    // root.7 lists the drawables the layout actually shows (Blank has none, Bullets only a body, ...).
    const shown = new Set(subs(root, 7).map((x) => num(x, 1)));
    // root.45 holds repeated entries { 1: {1: drawable id}, 2: prompt text }: the prompt of each drawable.
    const promptById = new Map<number, string>();
    for (const e of subs(sub(root, 45), 1)) {
      const prompt = str(e, 2);
      if (prompt) promptById.set(ref(e, 1), prompt);
    }
    // A prompt must be one short line to sit in an attribute; sample paragraphs are not used.
    const short = (s: string | undefined): string | undefined =>
      s && !s.includes('\n') && s.length <= 60 ? s : undefined;
    for (const slot of Object.values(byKind))
      slot.prompt = short(promptById.get(slot.id)) ?? slot.prompt;
    const bodyPrompt = short(byKind[KIND.body]?.prompt) ?? 'Click to add text';
    for (const tb of textBoxes)
      if (!tb.text) tb.text = short(promptById.get(tb.id)) ?? '';
    const layout: Layout = {
      id,
      name: str(root, 10) ?? `Layout ${id}`,
      background: slideBackground(root),
      bodyPrompt,
      shown,
      byKind,
      textBoxes,
      images,
    };
    layoutCache.set(id, layout);
    return layout;
  }

  interface TextBlock {
    frame: Frame | undefined;
    style: TextStyle;
    text: string;
    heading: boolean;
    prompt?: string;
  }

  /** Emit one text block: a positioned, flex-anchored wrapper holding the styled heading or paragraph. */
  function textBlock({
    frame,
    style,
    text,
    heading,
    prompt,
  }: TextBlock): string[] {
    const attrs = [
      ...(frame ? frameAttrs(frame, slide) : []),
      `.${style.boxClass}`,
    ];
    const cls = style.textClass ? `.${style.textClass}` : '';
    const inner: string[] = [];
    if (heading)
      inner.push(
        text ? `# ${text} {${cls}}` : `# {placeholder="${prompt}" ${cls}}`,
      );
    else
      inner.push(
        text ? `${text} {${cls}}` : `{placeholder="${prompt}" ${cls}}`,
      );
    return [`::: {${attrs.join(' ')}}`, ...inner, ':::', ''];
  }

  function convertSlide(entry: SlideEntry): string {
    const objs = key.fileObjects(entry.file);
    const root = key.message(entry.id);
    const layout = readLayout(ref(root, 17));

    const lines: string[] = [];
    const placeholderStorage = new Set<number | undefined>();
    const images: ImageInfo[] = [];

    for (const o of objs)
      for (const [n, p] of o.payloads.entries()) {
        const m = key.message(o.id, n);
        if (p.type === TYPE.placeholder) {
          const t = textOf(p.type, m);
          placeholderStorage.add(t.storage);
          if (t.kind !== KIND.title && t.kind !== KIND.body) continue;
          const slot = layout.byKind[t.kind];
          if (!slot) continue;
          // An empty placeholder the layout does not show (Blank, Title Only's body, ...) is invisible in Keynote.
          if (!t.text && !layout.shown.has(slot.id)) continue;
          lines.push(
            ...textBlock({
              frame: slot.geometry,
              style: slot.style,
              text: t.text,
              heading: t.kind === KIND.title,
              prompt:
                t.kind === KIND.title
                  ? slot.prompt || 'Click to add a title'
                  : layout.bodyPrompt,
            }),
          );
        } else if (p.type === TYPE.image) {
          images.push(readImage(m));
        }
      }

    // Images are emitted first so later (text) blocks paint above them.
    const imageLines: string[] = [];
    for (const img of images) {
      if (!img.file || !img.frame) continue;
      mkdirSync(join(outDir, 'assets'), { recursive: true });
      copyFileSync(
        join(key.dataDir, img.file),
        join(outDir, 'assets', img.file),
      );
      // The visible window is the image's mask (if any) clipped to the slide (width/height are
      // capped at 100): whatever of the image falls outside becomes an inset crop.
      const win = visibleWindow({ frame: img.frame, mask: img.mask }, slide);
      const attrs = frameAttrs(win.box, slide);
      if (win.cropped) {
        attrs.push(`crop=${win.crop.join(',')}`);
        // emil.js's `crop` zooms the image but does not clip it to its box, so clip on the wrapper.
        attrs.push('.kn-clip');
        cssRules.set('kn-clip', ['overflow:hidden']);
      }
      // Positioning attributes go on a fenced-div wrapper (SPEC A13), not on the image itself.
      imageLines.push(
        `::: {${attrs.join(' ')}}`,
        `![${img.alt}](assets/${img.file})`,
        ':::',
        '',
      );
    }

    // Free text boxes (not a placeholder): take the layout's text-box frames and styles in order.
    let box = 0;
    for (const o of objs)
      if (
        o.payloads[0]?.type === TYPE.textStorage &&
        !placeholderStorage.has(o.id)
      ) {
        const text = clean(storageText(key.message(o.id)));
        if (!text) continue;
        const slot = layout.textBoxes[box++];
        lines.push(
          ...(slot
            ? textBlock({
                frame: slot.geometry,
                style: slot.style,
                text,
                heading: false,
              })
            : [text, '']),
        );
      }

    const bg = slideBackground(root);
    const front: string[] = [];
    const bgCss = backgroundImageCss(bg);
    if (bgCss) front.push(`background: "${bgCss}"`);
    if (entry.hidden) front.push('hidden: true'); // Keynote's skipped slide, SPEC A33
    const head = front.length ? ['---', ...front, '---', ''] : [];
    return [...head, ...imageLines, ...lines].join('\n').trimEnd();
  }

  /**
   * One layout as a layout-skeleton slide (SPEC A27): `layout-name` frontmatter, the layout's
   * background, a picture placeholder per photo, and prompt placeholders for title, body and
   * free text boxes, all at the layout's frames and styled with the same kn- classes as slides.
   * Layout photos in Keynote are sample content, so they become picture placeholders.
   */
  function layoutSkeleton(id: number): string {
    const L = readLayout(id);
    const head = ['---', `layout-name: ${JSON.stringify(L.name)}`];
    const layoutBg = backgroundImageCss(L.background);
    if (layoutBg) head.push(`background: "${layoutBg}"`);
    head.push('---', '');
    const lines: string[] = [];
    for (const img of L.images) {
      if (!img.frame || !L.shown.has(img.id)) continue;
      const { box } = visibleWindow(
        { frame: img.frame, mask: img.mask },
        slide,
      );
      lines.push(
        `::: {${frameAttrs(box, slide).join(' ')}}`,
        '![](){placeholder="Click to add a picture"}',
        ':::',
        '',
      );
    }
    const title = L.byKind[KIND.title];
    if (title && L.shown.has(title.id)) {
      lines.push(
        ...textBlock({
          frame: title.geometry,
          style: title.style,
          text: '',
          heading: true,
          prompt: attrSafe(title.prompt || 'Click to add a title'),
        }),
      );
    }
    const bodySlot = L.byKind[KIND.body];
    if (bodySlot && L.shown.has(bodySlot.id)) {
      lines.push(
        ...textBlock({
          frame: bodySlot.geometry,
          style: bodySlot.style,
          text: '',
          heading: false,
          prompt: attrSafe(L.bodyPrompt),
        }),
      );
    }
    for (const tb of L.textBoxes) {
      if (tb.text && L.shown.has(tb.id)) {
        lines.push(
          ...textBlock({
            frame: tb.geometry,
            style: tb.style,
            text: '',
            heading: false,
            prompt: attrSafe(tb.text),
          }),
        );
      }
    }
    return [...head, ...lines].join('\n').trimEnd();
  }

  mkdirSync(outDir, { recursive: true });
  // The slides come in presentation order from the document tree.
  const body = doc.slides.map(convertSlide).join('\n\n***\n\n'); // fills cssRules as a side effect
  // The canvas defaults to 16:9; any other Keynote slide size sets the document aspect (width / height).
  const aspect = doc.width / doc.height;
  const aspectLine =
    Math.abs(aspect - 16 / 9) < 0.001
      ? ''
      : `aspect: ${Math.round(aspect * 10000) / 10000}\n`;
  const deck = `---\ntitle: ${title}\ntheme: [dark, ./keynote.css]\n${aspectLine}---\n\n${body}\n`;
  writeFileSync(join(outDir, 'deck.md'), deck);

  // Deck-local layout skeletons (`deck.template.md` next to `deck.md`, SPEC A27): one slide per layout.
  const layoutIds = key.indexFiles
    .filter((n) => /^TemplateSlide-\d+\.iwa$/.test(n))
    .map((n) => parseInt(n.slice(14)))
    .sort((a, b) => a - b);
  const templateBody = layoutIds.map(layoutSkeleton).join('\n\n***\n\n');
  // An empty document block comes first, as in the bundled template decks, so the first slide's block is its own.
  writeFileSync(
    join(outDir, 'deck.template.md'),
    `---\n---\n\n${templateBody}\n`,
  );

  // One rule per Keynote style. `.emiljs .slide` raises specificity above the theme's element rules.
  const css =
    `/* Generated by @emiljs/convert from ${sourceName}. One class per Keynote style. */\n\n` +
    [...cssRules]
      .filter(([name]) => (body + templateBody).includes(`.${name}`)) // drop styles nothing uses
      .map(
        ([name, decls]) =>
          `.emiljs .slide .${name} {\n${decls.map((d) => `  ${d};`).join('\n')}\n}`,
      )
      .join('\n\n') +
    '\n';
  writeFileSync(join(outDir, 'keynote.css'), css);
  return { doc, slides: doc.slides.length, layouts: layoutIds.length, notes };
}

/** Convert a `.key` file on disk into `outDir`. */
export function convertKeynote(
  input: string,
  outDir: string,
  options: Partial<ConvertOptions> = {},
): ConvertResult {
  const key = openKey(input);
  return convertKey(key, {
    title: options.title ?? basename(input, '.key'),
    outDir,
    sourceName: options.sourceName ?? basename(input),
  });
}
