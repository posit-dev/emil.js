/**
 * The extension registry (SPEC A46, A47): everything about extensions that is
 * not I/O. A host (the CLI, the editor, React, Quarto's Deno) loads extension
 * objects however it can and hands them to `createExtensionRegistry`, which
 * checks them, applies list order, reports conflicts and composes their build
 * halves into the pieces `renderMarkdown` and `emit` consume. Core never touches
 * the filesystem or `import()`s an extension.
 */
import type MarkdownIt from 'markdown-it';
import type {
  Extension,
  ExtensionContext,
  ExtensionMode,
  ExtensionVocabulary,
} from '@emiljs/extension';
import _Ajv2020 from 'ajv/dist/2020.js';
import { parse } from './parse.js';
import type { MarkdownHooks } from './render.js';
import { mergeLayoutSkeletons } from './reorder.js';
import type { Deck } from './types.js';

const Ajv2020 = _Ajv2020 as unknown as typeof _Ajv2020.default;

/** The extension API version this build of core supports (`apiVersion` in an extension). */
export const SUPPORTED_EXTENSION_API_VERSION = 1;

/** An extension together with what the host knows about it. A bare `Extension` is also accepted. */
export interface ExtensionInput {
  extension: Extension;
  /** The deck's `options` entry for this extension. */
  options?: Record<string, unknown>;
  /** Where the host found it (a path, `emiljs-extensions`, `built-in`), for reports. */
  source?: string;
}

export interface CreateExtensionRegistryOptions {
  /** `trusted` (default) or `untrusted`; passed to every hook as `ctx.mode`. */
  mode?: ExtensionMode;
  /**
   * The host's implicit first-party extensions (Shiki, KaTeX). They sit at the
   * head of the list, so a listed extension overrides one without a warning.
   */
  defaults?: readonly (Extension | ExtensionInput)[];
  /** The deck's document frontmatter, handed to hooks read-only. */
  frontmatter?: Record<string, unknown>;
}

/** A fence handler with its context bound. */
export type BoundFenceHandler = (
  code: string,
) => string | undefined | null | false;

export interface ExtensionReportEntry {
  name: string;
  version?: string;
  apiVersion: number;
  source: string;
  /** True for a host default (not listed in the deck). */
  isDefault: boolean;
  fences: string[];
  hooks: Array<'highlightCode' | 'renderMath' | 'transformHtml' | 'markdownIt'>;
  classes: string[];
  variants: string[];
  layouts: string[];
  cssBytes: number;
  hasTemplates: boolean;
  /** The `layout-name` of each skeleton in the extension's templates. */
  templateLayouts: string[];
  hasRuntime: boolean;
  /** `runtime.enhancement`: the build half emits complete static HTML. */
  enhancement: boolean;
  hasOptionsSchema: boolean;
}

export interface ExtensionRegistry {
  /** Composed `highlightCode` / `renderMath`, per emit, no shared state. */
  hooks: MarkdownHooks;
  /** Fence language (lower case) to its winning handler. Runs before `highlightCode`. */
  fences: ReadonlyMap<string, BoundFenceHandler>;
  /** markdown-it installers, in list order. */
  markdownIt: ReadonlyArray<(md: MarkdownIt) => void>;
  /** `transformHtml` steps, in list order. */
  transforms: ReadonlyArray<(html: string) => string>;
  css: ReadonlyArray<{ name: string; css: string; builtin?: boolean }>;
  vocabulary: Required<ExtensionVocabulary>;
  templates: ReadonlyArray<{ name: string; text: string }>;
  runtimes: ReadonlyArray<{
    name: string;
    code: string;
    options: Record<string, unknown>;
    enhancement: boolean;
  }>;
  optionsSchemas: ReadonlyArray<{
    name: string;
    schema: Record<string, unknown>;
  }>;
  /** Conflicts and option problems, naming the extensions involved. Hooks may add more while rendering. */
  warnings: string[];
  report: ExtensionReportEntry[];
}

