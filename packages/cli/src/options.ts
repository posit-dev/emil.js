/**
 * cac hands string options back after number-coercion: `--range 19` arrives as
 * `19`, `--grammars-version 1.10` as `1.1`, `--title 2024` as `2024`, and a
 * repeated flag as an array. cac has no way to declare an option a string, so
 * this recovers the text the user typed from the raw argv.
 */

/** `--out-dir` -> `outDir`, the key cac stores an option under. */
function camel(flag: string): string {
  return flag.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
}

/**
 * Every value given to `--<flag>` in `argv`, in order, exactly as typed. Reads
 * `--flag value` and `--flag=value`; a flag with no value (or one followed by
 * another flag) contributes nothing. Stops at a bare `--`.
 */
export function rawFlagValues(argv: readonly string[], flag: string): string[] {
  const name = `--${flag}`;
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--') break;
    if (arg.startsWith(`${name}=`)) {
      out.push(arg.slice(name.length + 1));
    } else if (arg === name) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('-')) {
        out.push(next);
        i++;
      }
    }
  }
  return out;
}

export interface StringOptionSpec {
  /** Kebab-case flag name without the dashes, e.g. `grammars-version`. */
  flag: string;
  /** Keep every value of a repeated flag (an array); default is the last. */
  multiple?: boolean;
}

/**
 * Overwrite the named options on `options` with the raw text the user typed.
 * An option cac did not set, or set to `true` (a bare `--og-image`), is left
 * alone. Mutates and returns `options`.
 */
export function restoreStrings<T extends object>(
  options: T,
  argv: readonly string[],
  specs: readonly (string | StringOptionSpec)[],
): T {
  const bag = options as Record<string, unknown>;
  for (const spec of specs) {
    const { flag, multiple = false } =
      typeof spec === 'string' ? { flag: spec } : spec;
    const key = camel(flag);
    const current = bag[key];
    if (current == null || current === true || current === false) continue;
    const raw = rawFlagValues(argv, flag);
    if (raw.length === 0) continue;
    bag[key] = multiple && raw.length > 1 ? raw : raw[raw.length - 1];
  }
  return options;
}
