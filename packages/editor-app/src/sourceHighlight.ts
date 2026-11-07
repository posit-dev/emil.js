/**
 * Limited syntax highlighting for the source pane: the `***` slide separators
 * and the YAML chunks (the deck's frontmatter and each slide's own), nothing
 * else. Pure line classification; `SourcePane` paints it behind its textarea.
 */

export type LineKind =
  | 'text'
  /** A `***` line between slides. */
  | 'separator'
  /** The `---` line opening or closing a YAML chunk. */
  | 'yaml-fence'
  /** A line inside a YAML chunk. */
  | 'yaml';

const SEPARATOR = /^\*{3,}\s*$/;
const YAML_FENCE = /^---\s*$/;
const CODE_FENCE = /^\s*(`{3,}|~{3,})/;

/**
 * Classify each line of `source`. A `---` line opens a YAML chunk only at the
 * start of the deck or straight after a `***` separator (blank lines between
 * are fine) and only when a closing `---` follows; lines inside fenced code
 * are always plain text.
 */
export function classifyLines(source: string): LineKind[] {
  const lines = source.split('\n');
  const kinds: LineKind[] = [];
  // True at the start of the deck and after a separator, until real content.
  let atSlideStart = true;
  let fence: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    if (fence) {
      kinds.push('text');
      const m = CODE_FENCE.exec(line);
      if (m && m[1]![0] === fence[0] && m[1]!.length >= fence.length) {
        fence = null;
      }
      continue;
    }

    if (SEPARATOR.test(line)) {
      kinds.push('separator');
      atSlideStart = true;
      continue;
    }

    if (atSlideStart && YAML_FENCE.test(line)) {
      let close = -1;
      for (let j = i + 1; j < lines.length; j++) {
        if (YAML_FENCE.test(lines[j]!)) {
          close = j;
          break;
        }
        if (SEPARATOR.test(lines[j]!)) break;
      }
      if (close !== -1) {
        kinds.push('yaml-fence');
        for (let j = i + 1; j < close; j++) kinds.push('yaml');
        kinds.push('yaml-fence');
        i = close;
        atSlideStart = false;
        continue;
      }
    }

    const open = CODE_FENCE.exec(line);
    if (open) fence = open[1]!;
    if (line.trim() !== '') atSlideStart = false;
    kinds.push('text');
  }
  return kinds;
}
