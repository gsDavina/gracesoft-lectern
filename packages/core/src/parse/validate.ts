import { DEFAULT_META, mergeFeatures, type FeaturesInput } from '../model/defaults.js';
import { parseInline, inlineToText, stripBom } from '../model/inline.js';
import {
  BLOCK_TYPES,
  type Block,
  type Deck,
  type Features,
  type LeafBlock,
  type Meta,
  type Slide,
} from '../model/types.js';
import {
  deckSchema,
  KNOWN_KEYS,
  type BlockInput,
  type FeaturesSchemaInput,
  type SlideInput,
} from './schema.js';
import { didYouMean } from './suggest.js';

export interface Diagnostic {
  level: 'error' | 'warning';
  /** Human location such as `slide 3.2, block 1` or `meta.theme`. */
  where: string;
  message: string;
}

export type DeckResult =
  | { ok: true; deck: Deck; warnings: Diagnostic[] }
  | { ok: false; errors: Diagnostic[]; warnings: Diagnostic[] };

export interface DeckDefaults {
  /** Project-level meta defaults (config cascade: project → deck → slide). */
  meta?: Partial<Omit<Meta, 'title'>>;
  /** Project-level feature defaults. */
  features?: FeaturesSchemaInput;
}

export const SUPPORTED_VERSIONS = [1] as const;

export class DeckError extends Error {
  constructor(
    public readonly errors: Diagnostic[],
    public readonly warnings: Diagnostic[] = [],
  ) {
    super(errors.map(formatDiagnostic).join('\n'));
    this.name = 'DeckError';
  }
}

export function formatDiagnostic(d: Diagnostic): string {
  return d.where ? `${d.where}: ${d.message}` : d.message;
}

/** Turn a schema path such as ['slides', 2, 'children', 1, 'blocks', 0, 'type'] into "slide 3.2, block 1". */
export function formatPath(path: ReadonlyArray<PropertyKey>): string {
  const parts: string[] = [];
  let i = 0;
  let slide = '';
  const rest: string[] = [];
  while (i < path.length) {
    const k = path[i];
    const n = path[i + 1];
    if (k === 'slides' && typeof n === 'number') {
      slide = `slide ${n + 1}`;
      i += 2;
    } else if (k === 'children' && typeof n === 'number' && slide) {
      slide += `.${n + 1}`;
      i += 2;
    } else if (k === 'blocks' && typeof n === 'number') {
      rest.push(`block ${n + 1}`);
      i += 2;
    } else if (k === 'columns' && typeof n === 'number' && typeof path[i + 2] === 'number') {
      rest.push(`column ${n + 1}, block ${(path[i + 2] as number) + 1}`);
      i += 3;
    } else if (k === 'items' && typeof n === 'number') {
      rest.push(`item ${n + 1}`);
      i += 2;
    } else {
      rest.push(String(k));
      i++;
    }
  }
  if (slide) parts.push(slide);
  // Collapse trailing property names into a dotted path: "block 2 › src" → "block 2, src"
  const props: string[] = [];
  for (const r of rest) {
    if (/^(block|column|item) /.test(r)) {
      if (props.length) parts.push(props.splice(0).join('.'));
      parts.push(r);
    } else props.push(r);
  }
  if (props.length) parts.push(props.join('.'));
  return parts.join(', ');
}

function get(obj: unknown, path: ReadonlyArray<PropertyKey>): unknown {
  let cur: unknown = obj;
  for (const k of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<PropertyKey, unknown>)[k];
  }
  return cur;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function unknownKeys(
  obj: unknown,
  known: readonly string[],
  where: string,
  out: Diagnostic[],
): void {
  if (!isObj(obj)) return;
  for (const k of Object.keys(obj)) {
    if (known.includes(k)) continue;
    const hint = didYouMean(k, known);
    out.push({
      level: 'warning',
      where,
      message: `unknown key "${k}" is ignored${hint ? ` (did you mean "${hint}"?)` : ''}`,
    });
  }
}

