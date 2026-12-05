import { CANVAS } from '../model/defaults.js';
import { inlineToText, parseInline } from '../model/inline.js';
import { navOrder, type NavEntry } from '../model/nav.js';
import { checkStylePath } from '../model/stylepath.js';
import type { Deck as DeckModel, TransitionName } from '../model/types.js';
import { createChrome, type Chrome } from './features.js';
import { FragmentAnimator, Transitioner, type Direction } from './motion.js';
import { h, renderPage } from './render.js';

export interface DeckOptions {
  /** Listen for keyboard shortcuts on the document. Default true. */
  keyboard?: boolean;
  /** Swipe navigation on touch devices. Default true. */
  touch?: boolean;
  /** Sync the URL hash (`#/3/2`) and support deep links / history. Default true. */
  hash?: boolean;
  /** Start position when no hash is present. */
  start?: { h: number; v?: number; f?: number };
  /** Animate transitions and fragments. Default true (reduced motion is always honoured). */
  motion?: boolean;
  /** Base URL used to resolve a custom theme path. Default: the document URL. */
  themeBase?: string;
  /** Called for keys the deck doesn't handle (plugins). Return true if handled. */
  onKey?: (e: KeyboardEvent, deck: Deck) => boolean | void;
}

export interface DeckPosition {
  h: number;
  v: number;
  /** Number of fragments currently shown on this slide. */
  f: number;
  index: number;
}

export interface DeckEvents {
  ready: { position: DeckPosition };
  slidechanged: { position: DeckPosition; previous: DeckPosition | null };
  fragmentshown: { position: DeckPosition; element: HTMLElement };
  fragmenthidden: { position: DeckPosition; element: HTMLElement };
  overviewshown: Record<string, never>;
  overviewhidden: Record<string, never>;
  themeerror: { href: string };
}
type Handler<K extends keyof DeckEvents> = (detail: DeckEvents[K]) => void;

/** Plugins get the deck instance and may return a teardown function. */
export type DeckPlugin = (deck: Deck) => void | (() => void);

const IGNORE_TARGETS = /^(INPUT|TEXTAREA|SELECT)$/;

export class Deck {
  readonly model: DeckModel;
  readonly order: readonly NavEntry[];
  readonly root: HTMLElement;
  readonly doc: Document;
  readonly win: Window;

  private readonly opts: Required<Omit<DeckOptions, 'start' | 'themeBase' | 'onKey'>> & DeckOptions;
  private readonly canvas: HTMLElement;
  private readonly viewport: HTMLElement;
  private readonly pages: HTMLElement[];
  private readonly chrome: Chrome;
  private readonly live: HTMLElement;
  private readonly overview: HTMLElement;
  private readonly transitioner: Transitioner;
  private readonly fragments: FragmentAnimator;
  private readonly handlers = new Map<string, Set<(d: unknown) => void>>();
  private readonly cleanups: Array<() => void> = [];
  private idx = 0;
  private frag = 0;
  private overviewOpen = false;
  private destroyed = false;
  private started = false;

