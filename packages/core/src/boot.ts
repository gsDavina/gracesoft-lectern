/**
 * Classic-script entry for built decks (`lectern.iife.js`). Reads the deck from
 * `<script type="application/json" id="gs-deck">` and mounts it on `#gs-root`; with
 * `?presenter` in the URL it mounts the presenter view instead. Encrypted decks show an
 * unlock screen; a presenter window opened from an unlocked deck receives the model from
 * its opener, so there is no second prompt.
 * No inline scripts or styles are needed, so built decks run under a strict CSP and from file://.
 */
import { isEncryptedPayload, type EncryptedPayload } from './crypto.js';
import type { Deck as DeckModel } from './model/types.js';
import { Deck } from './runtime/deck.js';
import {
  audienceSync,
  isPresenterUrl,
  mountPresenter,
  SyncChannel,
  deckKey,
  type EmbeddedAssets,
  type PresenterView,
} from './runtime/presenter.js';
import { showUnlock } from './runtime/unlock.js';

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

interface Bundle {
  deck: DeckModel;
  assets?: EmbeddedAssets;
}

/** Swap embedded image paths for blob: URLs (encrypted decks ship images inside the ciphertext). */
export function materialise(bundle: Bundle): DeckModel {
  const assets = bundle.assets ?? {};
  if (!Object.keys(assets).length) return bundle.deck;
  const urls = new Map<string, string>();
  for (const [path, a] of Object.entries(assets)) {
    const bin = atob(a.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    urls.set(path, URL.createObjectURL(new Blob([bytes], { type: a.type })));
  }
  type Blocks = DeckModel['slides'][number]['blocks'];
  const mapBlocks = (blocks: Blocks): Blocks =>
    blocks.map((b) => {
      if (b.type === 'image' && urls.has(b.src)) return { ...b, src: urls.get(b.src)! };
      if (b.type === 'columns')
        return { ...b, columns: b.columns.map((c) => mapBlocks(c) as typeof c) };
      return b;
    });
  const mapSlide = (s: DeckModel['slides'][number]): DeckModel['slides'][number] => ({
    ...s,
    blocks: mapBlocks(s.blocks),
    children: s.children.map(mapSlide),
  });
  return { ...bundle.deck, slides: bundle.deck.slides.map(mapSlide) };
}

export function mount(
  model: DeckModel,
  doc: Document = document,
  assets?: EmbeddedAssets,
): Deck | PresenterView {
  doc.documentElement.lang = model.meta.lang;
  if (isPresenterUrl(doc.defaultView!.location)) {
    doc.documentElement.setAttribute('data-gs-presenter', '');
    presenter = mountPresenter(root(doc), materialise({ deck: model, assets }));
    deck = presenter.current;
    return presenter;
  }
  doc.title = model.meta.title;
  deck = new Deck(root(doc), materialise({ deck: model, assets }));
  deck.use(audienceSync({ model, assets }));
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

/** Ask the opener (an unlocked audience window) for the model; resolves null if none answers. */
function modelFromOpener(win: Window, timeoutMs = 1500): Promise<Bundle | null> {
  if (!win.opener) return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new SyncChannel(win, deckKey(win));
    channel.peer = win.opener as Window;
    const timer = win.setTimeout(() => {
      off();
      channel.close();
      resolve(null);
    }, timeoutMs);
    const off = channel.on((m, source) => {
      if (m.type !== 'model' || source !== win.opener) return;
      win.clearTimeout(timer);
      off();
      channel.close();
      resolve({ deck: m.model, assets: m.assets });
    });
    channel.send({ type: 'hello', wantModel: true }, { broadcast: false });
  });
}

async function unlockFlow(payload: EncryptedPayload): Promise<void> {
  const presenterMode = isPresenterUrl(window.location);
  if (presenterMode) {
    const fromOpener = await modelFromOpener(window);
    if (fromOpener) {
      mount(fromOpener.deck, document, fromOpener.assets);
      return;
    }
  }
  const bundle = await showUnlock<Bundle>(root(document), payload);
  mount(bundle.deck, document, bundle.assets);
}

function start(): void {
  try {
    const el = document.getElementById('gs-deck');
    if (!el?.textContent) throw new Error('No deck data found (#gs-deck).');
    const data: unknown = JSON.parse(el.textContent);
    if (isEncryptedPayload(data)) unlockFlow(data).catch(fail);
    else mount(data as DeckModel);
  } catch (e) {
    fail(e);
  }
}

if (typeof document !== 'undefined' && document.getElementById('gs-deck')) {
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}
