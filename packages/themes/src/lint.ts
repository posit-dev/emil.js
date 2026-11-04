/**
 * The theme lint (issue #550): one engine that checks any theme's CSS, used by
 * the bundled-theme tests and by `emiljs lint-theme`. It reads the same token
 * registry the schema and the editor use, so a third-party theme gets the same
 * safety net the bundled ones have.
 *
 * Entry point is `@emiljs/themes/lint`, kept off the package's main entry so
 * the parser (`postcss`) is never pulled into browser bundles.
 */
import postcss from 'postcss';
import type { ChildNode, Container, Declaration, Rule } from 'postcss';
import { contrastRatio, isNamedColor, parseColor } from './lint-color.js';
import { RESERVED_VARS, TOKENS } from './tokens.js';

export type LintSeverity = 'error' | 'warning' | 'info';

export interface LintFinding {
  /** Stable rule id, e.g. `unknown-token-assigned`. */
  rule: string;
  severity: LintSeverity;
  message: string;
  /** 1-based line in the linted CSS, when the finding has one. */
  line?: number;
}

export interface LintOptions {
  /**
   * The CSS layers beneath the theme (the shared rules, the `default` token
   * values), in cascade order. Needed to resolve palette tokens the theme does
   * not assign itself; without it, contrast is checked only for pairs the theme
   * fully defines.
   */
  base?: string;
  /** Rule ids to skip. */
  skip?: readonly string[];
}

const REGISTRY = new Set<string>(TOKENS);
const READABLE = new Set<string>([...TOKENS, ...RESERVED_VARS]);

const IGNORE = /emiljs-lint-ignore\s+([\w-]+(?:\s*,\s*[\w-]+)*)/;

/** Whether an `emiljs-lint-ignore <rule>` comment directly precedes the node. */
function isIgnored(node: ChildNode, rule: string): boolean {
  for (let n = node as ChildNode | undefined; n; n = n.parent as ChildNode) {
    const prev = n.prev();
    if (prev?.type === 'comment') {
      const m = IGNORE.exec(prev.text);
      if (m && m[1]!.split(/\s*,\s*/).includes(rule)) return true;
    }
    if (n.parent?.type === 'root') break;
  }
  return false;
}

/** The at-rules (`@media`, `@supports`, ...) a node sits inside. */
function atRules(node: ChildNode): postcss.AtRule[] {
  const out: postcss.AtRule[] = [];
  let p: postcss.Document | postcss.Container | undefined = node.parent;
  while (p && p.type !== 'root') {
    if (p.type === 'atrule') out.push(p as postcss.AtRule);
    p = p.parent as typeof p;
  }
  return out;
}

const atRuleAncestors = (node: ChildNode): string[] =>
  atRules(node).map((a) => a.name);

/** The nearest enclosing rule's selector, resolving nested `&`. */
function selectorsOf(rule: Rule): string[] {
  const own = rule.selectors;
  const parent = rule.parent;
  if (!parent || parent.type !== 'rule') return own;
  const outer = selectorsOf(parent as Rule);
  return own.flatMap((sel) =>
    sel.includes('&')
      ? outer.map((o) => sel.replaceAll('&', o))
      : outer.map((o) => `${o} ${sel}`),
  );
}

/** The last compound of a selector (what the rule actually styles). */
function lastCompound(selector: string): string {
  let depth = 0;
  let start = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i]!;
    if (c === '[' || c === '(') depth++;
    else if (c === ']' || c === ')') depth--;
    else if (depth === 0 && /[\s>+~]/.test(c)) start = i + 1;
  }
  return selector.slice(start);
}

const hasClass = (compound: string, name: string) =>
  new RegExp(`\\.${name}(?![\\w-])`).test(compound);
const hasPseudoElement = (compound: string) =>
  /::|:(before|after|first-line|first-letter)(?![\w-])/.test(compound);