  constructor(el: HTMLElement, model: DeckModel, options: DeckOptions = {}) {
    this.model = model;
    this.order = navOrder(model.slides);
    this.root = el;
    this.doc = el.ownerDocument;
    this.win = this.doc.defaultView!;
    this.opts = { keyboard: true, touch: true, hash: true, motion: true, ...options };
    this.transitioner = new Transitioner(this.doc);
    this.fragments = new FragmentAnimator(this.win);

    const doc = this.doc;
    const { width, height } = CANVAS[model.meta.aspect];
    el.classList.add('gs-deck');
    el.setAttribute('data-gs-aspect', model.meta.aspect);
    el.setAttribute('lang', model.meta.lang);
    el.setAttribute('role', 'region');
    el.setAttribute('aria-roledescription', 'slide deck');
    el.setAttribute('aria-label', model.meta.title);
    el.tabIndex = -1;
    el.setAttribute('data-gs-print-backgrounds', String(model.features.print.backgrounds));
    el.setAttribute('data-gs-print-page-numbers', String(model.features.print.pageNumbers));
    el.setAttribute('data-gs-print-notes', model.features.print.notes);
    el.style.setProperty('--gs-canvas-width', `${width}px`);
    el.style.setProperty('--gs-canvas-height', `${height}px`);
    this.applyTheme();

    this.pages = this.order.map((entry) => renderPage(doc, entry, model));
    this.canvas = h(doc, 'div', { class: 'gs-canvas' }, this.pages);
    this.viewport = h(doc, 'div', { class: 'gs-viewport' }, [this.canvas]);
    this.chrome = createChrome(doc, model, this.order);
    this.live = h(doc, 'div', {
      class: 'gs-sr-only',
      'aria-live': 'polite',
      'aria-atomic': 'true',
    });
    this.overview = h(doc, 'div', {
      class: 'gs-overview',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': 'Slide overview',
      hidden: '',
    });
    el.replaceChildren(this.viewport, this.chrome.root, this.overview, this.live);

    this.setupScaling();
    if (this.opts.keyboard) this.listen(doc, 'keydown', (e) => this.onKeydown(e as KeyboardEvent));
    if (this.opts.touch) this.setupTouch();
    if (this.opts.hash) {
      this.listen(this.win, 'hashchange', () => this.fromHash());
    }

    const start = this.opts.hash ? this.parseHash(this.win.location.hash) : null;
    const s = start ?? this.opts.start;
    let i = s ? this.indexOf(s.h, s.v ?? 0) : 0;
    if (i < 0) i = 0;
    this.show(i, s && 'f' in s && typeof s.f === 'number' ? s.f : 0, 'none', 'right', false);
    if (
      this.opts.hash &&
      start === null &&
      this.win.location.hash &&
      this.win.location.hash !== '#'
    ) {
      // Invalid hash: fall back to the first slide and normalise the URL without adding history.
      this.writeHash(true);
    }
    this.emit('ready', { position: this.position });
  }

  // ---------------------------------------------------------------- public API

  get position(): DeckPosition {
    const e = this.order[this.idx]!;
    return { h: e.h, v: e.v, f: this.frag, index: this.idx };
  }
  get index(): number {
    return this.idx;
  }
  get total(): number {
    return this.order.length;
  }
  get current(): NavEntry {
    return this.order[this.idx]!;
  }
  get isOverview(): boolean {
    return this.overviewOpen;
  }

  on<K extends keyof DeckEvents>(type: K, handler: Handler<K>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(handler as (d: unknown) => void);
    return () => set!.delete(handler as (d: unknown) => void);
  }

  use(plugin: DeckPlugin): this {
    const teardown = plugin(this);
    if (typeof teardown === 'function') this.cleanups.push(teardown);
    return this;
  }

  /** Next step in navigation order: next fragment, else next slide (1 → 1.1 → 1.2 → 2). */
  next(): void {
    if (this.revealFragment()) return;
    if (this.idx < this.order.length - 1)
      this.show(this.idx + 1, 0, undefined, this.dirTo(this.idx + 1));
  }

  /** Previous step: hide the last fragment, else previous slide with all fragments shown. */
  prev(): void {
    if (this.hideFragment()) return;
    if (this.idx > 0) {
      const t = this.idx - 1;
      this.show(t, this.fragmentCount(t), undefined, this.dirTo(t));
    }
  }

  /** Next top-level slide (Right arrow). Steps through fragments first. */
  right(): void {
    if (this.revealFragment()) return;
    const h = this.current.h;
    if (h < this.model.slides.length) this.goTo(h + 1, 0);
  }

  left(): void {
    if (this.hideFragment()) return;
    const h = this.current.h;
    if (this.current.v > 0) this.goTo(h, 0);
    else if (h > 1) this.goTo(h - 1, 0);
  }

