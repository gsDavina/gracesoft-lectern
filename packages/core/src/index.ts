/** `@gracesoft/lectern` — browser runtime: render and navigate a normalised deck model. */
export {
  Deck,
  type DeckOptions,
  type DeckPosition,
  type DeckEvents,
  type DeckPlugin,
} from './runtime/deck';
export { renderBlock, renderSlide } from './runtime/render';
export {
  audienceSync,
  mountPresenter,
  SyncChannel,
  pace,
  expectedElapsed,
  isPresenterUrl,
  type PresenterView,
} from './runtime/presenter';
export { counterText, progressFraction, sectionLabel, featureEnabled } from './runtime/features';
export { navOrder, type NavEntry } from './model/nav';
export {
  parseInline,
  renderInline,
  inlineToHtml,
  inlineToText,
  safeUrl,
  type Inline,
} from './model/inline';
export {
  estimateSlideSeconds,
  estimateDeckSeconds,
  countWords,
  formatDuration,
} from './model/timing';
export { CANVAS } from './model/defaults';
export type * from './model/types';

export const VERSION = '0.1.0';
