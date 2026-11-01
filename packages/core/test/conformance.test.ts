import { runConformance } from '@emiljs/contract/conformance';
import { fixtureExtension } from '@emiljs/contract/fixtures';
import type { Mode } from '@emiljs/contract';
import { emit } from '../src/emit.js';
import { createExtensionRegistry } from '../src/extensions.js';
import { parse } from '../src/parse.js';

// The shared oracle: drive every contract fixture through core's emitter and
// assert the DOM matches per mode plus the structural/a11y/negative rules
// (DESIGN 5.5). This is what makes core provably contract-conformant. The
// fixture extension is always supplied: it only acts on the `shout` fence, so
// the fixtures that do not use it are unaffected.
const extensions = createExtensionRegistry([fixtureExtension]);
runConformance(
  (source: string, mode: Mode) =>
    emit(parse(source), { mode, extensions }).html,
  { extensions: [fixtureExtension.name] },
);
