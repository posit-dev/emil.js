/**
 * Turn a slide's Markdown body into a layout skeleton (issue #276): keep the
 * structure (headings, `.columns` wrappers, image slots, quotes) and swap the
 * real content for A25/A26 placeholder blocks. Line-based on purpose: a slide
 * body is plain Markdown, and the structure that matters is one block per line
 * run.
 */

const TEXT_PROMPT = 'Click to add text';
const IMAGE_PROMPT = 'Click to add a picture';

const HEADING = /^(#{1,6})[ \t]+(.*)$/;
const TRAILING_ATTRS = /\s*\{([^{}]*)\}\s*$/;
const FENCE = /^\s*(```+|~~~+)/;
const DIV_FENCE = /^\s*:{3,}/;
const IMAGE = /^!\[[^\]]*\]\([^)]*\)(\{[^{}]*\})?\s*$/;

function placeholderAttr(prompt: string, otherAttrs = ''): string {
  const rest = otherAttrs.replace(/(^|\s)placeholder="[^"]*"/g, '').trim();
  return `{${rest ? `${rest} ` : ''}placeholder="${prompt}"}`;
}

function headingPrompt(level: number): string {
  if (level <= 1) return 'Click to add title';
  if (level === 2) return 'Click to add title';
  return 'Click to add heading';
}

export function slideToSkeletonSource(source: string): string {
  const out: string[] = [];
  const lines = source.split('\n');
  let fence: string | null = null;
  // The kind of run being collapsed: consecutive text or quote lines become one block.
  let run: 'text' | 'quote' | null = null;

  for (const line of lines) {
    if (fence !== null) {
      if (line.trim().startsWith(fence)) fence = null;
      continue;
    }
    const fenceMatch = FENCE.exec(line);
    if (fenceMatch) {
      fence = fenceMatch[1]![0]!.repeat(3);
      out.push(placeholderAttr(TEXT_PROMPT));
      run = 'text';
      continue;
    }
    if (line.trim() === '') {
      run = null;
      out.push(line);
      continue;
    }
    if (DIV_FENCE.test(line)) {
      run = null;
      out.push(line);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      run = null;
      const level = heading[1]!.length;
      const attrs = TRAILING_ATTRS.exec(heading[2]!)?.[1] ?? '';
      out.push(`${heading[1]} ${placeholderAttr(headingPrompt(level), attrs)}`);
      continue;
    }
    if (IMAGE.test(line.trim())) {
      run = null;
      const attrs = /\{([^{}]*)\}\s*$/.exec(line)?.[1] ?? '';
      out.push(`![${IMAGE_PROMPT}]()${placeholderAttr(IMAGE_PROMPT, attrs)}`);
      continue;
    }
    if (line.startsWith('>')) {
      if (run !== 'quote') {
        out.push(`> ${placeholderAttr('Click to add quote')}`);
      }
      run = 'quote';
      continue;
    }
    if (run !== 'text') {
      const attrs = /^\{([^{}]*)\}$/.exec(line.trim())?.[1] ?? '';
      out.push(placeholderAttr(TEXT_PROMPT, attrs));
    }
    run = 'text';
  }
  return out.join('\n');
}
