/**
 * Protecting what must not be translated. A run of inline Markdown mixes prose
 * with things that are not prose: code, math, link targets, `{...}` attribute
 * spans, raw HTML. Each is swapped for a numbered marker before the text goes
 * to the model and swapped back after, so the model cannot translate or
 * corrupt them, and a reply that loses or invents a marker is detected.
 */

const OPEN = '⟦';
const CLOSE = '⟧';
const MARKER = /⟦(\d+)⟧/g;

const CODE_SPAN = /(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g;
// Pandoc's rules: `$` opens before a non-space and closes after a non-space
// that is not followed by a digit, so `$5 and $10` is currency, not math. A
// formula may span a line break (SPEC A36).
const MATH = /\$\$[\s\S]+?\$\$|\$(?!\s)(?:\\.|[^$\\])+?(?<!\s)\$(?!\d)/g;
const ATTRIBUTE_SPAN = /\{[^{}\n]*\}/g;
const LINK_DESTINATION = /\]\(\s*(<[^>\n]*>|[^\s)]*)/g;
const LINK_REFERENCE = /\]\[([^\]\n]*)\]/g;
const HTML_TAG = /<\/?[A-Za-z][^>\n]*>/g;
const BARE_URL = /\bhttps?:\/\/[^\s<>)\]]+/g;
const PLACEHOLDER_PROMPT = /placeholder="([^"]*)"/;

export interface Protected {
  /** The text with every protected span replaced by a `⟦n⟧` marker. */
  text: string;
  /** What each marker stands for, by marker number minus one. */
  slots: string[];
}

export function protect(content: string): Protected {
  const slots: string[] = [];
  const slot = (raw: string) => `${OPEN}${slots.push(raw)}${CLOSE}`;

  const text = content
    .replace(CODE_SPAN, slot)
    .replace(MATH, slot)
    .replace(ATTRIBUTE_SPAN, (span) => {
      // A placeholder's prompt is text a reader sees (SPEC A25), so it is
      // translated; everything else in the span is vocabulary.
      const prompt = PLACEHOLDER_PROMPT.exec(span);
      if (!prompt) return slot(span);
      const start = prompt.index + 'placeholder="'.length;
      const end = start + prompt[1]!.length;
      return `${slot(span.slice(0, start))}${prompt[1]}${slot(span.slice(end))}`;
    })
    .replace(LINK_DESTINATION, (match, destination: string) =>
      destination === ''
        ? match
        : match.slice(0, match.length - destination.length) + slot(destination),
    )
    .replace(LINK_REFERENCE, (match, label: string) =>
      label === '' ? match : `][${slot(label)}]`,
    )
    .replace(HTML_TAG, slot)
    .replace(BARE_URL, slot);

  return { text, slots };
}

/** Marker numbers in `text`, in order. */
function markers(text: string): number[] {
  return [...text.matchAll(MARKER)].map((m) => Number(m[1]));
}

/** Whether `text` contains something a reader would read, once the markers are removed. */
export function hasProse(text: string): boolean {
  return /\p{L}/u.test(text.replace(MARKER, ''));
}

/** Whether a run can be translated line for line: no protected span crosses a line. */
export function isLineSafe(content: string, protectedText: Protected): boolean {
  return content.split('\n').length === protectedText.text.split('\n').length;
}

export type Reply = { ok: true; text: string } | { ok: false; reason: string };

/**
 * Check one translated string against the one it came from and swap the
 * markers back for what they stand for. It must keep every marker exactly
 * once (order may change: word order differs between languages) and keep the
 * line count, so the text still fits the lines it was taken from.
 */
export function restore(original: Protected, translated: string): Reply {
  const want = markers(original.text).sort((a, b) => a - b);
  const got = markers(translated).sort((a, b) => a - b);
  if (want.length !== got.length || want.some((n, i) => n !== got[i])) {
    return {
      ok: false,
      reason: 'the reply lost, repeated or invented a ⟦n⟧ marker',
    };
  }
  if (original.text.split('\n').length !== translated.split('\n').length) {
    return { ok: false, reason: 'the reply changed the number of lines' };
  }
  if (translated.trim() === '')
    return { ok: false, reason: 'the reply was empty' };
  return {
    ok: true,
    text: translated.replace(
      MARKER,
      (_, n: string) => original.slots[Number(n) - 1]!,
    ),
  };
}

/** The base languages written right to left. */
const RTL = new Set([
  'ar',
  'he',
  'fa',
  'ur',
  'yi',
  'ps',
  'sd',
  'ug',
  'dv',
  'ckb',
  'syr',
  'ks',
  'iw',
]);

/** Whether a BCP-47 tag names a language written right to left. */
export function isRtl(tag: string): boolean {
  const base = tag.toLowerCase().split('-')[0]!;
  if (/-(arab|hebr|thaa|syrc|adlm|nkoo)\b/i.test(tag)) return true;
  return RTL.has(base);
}
