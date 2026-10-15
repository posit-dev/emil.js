/**
 * Measuring a deck's layout in a real browser, for skills that fix layout.
 *
 * The canvas is a fixed box (`--emiljs-basis`, 1280px wide at every viewport),
 * so one measurement is valid whatever the window size. What is measured, once
 * per slide, is everything a skill needs to work out arithmetically what a
 * change would do, without asking the browser again for each candidate: the
 * canvas and content box, where each top-level block sits, and for each run of
 * text the width of every word (from canvas `measureText()`, the browser's own
 * font engine). Re-wrapping at another size is then a loop over those widths,
 * not a layout.
 */
import { emit } from '@emiljs/core';
import type { Deck } from '@emiljs/core';

/** A top-level in-flow block, in canvas pixels from the top of the slide. */
export interface BlockMetrics {
  /** `data-emiljs-anchor` (`b0`, `b1`, ...), as in `BlockAnchor`; empty for a raw HTML block, which has none. */
  anchor: string;
  tag: string;
  top: number;
  bottom: number;
  /** For a list: where each direct item sits. */
  items?: { top: number; bottom: number }[];
}

/**
 * One piece of content with a height that responds to the font size in a
 * known way: `text` re-wraps (its words are measured), `scaled` shrinks in
 * proportion (a table, code, math), `fixed` does not (an image, an embed).
 */
export interface UnitMetrics {
  kind: 'text' | 'scaled' | 'fixed';
  height: number;
  /** For `text`: the line height, the available width, each word's width and a space's, all in px at the current size. */
  lineHeight?: number;
  width?: number;
  words?: number[];
  space?: number;
}

export interface SlideMetrics {
  /** `false` for a slide that has no layout to measure (a hidden slide). */
  measured: boolean;
  canvas: { width: number; height: number };
  /** The slide's font size in px. */
  fontSize: number;
  /** Height of the content box (the canvas inside its padding). */
  available: number;
  /** Height the in-flow content needs, from the top of the content box. */
  used: number;
  blocks: BlockMetrics[];
  units: UnitMetrics[];
}

export interface SlideMeasurer {
  /** Metrics for every slide of the deck, in order. */
  measure(deck: Deck): Promise<SlideMetrics[]>;
}

/**
 * Runs inside the page (it is sent as source), so it is self-contained: no
 * imports and nothing from the module around it.
 */
