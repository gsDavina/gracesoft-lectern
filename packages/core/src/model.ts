/** `@gracesoft/lectern/model` — schema, parsers and validation (build-time / tooling entry). */
export * from './model/types.js';
export * from './model/defaults.js';
export * from './model/nav.js';
export * from './model/inline.js';
export * from './model/timing.js';
export * from './model/stylepath.js';
export * from './model/themelint.js';
export { parseDeck, formatFromFilename, type DeckFormat } from './parse/index.js';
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
} from './parse/validate.js';
export { markdownToDeckInput, parseBlocks } from './parse/markdown.js';
export { deckToMarkdown } from './parse/serialize.js';
export {
  deckSchema,
  deckJsonSchema,
  type DeckInput,
  type SlideInput,
  type BlockInput,
} from './parse/schema.js';
export { didYouMean } from './parse/suggest.js';

export const SCHEMA_VERSION = 1;
