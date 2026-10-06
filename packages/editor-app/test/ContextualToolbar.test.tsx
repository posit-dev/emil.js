/**
 * Phase 1 scaffolding acceptance (plan: contextual-formatting-toolbar): the
 * orchestrator shows nothing until a block is selected, shows the text
 * toolbar only once `editing` is true for a text block, and shows the
 * table/image toolbars as soon as that kind of block is merely selected.
 */
import { useState } from 'react';
import { Deck } from '@emiljs/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { ContextualToolbar } from '../src/ContextualToolbar.js';

afterEach(cleanup);

const SRC = `# Heading

paragraph text

| a | b |
| --- | --- |
| 1 | 2 |

![alt](a.png)
`;

// A dragged/resized block (any kind, including an image) is wrapped in a
// fenced div (issue #117, SPEC A13) -- the anchored top-level node is then a
// bare `<div>`, which must not be misclassified as "text" (regression: this
// used to show the text-formatting toolbar, Bold/Italic and all, for a
// positioned image).
const WRAPPED_IMAGE_SRC =
  '::: {left=10 top=5 width=40 height=20}\n![alt](a.png)\n:::\n';

function Harness({
  source,
  selected,
  editing,
}: {
  source: string;
  selected: string | null;
  editing: boolean;
}): React.JSX.Element {
  const [contextEl, setContextEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setContextEl} />
      <Deck source={source}>
        <ContextualToolbar
          contextEl={contextEl}
          selected={selected}
          editing={editing}
          cropping={false}
          onCroppingChange={() => {}}
        />
      </Deck>
    </>
  );
}

describe('ContextualToolbar', () => {
  test('renders nothing when nothing is selected', () => {
    render(<Harness source={SRC} selected={null} editing={false} />);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  test('renders nothing for a selected-but-not-editing text block', () => {
    render(<Harness source={SRC} selected="b0" editing={false} />);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  test('renders the text toolbar once a text block is being edited', () => {
    render(<Harness source={SRC} selected="b0" editing={true} />);
    expect(screen.getByRole('toolbar', { name: 'Text formatting' })).not.toBe(
      null,
    );
  });

  test('renders the table toolbar for a selected table, even without editing', () => {
    render(<Harness source={SRC} selected="b2" editing={false} />);
    expect(screen.getByRole('toolbar', { name: 'Table formatting' })).not.toBe(
      null,
    );
  });

  test('renders the image toolbar for a selected image, even without editing', () => {
    render(<Harness source={SRC} selected="b3" editing={false} />);
    expect(screen.getByRole('toolbar', { name: 'Image formatting' })).not.toBe(
      null,
    );
  });

  test('renders the image toolbar (not the text toolbar) for a dragged/resized, fenced-div-wrapped image', () => {
    render(<Harness source={WRAPPED_IMAGE_SRC} selected="b0" editing={true} />);
    expect(screen.getByRole('toolbar', { name: 'Image formatting' })).not.toBe(
      null,
    );
    expect(screen.queryByRole('toolbar', { name: 'Text formatting' })).toBe(
      null,
    );
  });
});
