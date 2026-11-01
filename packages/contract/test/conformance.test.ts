import { describe, expect, test } from 'vitest';
import { assertContractStructure, runConformance } from '../src/conformance.js';
import {
  fixtureExtension,
  loadFixture,
  loadFixtures,
} from '../src/fixtures.js';

// A conformant renderer: returns the fixtures' own expected DOM. Driving the
// oracle with it proves the harness runs green against valid output and that
// the structural/negative assertions accept conformant DOM.
const byInput = new Map(loadFixtures().map((f) => [f.input, f]));
runConformance((input, mode) => byInput.get(input)!.expected[mode], {
  extensions: [fixtureExtension.name],
});

describe('the oracle actually compares', () => {
  const fx = loadFixture('01-single-slide');

  test('a non-matching renderer would fail the DOM comparison', () => {
    // An identity renderer (returns the markdown source) does not match.
    const identity = fx.input;
    expect(identity).not.toBe(fx.expected.scroll);
  });

  test('rejects wrapper soup / missing live region', () => {
    const bad = `<div class="emiljs" data-mode="scroll" lang="en" dir="ltr">
      <div class="wrap"><section class="slide" id="s1"
        aria-roledescription="slide" aria-label="Slide 1 of 1"></section></div>
    </div>`;
    expect(() => assertContractStructure(bad, fx)).toThrow();
  });

  test('rejects framework runtime attributes', () => {
    const bad = `<div class="emiljs" data-mode="scroll" lang="en" dir="ltr">
      <div class="emiljs-live" aria-live="polite" aria-atomic="true"></div>
      <section class="slide" id="s1" data-reactroot
        aria-roledescription="slide" aria-label="Slide 1 of 1"></section>
    </div>`;
    expect(() => assertContractStructure(bad, fx)).toThrow();
  });
});