const NAME = /^[a-z][a-z0-9-]*$/;

function isInput(x: Extension | ExtensionInput): x is ExtensionInput {
  return (
    typeof (x as ExtensionInput).extension === 'object' &&
    (x as ExtensionInput).extension !== null
  );
}

function checkExtension(ext: Extension): void {
  const label = typeof ext?.name === 'string' ? `"${ext.name}"` : '(unnamed)';
  if (typeof ext?.name !== 'string' || !NAME.test(ext.name)) {
    throw new Error(
      `Extension ${label}: \`name\` is required and must be lower case letters, digits and hyphens, starting with a letter (it appears in \`data-ext-<name>\` attributes).`,
    );
  }
  if (ext.apiVersion === undefined) {
    throw new Error(
      `Extension ${label}: \`apiVersion\` is required (this emil.js supports ${SUPPORTED_EXTENSION_API_VERSION}).`,
    );
  }
  if (ext.apiVersion !== SUPPORTED_EXTENSION_API_VERSION) {
    throw new Error(
      `Extension ${label}: unsupported apiVersion ${String(ext.apiVersion)} (this emil.js supports ${SUPPORTED_EXTENSION_API_VERSION}).`,
    );
  }
}

/**
 * Check, order and compose extensions. Order is list order, defaults first, last
 * wins; a conflict between two listed extensions is a warning, an override of a
 * default is silent. A malformed extension (no name, missing or unsupported
 * `apiVersion`, a duplicate name) throws, naming it.
 */
