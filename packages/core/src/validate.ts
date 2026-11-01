/**
 * Frontmatter validation against the contract JSON Schemas. buildDeck runs this
 * so an invalid deck fails fast with a readable error rather than silently
 * emitting wrong DOM.
 */
import { documentSchema, slideSchema } from '@emiljs/contract';
import { assertSafeToken, assertSafeValue } from './css-safety.js';
import _Ajv2020 from 'ajv/dist/2020.js';

const Ajv2020 = _Ajv2020 as unknown as typeof _Ajv2020.default;

// `verbose` keeps each error's `parentSchema`, which `format` needs to suggest
// the nearest known key for an unknown one.
const ajv = new Ajv2020({ allErrors: true, strict: false, verbose: true });
ajv.addSchema(slideSchema); // referenced by document.schema via $ref
const validateDocumentSchema = ajv.compile(documentSchema);
const validateSlideSchema = ajv.compile(slideSchema);

/** Levenshtein distance, for the "did you mean" suggestion on an unknown key. */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j]! + 1,
        row[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = row;
  }
  return prev[b.length]!;
}

/** The closest known key to `key` (within a typo's reach), or undefined. */
function nearestKey(key: string, known: string[]): string | undefined {
  let best: string | undefined;
  let bestDistance = Math.max(2, Math.floor(key.length / 3)) + 1;
  for (const candidate of known) {
    const d = editDistance(key.toLowerCase(), candidate.toLowerCase());
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best;
}

/** Keys that moved into an extension's entry (SPEC A47), with where they went. */
const MOVED_KEYS: Record<string, string> = {
  shiki:
    'highlighting is the `shiki` extension: use `extensions: [{ name: shiki, enabled: false }]` to turn it off, or `enabled: true` to load it even without a language fence',
  'shiki-style': 'use `extensions: [{ name: shiki, options: { style: ... } }]`',
  'shiki-langs':
    'use `extensions: [{ name: shiki, options: { langs: [...] } }]`',
  'shiki-aliases':
    'use `extensions: [{ name: shiki, options: { aliases: { ... } } }]`',
};

function format(errors: typeof validateDocumentSchema.errors): string {
  return (errors ?? [])
    .map((e) => {
      const where = e.instancePath || '/';
      if (e.keyword !== 'additionalProperties') return `${where} ${e.message}`;
      const key = String(
        (e.params as { additionalProperty: string }).additionalProperty,
      );
      if (Object.hasOwn(MOVED_KEYS, key)) {
        return `${where} has unknown key "${key}" (it moved: ${MOVED_KEYS[key]})`;
      }
      const props = (e.parentSchema as { properties?: object } | undefined)
        ?.properties;
      const suggestion = nearestKey(key, Object.keys(props ?? {}));
      return `${where} has unknown key "${key}"${
        suggestion ? ` (did you mean "${suggestion}"?)` : ''
      }`;
    })
    .join('; ');
}

/** Reject `style:` keys/values and `background*` strings that would break out of the inline style attribute. */
function assertSafeSlideStyle(fm: Record<string, unknown>): void {
  const { style } = fm;
  if (style && typeof style === 'object') {
    for (const [key, value] of Object.entries(style)) {
      assertSafeToken(key, value);
    }
  }
  for (const key of ['background', 'background-size']) {
    if (typeof fm[key] === 'string') assertSafeValue(key, fm[key]);
  }
  if (fm['background-video'] && fm['background-iframe']) {
    throw new Error(
      '`background-video` and `background-iframe` are mutually exclusive',
    );
  }
}

export function assertValidDocument(fm: Record<string, unknown>): void {
  if (!validateDocumentSchema(fm)) {
    throw new Error(
      `Invalid document frontmatter: ${format(validateDocumentSchema.errors)}`,
    );
  }
  try {
    assertSafeSlideStyle(fm);
    const { defaults } = fm;
    if (defaults && typeof defaults === 'object') {
      assertSafeSlideStyle(defaults as Record<string, unknown>);
    }
  } catch (e) {
    throw new Error(`Invalid document frontmatter: ${(e as Error).message}`);
  }
}

export function assertValidSlide(
  fm: Record<string, unknown>,
  index: number,
): void {
  if (!validateSlideSchema(fm)) {
    throw new Error(
      `Invalid frontmatter on slide ${index + 1}: ${format(validateSlideSchema.errors)}`,
    );
  }
  try {
    assertSafeSlideStyle(fm);
  } catch (e) {
    throw new Error(
      `Invalid frontmatter on slide ${index + 1}: ${(e as Error).message}`,
    );
  }
}
