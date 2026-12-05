/**
 * Classic-script entry for built decks (`lectern.iife.js`). Reads the deck model from
 * `<script type="application/json" id="gs-deck">` and mounts it on `#gs-root`; with
 * `?presenter` in the URL it mounts the presenter view instead.
 * No inline scripts or styles are needed, so built decks run under a strict CSP and from file://.
 */
import { Deck } from './runtime/deck';
import {
  audienceSync,
  isPresenterUrl,
  mountPresenter,
  type PresenterView,
} from './runtime/presenter';
import type { Deck as DeckModel } from './model/types';

export { Deck, mountPresenter, audienceSync };
export let deck: Deck | null = null;
export let presenter: PresenterView | null = null;

function root(doc: Document): HTMLElement {
  let el = doc.getElementById('gs-root');
  if (!el) {
    el = doc.createElement('main');
    el.id = 'gs-root';
    doc.body.append(el);
  }
  return el;
}

export function mount(model: DeckModel, doc: Document = document): Deck | PresenterView {
  doc.documentElement.lang = model.meta.lang;
  if (isPresenterUrl(doc.defaultView!.location)) {
    doc.documentElement.setAttribute('data-gs-presenter', '');
    presenter = mountPresenter(root(doc), model);
    deck = presenter.current;
    return presenter;
  }
  doc.title = model.meta.title;
  deck = new Deck(root(doc), model);
  deck.use(audienceSync({ model }));
  return deck;
}

export function fail(e: unknown, doc: Document = document): void {
  const msg = doc.createElement('p');
  msg.className = 'gs-error';
  msg.setAttribute('role', 'alert');
  msg.textContent = `Lectern could not start: ${(e as Error).message}`;
  doc.body.append(msg);
  console.error(e);
}

function start(): void {
  try {
    const el = document.getElementById('gs-deck');
    if (!el?.textContent) throw new Error('No deck data found (#gs-deck).');
    mount(JSON.parse(el.textContent) as DeckModel);
  } catch (e) {
    fail(e);
  }
}

if (typeof document !== 'undefined' && document.getElementById('gs-deck')) {
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}