/** Whether a selector styles the slide box itself (not its descendants). */
function targetsSlideBox(selector: string): boolean {
  const compound = lastCompound(selector);
  return hasClass(compound, 'slide') && !hasPseudoElement(compound);
}

/** Whether a selector styles the slide or its content surface. */
function targetsSlideOrSurface(selector: string): boolean {
  const compound = lastCompound(selector);
  return (
    (hasClass(compound, 'slide') || hasClass(compound, 'emiljs-surface')) &&
    !hasPseudoElement(compound)
  );
}

const ESCAPE_PROPS = new Set([
  'overflow',
  'overflow-x',
  'overflow-y',
  'position',
  'width',
  'height',
  'inset',
  'top',
  'left',
  'right',
  'bottom',
  'zoom',
  'transform',
  'translate',
  'scale',
  'rotate',
]);

const tokenStem = (prop: string): string | undefined =>
  prop.startsWith('--emiljs-') ? prop.slice('--emiljs-'.length) : undefined;

/** Sizes that must derive from `--emiljs-basis`, not from the surface. */
const SIZE_PROPS =
  /^(padding|margin|gap|row-gap|column-gap|font-size)(-[a-z]+)*$/;
const SIZE_TOKENS = new Set(['padding', 'gap', 'font-size']);
const RELATIVE_UNIT =
  /(\d)(%|vw|vh|vmin|vmax|vi|vb|cqw|cqh|cqi|cqb|cqmin|cqmax)(?![\w-])/;

const COLOR_PROPS =
  /^(color|background(-color)?|border(-[a-z]+)*-color|border(-[a-z]+)?|outline(-color)?|fill|stroke|caret-color|text-decoration-color|accent-color|column-rule-color)$/;
const COLOR_LITERAL = /#[0-9a-f]{3,8}(?![\w-])|\b(rgba?|hsla?)\(/i;

