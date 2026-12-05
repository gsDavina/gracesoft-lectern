/** `@gracesoft/lectern/model` — schema, parsers and validation (build-time / tooling entry). */
export * from './model/types';
export * from './model/defaults';
export * from './model/nav';
export * from './model/inline';
export * from './model/timing';
export * from './model/stylepath';
export * from './model/themelint';
export { parseDeck, formatFromFilename, type DeckFormat } from './parse';
export {
  validateDeck,
  parseJson,
  formatDiagnostic,
  formatPath,
  normaliseFeatures,
  DeckError,
  SUPPORTED_VERSIONS,
  type Diagnostic,
  type DeckResult,
  type DeckDefaults,
} from './parse/validate';
export { markdownToDeckInput, parseBlocks } from './parse/markdown';
export {
  deckSchema,
  deckJsonSchema,
  type DeckInput,
  type SlideInput,
  type BlockInput,
} from './parse/schema';
export { didYouMean } from './parse/suggest';

export const SCHEMA_VERSION = 1;