export function createExtensionRegistry(
  extensions: readonly (Extension | ExtensionInput)[],
  options: CreateExtensionRegistryOptions = {},
): ExtensionRegistry {
  const mode = options.mode ?? 'trusted';
  const frontmatter = Object.freeze({ ...(options.frontmatter ?? {}) });
  const warnings: string[] = [];
  // Hooks run on every render and may warn; keep each message once so a
  // long-lived registry (the editor, the dev server) does not grow unbounded.
  const warnOnce = (message: string): void => {
    if (!warnings.includes(message)) warnings.push(message);
  };
  // A fresh Ajv per registry (and only if a schema exists): schemas, and any
  // `$id` they carry, never outlive or collide across registries. It is also
  // separate from the frontmatter validator's, so an extension schema can never
  // alias a contract one.
  let ajv: InstanceType<typeof Ajv2020> | undefined;

  // A listed extension with the name of a host default replaces it in place
  // (that is how a deck configures or overrides a built-in).
  const listedNames = new Set(
    extensions.map((x) => (isInput(x) ? x.extension : x)?.name),
  );
  const entries = [
    ...(options.defaults ?? [])
      .filter((x) => !listedNames.has((isInput(x) ? x.extension : x)?.name))
      .map((x) => ({ x, isDefault: true })),
    ...extensions.map((x) => ({ x, isDefault: false })),
  ];

  const fences = new Map<string, BoundFenceHandler>();
  const markdownIt: Array<(md: MarkdownIt) => void> = [];
  const transforms: Array<(html: string) => string> = [];
  const css: Array<{ name: string; css: string; builtin?: boolean }> = [];
  const templates: Array<{ name: string; text: string }> = [];
  const runtimes: Array<{
    name: string;
    code: string;
    options: Record<string, unknown>;
    enhancement: boolean;
  }> = [];
  const optionsSchemas: Array<{
    name: string;
    schema: Record<string, unknown>;
  }> = [];
  const report: ExtensionReportEntry[] = [];
  const vocabulary: Required<ExtensionVocabulary> = {
    classes: [],
    variants: [],
    layouts: [],
  };

  const hooks: MarkdownHooks = {};
  // Who owns each single-owner slot, so a second claim can name the first.
  const owners = new Map<string, { name: string; isDefault: boolean }>();
  const seenNames = new Set<string>();
  // Which extension supplied each template layout (by `layout-name`).
  const layoutOwners = new Map<string, string>();

  const claim = (
    key: string,
    what: string,
    name: string,
    isDefault: boolean,
  ): void => {
    const prior = owners.get(key);
    if (prior && !prior.isDefault && !isDefault) {
      warnings.push(
        `extension "${name}" overrides "${prior.name}" for ${what} (last in the list wins)`,
      );
    }
    owners.set(key, { name, isDefault });
  };

  const claimNames = (
    kind: 'class' | 'variant' | 'layout',
    names: string[] | undefined,
    into: string[],
    name: string,
    isDefault: boolean,
  ): string[] => {
    const added: string[] = [];
    for (const n of names ?? []) {
      const key = `${kind}:${n}`;
      const prior = owners.get(key);
      if (prior && !prior.isDefault && !isDefault) {
        warnings.push(
          `extension "${name}" declares ${kind} "${n}", which "${prior.name}" already declares`,
        );
      }
      owners.set(key, { name, isDefault });
      if (!into.includes(n)) into.push(n);
      added.push(n);
    }
    return added;
  };

  for (const { x, isDefault } of entries) {
    const ext = isInput(x) ? x.extension : x;
    const extOptions = Object.freeze({
      ...((isInput(x) ? x.options : undefined) ?? {}),
    });
    const source = (isInput(x) ? x.source : undefined) ?? 'unknown';
    checkExtension(ext);
    const { name } = ext;
    if (seenNames.has(name)) {
      throw new Error(
        `Extension "${name}" is listed twice. List each extension once; an entry for a built-in default configures it in place.`,
      );
    }
    seenNames.add(name);

    if (ext.optionsSchema) {
      optionsSchemas.push({ name, schema: ext.optionsSchema });
      try {
        ajv ??= new Ajv2020({ allErrors: true, strict: false });
        const validate = ajv.compile(ext.optionsSchema);
        if (!validate(extOptions)) {
          for (const e of validate.errors ?? []) {
            warnings.push(
              `extension "${name}": options${e.instancePath} ${e.message ?? 'is invalid'}`,
            );
          }
        }
      } catch (e) {
        warnings.push(
          `extension "${name}": its optionsSchema could not be compiled (${(e as Error).message})`,
        );
      }
    }

    const ctx: ExtensionContext = {
      options: extOptions,
      mode,
      frontmatter,
      warn: (message) => {
        warnOnce(`extension "${name}": ${message}`);
      },
    };
    // A throwing hook must not abort the render: warn and fall back.
    const failed = (what: string, e: unknown): void => {
      ctx.warn(`${what} threw (${e instanceof Error ? e.message : String(e)})`);
    };

    const entry: ExtensionReportEntry = {
      name,
      apiVersion: ext.apiVersion,
      source,
      isDefault,
      fences: [],
      hooks: [],
      classes: [],
      variants: [],
      layouts: [],
      cssBytes: 0,
      hasTemplates: false,
      templateLayouts: [],
      hasRuntime: false,
      enhancement: ext.runtime?.enhancement === true,
      hasOptionsSchema: ext.optionsSchema !== undefined,
    };
    if (ext.version !== undefined) entry.version = ext.version;

    const build = ext.build;
    if (build?.fences) {
      for (const [lang, handler] of Object.entries(build.fences)) {
        const key = lang.toLowerCase();
        claim(`fence:${key}`, `the "${key}" fence`, name, isDefault);
        fences.set(key, (code) => {
          try {
            return handler(code, ctx);
          } catch (e) {
            failed(`the "${key}" fence handler`, e);
            return undefined; // fall through to the default rendering
          }
        });
        entry.fences.push(key);
      }
    }
    if (build?.markdownIt) {
      const install = build.markdownIt;
      markdownIt.push((md) => {
        install(md, ctx);
      });
      entry.hooks.push('markdownIt');
    }
    if (build?.highlightCode) {
      claim('hook:highlightCode', '`highlightCode`', name, isDefault);
      const highlight = build.highlightCode;
      hooks.highlightCode = (code, lang) => {
        try {
          return highlight(code, lang, ctx);
        } catch (e) {
          failed('`highlightCode`', e);
          return undefined;
        }
      };
      entry.hooks.push('highlightCode');
    }
    if (build?.renderMath) {
      claim('hook:renderMath', '`renderMath`', name, isDefault);
      const math = build.renderMath;
      hooks.renderMath = (tex, displayMode) => {
        try {
          return math(tex, displayMode, ctx);
        } catch (e) {
          failed('`renderMath`', e);
          return undefined;
        }
      };
      entry.hooks.push('renderMath');
    }
    if (build?.transformHtml) {
      const transform = build.transformHtml;
      transforms.push((html) => {
        try {
          return transform(html, ctx);
        } catch (e) {
          failed('`transformHtml`', e);
          return html;
        }
      });
      entry.hooks.push('transformHtml');
    }

    if (ext.css) {
      css.push({ name, css: ext.css, ...(isDefault ? { builtin: true } : {}) });
      entry.cssBytes = new TextEncoder().encode(ext.css).length;
    }
    if (ext.templates) {
      let named: string[] | undefined;
      try {
        named = layoutNames(parse(ext.templates));
      } catch (e) {
        // Unreadable templates are dropped, so no later re-parse can throw.
        warnings.push(
          `extension "${name}": its templates could not be read (${e instanceof Error ? e.message : String(e)})`,
        );
      }
      if (named) {
        templates.push({ name, text: ext.templates });
        entry.hasTemplates = true;
      }
      entry.templateLayouts = named ?? [];
      const listed = new Set(ext.vocabulary?.layouts ?? []);
      for (const layout of named ?? []) {
        const prior = layoutOwners.get(layout);
        if (prior !== undefined && !isDefault) {
          warnings.push(
            `extension "${name}" defines the layout "${layout}", which "${prior}" already defines (last in the list wins)`,
          );
        }
        layoutOwners.set(layout, name);
        if (!listed.has(layout) && !isDefault) {
          warnings.push(
            `extension "${name}": the template layout "${layout}" is not listed in its vocabulary.layouts`,
          );
        }
      }
    }
    if (ext.runtime?.code) {
      runtimes.push({
        name,
        code: ext.runtime.code,
        options: extOptions,
        enhancement: ext.runtime.enhancement === true,
      });
      entry.hasRuntime = true;
    }
    const v = ext.vocabulary;
    entry.classes = claimNames(
      'class',
      v?.classes,
      vocabulary.classes,
      name,
      isDefault,
    );
    entry.variants = claimNames(
      'variant',
      v?.variants,
      vocabulary.variants,
      name,
      isDefault,
    );
    entry.layouts = claimNames(
      'layout',
      v?.layouts,
      vocabulary.layouts,
      name,
      isDefault,
    );

    report.push(entry);
  }

  return {
    hooks,
    fences,
    markdownIt,
    transforms,
    css,
    vocabulary,
    templates,
    runtimes,
    optionsSchemas,
    warnings,
    report,
  };
}

