/**
 * Frontmatter validation against the contract JSON Schemas. buildDeck runs this
 * so an invalid deck fails fast with a readable error rather than silently
 * emitting wrong DOM.
 */
import { documentSchema, slideSchema } from '@emiljs/contract';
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

export function assertValidDocument(fm: Record<string, unknown>): void {
  if (!validateDocumentSchema(fm)) {
    throw new Error(
      `Invalid document frontmatter: ${format(validateDocumentSchema.errors)}`,
    );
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
}
