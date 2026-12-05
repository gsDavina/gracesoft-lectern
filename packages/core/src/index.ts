/** `@gracesoft/lectern` — browser runtime: render and navigate a normalised deck model. */
export {
  Deck,
  type DeckOptions,
  type DeckPosition,
  type DeckEvents,
  type DeckPlugin,
} from './runtime/deck.js';
export { renderBlock, renderSlide } from './runtime/render.js';
export {
  audienceSync,
  mountPresenter,
  SyncChannel,
  pace,
  expectedElapsed,
  isPresenterUrl,
  type PresenterView,
} from './runtime/presenter.js';
export { counterText, progressFraction, sectionLabel, featureEnabled } from './runtime/features.js';
export { navOrder, type NavEntry } from './model/nav.js';
export {
  parseInline,
  renderInline,
  inlineToHtml,
  inlineToText,
  safeUrl,
  type Inline,
} from './model/inline.js';
export {
  estimateSlideSeconds,
  estimateDeckSeconds,
  countWords,
  formatDuration,
} from './model/timing.js';
export { CANVAS } from './model/defaults.js';
export type * from './model/types.js';

export const VERSION = '0.1.0';
