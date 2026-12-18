// Static Keynote (.key) -> emil.js deck converter.
// Layers: iwa.ts (reader + object index), fields.ts and schema.ts (explicit field paths), and this
// file (model + emitter, still one pass for now).
// Reads, per slide: its layout (template slide), the layout's placeholder geometry and text
// styles (alignment, size, weight, colour, gradient fill, vertical anchor, insets), slide text as
// paragraphs, runs and lists (text.ts), empty placeholders (emitted as `placeholder="..."` blocks,
// SPEC A25), free text boxes at their own frames, images with frames, and the slide background fill.
// Not handled yet: shapes, tables, underline, strikethrough, superscript and links, transitions,
// builds, speaker notes, real font families.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { num, ref, str, sub, subs } from './fields.js';
import { openKey, type KeyPackage, type Message } from './iwa.js';
import {
  KIND,
  TYPE,
  altTextOf,
  backgroundImageCss,
  charProps,
  colorCss,
  fillCss,
  firstParagraphStyle,
  frameAttrs,
  frameOf,
  imageDataId,
  readDocument,
  textBoxFrame,
  textRefs,
  visibleWindow,
  type CharProps,
  type DocumentInfo,
  type Fill,
  type Frame,
  type SlideEntry,
} from './schema.js';
import {
  LABEL,
  bulletChar,
  bulletColor,
  escapeInline,
  escapeStart,
  inheritedProps,
  listNumber,
  numberFormat,
  plainText,
  readParagraphs,
  styleName,
  type TextParagraph,
  type TextRun,
} from './text.js';

const CANVAS_W = 1280; // emil.js canvas basis (--emiljs-basis); font sizes scale by this ratio