  down(): void {
    if (this.revealFragment()) return;
    const { h, v } = this.current;
    if (v < this.model.slides[h - 1]!.children.length) this.goTo(h, v + 1);
  }

  up(): void {
    if (this.hideFragment()) return;
    const { h, v } = this.current;
    if (v > 0) this.goTo(h, v - 1);
  }

  first(): void {
    this.show(0, 0, undefined, 'left');
  }
  last(): void {
    const t = this.order.length - 1;
    this.show(t, 0, undefined, 'right');
  }

  /** Go to slide `h` (1-based) and child `v` (0 = the top-level slide), optionally with `f` fragments shown. */
  goTo(h: number, v = 0, f = 0): boolean {
    const i = this.indexOf(h, v);
    if (i < 0) return false;
    if (i === this.idx) {
      this.setFragments(f);
      return true;
    }
    this.show(i, f, undefined, this.dirTo(i));
    return true;
  }

  toggleOverview(force?: boolean): void {
    const open = force ?? !this.overviewOpen;
    if (open === this.overviewOpen) return;
    this.overviewOpen = open;
    if (open) {
      this.buildOverview();
      this.overview.hidden = false;
      this.root.setAttribute('data-gs-overview', '');
      const cur = this.overview.querySelector<HTMLElement>(`[data-gs-index="${this.idx}"]`);
      cur?.focus();
      cur?.scrollIntoView?.({ block: 'nearest' });
      this.emit('overviewshown', {});
    } else {
      this.overview.hidden = true;
      this.overview.replaceChildren();
      this.root.removeAttribute('data-gs-overview');
      this.root.focus({ preventScroll: true });
      this.emit('overviewhidden', {});
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const c of this.cleanups.splice(0)) c();
    this.handlers.clear();
    this.root.replaceChildren();
  }

  // ---------------------------------------------------------------- internals

  private emit<K extends keyof DeckEvents>(type: K, detail: DeckEvents[K]): void {
    for (const fn of this.handlers.get(type) ?? []) fn(detail);
    const CE = (this.win as unknown as { CustomEvent: typeof CustomEvent }).CustomEvent;
    this.root.dispatchEvent(new CE(`gs:${type}`, { detail }));
  }

