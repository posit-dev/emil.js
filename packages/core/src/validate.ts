/**
 * Frontmatter validation against the contract JSON Schemas. buildDeck runs this
 * so an invalid deck fails fast with a readable error rather than silently
 * emitting wrong DOM.
 */
import { documentSchema, slideSchema } from '@emiljs/contract';
import { assertSafeToken, assertSafeValue } from './css-safety.js';
import _Ajv2020 from 'ajv/dist/2020.js';

const Ajv2020 = _Ajv2020 as unknown as typeof _Ajv2020.default;

const ajv = new Ajv2020({ allErrors: true, strict: false });
ajv.addSchema(slideSchema); // referenced by document.schema via $ref
const validateDocumentSchema = ajv.compile(documentSchema);
const validateSlideSchema = ajv.compile(slideSchema);

function format(errors: typeof validateDocumentSchema.errors): string {
  return (errors ?? [])
    .map((e) => `${e.instancePath || '/'} ${e.message}`)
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