const round2 = (n: number): number => Math.round(n * 100) / 100;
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
  /** One line per thing that was approximated or left out, for the report. */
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
  const cssRaw = new Map<string, string>(); // class name -> a whole rule that needs more than one selector
  const layoutCache = new Map<number, Layout>();
  const notes: string[] = [];

  // ---- text styles ----
  /** CSS for character properties: typography (size, weight, slant, tracking) and paint (colour or gradient text). */
  function charDeclarations(props: CharProps): {
    typography: string[];
    paint: string[];
  } {
    const typography: string[] = [];
    if (props.size)
      typography.push(`font-size:${round2(props.size * SCALE)}px`);
    if (props.weight !== undefined && props.weight !== 400)
      typography.push(`font-weight:${props.weight}`);
    if (props.italic) typography.push('font-style:italic');
    if (props.tracking)
      typography.push(`letter-spacing:${round2(props.tracking)}em`);
    if (props.caps === 'upper') typography.push('text-transform:uppercase');
    if (props.caps === 'small') typography.push('font-variant-caps:small-caps');
    if (props.caps === 'title') typography.push('text-transform:capitalize');
    if (props.unknownCaps)
      note(`capitalisation style ${props.unknownCaps} is not converted`);
    const lines = [
      ...(props.underline ? ['underline'] : []),
      ...(props.strike ? ['line-through'] : []),
    ];
    if (lines.length) typography.push(`text-decoration:${lines.join(' ')}`);
    if (props.baseline) {
      typography.push(`vertical-align:${props.baseline}`);
      if (!props.size) typography.push('font-size:0.75em');
    } else if (props.shift) {
      typography.push(`vertical-align:${round2(props.shift * SCALE)}px`);
    }
    const paint = props.gradient
      ? [
          `background:${props.gradient}`,
          '-webkit-background-clip:text',
          'background-clip:text',
          '-webkit-text-fill-color:transparent',
          'color:transparent',
        ]
      : props.color
        ? [`color:${props.color}`]
        : [];
    return { typography, paint };
  }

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
      // A style made by overriding another is named after the style it overrides, plus its id.
      const named = styleName(key, paraId);
      out.textClass = !named
        ? `kn-style-${paraId}`
        : named.own
          ? `kn-${slug(named.name)}`
          : `kn-${slug(named.name)}-${paraId}`;
      out.align =
        (
          { 0: 'left', 1: 'right', 2: 'center', 3: 'justify' } as Record<
            number,
            string
          >
        )[num(inheritedProps(key, paraId, 12), 1, 4)] ?? 'left';
      const { typography, paint } = charDeclarations(
        charProps(inheritedProps(key, paraId, 11)),
      );
      out.css.push(...typography, 'line-height:1.2', 'margin:0', ...paint);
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
    // Text insets: the shape style's padding (11.6, in points). The order is top, left, bottom,
    // right (the iWork Padding message); only the equal case is confirmed against a fixture.
    const pad = [1, 2, 3, 4].map((k) => num(sub(sub(shape, 11), 6), k));
    const padded = pad.some((p) => p > 0);
    const padCss = (
      pad.every((p) => p === pad[0])
        ? [pad[0]]
        : [pad[0], pad[3], pad[2], pad[1]]
    )
      .map((p) => `${round2(p! * SCALE)}px`)
      .join(' ');
    const part = (p: number): string =>
      String(round2(p * SCALE)).replace('.', '_');
    const padName = pad.every((p) => p === pad[0])
      ? part(pad[0]!)
      : pad.map(part).join('-');
    out.boxClass = `kn-box-${vname}-${out.align}${padded ? `-p${padName}` : ''}`;
    cssRules.set(out.boxClass, [
      'display:flex',
      'flex-direction:column',
      `justify-content:${out.valign}`,
      `text-align:${out.align}`,
      ...(padded ? [`padding:${padCss}`, 'box-sizing:border-box'] : []),
    ]);
    return out;
  }

  const storageOf = (id: number | undefined): Message | undefined =>
    id ? key.message(id) : undefined;

  /** Style (paragraph + shape) and text of a text-bearing object payload. */
  function textOf(type: number, m: Message | undefined) {
    const refs = textRefs(type, m);
    const storage = storageOf(refs.storage);
    const paragraphs = readParagraphs(storage, (id) => str(key.message(id), 2));
    return {
      ...refs,
      paragraphs,
      text: plainText(paragraphs),
      style: textStyle(firstParagraphStyle(storage), refs.shapeStyle),
    };
  }

  // ---- runs, paragraphs and lists ----
  let where = ''; // "Slide 3" while converting a slide, for the notes
  const note = (text: string): void => {
    const line = where ? `${where}: ${text}` : text;
    if (!notes.includes(line)) notes.push(line);
  };
  const runClasses = new Map<string, string>(); // declarations -> class name

  /** The wrapper a run needs: Markdown emphasis when bold and italic are all it sets, else a class on a span. */
  function runWrap(run: TextRun): { key: string; open: string; close: string } {
    const props = charProps(
      run.charStyle ? inheritedProps(key, run.charStyle, 11) : undefined,
    );
    const bold = props.weight === 700;
    const extras =
      props.size !== undefined ||
      props.tracking !== undefined ||
      props.color !== undefined ||
      props.gradient !== undefined ||
      props.underline ||
      props.strike ||
      props.baseline !== undefined ||
      props.shift !== undefined ||
      props.caps !== undefined ||
      props.unknownCaps !== undefined ||
      (props.weight !== undefined && props.weight !== 400 && !bold);
    let wrap = { key: '', open: '', close: '' };
    if (!extras) {
      const marks = `${bold ? '**' : ''}${props.italic ? '*' : ''}`;
      wrap = { key: marks, open: marks, close: marks };
    } else {
      const { typography, paint } = charDeclarations(props);
      const decls = [...typography, ...paint];
      const id = decls.join(';');
      let cls = runClasses.get(id);
      if (!cls) {
        cls = `kn-run-${runClasses.size + 1}`;
        runClasses.set(id, cls);
        cssRules.set(cls, decls);
      }
      wrap = { key: `span:${cls}`, open: '[', close: `]{.${cls}}` };
    }
    if (run.link) {
      const url = run.link.replace(
        /[()\s]/g,
        (c) =>
          `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
      );
      wrap = {
        key: `${wrap.key}|link:${run.link}`,
        open: `[${wrap.open}`,
        close: `${wrap.close}](${url})`,
      };
    }
    return wrap;
  }

  /** The inline Markdown of a paragraph's runs. Runs that wrap the same way are merged first. */
  function inline(runs: TextRun[]): string {
    const merged: { wrap: ReturnType<typeof runWrap>; text: string }[] = [];
    for (const run of runs) {
      const wrap = runWrap(run);
      const last = merged.at(-1);
      if (last && last.wrap.key === wrap.key) last.text += run.text;
      else merged.push({ wrap, text: run.text });
    }
    return merged
      .map(({ wrap, text }) => {
        const body = text.trim();
        if (!body || !wrap.key)
          return escapeInline(text).replaceAll('\n', '\\\n');
        const lead = text.slice(0, text.length - text.trimStart().length);
        const tail = text.slice(text.trimEnd().length);
        return `${lead}${wrap.open}${escapeInline(body).replaceAll('\n', '\\\n')}${wrap.close}${tail}`;
      })
      .join('');
  }

  /** The list style in force for a paragraph: the storage's own, else the paragraph style's. */
  const listStyleOf = (p: TextParagraph): number | undefined =>
    p.listStyle ??
    (ref(sub(p.paraStyle ? key.message(p.paraStyle) : undefined, 12), 40) ||
      undefined);

  /**
   * The Markdown marker of a list item, and the classes its list needs for what Markdown cannot
   * say (the number format, a custom bullet character or colour). Undefined for a paragraph that
   * is not a list item.
   */
  function listInfo(
    p: TextParagraph,
  ): { marker: string; classes: string[] } | undefined {
    const styleId = listStyleOf(p);
    const label = listNumber(key, styleId, 11, p.level);
    if (!label) return undefined;
    const classes: string[] = [];
    if (label === LABEL.number) {
      const codes = [0, 1, 2].map(
        (d) => listNumber(key, styleId, 15, p.level + d) ?? 0,
      );
      if (codes.some((c) => c !== 0)) {
        const name = `kn-num-${codes.join('-')}`;
        cssRaw.set(name, numberingCss(name, codes));
        classes.push(name);
      }
      return { marker: '1.', classes };
    }
    if (label === LABEL.image) {
      note('an image bullet is a plain bullet');
    } else {
      const char = bulletChar(key, styleId, p.level);
      if (char && char !== '•') {
        const name = `kn-bullet-${char.codePointAt(0)!.toString(16)}`;
        cssRaw.set(
          name,
          `.emiljs .slide .kn-list.${name} ul {\n  list-style-type: ${JSON.stringify(`${char} `)};\n}`,
        );
        classes.push(name);
      }
    }
    const color = colorCss(bulletColor(key, styleId));
    if (color) {
      const name = `kn-bullet-color-${color.slice(1)}`;
      cssRaw.set(
        name,
        `.emiljs .slide .kn-list.${name} li::marker {\n  color: ${color};\n}`,
      );
      classes.push(name);
    }
    return { marker: '-', classes };
  }

  /**
   * CSS for a numbered list's formats at three depths. `1)` and `(1)` have no built-in list style,
   * so they get an `@counter-style` that extends the base type.
   */
  function numberingCss(name: string, codes: number[]): string {
    const out: string[] = [];
    const styles = codes.map((code, depth) => {
      const f = numberFormat(code) ?? numberFormat(0)!;
      let type: string = f.type;
      if (f.punctuation !== 'dot') {
        type = `kn-${f.type}-${f.punctuation}`;
        const prefix = f.punctuation === 'both' ? 'prefix: "("; ' : '';
        out.push(
          `@counter-style ${type} {\n  system: extends ${f.type};\n  ${prefix}suffix: ") ";\n}`,
        );
      }
      const selector = ['ol', 'ol ol', 'ol ol ol'][depth]!;
      return `.emiljs .slide .${name} ${selector} {\n  list-style-type: ${type};\n}`;
    });
    return [...new Set(out), ...styles].join('\n\n');
  }

  /** A class that indents a paragraph by its list level, for a paragraph that is not a list item. */
  function indentClass(p: TextParagraph): string | undefined {
    if (!p.level) return undefined;
    const pt = listNumber(key, listStyleOf(p), 13, p.level);
    if (!pt) return undefined;
    const px = round2(pt * SCALE);
    const name = `kn-indent-${String(px).replace('.', '_')}`;
    cssRules.set(name, [`padding-left:${px}px`]);
    return name;
  }

  /**
   * The paragraphs of a text box as Markdown. Each carries its paragraph style's class when it is
   * not a list item; consecutive list items share one `.kn-list` wrapper (a nested fenced div)
   * carrying the class instead. Nesting follows the list level, four spaces each.
   */
  function renderParagraphs(
    paragraphs: TextParagraph[],
    style: TextStyle,
    heading: boolean,
  ): { chunks: string[][]; hasList: boolean } {
    const chunks: string[][] = [];
    let list: string[] = [];
    let listClass = '';
    const flush = (): void => {
      if (list.length)
        chunks.push([`::: {${listClass}.kn-list}`, ...list, ':::']);
      list = [];
    };
    const classList = (...names: (string | undefined)[]): string =>
      names
        .filter(Boolean)
        .map((n) => `.${n}`)
        .join(' ');
    const first = paragraphs[0]?.paraStyle;
    let hasList = false;
    paragraphs.forEach((p, i) => {
      const cls =
        i === 0 || p.paraStyle === first
          ? style.textClass
          : textStyle(p.paraStyle, undefined).textClass;
      const body = escapeStart(inline(p.runs));
      const item = listInfo(p);
      if (item) {
        if (!list.length) listClass = classList(cls, ...item.classes) + ' ';
        list.push(`${' '.repeat(4 * p.level)}${item.marker} ${body}`);
        hasList = true;
        return;
      }
      flush();
      const names = classList(cls, indentClass(p));
      const attrs = names ? ` {${names}}` : '';
      chunks.push([`${heading && i === 0 ? '# ' : ''}${body}${attrs}`]);
    });
    flush();
    if (hasList)
      cssRaw.set(
        'kn-list',
        '.emiljs .slide .kn-list ul,\n.emiljs .slide .kn-list ol {\n  margin: 0;\n  padding-left: 1em;\n}\n\n.emiljs .slide .kn-list li::marker {\n  color: currentcolor;\n}',
      );
    return { chunks, hasList };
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
    /** Empty for a placeholder that holds no text yet: it is emitted as a `placeholder` block. */
    paragraphs: TextParagraph[];
    heading: boolean;
    prompt?: string;
  }

  /**
   * Emit one text block: a positioned, flex-anchored wrapper holding the styled paragraphs. The
   * wrapper's fence is longer than a list wrapper's, so the two nest.
   */
  function textBlock({
    frame,
    style,
    paragraphs,
    heading,
    prompt,
  }: TextBlock): string[] {
    const attrs = [
      ...(frame ? frameAttrs(frame, slide) : []),
      `.${style.boxClass}`,
    ];
    if (frame?.fitted) {
      attrs.push('.kn-fit');
      cssRules.set('kn-fit', ['white-space:nowrap']);
    }
    const cls = style.textClass ? `.${style.textClass}` : '';
    let chunks: string[][];
    let fence = ':::';
    if (paragraphs.length) {
      const rendered = renderParagraphs(paragraphs, style, heading);
      chunks = rendered.chunks;
      if (rendered.hasList) fence = '::::';
    } else {
      chunks = [
        [
          heading
            ? `# {placeholder="${prompt}" ${cls}}`
            : `{placeholder="${prompt}" ${cls}}`,
        ],
      ];
    }
    const inner = chunks.flatMap((c, i) => (i ? ['', ...c] : c));
    return [`${fence} {${attrs.join(' ')}}`, ...inner, fence, ''];
  }

  function convertSlide(entry: SlideEntry): string {
    where = `Slide ${doc.slides.indexOf(entry) + 1}`;
    const objs = key.fileObjects(entry.file);
    const root = key.message(entry.id);
    const layout = readLayout(ref(root, 17));

    const lines: string[] = [];
    const boxes: string[] = [];
    const images: ImageInfo[] = [];

    for (const o of objs)
      for (const [n, p] of o.payloads.entries()) {
        const m = key.message(o.id, n);
        if (p.type === TYPE.shape) {
          // A free text box has its own frame and style. A shape without text is not converted yet.
          const t = textOf(p.type, m);
          if (t.paragraphs.length)
            boxes.push(
              ...textBlock({
                frame: textBoxFrame(m),
                style: t.style,
                paragraphs: t.paragraphs,
                heading: false,
              }),
            );
        } else if (p.type === TYPE.placeholder) {
          const t = textOf(p.type, m);
          if (t.kind !== KIND.title && t.kind !== KIND.body) continue;
          const slot = layout.byKind[t.kind];
          if (!slot) continue;
          // An empty placeholder the layout does not show (Blank, Title Only's body, ...) is invisible in Keynote.
          if (!t.text && !layout.shown.has(slot.id)) continue;
          lines.push(
            ...textBlock({
              frame: slot.geometry,
              style: slot.style,
              paragraphs: t.paragraphs,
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

    lines.push(...boxes);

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
          paragraphs: [],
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
          paragraphs: [],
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
            paragraphs: [],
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
  where = '';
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
      .concat(
        [...cssRaw]
          .filter(([name]) => (body + templateBody).includes(`.${name}`))
          .map(([, rule]) => rule),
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