/** The `layout-name` of each named slide in a template deck (SPEC A27), in order. */
function layoutNames(deck: Deck): string[] {
  return deck.slides.flatMap((slide) => {
    const name = slide.frontmatter?.['layout-name'];
    return typeof name === 'string' ? [name] : [];
  });
}

/**
 * The extensions' stylesheets as one string, each in its own cascade layer
 * (`emiljs-ext.<name>`), later extensions in the list winning over earlier ones.
 * Base and theme CSS are unlayered, and unlayered rules beat every layer, so a
 * theme or the deck can always override an extension without a specificity
 * fight; an extension cannot override base or theme CSS. Built-in extensions
 * (Shiki, KaTeX) are emitted unlayered, as they always were, so their output is
 * unchanged. Layer names keep only `[A-Za-z0-9_-]` (anything else, such as the
 * `/` in `@scope/pkg` or a `.`, becomes `-`) and are suffixed when two
 * extensions sanitize to the same name.
 */
export function extensionCss(
  css: ReadonlyArray<{ name: string; css: string; builtin?: boolean }>,
): string {
  const used = new Set<string>();
  const layered: Array<{ layer: string; css: string }> = [];
  const plain: string[] = [];
  for (const c of css) {
    if (c.builtin) {
      plain.push(c.css);
      continue;
    }
    const base = `emiljs-ext.${c.name.replace(/[^A-Za-z0-9_-]/g, '-')}`;
    let layer = base;
    for (let n = 2; used.has(layer); n++) layer = `${base}-${n}`;
    used.add(layer);
    layered.push({ layer, css: c.css });
  }
  if (layered.length === 0 && plain.length === 0) return '';
  return [
    ...(layered.length > 0
      ? [`@layer ${layered.map((l) => l.layer).join(', ')};`]
      : []),
    ...plain,
    ...layered.map((l) => `@layer ${l.layer} {\n${l.css}\n}`),
  ].join('\n');
}

