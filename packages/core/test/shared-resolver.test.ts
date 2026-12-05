// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, beforeAll } from 'vitest';
import { Deck, counterText, pace } from '../src/index';
import { navOrder, parseDeck, type Deck as Model } from '../src/model';

let model: Model;
beforeAll(() => {
  const res = parseDeck(readFileSync(resolve(__dirname, 'fixtures/nested.json'), 'utf8'));
  if (!res.ok) throw new Error('fixture');
  model = res.deck;
  (window as any).matchMedia = () => ({ matches: true });
});

describe('one navigation resolver everywhere', () => {
  it('renderer, print order, counter and presenter preview all use navOrder()', () => {
    const el = document.createElement('div');
    document.body.append(el);
    const deck = new Deck(el, model, { hash: false, keyboard: false, touch: false, motion: false });
    const expected = navOrder(model.slides).map((e) => e.label);
    expect(expected).toEqual(['1', '1.1', '1.2', '2']);

    // Renderer / navigation
    expect(deck.order.map((e) => e.label)).toEqual(expected);
    const visited: string[] = [];
    for (let i = 0; i < deck.total; i++) {
      visited.push(deck.current.label);
      deck.next();
    }
    expect(visited).toEqual(expected);

    // Print order = DOM page order
    expect(
      Array.from(el.querySelectorAll('.gs-page')).map((p) => p.getAttribute('data-gs-nav')),
    ).toEqual(expected);

    // Counter (h.v) labels
    expect(deck.order.map((e) => counterText('h.v', e, model.slides.length))).toEqual(expected);

    // Presenter "next" preview = following entry in the same order
    expect(deck.order.slice(1).map((e) => e.label)).toEqual(expected.slice(1));
    deck.destroy();
  });
});

describe('presenter pace', () => {
  it('is positive when ahead and negative when behind', () => {
    expect(pace(30, 60)).toBe(30);
    expect(pace(90, 60)).toBe(-30);
  });
});
