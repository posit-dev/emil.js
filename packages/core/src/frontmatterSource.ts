/**
 * Remembers the exact YAML text a frontmatter object was parsed from, so
 * `serialize` can write it back untouched while the data is unchanged (issue
 * #350: opening and saving a hand-formatted deck must not rewrite its quoting
 * or flow-style lists). The snapshot guards against edits: once the object's
 * data differs from what was parsed, `serialize` falls back to `yaml.stringify`.
 * Keyed weakly by object identity, so a cloned or rebuilt object simply
 * serializes normally.
 */
const sources = new WeakMap<object, { yaml: string; snapshot: string }>();

export function rememberFrontmatterSource(
  obj: Record<string, unknown>,
  yaml: string,
): void {
  sources.set(obj, { yaml, snapshot: JSON.stringify(obj) });
}

/** The original YAML text for `obj`, or `null` when unknown or the data has changed since. */
export function originalFrontmatterSource(obj: object): string | null {
  const entry = sources.get(obj);
  if (!entry || JSON.stringify(obj) !== entry.snapshot) return null;
  return entry.yaml;
}