function hasHardcodedColor(value: string): boolean {
  if (/var\(/.test(value) || /gradient\(/i.test(value)) return false;
  if (COLOR_LITERAL.test(value)) return true;
  return value.split(/[\s,]+/).some((word) => isNamedColor(word));
}

/** Palette tokens a contrast check reads. */
const PALETTE = [
  'bg',
  'fg',
  'muted',
  'link',
  'accent',
  'header-color',
  'code-bg',
] as const;

interface ContrastPair {
  fg: string;
  bg: string;
  min: number;
}

const CONTRAST_PAIRS: readonly ContrastPair[] = [
  { fg: 'fg', bg: 'bg', min: 4.5 },
  { fg: 'header-color', bg: 'bg', min: 4.5 },
  { fg: 'muted', bg: 'bg', min: 4.5 },
  { fg: 'link', bg: 'bg', min: 4.5 },
  { fg: 'accent', bg: 'bg', min: 3 },
  { fg: 'fg', bg: 'code-bg', min: 4.5 },
];

/** Token assignments in unconditional rules, last one wins (later layer). */
function collectTokens(
  root: postcss.Root,
  into: Map<string, string>,
  scope: (rule: Rule) => boolean,
): void {
  root.walkDecls((decl) => {
    const stem = tokenStem(decl.prop);
    if (!stem || !PALETTE.includes(stem as (typeof PALETTE)[number])) return;
    if (atRuleAncestors(decl).length > 0) return;
    if (decl.parent?.type !== 'rule') return;
    if (scope(decl.parent as Rule)) into.set(stem, decl.value.trim());
  });
}

const isDeckContainer = (rule: Rule) =>
  selectorsOf(rule).some((s) => lastCompound(s) === '.emiljs');

const isVariantBlock = (rule: Rule) =>
  selectorsOf(rule).some(
    (s) =>
      targetsSlideBox(s) && /\[data-variant[~|^$*]?=/.test(lastCompound(s)),
  );

/** Lint a theme's CSS. Findings are ordered by line. */
export function lintTheme(
  css: string,
  options: LintOptions = {},
): LintFinding[] {
  const skip = new Set(options.skip ?? []);
  const findings: LintFinding[] = [];
  const report = (
    rule: string,
    severity: LintSeverity,
    message: string,
    node?: ChildNode,
  ) => {
    if (skip.has(rule)) return;
    if (node && isIgnored(node, rule)) return;
    const line = node?.source?.start?.line;
    findings.push(
      line === undefined
        ? { rule, severity, message }
        : { rule, severity, message, line },
    );
  };

  let root: postcss.Root;
  try {
    root = postcss.parse(css);
  } catch (error) {
    const e = error as { reason?: string; line?: number };
    const finding: LintFinding = {
      rule: 'syntax',
      severity: 'error',
      message: `The CSS does not parse: ${e.reason ?? String(error)}.`,
    };
    if (e.line !== undefined) finding.line = e.line;
    return [finding];
  }

  // Tokens assigned and read; duplicates within one selector.
  const seen = new Map<string, Declaration>();
  root.walkDecls((decl) => {
    const stem = tokenStem(decl.prop);
    if (stem !== undefined) {
      if (!REGISTRY.has(stem)) {
        report(
          'unknown-token-assigned',
          'error',
          `\`${decl.prop}\` is not a registered token. Check the spelling against the token vocabulary.`,
          decl,
        );
      } else if (
        decl.parent?.type === 'rule' &&
        atRuleAncestors(decl).length === 0
      ) {
        const key = `${selectorsOf(decl.parent as Rule).join(',')}|${stem}`;
        if (seen.has(key)) {
          report(
            'duplicate-token',
            'error',
            `\`${decl.prop}\` is assigned twice for the same selector (first on line ${seen.get(key)!.source?.start?.line ?? '?'}).`,
            decl,
          );
        } else seen.set(key, decl);
      }
    }
    for (const m of decl.value.matchAll(/var\(\s*--emiljs-([\w-]+)/g)) {
      if (!READABLE.has(m[1]!)) {
        report(
          'unknown-token-read',
          'error',
          `\`var(--emiljs-${m[1]})\` reads a token that is not registered, so no author can ever set it.`,
          decl,
        );
      }
    }
  });

  // Rules that reach out of the slide box, and sizes that are not canvas units.
  root.walkRules((rule) => {
    const selectors = selectorsOf(rule);
    const onBox = selectors.some(targetsSlideBox);
    const onSlideOrSurface = selectors.some(targetsSlideOrSurface);
    for (const child of rule.nodes) {
      if (child.type !== 'decl') continue;
      if (onBox && ESCAPE_PROPS.has(child.prop)) {
        report(
          'slide-box-escape',
          'error',
          `\`${child.prop}\` on the slide box breaks the Stable Canvas guarantee. A theme may restyle the canvas, not move or unclip it.`,
          child,
        );
      }
      if (
        onSlideOrSurface &&
        SIZE_PROPS.test(child.prop) &&
        RELATIVE_UNIT.test(child.value)
      ) {
        report(
          'percent-or-viewport-units',
          'warning',
          `\`${child.prop}: ${child.value}\` resolves against the scaled surface, so it changes with the window size. Derive it from \`--emiljs-basis\`.`,
          child,
        );
      }
      const stem = tokenStem(child.prop);
      if (
        stem !== undefined &&
        SIZE_TOKENS.has(stem) &&
        RELATIVE_UNIT.test(child.value)
      ) {
        report(
          'percent-or-viewport-units',
          'warning',
          `\`${child.prop}: ${child.value}\` is not a canvas unit. Derive it from \`--emiljs-basis\`.`,
          child,
        );
      }
      if (
        COLOR_PROPS.test(child.prop) &&
        !child.prop.startsWith('--') &&
        hasHardcodedColor(child.value)
      ) {
        report(
          'hardcoded-color',
          'info',
          `\`${child.prop}: ${child.value}\` hardcodes a color, so a per-slide \`style:\` override cannot reach it. Read a token with \`var()\`, or add \`/* emiljs-lint-ignore hardcoded-color */\` if it is deliberate.`,
          child,
        );
      }
    }
  });

  // `muted` should follow `fg` under `prefers-contrast: more`.
  let assignsMuted = false;
  let repointsMuted = false;
  // An override-only theme inherits the base layers' `color-scheme`.
  let setsColorScheme = /(^|[\s;{])color-scheme\s*:/.test(options.base ?? '');
  root.walkDecls((decl) => {
    if (decl.prop === 'color-scheme') setsColorScheme = true;
    if (decl.prop !== '--emiljs-muted') return;
    const inContrast = atRules(decl).some((a) =>
      /prefers-contrast/.test(a.params),
    );
    if (inContrast) repointsMuted = true;
    else assignsMuted = true;
  });
  if (assignsMuted && !repointsMuted) {
    report(
      'missing-prefers-contrast',
      'info',
      'The theme assigns `muted` but never re-points it to `fg` under `@media (prefers-contrast: more)`.',
    );
  }
  if (!setsColorScheme) {
    report(
      'missing-color-scheme',
      'info',
      'No `color-scheme` is set. Declare `light` or `dark` so scrollbars and form controls match the palette.',
    );
  }

  checkContrast(root, options.base, report);

  return findings.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
}

type Report = (
  rule: string,
  severity: LintSeverity,
  message: string,
  node?: ChildNode,
) => void;

/** Resolve the layered palette and check the text/background pairs. */
function checkContrast(
  root: postcss.Root,
  base: string | undefined,
  report: Report,
): void {
  const baseTokens = new Map<string, string>();
  if (base) {
    try {
      collectTokens(postcss.parse(base), baseTokens, isDeckContainer);
    } catch {
      // A broken base layer is not this theme's problem; skip it.
    }
  }
  collectTokens(root, baseTokens, isDeckContainer);

  const check = (
    tokens: Map<string, string>,
    where: string,
    node?: Container,
  ) => {
    const unchecked = new Set<string>();
    for (const pair of CONTRAST_PAIRS) {
      // An unset fallback pair (`header-color` -> `fg`) is the `fg` check again.
      const fgRaw = tokens.get(pair.fg);
      const bgRaw = tokens.get(pair.bg);
      if (fgRaw === undefined || bgRaw === undefined) continue;
      const fg = parseColor(fgRaw);
      const bg = parseColor(bgRaw);
      if (!fg || !bg) {
        const label = `\`${pair.fg}\` on \`${pair.bg}\``;
        if (!unchecked.has(label)) {
          unchecked.add(label);
          report(
            'contrast-unchecked',
            'info',
            `${where}: could not check ${label}, because the value is not a literal hex, rgb(), hsl() or named color.`,
            node as ChildNode | undefined,
          );
        }
        continue;
      }
      const ratio = contrastRatio(fg, bg);
      if (ratio < pair.min) {
        report(
          'contrast-low',
          'info',
          `${where}: \`${pair.fg}\` on \`${pair.bg}\` is ${ratio.toFixed(2)}:1, below the ${pair.min}:1 WCAG AA minimum.`,
          node as ChildNode | undefined,
        );
      }
    }
  };

  check(baseTokens, 'Theme palette');

  // A variant block that re-points palette tokens gets its own check.
  root.walkRules((rule) => {
    if (!isVariantBlock(rule) || atRuleAncestors(rule).length > 0) return;
    const overlay = new Map<string, string>();
    collectTokens(postcss.root().append(rule.clone()), overlay, isVariantBlock);
    if (overlay.size === 0) return;
    check(
      new Map([...baseTokens, ...overlay]),
      `Variant \`${rule.selectors.find(targetsSlideBox) ?? rule.selector}\``,
      rule,
    );
  });
}
