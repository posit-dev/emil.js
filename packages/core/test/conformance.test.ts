import { runConformance } from '@emiljs/contract/conformance';
import type { Mode } from '@emiljs/contract';
import { emit } from '../src/emit.js';
import { parse } from '../src/parse.js';

// The shared oracle: drive every contract fixture through core's emitter and
// assert the DOM matches per mode plus the structural/a11y/negative rules
// (DESIGN 5.5). This is what makes core provably contract-conformant.
runConformance(
  (source: string, mode: Mode) => emit(parse(source), { mode }).html,
);
