import { inlineToText, parseInline } from '../model/inline.js';
import type { NavEntry } from '../model/nav.js';
import { estimateSlideSeconds, formatDuration } from '../model/timing.js';
import type { CounterFormat, Deck, FeatureKey } from '../model/types.js';
import { h } from './render.js';

/** Effective on/off for a feature on a slide: slide setting wins over the deck (which already includes project defaults). */
export function featureEnabled(deck: Deck, entry: NavEntry, key: FeatureKey): boolean {
  const own = entry.slide.features?.[key];
  if (own !== undefined) return own;
  return deck.features[key].enabled;
}

export function counterText(format: CounterFormat, entry: NavEntry, totalTop: number): string {
  const hv = entry.v ? `${entry.h}.${entry.v}` : String(entry.h);
  switch (format) {
    case 'h/total':
      return `${entry.h}/${totalTop}`;
    case 'h.v':
      return hv;
    case 'h.v/total':
      return `${hv}/${totalTop}`;
  }
}

/** Fraction (0..1) of top-level progress. */
export function progressFraction(entry: NavEntry, totalTop: number): number {
  return totalTop <= 1 ? 1 : (entry.h - 1) / (totalTop - 1);
}

export function sectionLabel(entry: NavEntry): string | undefined {
  const t = entry.parent?.title;
  return t ? inlineToText(parseInline(t)) : undefined;
}

/** Estimated seconds remaining from (and including) this entry. */
export function remainingSeconds(deck: Deck, order: readonly NavEntry[], index: number): number {
  let s = 0;
  for (let i = index; i < order.length; i++)
    s += estimateSlideSeconds(order[i]!.slide, deck.features.timing);
  return s;
}

export interface Chrome {
  root: HTMLElement;
  update(entry: NavEntry, index: number): void;
}

export function createChrome(doc: Document, deck: Deck, order: readonly NavEntry[]): Chrome {
  const totalTop = deck.slides.length;
  const bar = h(doc, 'div', { class: 'gs-progress-bar' });
  const progress = h(
    doc,
    'div',
    {
      class: 'gs-progress',
      'data-gs-feature': 'progress',
      role: 'progressbar',
      'aria-label': 'Deck progress',
      'aria-valuemin': '1',
      'aria-valuemax': String(totalTop),
    },
    [bar],
  );
  const vertical = h(doc, 'div', {
    class: 'gs-vertical',
    'data-gs-feature': 'verticalIndicator',
    'aria-hidden': 'true',
  });
  const counter = h(doc, 'div', { class: 'gs-counter', 'data-gs-feature': 'counter' });
  const section = h(doc, 'div', { class: 'gs-section-label', 'data-gs-feature': 'sectionLabel' });
  const timing = h(doc, 'div', { class: 'gs-timing', 'data-gs-feature': 'timing' });
  const root = h(doc, 'div', { class: 'gs-chrome' }, [
    progress,
    section,
    vertical,
    counter,
    timing,
  ]);

  const show = (el: HTMLElement, on: boolean) => el.toggleAttribute('data-gs-hidden', !on);

  return {
    root,
    update(entry, index) {
      // Progress (top-level only)
      const pOn =
        featureEnabled(deck, entry, 'progress') &&
        !(deck.features.progress.hideOnFirst && entry.h === 1);
      show(progress, pOn);
      progress.setAttribute('aria-valuenow', String(entry.h));
      bar.style.setProperty('--gs-progress', String(progressFraction(entry, totalTop)));

      // Vertical indicator: only when the current top-level slide has children
      const top = deck.slides[entry.h - 1]!;
      const vOn = featureEnabled(deck, entry, 'verticalIndicator') && top.children.length > 0;
      show(vertical, vOn);
      vertical.replaceChildren(
        ...(vOn
          ? Array.from({ length: top.children.length + 1 }, (_, i) =>
              h(doc, 'span', {
                class: 'gs-vertical-dot',
                'data-gs-current': i === entry.v ? '' : undefined,
              }),
            )
          : []),
      );

      // Counter
      const cOn = featureEnabled(deck, entry, 'counter');
      show(counter, cOn);
      counter.textContent = cOn ? counterText(deck.features.counter.format, entry, totalTop) : '';

      // Section label (breadcrumb from the parent title)
      const label = sectionLabel(entry);
      const sOn = featureEnabled(deck, entry, 'sectionLabel') && !!label;
      show(section, sOn);
      section.textContent = sOn ? label! : '';

      // Presenting time remaining (estimate)
      const tOn = featureEnabled(deck, entry, 'timing');
      show(timing, tOn);
      timing.textContent = tOn
        ? `≈ ${formatDuration(remainingSeconds(deck, order, index))} left`
        : '';
    },
  };
}
