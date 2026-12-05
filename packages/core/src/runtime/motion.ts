import { animate } from 'motion/mini';
import type { TransitionName } from '../model/types.js';

export type Direction = 'left' | 'right' | 'up' | 'down';

export function prefersReducedMotion(win: Window): boolean {
  return !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

type VTDocument = Document & {
  startViewTransition?: (cb: () => void) => {
    finished: Promise<void>;
    ready?: Promise<void>;
    updateCallbackDone?: Promise<void>;
    skipTransition(): void;
  };
};

/**
 * Runs `update` inside a View Transition when supported and motion is allowed;
 * otherwise applies it immediately. `update` always reads the latest state, so
 * rapid navigation can never desync the DOM from the deck state.
 */
export class Transitioner {
  private current: { skipTransition(): void } | null = null;

  constructor(private readonly doc: Document) {}

  run(name: TransitionName, dir: Direction, update: () => void): void {
    const doc = this.doc as VTDocument;
    const win = doc.defaultView!;
    const effective: TransitionName = prefersReducedMotion(win) ? 'none' : name;
    const html = doc.documentElement;
    if (effective === 'none' || typeof doc.startViewTransition !== 'function') {
      this.current?.skipTransition();
      update();
      return;
    }
    this.current?.skipTransition();
    html.setAttribute('data-gs-vt', effective);
    html.setAttribute('data-gs-dir', dir);
    const vt = doc.startViewTransition(update);
    this.current = vt;
    // Skipping a transition (rapid navigation) rejects `ready`; that is expected, not an error.
    vt.ready?.catch(() => {});
    vt.updateCallbackDone?.catch(() => {});
    vt.finished
      .catch(() => {})
      .finally(() => {
        if (this.current === vt) {
          this.current = null;
          html.removeAttribute('data-gs-vt');
          html.removeAttribute('data-gs-dir');
        }
      });
  }
}

type Anim = { complete(): void; stop(): void; finished: Promise<unknown> };

/** Fragment reveal animations (Motion). Finishing early guarantees no half-shown fragments. */
export class FragmentAnimator {
  private running = new Set<Anim>();

  constructor(private readonly win: Window) {}

  /** Complete any running animation so the next fragment starts from a settled state. */
  settle(): void {
    for (const a of this.running) a.complete();
    this.running.clear();
  }

  show(el: HTMLElement, animated: boolean): void {
    this.settle();
    el.setAttribute('data-gs-visible', '');
    if (!animated || prefersReducedMotion(this.win) || typeof el.animate !== 'function') {
      el.style.removeProperty('opacity');
      el.style.removeProperty('transform');
      return;
    }
    const a = animate(
      el,
      { opacity: [0, 1], transform: ['translateY(0.5em)', 'translateY(0)'] },
      { duration: 0.35, ease: 'easeOut' },
    ) as unknown as Anim;
    this.running.add(a);
    a.finished
      .catch(() => {})
      .finally(() => {
        this.running.delete(a);
      });
  }

  hide(el: HTMLElement): void {
    this.settle();
    el.removeAttribute('data-gs-visible');
    el.style.removeProperty('opacity');
    el.style.removeProperty('transform');
  }
}
