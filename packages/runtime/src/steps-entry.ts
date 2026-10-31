/**
 * Standalone bundle (`steps.global.js`) for a page that has no runtime, such as
 * the print page the PDF exporter opens. It exposes the step helpers on
 * `window.__emiljsSteps` and enhances nothing: loading it never changes a deck.
 */
import { snapshotSlide, stepCount } from './steps/plan.js';
import { expandStepsForPrint } from './steps/print.js';

export interface StepsGlobal {
  expandStepsForPrint: typeof expandStepsForPrint;
  snapshotSlide: typeof snapshotSlide;
  stepCount: typeof stepCount;
}

declare global {
  interface Window {
    __emiljsSteps?: StepsGlobal;
  }
}

window.__emiljsSteps = { expandStepsForPrint, snapshotSlide, stepCount };
