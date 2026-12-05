import { CANVAS } from '../model/defaults.js';
import { inlineToText, parseInline } from '../model/inline.js';
import { estimateSlideSeconds, formatDuration } from '../model/timing.js';
import type { Deck as DeckModel } from '../model/types.js';
import { Deck, type DeckPosition } from './deck.js';
import { h, renderNotes } from './render.js';

export type EmbeddedAssets = Record<string, { type: string; data: string }>;

/**
 * Presenter view and window sync. No server: windows talk via `postMessage` (through
 * `window.opener` / the popup reference, which also works on file://) and, where available,
 * `BroadcastChannel` (survives either window reloading on http(s)).
 */

export const PRESENTER_PARAM = 'presenter';

type Msg =
  | { type: 'hello'; wantModel?: boolean }
  | { type: 'state'; h: number; v: number; f: number }
  | { type: 'model'; model: DeckModel; assets?: EmbeddedAssets };
type Envelope = Msg & { gs: 'lectern'; key: string; id: string };

export function isPresenterUrl(loc: Location): boolean {
  return new URLSearchParams(loc.search).has(PRESENTER_PARAM);
}

/** Channel key: the page path (stable before an encrypted deck is unlocked, unique per deck). */
export function deckKey(win: Window): string {
  return `lectern:${win.location.pathname}`;
}

