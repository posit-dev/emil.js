/**
 * The emil.js core engine. Stage 0 fills this with the preparser, parser,
 * emitter, and baseline CSS. For now it only re-exports the contract version
 * to verify the `workspace:*` link resolves.
 */
import { CONTRACT_VERSION } from '@emiljs/contract';

export const SUPPORTED_CONTRACT_VERSION = CONTRACT_VERSION;
