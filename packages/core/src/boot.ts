/**
 * Classic-script entry for built decks (`lectern.iife.js`). Reads the deck model from
 * `<script type="application/json" id="gs-deck">` and mounts it on `#gs-root`.
 * No inline scripts or styles are needed, so built decks run under a strict CSP and from file://.
 */
import { Deck } from './runtime/deck';
import type { Deck as DeckModel } from './model/types';

export { Deck };
export let deck: Deck | null = null;

function readPayload(doc: Document): unknown {
  const el = doc.getElementById('gs-deck');
  if (!el?.textContent) throw new Error('No deck data found (#gs-deck).');
  return JSON.parse(el.textContent);
}

export function mount(model: DeckModel, doc: Document = document): Deck {
  let root = doc.getElementById('gs-root');
  if (!root) {
    root = doc.createElement('main');
    root.id = 'gs-root';
    doc.body.append(root);
  }
  doc.title = model.meta.title;
  doc.documentElement.lang = model.meta.lang;
  deck = new Deck(root, model);
  return deck;
}

function start(): void {
  try {
    const payload = readPayload(document) as DeckModel;
    mount(payload);
  } catch (e) {
    const msg = document.createElement('p');
    msg.className = 'gs-error';
    msg.textContent = `Lectern could not start: ${(e as Error).message}`;
    document.body.append(msg);
    console.error(e);
  }
}

if (typeof document !== 'undefined' && document.getElementById('gs-deck')) {
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}
