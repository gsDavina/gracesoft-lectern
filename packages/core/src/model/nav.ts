import type { Position, Slide } from './types.js';

export interface NavEntry extends Position {
  /** Index in the flat navigation order. */
  index: number;
  slide: Slide;
  /** Parent slide for children (v > 0). */
  parent?: Slide;
  /** Human label: "3" or "3.2". */
  label: string;
}

/**
 * The single navigation-order resolver: 1 → 1.1 → 1.2 → 2.
 * Used by the renderer, counter, presenter preview and print order.
 */
export function navOrder(slides: readonly Slide[]): NavEntry[] {
  const out: NavEntry[] = [];
  slides.forEach((slide, hi) => {
    const h = hi + 1;
    out.push({ h, v: 0, index: out.length, slide, label: String(h) });
    slide.children.forEach((child, vi) => {
      const v = vi + 1;
      out.push({ h, v, index: out.length, slide: child, parent: slide, label: `${h}.${v}` });
    });
  });
  return out;
}

export function findIndex(order: readonly NavEntry[], pos: Position): number {
  return order.findIndex((e) => e.h === pos.h && e.v === pos.v);
}