let counter = 0;
function newId(): string {
  counter++;
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${counter}`;
}

/** Message bus between the audience window and the presenter window. */
export class SyncChannel {
  private bc: BroadcastChannel | null = null;
  private readonly seen = new Set<string>();
  private readonly listeners = new Set<(m: Msg, source: MessageEventSource | null) => void>();
  peer: Window | null = null;

  constructor(
    private readonly win: Window,
    readonly key: string,
  ) {
    try {
      const BC = (win as Window & { BroadcastChannel?: typeof BroadcastChannel }).BroadcastChannel;
      if (BC && win.location.protocol !== 'file:') {
        this.bc = new BC(`lectern:${key}`);
        this.bc.onmessage = (e) => this.receive(e.data, null);
      }
    } catch {
      this.bc = null;
    }
    win.addEventListener('message', this.onWindowMessage);
  }

  private readonly onWindowMessage = (e: MessageEvent): void => {
    // Only accept messages from our own origin (file:// pages report "null").
    const own = this.win.location.protocol === 'file:' ? 'null' : this.win.location.origin;
    if (e.origin !== own && !(own === 'null' && e.origin === 'file://')) return;
    this.receive(e.data, e.source);
  };

  private receive(data: unknown, source: MessageEventSource | null): void {
    const m = data as Envelope;
    if (!m || m.gs !== 'lectern' || m.key !== this.key || this.seen.has(m.id)) return;
    this.seen.add(m.id);
    if (this.seen.size > 500) this.seen.clear();
    for (const l of this.listeners) l(m, source);
  }

  on(fn: (m: Msg, source: MessageEventSource | null) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  send(msg: Msg, opts: { broadcast?: boolean } = {}): void {
    const env: Envelope = { ...msg, gs: 'lectern', key: this.key, id: newId() };
    const target = this.win.location.protocol === 'file:' ? '*' : this.win.location.origin;
    const peers = [this.peer, this.win.opener as Window | null].filter(
      (w, i, a): w is Window => !!w && !w.closed && a.indexOf(w) === i,
    );
    for (const p of peers) {
      try {
        p.postMessage(env, target);
      } catch {
        /* peer gone */
      }
    }
    // The model (decrypted content) never goes over BroadcastChannel: only to a window we opened.
    if (opts.broadcast !== false && msg.type !== 'model') this.bc?.postMessage(env);
  }

  close(): void {
    this.win.removeEventListener('message', this.onWindowMessage);
    this.bc?.close();
    this.listeners.clear();
  }
}

/** Applies remote state without echoing it back. */
function follow(deck: Deck, channel: SyncChannel): () => void {
  let applying = false;
  deck.onStateChange = (p: DeckPosition) => {
    if (!applying) channel.send({ type: 'state', h: p.h, v: p.v, f: p.f });
  };
  const off = channel.on((m) => {
    if (m.type !== 'state') return;
    applying = true;
    try {
      deck.goTo(m.h, m.v, m.f);
    } finally {
      applying = false;
    }
  });
  return () => {
    off();
    deck.onStateChange = null;
  };
}

// ------------------------------------------------------------------ audience side

export interface AudienceSyncOptions {
  /** Supplies the (possibly decrypted) model to the presenter window on request. */
  model?: DeckModel;
  /** Embedded (decrypted) images to hand to the presenter window with the model. */
  assets?: EmbeddedAssets;
  /** Presenter URL; defaults to the current page with `?presenter`. */
  presenterUrl?: string;
}

/** Deck plugin: `S` key / button opens the presenter window and keeps both windows in sync. */
export function audienceSync(options: AudienceSyncOptions = {}) {
  return (deck: Deck): (() => void) => {
    const win = deck.win;
    const doc = deck.doc;
    const channel = new SyncChannel(win, deckKey(win));
    const stopFollow = follow(deck, channel);

    let opened: Window | null = null;
    const offHello = channel.on((m, source) => {
      if (m.type !== 'hello') return;
      if (source && !channel.peer) channel.peer = source as Window;
      const p = deck.position;
      channel.send({ type: 'state', h: p.h, v: p.v, f: p.f });
      // Hand the model only to the presenter window this page opened (never via BroadcastChannel).
      if (m.wantModel && opened && source === opened) {
        channel.send(
          { type: 'model', model: options.model ?? deck.model, assets: options.assets },
          { broadcast: false },
        );
      }
    });

    const notice = h(doc, 'div', {
      class: 'gs-error gs-presenter-blocked',
      role: 'alert',
      hidden: '',
    });
    const button = h(
      doc,
      'button',
      {
        type: 'button',
        class: 'gs-presenter-button',
        'aria-label': 'Open presenter view (S)',
        title: 'Presenter view (S)',
      },
      ['Presenter'],
    );
    const open = (): void => {
      const url = new URL(options.presenterUrl ?? win.location.href);
      url.searchParams.set(PRESENTER_PARAM, '');
      url.hash = '';
      const name = `gs-presenter-${deck.model.meta.title}`.replace(/[^\w-]/g, '_');
      let w: Window | null = null;
      try {
        w = win.open(url.href, name, 'popup,width=1280,height=800');
      } catch {
        w = null;
      }
      if (!w) {
        notice.textContent =
          'The presenter window was blocked by the browser. Allow pop-ups for this page, then press S again.';
        notice.hidden = false;
        return;
      }
      notice.hidden = true;
      opened = w;
      channel.peer = w;
      w.focus?.();
    };
    button.addEventListener('click', open);
    deck.root.append(button, notice);

    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || deck.isOverview) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        open();
      }
    };
    doc.addEventListener('keydown', onKey);

    return () => {
      doc.removeEventListener('keydown', onKey);
      offHello();
      stopFollow();
      channel.close();
      button.remove();
      notice.remove();
    };
  };
}

// ------------------------------------------------------------------ presenter side

/** How far ahead (+) or behind (−) the speaker is, in seconds, versus the estimate. */
export function pace(elapsedSeconds: number, expectedSeconds: number): number {
  return expectedSeconds - elapsedSeconds;
}

export function expectedElapsed(deck: Deck, index: number): number {
  let s = 0;
  for (let i = 0; i < index; i++)
    s += estimateSlideSeconds(deck.order[i]!.slide, deck.model.features.timing);
  return s;
}

export interface PresenterView {
  current: Deck;
  next: Deck;
  channel: SyncChannel;
  destroy(): void;
}

/** Mounts the presenter view (current slide, next slide, notes, clock and timer) into `root`. */
export function mountPresenter(
  root: HTMLElement,
  model: DeckModel,
  opts: { now?: () => number } = {},
): PresenterView {
  const doc = root.ownerDocument;
  const win = doc.defaultView!;
  const now = opts.now ?? (() => Date.now());
  doc.title = `Presenter — ${model.meta.title}`;
  root.className = 'gs-presenter';
  root.setAttribute('aria-label', `Presenter view: ${model.meta.title}`);

  const currentEl = h(doc, 'div', { class: 'gs-presenter-deck' });
  const nextEl = h(doc, 'div', { class: 'gs-presenter-deck' });
  const nextEnd = h(doc, 'p', { class: 'gs-presenter-end', hidden: '' }, ['End of deck']);
  const notesEl = h(doc, 'div', { class: 'gs-presenter-notes-body', 'aria-live': 'polite' });
  const clock = h(doc, 'span', { class: 'gs-presenter-clock', 'aria-label': 'Current time' });
  const elapsedEl = h(
    doc,
    'span',
    { class: 'gs-presenter-elapsed', 'aria-label': 'Elapsed time' },
    ['0:00'],
  );
  const paceEl = h(doc, 'span', { class: 'gs-presenter-pace' });
  const estimateEl = h(doc, 'span', { class: 'gs-presenter-estimate' });
  const pauseBtn = h(doc, 'button', { type: 'button', class: 'gs-presenter-pause' }, ['Pause']);
  const resetBtn = h(doc, 'button', { type: 'button', class: 'gs-presenter-reset' }, ['Reset']);
  const positionEl = h(doc, 'span', { class: 'gs-presenter-position' });

  root.replaceChildren(
    h(doc, 'section', { class: 'gs-presenter-current', 'aria-label': 'Current slide' }, [
      currentEl,
    ]),
    h(doc, 'section', { class: 'gs-presenter-next', 'aria-label': 'Next slide' }, [
      h(doc, 'h2', {}, ['Next']),
      nextEl,
      nextEnd,
    ]),
    h(doc, 'section', { class: 'gs-presenter-notes', 'aria-label': 'Speaker notes' }, [
      h(doc, 'h2', {}, ['Notes']),
      notesEl,
    ]),
    h(doc, 'section', { class: 'gs-presenter-timer', 'aria-label': 'Timer' }, [
      clock,
      elapsedEl,
      paceEl,
      estimateEl,
      positionEl,
      pauseBtn,
      resetBtn,
    ]),
  );

  const { width, height } = CANVAS[model.meta.aspect];
  root.style.setProperty('--gs-presenter-ratio', `${width} / ${height}`);
  const current = new Deck(currentEl, model, { hash: false, touch: true, keyboard: true });
  const next = new Deck(nextEl, model, {
    hash: false,
    touch: false,
    keyboard: false,
    motion: false,
  });
  nextEl.setAttribute('aria-hidden', 'true');

  // Timer
  let started = now();
  let pausedAt: number | null = null;
  const elapsed = (): number => Math.max(0, ((pausedAt ?? now()) - started) / 1000);
  pauseBtn.addEventListener('click', () => {
    if (pausedAt === null) {
      pausedAt = now();
      pauseBtn.textContent = 'Resume';
      root.setAttribute('data-gs-paused', '');
    } else {
      started += now() - pausedAt;
      pausedAt = null;
      pauseBtn.textContent = 'Pause';
      root.removeAttribute('data-gs-paused');
    }
    tick();
  });
  resetBtn.addEventListener('click', () => {
    started = now();
    if (pausedAt !== null) pausedAt = started;
    tick();
  });

  const total = model.slides.length;
  const totalEstimate = current.order.reduce(
    (s, e) => s + estimateSlideSeconds(e.slide, model.features.timing),
    0,
  );
  estimateEl.textContent = `Estimate ${formatDuration(totalEstimate)}`;

  const tick = (): void => {
    const d = new Date(now());
    clock.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const e = elapsed();
    elapsedEl.textContent = formatDuration(e);
    const diff = pace(e, expectedElapsed(current, current.index));
    const abs = formatDuration(Math.abs(diff));
    paceEl.textContent =
      Math.abs(diff) < 5 ? 'On time' : diff > 0 ? `${abs} ahead` : `${abs} behind`;
    paceEl.setAttribute(
      'data-gs-pace',
      Math.abs(diff) < 5 ? 'on-time' : diff > 0 ? 'ahead' : 'behind',
    );
  };
  const timer = win.setInterval(tick, 1000);

  const update = (): void => {
    const idx = current.index;
    const entry = current.current;
    const nxt = current.order[idx + 1];
    if (nxt) {
      next.goTo(nxt.h, nxt.v, Number.MAX_SAFE_INTEGER);
      nextEl.hidden = false;
      nextEnd.hidden = true;
      nextEl.setAttribute('data-gs-next', nxt.label);
    } else {
      nextEl.hidden = true;
      nextEnd.hidden = false;
      nextEl.removeAttribute('data-gs-next');
    }
    notesEl.replaceChildren(...renderNotes(doc, entry.slide.notes).childNodes);
    if (!entry.slide.notes)
      notesEl.append(h(doc, 'p', { class: 'gs-presenter-empty' }, ['No notes for this slide.']));
    const title = entry.slide.title ? ` — ${inlineToText(parseInline(entry.slide.title))}` : '';
    positionEl.textContent = `Slide ${entry.label} of ${total}${title}`;
    tick();
  };

  const channel = new SyncChannel(win, deckKey(win));
  channel.peer = (win.opener as Window | null) ?? null;
  const stopFollow = follow(current, channel);
  const prevHook = current.onStateChange;
  current.onStateChange = (p) => {
    prevHook?.(p);
    update();
  };
  update();
  channel.send({ type: 'hello' });

  return {
    current,
    next,
    channel,
    destroy() {
      win.clearInterval(timer);
      stopFollow();
      channel.close();
      current.destroy();
      next.destroy();
    },
  };
}
