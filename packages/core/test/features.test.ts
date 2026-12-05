import { describe, expect, it } from 'vitest';
import {
  counterText,
  featureEnabled,
  progressFraction,
  sectionLabel,
} from '../src/runtime/features';
import {
  countWords,
  estimateDeckSeconds,
  estimateSlideSeconds,
  formatDuration,
  navOrder,
  validateDeck,
  type Deck,
} from '../src/model';

function deck(input: Record<string, unknown>, defaults = {}): Deck {
  const r = validateDeck({ version: 1, ...input }, defaults);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.deck;
}

const nested = deck({
  slides: [
    { title: 'One' },
    { title: 'Two', children: [{ title: 'Two A' }, { title: 'Two B' }] },
    { children: [{}] },
  ],
});
const order = navOrder(nested.slides);

describe('counter formats', () => {
  it('renders h/total, h.v and h.v/total', () => {
    const e = order[2]!; // 2.1
    expect(counterText('h/total', e, 3)).toBe('2/3');
    expect(counterText('h.v', e, 3)).toBe('2.1');
    expect(counterText('h.v/total', e, 3)).toBe('2.1/3');
    expect(counterText('h.v', order[1]!, 3)).toBe('2');
  });
});

describe('progress', () => {
  it('reflects top-level position only', () => {
    expect(order.map((e) => progressFraction(e, 3))).toEqual([0, 0.5, 0.5, 0.5, 1, 1]);
    expect(progressFraction(order[0]!, 1)).toBe(1);
  });
});

describe('section label', () => {
  it('is the parent title, absent for top-level slides and untitled parents', () => {
    expect(order.map((e) => sectionLabel(e) ?? null)).toEqual([
      null,
      null,
      'Two',
      'Two',
      null,
      null,
    ]);
  });
});

describe('presenting time', () => {
  it('estimate = secondsPerSlide + words / wpm × 60', () => {
    const d = deck({
      features: { timing: { wordsPerMinute: 120, secondsPerSlide: 10 } },
      slides: [
        {
          blocks: [
            { type: 'heading', text: 'Hello **big** world' },
            { type: 'list', items: ['one two', 'three'] },
          ],
        },
        { blocks: [{ type: 'text', text: 'x '.repeat(60).trim() }] },
      ],
    });
    // 6 words → 10 + 3 = 13 s; 60 words → 10 + 30 = 40 s
    expect(countWords(d.slides[0]!)).toBe(6);
    expect(estimateSlideSeconds(d.slides[0]!, d.features.timing)).toBe(13);
    expect(estimateSlideSeconds(d.slides[1]!, d.features.timing)).toBe(40);
    expect(estimateDeckSeconds(d)).toBe(53);
  });

  it('per-slide duration overrides the estimate', () => {
    const d = deck({
      slides: [{ duration: 90, blocks: [{ type: 'text', text: 'lots of words here' }] }],
    });
    expect(estimateSlideSeconds(d.slides[0]!, d.features.timing)).toBe(90);
  });

  it('counts CJK characters as words', () => {
    const d = deck({ slides: [{ blocks: [{ type: 'text', text: '你好世界 hello' }] }] });
    expect(countWords(d.slides[0]!)).toBe(5);
  });

  it('formats durations', () => {
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(754)).toBe('12:34');
    expect(formatDuration(3725)).toBe('1:02:05');
  });
});

describe('toggles at project, deck and slide level', () => {
  const slides = [{ title: 'A' }, { title: 'B', features: { counter: true, progress: false } }];
  it('project config sets defaults', () => {
    const d = deck({ slides }, { features: { counter: false, timing: true } });
    const o = navOrder(d.slides);
    expect(featureEnabled(d, o[0]!, 'counter')).toBe(false);
    expect(featureEnabled(d, o[0]!, 'timing')).toBe(true);
  });
  it('deck overrides project', () => {
    const d = deck(
      { slides, features: { counter: true, timing: false } },
      { features: { counter: false, timing: true } },
    );
    const o = navOrder(d.slides);
    expect(featureEnabled(d, o[0]!, 'counter')).toBe(true);
    expect(featureEnabled(d, o[0]!, 'timing')).toBe(false);
  });
  it('slide overrides deck (both directions)', () => {
    const d = deck({ slides, features: { counter: false } });
    const o = navOrder(d.slides);
    expect(featureEnabled(d, o[1]!, 'counter')).toBe(true);
    expect(featureEnabled(d, o[1]!, 'progress')).toBe(false);
    expect(featureEnabled(d, o[0]!, 'progress')).toBe(true);
  });
  it('each feature is independent', () => {
    const d = deck({ slides, features: { progress: false } });
    const o = navOrder(d.slides);
    expect(
      ['progress', 'verticalIndicator', 'counter', 'timing', 'sectionLabel'].map((k) =>
        featureEnabled(d, o[0]!, k as never),
      ),
    ).toEqual([false, true, true, false, true]);
  });
});