function collectWarnings(input: Record<string, unknown>): Diagnostic[] {
  const w: Diagnostic[] = [];
  unknownKeys(input, KNOWN_KEYS.deck, '', w);
  unknownKeys(input.meta, KNOWN_KEYS.meta, 'meta', w);
  unknownKeys(input.features, KNOWN_KEYS.features, 'features', w);
  const walkBlocks = (blocks: unknown, base: (string | number)[]) => {
    if (!Array.isArray(blocks)) return;
    blocks.forEach((b, i) => {
      if (!isObj(b) || typeof b.type !== 'string') return;
      const known = KNOWN_KEYS.block[b.type];
      if (known) unknownKeys(b, known, formatPath([...base, 'blocks', i]), w);
      if (b.type === 'columns' && Array.isArray(b.columns)) {
        b.columns.forEach((col, ci) => {
          if (!Array.isArray(col)) return;
          col.forEach((cb, bi) => {
            if (!isObj(cb) || typeof cb.type !== 'string') return;
            const k2 = KNOWN_KEYS.block[cb.type];
            if (k2) unknownKeys(cb, k2, formatPath([...base, 'blocks', i, 'columns', ci, bi]), w);
          });
        });
      }
    });
  };
  if (Array.isArray(input.slides)) {
    input.slides.forEach((s, i) => {
      unknownKeys(s, KNOWN_KEYS.slide, formatPath(['slides', i]), w);
      if (!isObj(s)) return;
      walkBlocks(s.blocks, ['slides', i]);
      if (Array.isArray(s.children)) {
        s.children.forEach((c, j) => {
          unknownKeys(c, KNOWN_KEYS.slide, formatPath(['slides', i, 'children', j]), w);
          if (isObj(c)) walkBlocks(c.blocks, ['slides', i, 'children', j]);
        });
      }
    });
  }
  return w;
}

function issueMessage(
  issue: { code: string; message: string; path: PropertyKey[] },
  input: unknown,
): {
  path: PropertyKey[];
  message: string;
} {
  const path = [...issue.path];
  // Discriminated union with an unknown `type` → friendly message with a suggestion.
  if (issue.code === 'invalid_union') {
    const target = path[path.length - 1] === 'type' ? path.slice(0, -1) : path;
    const value = get(input, target);
    if (isObj(value)) {
      const parentKey = target[target.length - 3];
      const allowed: readonly string[] =
        parentKey === 'columns' ? BLOCK_TYPES.filter((t) => t !== 'columns') : BLOCK_TYPES;
      if (typeof value.type !== 'string') {
        return { path: target, message: `block is missing "type" (one of ${allowed.join(', ')})` };
      }
      if (parentKey === 'columns' && value.type === 'columns') {
        return { path: target, message: 'columns cannot be nested inside columns' };
      }
      const hint = didYouMean(value.type, allowed);
      return {
        path: target,
        message: `unknown block type "${value.type}"${hint ? ` (did you mean "${hint}"?)` : ''}`,
      };
    }
  }
  if (issue.code === 'invalid_value' || issue.code === 'invalid_enum_value') {
    const value = get(input, path);
    if (value !== undefined)
      return { path, message: `${issue.message} (got ${JSON.stringify(value)})` };
  }
  if (issue.code === 'invalid_type' && get(input, path) === undefined) {
    return { path, message: `missing required "${String(path[path.length - 1])}"` };
  }
  return { path, message: issue.message };
}

/** Validate raw deck input (from JSON or Markdown) and normalise it into the deck model. */
export function validateDeck(input: unknown, defaults: DeckDefaults = {}): DeckResult {
  if (!isObj(input)) {
    return {
      ok: false,
      errors: [{ level: 'error', where: '', message: 'deck must be an object' }],
      warnings: [],
    };
  }
  if (Object.keys(input).length === 0) {
    return {
      ok: false,
      errors: [{ level: 'error', where: '', message: 'deck is empty' }],
      warnings: [],
    };
  }
  if (!('version' in input)) {
    return {
      ok: false,
      errors: [
        { level: 'error', where: '', message: 'missing required "version" (add "version": 1)' },
      ],
      warnings: [],
    };
  }
  if (!(SUPPORTED_VERSIONS as readonly unknown[]).includes(input.version)) {
    return {
      ok: false,
      errors: [
        {
          level: 'error',
          where: 'version',
          message: `unsupported deck version ${JSON.stringify(input.version)}; this Lectern supports version ${SUPPORTED_VERSIONS.join(', ')}. Upgrade @gracesoft/lectern or see the migration notes.`,
        },
      ],
      warnings: [],
    };
  }
  const warnings = collectWarnings(input);
  const parsed = deckSchema.safeParse(input);
  if (!parsed.success) {
    const seen = new Set<string>();
    const errors: Diagnostic[] = [];
    for (const issue of parsed.error.issues) {
      const { path, message } = issueMessage(issue as never, input);
      const d: Diagnostic = { level: 'error', where: formatPath(path), message };
      const key = formatDiagnostic(d);
      if (!seen.has(key)) {
        seen.add(key);
        errors.push(d);
      }
    }
    return { ok: false, errors, warnings };
  }
  return { ok: true, deck: normalise(parsed.data as never, defaults), warnings };
}

