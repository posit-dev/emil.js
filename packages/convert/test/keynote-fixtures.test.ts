// Real Keynote files under test/fixtures/keynote (see its README for how they are made).
// Snapshots freeze CURRENT output, including known gaps (shapes, tables ... are not converted yet),
// so a diff means behaviour changed, not that it is right. Refresh with: UPDATE_EXPECTED=1 pnpm test
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { convertKey } from '../src/keynote/convert.js';
import { openKey, type KeyPackage } from '../src/keynote/iwa.js';
import {
  KIND,
  TYPE,
  altTextOf,
  frameOf,
  readDocument,
  textRefs,
} from '../src/keynote/schema.js';

const fixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'keynote',
);
const FILES = ['deck.md', 'deck.template.md', 'keynote.css'];

/** Convert a fixture and compare its output files with fixtures/keynote/expected/<name>/. */
function checkSnapshot(
  name: string,
  opened: KeyPackage = openKey(join(fixtures, `${name}.key`)),
) {
  const out = mkdtempSync(join(tmpdir(), 'key-out-'));
  const result = convertKey(opened, {
    title: name,
    outDir: out,
    sourceName: `${name}.key`,
  });
  for (const f of FILES) {
    const expected = join(fixtures, 'expected', name, f);
    const actual = readFileSync(join(out, f), 'utf8');
    if (process.env.UPDATE_EXPECTED) {
      mkdirSync(dirname(expected), { recursive: true });
      writeFileSync(expected, actual);
    } else {
      expect(
        existsSync(expected),
        `missing snapshot ${name}/${f} (run UPDATE_EXPECTED=1 pnpm test)`,
      ).toBe(true);
      expect(actual, `${name}/${f}`).toBe(readFileSync(expected, 'utf8'));
    }
  }
  return result;
}

describe('test.key (Color Gradient, 3 slides)', () => {
  let key: KeyPackage;
  beforeAll(() => {
    key = openKey(join(fixtures, 'test.key'));
  });

  it('indexes every Index file and resolves ids across files', () => {
    expect(key.objects.size).toBeGreaterThan(100);
    expect(key.indexFiles).toContain('Document.iwa');
    expect(key.get(3410925)?.file).toBe('Slide-3410925.iwa');
    expect(key.get(3410925)?.type).toBe(TYPE.slide);
  });

  it('reports slide size, theme, build and slides in tree order', () => {
    const doc = readDocument(key);
    expect(doc.width).toBe(1920);
    expect(doc.height).toBe(1080);
    expect(doc.theme).toBe('Application/22_ColorGradient/Wide');
    expect(doc.buildVersion).toMatch(/^M14\.1/);
    expect(doc.slides.map((s) => s.id)).toEqual([3410723, 3410925, 3411115]);
    expect(doc.slides.map((s) => s.file)).toEqual([
      'Slide-3410723.iwa',
      'Slide-3410925.iwa',
      'Slide-3411115.iwa',
    ]);
    expect(doc.slides.map((s) => s.hidden)).toEqual([false, false, false]);
  });

  it('an image exposes its frame and alt text through explicit paths', () => {
    const m = key.message(3410918);
    expect(key.get(3410918)?.type).toBe(TYPE.image);
    expect(frameOf(TYPE.image, m)).toEqual({ x: 0, y: -60, w: 1920, h: 1200 });
    expect(altTextOf(m)).toBe(
      'Northern Lights display in a dark night sky over mountains',
    );
  });

  it('a layout placeholder exposes kind, frame, style and storage', () => {
    const layoutPh = key.message(3409629);
    expect(key.get(3409629)?.type).toBe(TYPE.placeholder);
    expect(frameOf(TYPE.placeholder, layoutPh)).toEqual({
      x: 100,
      y: 259,
      w: 1720,
      h: 305,
    });
    const refs = textRefs(TYPE.placeholder, layoutPh);
    expect(refs.kind).toBe(KIND.title);
    expect(refs.storage).toBeTruthy();
    expect(refs.shapeStyle).toBeTruthy();
  });

  it('a text box exposes its own frame and storage', () => {
    const m = key.message(3410930);
    expect(key.get(3410930)?.type).toBe(TYPE.shape);
    expect(frameOf(TYPE.shape, m)).toEqual({
      x: 100,
      y: 958,
      w: 1720,
      h: 54.64999771118164,
    });
    expect(textRefs(TYPE.shape, m).storage).toBe(3410935);
  });

  it('converts to the committed expected output', () => {
    const r = checkSnapshot('test', key);
    expect(r.slides).toBe(3);
    expect(r.layouts).toBe(17);
  });
});

describe('hidden-slide.key (Basic White, 4:3, the second of three slides is skipped)', () => {
  it('flags a skipped slide hidden, in tree order, whatever its Index file is called', () => {
    const doc = readDocument(openKey(join(fixtures, 'hidden-slide.key')));
    expect(doc.width).toBe(1024);
    expect(doc.height).toBe(768);
    expect(doc.theme).toBe('Application/21_BasicWhite/Standard');
    expect(doc.slides.map((s) => s.hidden)).toEqual([false, true, false]);
    expect(doc.slides.map((s) => s.index)).toEqual([0, 1, 2]);
  });

  it('converts with hidden: true, a non-16:9 aspect and a solid slide background', () => {
    checkSnapshot('hidden-slide');
    const deck = readFileSync(
      join(fixtures, 'expected', 'hidden-slide', 'deck.md'),
      'utf8',
    );
    expect(deck).toMatch(/^aspect: 1\.3333$/m);
    expect(deck).toMatch(/^hidden: true$/m);
    expect(deck).toMatch(
      /^background: "linear-gradient\(#ffffff, #ffffff\)"$/m,
    );
  });
});

// Every single-feature fixture: it opens, its slide count matches Keynote's own exported PNGs, its
// Keynote build is recorded, and its converted output equals the committed snapshot.
const names = readdirSync(fixtures)
  .filter(
    (n) => n.endsWith('.key') && n !== 'test.key' && n !== 'hidden-slide.key',
  )
  .map((n) => n.slice(0, -4))
  .sort();

describe('single-feature fixtures', () => {
  it('are all present', () => {
    expect(names.length, `found ${names.join(', ')}`).toBeGreaterThanOrEqual(
      11,
    );
  });

  for (const name of names) {
    it(`${name}: slide count matches Keynote's export, build recorded, output matches snapshot`, () => {
      const key = openKey(join(fixtures, `${name}.key`));
      const doc = readDocument(key);
      const visible = doc.slides.filter((s) => !s.hidden).length;
      // Keynote's exports are the harness's reference; a fixture added without them is still converted.
      const exportDir = join(fixtures, 'exports', name);
      if (existsSync(exportDir)) {
        const pngs = readdirSync(exportDir).filter((n) => n.endsWith('.png'));
        expect(pngs.length, 'exported PNG count vs visible slides').toBe(
          visible,
        );
      }
      expect(
        doc.buildVersion ?? '',
        'Keynote build recorded in the package',
      ).toMatch(/^M\d+\./);
      const r = checkSnapshot(name, key);
      expect(r.slides).toBe(doc.slides.length);
    });
  }
});
