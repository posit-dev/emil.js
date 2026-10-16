import { describe, expect, test } from 'vitest';
import { preparse } from '../src/preparse.js';

describe('preparse', () => {
  test('DESIGN 5.3 example 1: document block, slide 1 uses defaults', () => {
    const src = `---
title: My deck
theme: default
---

# slide 1

***

---
class: center
---

# slide 2
`;
    const { document, slides } = preparse(src);
    expect(document).toEqual({ title: 'My deck', theme: 'default' });
    expect(slides).toHaveLength(2);
    expect(slides[0]).toEqual({
      frontmatter: null,
      body: '# slide 1',
      line: 6,
    });
    expect(slides[1]).toEqual({
      frontmatter: { class: 'center' },
      body: '# slide 2',
      line: 14,
    });
  });

  test('DESIGN 5.3 example 2: two blocks at top (doc + slide 1)', () => {
    const src = `---
title: My deck
---

---
class: title
---

# slide 1

***

# slide 2
`;
    const { document, slides } = preparse(src);
    expect(document).toEqual({ title: 'My deck' });
    expect(slides[0]).toEqual({
      frontmatter: { class: 'title' },
      body: '# slide 1',
      line: 9,
    });
    expect(slides[1]).toEqual({
      frontmatter: null,
      body: '# slide 2',
      line: 13,
    });
  });

  test('the *** split avoids the setext-heading misparse', () => {
    // A text line directly followed by `---` is a setext H2 in CommonMark; the
    // whole reason slide breaks are `***`. A `---` fence opening a slide must be
    // lifted as frontmatter, never left to become an <h2>.
    const src = `# hello

***

---
class: center
---

# next`;
    const { slides } = preparse(src);
    expect(slides).toHaveLength(2);
    expect(slides[1]!.frontmatter).toEqual({ class: 'center' });
    expect(slides[1]!.body).toBe('# next');
    // The frontmatter text is not present in the body (would become an <h2>).
    expect(slides[1]!.body).not.toContain('class: center');
  });

  test('no document frontmatter when the deck opens with content', () => {
    const { document, slides } = preparse('# just a slide\n');
    expect(document).toBeNull();
    expect(slides).toHaveLength(1);
    expect(slides[0]!.body).toBe('# just a slide');
  });

  test('*** inside a fenced code block is not a slide break', () => {
    const src = `# code

\`\`\`
***
\`\`\`
`;
    const { slides } = preparse(src);
    expect(slides).toHaveLength(1);
    expect(slides[0]!.body).toContain('***');
  });

  test('*** inside a fenced div (issue #117) is not a slide break', () => {
    const src = `::: {.panes}
Left

***

Right
:::
`;
    const { slides } = preparse(src);
    expect(slides).toHaveLength(1);
    expect(slides[0]!.body).toContain('***');
  });

  test('*** inside a nested fenced div is still not a slide break', () => {
    const src = `:::: {.outer}
::: {.inner}
A
:::

***

B
::::
`;
    const { slides } = preparse(src);
    expect(slides).toHaveLength(1);
  });

  test('a real *** break right after a fenced div closes still splits', () => {
    const src = `::: {.panes}
text
:::

***

# Two
`;
    const { slides } = preparse(src);
    expect(slides).toHaveLength(2);
    expect(slides[1]!.body).toBe('# Two');
  });

  test('line is the 1-based file line of each slide body', () => {
    const src = `# one

text

***


# two
`;
    const { slides } = preparse(src);
    expect(slides.map((s) => s.line)).toEqual([1, 8]);
    const lines = src.split('\n');
    for (const s of slides) {
      expect(lines[s.line - 1]).toBe(s.body.split('\n')[0]);
    }
  });
});