export function normaliseFeatures(f: FeaturesSchemaInput | undefined): FeaturesInput | undefined {
  if (!f) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined) continue;
    out[k] = typeof v === 'boolean' ? { enabled: v } : v;
  }
  return out as FeaturesInput;
}

function clean<T extends Record<string, unknown>>(o: T): T {
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

function normaliseBlock(b: BlockInput): Block {
  const base = clean({ id: b.id, fragment: b.fragment || undefined });
  switch (b.type) {
    case 'heading':
      return { ...base, type: 'heading', text: b.text, level: (b.level ?? 2) as 1 };
    case 'text':
      return { ...base, type: 'text', text: b.text };
    case 'list':
      return {
        ...base,
        type: 'list',
        items: b.items,
        ordered: !!b.ordered,
        fragments: !!b.fragments,
      };
    case 'code':
      return clean({ ...base, type: 'code' as const, code: b.code, lang: b.lang });
    case 'image':
      return clean({
        ...base,
        type: 'image' as const,
        src: b.src,
        alt: b.alt,
        caption: b.caption,
        fit: b.fit ?? 'contain',
      });
    case 'quote':
      return clean({ ...base, type: 'quote' as const, text: b.text, cite: b.cite });
    case 'columns':
      return {
        ...base,
        type: 'columns',
        columns: b.columns.map((col) => col.map((x) => normaliseBlock(x) as LeafBlock)),
      };
  }
}

function normaliseSlide(s: SlideInput): Slide {
  const notes = s.notes?.trim();
  const features =
    s.features && Object.keys(clean({ ...s.features })).length
      ? clean({ ...s.features })
      : undefined;
  return clean({
    id: s.id,
    title: s.title,
    layout: s.layout ?? 'default',
    blocks: (s.blocks ?? []).map(normaliseBlock),
    notes: notes || undefined,
    transition: s.transition,
    duration: s.duration,
    features,
    children: (s.children ?? []).map((c) => normaliseSlide(c as SlideInput)),
  }) as Slide;
}

function firstTitle(slides: Slide[]): string | undefined {
  for (const s of slides) {
    if (s.title) return s.title;
    const h = s.blocks.find((b) => b.type === 'heading');
    if (h && h.type === 'heading') return inlineToText(parseInline(h.text));
  }
  return undefined;
}

function normalise(
  data: { meta?: Partial<Meta>; features?: FeaturesSchemaInput; slides: SlideInput[] },
  defaults: DeckDefaults,
): Deck {
  const slides = data.slides.map(normaliseSlide);
  const meta: Meta = clean({
    ...DEFAULT_META,
    ...clean({ ...(defaults.meta ?? {}) }),
    ...clean({ ...(data.meta ?? {}) }),
    title: data.meta?.title || firstTitle(slides) || 'Untitled deck',
  }) as Meta;
  const features: Features = mergeFeatures(
    normaliseFeatures(defaults.features),
    normaliseFeatures(data.features),
  );
  return { version: 1, meta, features, slides };
}

/** Parse JSON text with a located syntax error. */
export function parseJson(
  text: string,
): { ok: true; value: unknown } | { ok: false; error: Diagnostic } {
  try {
    return { ok: true, value: JSON.parse(stripBom(text)) };
  } catch (e) {
    const msg = (e as Error).message;
    const m = /position (\d+)/.exec(msg);
    let where = '';
    if (m) {
      const pos = Number(m[1]);
      const before = text.slice(0, pos);
      const line = before.split('\n').length;
      const col = pos - before.lastIndexOf('\n');
      where = `line ${line}, column ${col}`;
    }
    return { ok: false, error: { level: 'error', where, message: `invalid JSON: ${msg}` } };
  }
}
