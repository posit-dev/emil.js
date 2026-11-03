// PDF export for the desktop editor (issue #146). The editor's Rust shell runs
// this under `node`: `node export-pdf.mjs <deck.md> <out.pdf>`. It calls
// `@emiljs/cli`'s `exportDeck()` directly (not the `emiljs` bin), so the PDF is
// byte-for-byte what `emiljs export --format pdf` makes. A failure prints one
// line to stderr and exits 1; the shell shows it in the status bar.
import { exportDeck } from '@emiljs/cli';

const [deck, out] = process.argv.slice(2);
if (!deck || !out) {
  console.error('usage: export-pdf.mjs <deck.md> <out.pdf>');
  process.exit(2);
}

try {
  await exportDeck(deck, { format: 'pdf', out });
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
