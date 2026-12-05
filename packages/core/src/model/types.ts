/** Normalised deck model shared by every input format. The renderer only knows this shape. */

export const ASPECTS = ['16:9', '4:3', '16:10', '1:1'] as const;
export type Aspect = (typeof ASPECTS)[number];

export const TRANSITIONS = ['fade', 'slide', 'zoom', 'none'] as const;
export type TransitionName = (typeof TRANSITIONS)[number];

export const COUNTER_FORMATS = ['h/total', 'h.v', 'h.v/total'] as const;
export type CounterFormat = (typeof COUNTER_FORMATS)[number];

export const LAYOUTS = ['default', 'title', 'section', 'center', 'split'] as const;
export type Layout = (typeof LAYOUTS)[number];

export const PRINT_NOTES = ['none', 'below', 'handout'] as const;
export type PrintNotes = (typeof PRINT_NOTES)[number];

export const BLOCK_TYPES = [
  'heading',
  'text',
  'list',
  'code',
  'image',
  'quote',
  'columns',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export const FEATURE_KEYS = [
  'progress',
  'verticalIndicator',
  'counter',
  'timing',
  'sectionLabel',
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export interface Meta {
  title: string;
  author?: string;
  /** Built-in theme name (e.g. `light`) or a relative / same-origin stylesheet path. */
  theme: string;
  aspect: Aspect;
  lang: string;
  /** Deck-level default transition. */
  transition: TransitionName;
}

export interface Features {
  progress: { enabled: boolean; hideOnFirst: boolean };
  verticalIndicator: { enabled: boolean };
  counter: { enabled: boolean; format: CounterFormat };
  timing: { enabled: boolean; wordsPerMinute: number; secondsPerSlide: number };
  sectionLabel: { enabled: boolean };
  print: { backgrounds: boolean; pageNumbers: boolean; notes: PrintNotes };
}

/** Per-slide feature switches (only on/off is allowed at slide level). */
export type SlideFeatures = Partial<Record<FeatureKey, boolean>>;

interface BlockBase {
  id?: string;
  /** Reveal this block as a fragment (step) rather than immediately. */
  fragment?: boolean;
}

export interface HeadingBlock extends BlockBase {
  type: 'heading';
  text: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
}
export interface TextBlock extends BlockBase {
  type: 'text';
  text: string;
}
export interface ListBlock extends BlockBase {
  type: 'list';
  items: string[];
  ordered: boolean;
  /** Reveal each item as its own fragment. */
  fragments: boolean;
}
export interface CodeBlock extends BlockBase {
  type: 'code';
  code: string;
  lang?: string;
}
export interface ImageBlock extends BlockBase {
  type: 'image';
  src: string;
  alt: string;
  caption?: string;
  fit: 'contain' | 'cover';
}
export interface QuoteBlock extends BlockBase {
  type: 'quote';
  text: string;
  cite?: string;
}
export interface ColumnsBlock extends BlockBase {
  type: 'columns';
  columns: LeafBlock[][];
}

export type LeafBlock = HeadingBlock | TextBlock | ListBlock | CodeBlock | ImageBlock | QuoteBlock;
export type Block = LeafBlock | ColumnsBlock;

export interface Slide {
  id?: string;
  title?: string;
  layout: Layout;
  blocks: Block[];
  notes?: string;
  transition?: TransitionName;
  /** Explicit presenting time for this slide, in seconds. */
  duration?: number;
  features?: SlideFeatures;
  children: Slide[];
}

export interface Deck {
  version: 1;
  meta: Meta;
  features: Features;
  slides: Slide[];
}

/** A position in the navigation order. `v` is 0 for a top-level slide, 1..n for its children. */
export interface Position {
  h: number;
  v: number;
}
