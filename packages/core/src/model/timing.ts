import { parseInline, inlineToText } from './inline.js';
import type { Block, Deck, Features, Slide } from './types.js';

function blockText(b: Block): string[] {
  switch (b.type) {
    case 'heading':
    case 'text':
      return [b.text];
    case 'quote':
      return [b.text, b.cite ?? ''];
    case 'list':
      return b.items;
    case 'code':
      return [b.code];
    case 'image':
      return [b.caption ?? ''];
    case 'columns':
      return b.columns.flat().flatMap(blockText);
  }
}

export function countWords(slide: Slide): number {
  const text = slide.blocks
    .flatMap(blockText)
    .map((t) => inlineToText(parseInline(t)))
    .join(' ');
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
  // CJK scripts don't separate words with spaces: count each ideograph/kana as a word.
  const cjk =
    text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu) ?? [];
  const cjkRuns =
    text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu) ?? [];
  return words.length - cjkRuns.length + cjk.length;
}

/** Estimated seconds for one slide: base seconds + reading time; `duration` overrides. */
export function estimateSlideSeconds(slide: Slide, timing: Features['timing']): number {
  if (slide.duration !== undefined) return slide.duration;
  return Math.round(timing.secondsPerSlide + (countWords(slide) / timing.wordsPerMinute) * 60);
}

export function estimateDeckSeconds(deck: Deck): number {
  let total = 0;
  for (const s of deck.slides) {
    total += estimateSlideSeconds(s, deck.features.timing);
    for (const c of s.children) total += estimateSlideSeconds(c, deck.features.timing);
  }
  return total;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