  private listen(
    target: EventTarget,
    type: string,
    fn: (e: Event) => void,
    opts?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, fn, opts);
    this.cleanups.push(() => target.removeEventListener(type, fn, opts));
  }

  private indexOf(h: number, v: number): number {
    return this.order.findIndex((e) => e.h === h && e.v === v);
  }

  private dirTo(target: number): Direction {
    const a = this.order[this.idx]!;
    const b = this.order[target]!;
    if (a.h === b.h) return b.v > a.v ? 'down' : 'up';
    return b.h > a.h ? 'right' : 'left';
  }

  private fragmentEls(i = this.idx): HTMLElement[] {
    return Array.from(this.pages[i]!.querySelectorAll<HTMLElement>('.gs-slide [data-gs-fragment]'));
  }
  private fragmentCount(i: number): number {
    return this.fragmentEls(i).length;
  }

  private revealFragment(): boolean {
    const els = this.fragmentEls();
    if (this.frag >= els.length) return false;
    const el = els[this.frag]!;
    this.frag++;
    this.fragments.show(el, this.opts.motion);
    this.afterFragment();
    this.emit('fragmentshown', { position: this.position, element: el });
    return true;
  }

  private hideFragment(): boolean {
    if (this.frag <= 0) return false;
    const els = this.fragmentEls();
    this.frag--;
    const el = els[this.frag]!;
    this.fragments.hide(el);
    this.afterFragment();
    this.emit('fragmenthidden', { position: this.position, element: el });
    return true;
  }

  private setFragments(f: number): void {
    const els = this.fragmentEls();
    const n = Math.max(0, Math.min(f, els.length));
    this.fragments.settle();
    els.forEach((el, k) =>
      k < n ? el.setAttribute('data-gs-visible', '') : this.fragments.hide(el),
    );
    this.frag = n;
    this.afterFragment();
  }

  private afterFragment(): void {
    this.root.setAttribute('data-gs-fragment-step', String(this.frag));
    this.emitSync();
  }

  /** Hook for presenter sync; overwritten by the presenter plugin. */
  onStateChange: ((p: DeckPosition) => void) | null = null;
  private emitSync(): void {
    this.onStateChange?.(this.position);
  }

  private show(
    i: number,
    f: number,
    transition?: TransitionName,
    dir: Direction = 'right',
    animate = true,
  ): void {
    const previous = this.started ? this.position : null;
    this.started = true;
    const entry = this.order[i]!;
    const name: TransitionName = transition ?? entry.slide.transition ?? this.model.meta.transition;
    this.idx = i;
    this.frag = 0;
    const apply = () => {
      // Always render the latest state (rapid input during a transition can't desync).
      const cur = this.idx;
      this.pages.forEach((p, k) => {
        p.toggleAttribute('data-gs-current', k === cur);
        p.setAttribute('aria-hidden', String(k !== cur));
        if (k === cur) p.removeAttribute('inert');
        else p.setAttribute('inert', '');
        p.setAttribute('data-gs-state', k < cur ? 'past' : k > cur ? 'future' : 'present');
      });
      this.root.setAttribute('data-gs-h', String(this.order[cur]!.h));
      this.root.setAttribute('data-gs-v', String(this.order[cur]!.v));
      this.root.setAttribute('data-gs-layout', this.order[cur]!.slide.layout);
      this.chrome.update(this.order[cur]!, cur);
    };
    // Reset fragments on the target page before showing it.
    this.fragmentEls(i).forEach((el) => this.fragments.hide(el));
    const els = this.fragmentEls(i);
    const n = Math.max(0, Math.min(f, els.length));
    els.slice(0, n).forEach((el) => el.setAttribute('data-gs-visible', ''));
    this.frag = n;
    this.root.setAttribute('data-gs-fragment-step', String(n));
    if (animate && this.opts.motion) this.transitioner.run(name, dir, apply);
    else apply();

    if (this.opts.hash) this.writeHash(false);
    this.announce(entry);
    this.emit('slidechanged', { position: this.position, previous });
    this.emitSync();
  }

  private announce(entry: NavEntry): void {
    const title = entry.slide.title
      ? inlineToText(parseInline(entry.slide.title))
      : (() => {
          const hd = entry.slide.blocks.find((b) => b.type === 'heading');
          return hd && hd.type === 'heading' ? inlineToText(parseInline(hd.text)) : '';
        })();
    this.live.textContent = `Slide ${entry.label} of ${this.model.slides.length}${title ? `: ${title}` : ''}`;
  }

  // ---------------------------------------------------------------- hash / history

  parseHash(hash: string): { h: number; v: number } | null {
    const raw = decodeURIComponent(hash.replace(/^#\/?/, ''));
    if (!raw) return null;
    const m = /^(\d+)(?:\/(\d+))?\/?$/.exec(raw);
    if (m) {
      const h = Number(m[1]);
      const v = Number(m[2] ?? 0);
      return this.indexOf(h, v) >= 0 ? { h, v } : null;
    }
    const byId = this.order.find((e) => e.slide.id === raw);
    return byId ? { h: byId.h, v: byId.v } : null;
  }

  private hashFor(entry: NavEntry): string {
    return entry.v ? `#/${entry.h}/${entry.v}` : `#/${entry.h}`;
  }

  private writeHash(replace: boolean): void {
    const want = this.hashFor(this.current);
    if (this.win.location.hash === want) return;
    if (replace) this.win.history.replaceState(this.win.history.state, '', want);
    else this.win.location.hash = want;
  }

  private fromHash(): void {
    const p = this.parseHash(this.win.location.hash);
    if (!p) return;
    const i = this.indexOf(p.h, p.v);
    if (i !== this.idx) this.show(i, 0, undefined, this.dirTo(i));
  }

  // ---------------------------------------------------------------- input

  private onKeydown(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (IGNORE_TARGETS.test(t.tagName) || t.isContentEditable)) return;
    if (this.overviewOpen) {
      this.onOverviewKey(e);
      return;
    }
    let handled = true;
    switch (e.key) {
      case 'ArrowRight':
        this.right();
        break;
      case 'ArrowLeft':
        this.left();
        break;
      case 'ArrowDown':
        this.down();
        break;
      case 'ArrowUp':
        this.up();
        break;
      case ' ':
      case 'Spacebar':
        if (e.shiftKey) this.prev();
        else this.next();
        break;
      case 'PageDown':
      case 'n':
        this.next();
        break;
      case 'PageUp':
      case 'p':
        this.prev();
        break;
      case 'Home':
        this.first();
        break;
      case 'End':
        this.last();
        break;
      case 'Escape':
      case 'o':
        this.toggleOverview(true);
        break;
      case 'f':
        this.toggleFullscreen();
        break;
      default:
        handled = !!this.opts.onKey?.(e, this);
    }
    if (handled) e.preventDefault();
  }

  private toggleFullscreen(): void {
    const d = this.doc;
    if (d.fullscreenElement) void d.exitFullscreen?.();
    else void this.root.requestFullscreen?.().catch(() => {});
  }

  private setupTouch(): void {
    let sx = 0;
    let sy = 0;
    let tracking = false;
    this.listen(
      this.viewport,
      'touchstart',
      (ev) => {
        const e = ev as TouchEvent;
        if (e.touches.length !== 1) return ((tracking = false), undefined);
        tracking = true;
        sx = e.touches[0]!.clientX;
        sy = e.touches[0]!.clientY;
      },
      { passive: true },
    );
    this.listen(
      this.viewport,
      'touchend',
      (ev) => {
        if (!tracking) return;
        tracking = false;
        const e = ev as TouchEvent;
        const t = e.changedTouches[0];
        if (!t) return;
        const dx = t.clientX - sx;
        const dy = t.clientY - sy;
        const min = 40;
        if (Math.abs(dx) < min && Math.abs(dy) < min) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          if (dx < 0) this.right();
          else this.left();
        } else if (dy < 0) this.down();
        else this.up();
      },
      { passive: true },
    );
  }

  // ---------------------------------------------------------------- scaling

  private setupScaling(): void {
    const { width, height } = CANVAS[this.model.meta.aspect];
    const fit = () => {
      const r = this.viewport.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const scale = Math.min(r.width / width, r.height / height);
      this.root.style.setProperty('--gs-scale', String(scale));
    };
    fit();
    const RO = (this.win as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    if (RO) {
      const ro = new RO(fit);
      ro.observe(this.viewport);
      this.cleanups.push(() => ro.disconnect());
    }
    this.listen(this.win, 'resize', fit);
  }

  // ---------------------------------------------------------------- theme

  private applyTheme(): void {
    const theme = this.model.meta.theme;
    const res = checkStylePath(theme);
    if (res.ok && res.kind === 'builtin') {
      this.root.setAttribute('data-gs-theme', res.name);
      return;
    }
    this.root.setAttribute('data-gs-theme', res.ok ? 'custom' : 'light');
    if (!res.ok) {
      this.showError(`Theme rejected: ${res.reason}`);
      return;
    }
    const href = new URL(res.path, this.opts.themeBase ?? this.doc.baseURI).href;
    const existing = Array.from(
      this.doc.querySelectorAll<HTMLLinkElement>('link[data-gs-theme-link]'),
    ).find((l) => l.href === href);
    if (existing) return;
    const link = h(this.doc, 'link', { rel: 'stylesheet', href, 'data-gs-theme-link': '' });
    // Avoid a flash of the default theme while the custom stylesheet loads.
    this.root.setAttribute('data-gs-theme-loading', '');
    const done = () => this.root.removeAttribute('data-gs-theme-loading');
    link.addEventListener('load', done);
    link.addEventListener('error', () => {
      done();
      this.root.setAttribute('data-gs-theme', 'light');
      this.showError(`Theme stylesheet "${res.path}" could not be loaded; using the light theme.`);
      this.emit('themeerror', { href });
    });
    this.win.setTimeout(done, 3000);
    this.doc.head.append(link);
  }

  private showError(message: string): void {
    const banner = h(this.doc, 'div', { class: 'gs-error', role: 'alert' }, [message]);
    this.root.append(banner);
    console.error(`[lectern] ${message}`);
  }

  // ---------------------------------------------------------------- overview

  private buildOverview(): void {
    const doc = this.doc;
    const { width } = CANVAS[this.model.meta.aspect];
    const grid = h(doc, 'div', { class: 'gs-overview-grid', role: 'list' });
    this.order.forEach((entry, i) => {
      const clone = this.pages[i]!.querySelector('.gs-slide')!.cloneNode(true) as HTMLElement;
      clone.removeAttribute('id');
      clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      clone
        .querySelectorAll('[data-gs-fragment]')
        .forEach((n) => n.setAttribute('data-gs-visible', ''));
      const thumb = h(doc, 'div', { class: 'gs-thumb', 'aria-hidden': 'true' }, [
        h(doc, 'div', { class: 'gs-thumb-canvas' }, [clone]),
      ]);
      thumb.style.setProperty('--gs-thumb-scale', String(240 / width));
      const title = entry.slide.title ? inlineToText(parseInline(entry.slide.title)) : '';
      const btn = h(
        doc,
        'button',
        {
          type: 'button',
          class: 'gs-overview-item',
          'data-gs-index': String(i),
          'data-gs-current': i === this.idx ? '' : undefined,
          'aria-current': i === this.idx ? 'true' : undefined,
        },
        // Name comes from content (no aria-label), so it always contains the visible label.
        [
          thumb,
          h(doc, 'span', { class: 'gs-sr-only' }, ['Slide ']),
          h(doc, 'span', { class: 'gs-overview-label' }, [entry.label]),
          ...(title ? [h(doc, 'span', { class: 'gs-sr-only' }, [`: ${title}`])] : []),
        ],
      );
      btn.addEventListener('click', () => this.selectFromOverview(i));
      grid.append(
        h(doc, 'div', { role: 'listitem', 'data-gs-child': entry.v ? '' : undefined }, [btn]),
      );
    });
    this.overview.replaceChildren(grid);
  }

  private selectFromOverview(i: number): void {
    this.toggleOverview(false);
    if (i !== this.idx) this.show(i, 0, 'none', this.dirTo(i));
  }

  private onOverviewKey(e: KeyboardEvent): void {
    const items = Array.from(this.overview.querySelectorAll<HTMLElement>('.gs-overview-item'));
    const focused = items.indexOf(this.doc.activeElement as HTMLElement);
    const at = focused >= 0 ? focused : this.idx;
    let next = at;
    switch (e.key) {
      case 'Escape':
      case 'o':
        this.toggleOverview(false);
        e.preventDefault();
        return;
      case 'Enter':
      case ' ':
        this.selectFromOverview(at);
        e.preventDefault();
        return;
      case 'ArrowRight':
      case 'ArrowDown':
        next = Math.min(items.length - 1, at + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = Math.max(0, at - 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = items.length - 1;
        break;
      case 'Tab': {
        // Keep focus inside the dialog.
        e.preventDefault();
        next = e.shiftKey ? (at - 1 + items.length) % items.length : (at + 1) % items.length;
        break;
      }
      default:
        return;
    }
    e.preventDefault();
    items[next]?.focus();
  }
}
