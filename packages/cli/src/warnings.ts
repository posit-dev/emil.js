/**
 * Non-blocking build warnings as data. `build()` reports each through a sink so
 * a host (the embeddable `buildDeck`, an editor) can collect them; the default
 * sink prints to `console.warn`, one call per line, which is what the `emiljs`
 * CLI has always shown.
 */
export interface BuildWarning {
  /** Stable machine code, e.g. `PLACEHOLDERS_UNFILLED`. */
  code: string;
  /** Human message; a grouped warning is a header line plus `  - item` lines. */
  message: string;
}

export type WarningSink = (warning: BuildWarning) => void;

/** The CLI's sink: print each line of the message with `console.warn`. */
export const consoleSink: WarningSink = (warning) => {
  for (const line of warning.message.split('\n')) console.warn(line);
};
