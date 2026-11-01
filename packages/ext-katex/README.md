# @emiljs/math-katex

[KaTeX](https://katex.org) math for emil.js, as a `renderMath` hook for `@emiljs/core` (SPEC A20, A36). Core detects `$...$` and `$$...$$` and bundles no renderer; this is the one every emil.js tool uses, so a deck's formulas come out the same from `emiljs build`, `dev`, `export`, the editor and the Quarto `emiljs` format.

## In a deck

Nothing to configure. Write TeX between dollar signs:

```md
Inline $x^2$, a price such as $5 left alone, and a block:

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$
```

The rules are Pandoc's, so a document means the same in Quarto: an opening `$` has no space after it, a closing `$` has no space before it and no digit after it, `\$` is a literal dollar. As in Pandoc, a price and a formula in one paragraph can be ambiguous (`$5 and $x$` reads as the single formula `5 and $x`, which does not parse and stays text): escape the price as `\$5`. A formula that does not parse stays as text, and `emiljs build` reports it as a `MATH_INVALID` warning.

## Output

KaTeX runs in `mathml` mode: MathML only, no styled spans, no stylesheet and no fonts. Browsers and PDF export render it natively, and it passes the sanitizer's MathML allow-list (SPEC A35), which KaTeX's HTML output would not. `\href` and the other trust-gated commands are off.

## Programmatic

```ts
import { renderMarkdown } from '@emiljs/core';
import { createMathRenderer } from '@emiljs/math-katex';

const renderMath = createMathRenderer({
  macros: { '\\R': '\\mathbb{R}' },
  onError: (message, tex) => console.warn(message, tex),
});

renderMarkdown(source, false, null, { renderMath });
```

`renderMath` is synchronous, so there is no setup step. Pass it per call (as above), or register it for every render with `setMarkdownHooks({ renderMath })`.