/**
 * Layer the extensions' layout skeletons onto a baseline template deck, in list
 * order, by `layout-name` (a same-named skeleton replaces the earlier one in
 * place). The caller merges the active theme's own skeletons on top of the
 * result, which gives the order: baseline, extensions, theme.
 */
export function mergeExtensionTemplates(
  base: Deck,
  extensions: Pick<ExtensionRegistry, 'templates'>,
): Deck {
  let merged = base;
  for (const { text } of extensions.templates) {
    merged = mergeLayoutSkeletons(merged, parse(text));
  }
  return merged;
}

/**
 * The document-level `extensions` key's JSON Schema with each loaded
 * extension's `optionsSchema` applied to the entries that name it, for
 * deck-aware validation and editor autocomplete. Per deck, so it is built at
 * load time and never baked into the generated schemas.
 */
export function extensionsKeySchema(
  optionsSchemas: ReadonlyArray<{
    name: string;
    schema: Record<string, unknown>;
  }>,
): Record<string, unknown> {
  const forName = optionsSchemas.map(({ name, schema }) => ({
    if: {
      properties: { name: { const: name } },
      required: ['name'],
    },
    then: { properties: { options: schema } },
  }));
  return {
    type: 'array',
    items: {
      anyOf: [
        { type: 'string', minLength: 1 },
        {
          type: 'object',
          minProperties: 1,
          properties: {
            name: { type: 'string', minLength: 1 },
            src: { type: 'string', minLength: 1 },
            options: { type: 'object', additionalProperties: true },
            enabled: { type: 'boolean' },
          },
          // An empty `allOf` is not a valid schema.
          ...(forName.length > 0 ? { allOf: forName } : {}),
        },
      ],
    },
  };
}

/**
 * Checks a deck's `extensions` value against `extensionsKeySchema` for the
 * loaded extensions, returning one readable line per problem (empty when it is
 * valid). For hosts that show findings as they are found, such as the editor.
 */
export function validateExtensionsKey(
  value: unknown,
  optionsSchemas: ReadonlyArray<{
    name: string;
    schema: Record<string, unknown>;
  }>,
): string[] {
  if (value === undefined) return [];
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  try {
    const validate = ajv.compile(extensionsKeySchema(optionsSchemas));
    if (validate(value)) return [];
    // `anyOf` and `if`/`then` add noise lines; keep the ones that name a value.
    const lines = (validate.errors ?? [])
      .filter((e) => e.keyword !== 'anyOf' && e.keyword !== 'if')
      .map((e) => `extensions${e.instancePath} ${e.message ?? 'is invalid'}`);
    return [...new Set(lines)];
  } catch (e) {
    return [`extensions: could not be validated (${(e as Error).message})`];
  }
}