export async function extractMetrics(): Promise<SlideMetrics[]> {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;

  const canvas = document.createElement('canvas').getContext('2d')!;
  const REPLACED = 'img,video,iframe,svg,canvas,object,embed,picture';
  const px = (v: string): number => parseFloat(v) || 0;
  const results: SlideMetrics[] = [];

  const ownText = (el: Element): Text[] => {
    const nodes: Text[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n as Text;
      if (!text.data.trim()) continue;
      let owner: Element = el;
      for (let p = text.parentElement; p && p !== el; p = p.parentElement) {
        if (!getComputedStyle(p).display.startsWith('inline')) {
          owner = p;
          break;
        }
      }
      if (owner === el) nodes.push(text);
    }
    return nodes;
  };

  for (const section of Array.from(
    document.querySelectorAll('section.slide'),
  )) {
    const surface = section.querySelector<HTMLElement>(
      ':scope > .emiljs-surface',
    );
    const empty: SlideMetrics = {
      measured: false,
      canvas: { width: 0, height: 0 },
      fontSize: 0,
      available: 0,
      used: 0,
      blocks: [],
      units: [],
    };
    if (
      !surface ||
      surface.offsetWidth === 0 ||
      getComputedStyle(section).display === 'none'
    ) {
      results.push(empty);
      continue;
    }

    const surfaceRect = surface.getBoundingClientRect();
    const scale = surfaceRect.width / surface.offsetWidth || 1;
    const style = getComputedStyle(surface);
    const padTop = px(style.paddingTop);
    const padBottom = px(style.paddingBottom);
    const top = (r: DOMRect) => (r.top - surfaceRect.top) / scale;
    const bottom = (r: DOMRect) => (r.bottom - surfaceRect.top) / scale;

    const blocks: BlockMetrics[] = [];
    const units: UnitMetrics[] = [];
    const elements: HTMLElement[] = [];

    for (const child of Array.from(surface.children) as HTMLElement[]) {
      // A plain fenced block carries its anchor on the inner `<code>` (SPEC
      // A12) and a raw HTML block carries none, but both take space in the flow.
      const anchor =
        child.getAttribute('data-emiljs-anchor') ??
        child
          .querySelector('[data-emiljs-anchor]')
          ?.getAttribute('data-emiljs-anchor') ??
        '';
      const position = getComputedStyle(child).position;
      if (position !== 'static' && position !== 'relative') continue;
      if (child.hasAttribute('data-emiljs-positioned')) continue;
      const rect = child.getBoundingClientRect();
      const block: BlockMetrics = {
        anchor,
        tag: child.tagName,
        top: top(rect),
        bottom: bottom(rect),
      };
      if (child.tagName === 'UL' || child.tagName === 'OL') {
        block.items = (Array.from(child.children) as HTMLElement[])
          .filter((li) => li.tagName === 'LI')
          .map((li) => {
            const r = li.getBoundingClientRect();
            return { top: top(r), bottom: bottom(r) };
          });
      }
      blocks.push(block);
      elements.push(child);
    }

    elements.forEach((el, i) => {
      const block = blocks[i]!;
      const height = block.bottom - block.top;
      if (el.matches(REPLACED) || el.querySelector(REPLACED)) {
        units.push({ kind: 'fixed', height });
        return;
      }
      if (el.matches('pre,table') || el.querySelector('pre,table,math')) {
        units.push({ kind: 'scaled', height });
        return;
      }
      const leaves = [el, ...Array.from(el.querySelectorAll<HTMLElement>('*'))];
      for (const leaf of leaves) {
        const display = getComputedStyle(leaf).display;
        if (
          display.startsWith('inline') ||
          display === 'none' ||
          display === 'contents'
        ) {
          continue;
        }
        const nodes = ownText(leaf);
        if (nodes.length === 0) continue;

        const words: number[] = [];
        let space = 0;
        for (const node of nodes) {
          const s = getComputedStyle(node.parentElement!);
          canvas.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
          const spacing = px(s.letterSpacing);
          if (space === 0) space = canvas.measureText(' ').width;
          const transformed =
            s.textTransform === 'uppercase'
              ? node.data.toUpperCase()
              : s.textTransform === 'lowercase'
                ? node.data.toLowerCase()
                : node.data;
          for (const word of transformed.split(/\s+/).filter(Boolean)) {
            words.push(canvas.measureText(word).width + spacing * word.length);
          }
        }

        const range = document.createRange();
        range.setStartBefore(nodes[0]!);
        range.setEndAfter(nodes[nodes.length - 1]!);
        const rect = range.getBoundingClientRect();
        // Nested blocks (a sub-list) sit inside the range but are their own units.
        const nested = (Array.from(leaf.children) as HTMLElement[])
          .filter((c) => !getComputedStyle(c).display.startsWith('inline'))
          .reduce(
            (sum, c) => sum + c.getBoundingClientRect().height / scale,
            0,
          );
        const ls = getComputedStyle(leaf);
        const fontSize = px(ls.fontSize);
        units.push({
          kind: 'text',
          height: Math.max(0, rect.height / scale - nested),
          lineHeight: px(ls.lineHeight) || fontSize * 1.2,
          width: leaf.clientWidth - px(ls.paddingLeft) - px(ls.paddingRight),
          words,
          space,
        });
      }
    });

    const maxBottom = blocks.reduce((m, b) => Math.max(m, b.bottom), padTop);
    results.push({
      measured: true,
      canvas: { width: surface.offsetWidth, height: surface.offsetHeight },
      fontSize: px(style.fontSize),
      available: surface.offsetHeight - padTop - padBottom,
      used: maxBottom - padTop,
      blocks,
      units,
    });
  }
  return results;
}

/** The part of a Playwright or Puppeteer page the measurer needs. */
export interface PageLike {
  setContent(html: string): Promise<unknown>;
  /** Evaluate a JavaScript expression in the page and return its (awaited) value. */
  evaluate<T = unknown>(expression: string): Promise<T>;
}

export interface PageMeasurerOptions {
  /**
   * The deck's stylesheet: core's `base.css`, the theme rules and vocabulary,
   * and the theme itself, in cascade order, as the build would link them.
   */
  css: string;
}

/**
 * A measurer over a page you already have (Playwright, Puppeteer, or anything
 * with `setContent` and `evaluate`). Each `measure` renders the deck with the
 * real emitter, waits for fonts, and reads the layout once.
 */
export function createPageMeasurer(
  page: PageLike,
  { css }: PageMeasurerOptions,
): SlideMeasurer {
  return {
    async measure(deck) {
      const { html } = emit(deck, { sanitize: false });
      await page.setContent(
        `<!doctype html><html><head><meta charset="utf-8"><title>deck</title><style>${css}</style></head><body>${html}</body></html>`,
      );
      return page.evaluate<SlideMetrics[]>(`(${extractMetrics.toString()})()`);
    },
  };
}
