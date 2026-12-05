import { parse as parseYaml } from 'yaml';
import { stripBom } from '../model/inline.js';
import type { Diagnostic } from './validate.js';
import type { BlockInput, DeckInput, SlideInput } from './schema.js';

/**
 * Markdown deck format (flat — nesting needs JSON, decision D1):
 *
 *   ---                      YAML frontmatter → meta (title, author, theme, aspect, lang,
 *   version: 1               transition) and `features`
 *   title: My talk
 *   ---
 *   ::: layout=title         optional slide attribute line (layout, transition, duration, id)
 *   # Slide title            first # or ## heading also becomes the slide `title`
 *   Body text, lists, > quotes, ```code```, ![alt](src "caption")
 *   Note: speaker notes      everything after `Note:` is notes
 *   ---                      slide separator (ignored inside code fences)
 */

const META_KEYS = ['title', 'author', 'theme', 'aspect', 'lang', 'transition'];
const FENCE = /^(\s{0,3})(`{3,}|~{3,})\s*([^`\s]*)\s*$/;

export type MarkdownResult = { ok: true; value: DeckInput } | { ok: false; errors: Diagnostic[] };

interface Line {
  text: string;
  no: number;
}

export function markdownToDeckInput(source: string): MarkdownResult {
  const text = stripBom(source).replace(/\r\n?/g, '\n');
  const lines: Line[] = text.split('\n').map((t, i) => ({ text: t, no: i + 1 }));
  let start = 0;
  let front: Record<string, unknown> = {};
  if (lines[0]?.text.trim() === '---') {
    const end = lines.findIndex(
      (l, i) => i > 0 && (l.text.trim() === '---' || l.text.trim() === '...'),
    );
    if (end === -1) {
      return {
        ok: false,
        errors: [
          { level: 'error', where: 'line 1', message: 'frontmatter is not closed with ---' },
        ],
      };
    }
    try {
      const y = parseYaml(
        lines
          .slice(1, end)
          .map((l) => l.text)
          .join('\n'),
      );
      if (y !== null && y !== undefined) {
        if (typeof y !== 'object' || Array.isArray(y)) {
          return {
            ok: false,
            errors: [
              {
                level: 'error',
                where: 'frontmatter',
                message: 'frontmatter must be a YAML mapping',
              },
            ],
          };
        }
        front = y as Record<string, unknown>;
      }
    } catch (e) {
      return {
        ok: false,
        errors: [
          {
            level: 'error',
            where: 'frontmatter',
            message: `invalid YAML: ${(e as Error).message}`,
          },
        ],
      };
    }
    start = end + 1;
  }

  // Split into slides on `---` lines outside code fences.
  const chunks: Line[][] = [[]];
  let fence: string | null = null;
  for (const l of lines.slice(start)) {
    const fm = FENCE.exec(l.text);
    if (fm) {
      const marker = fm[2]!;
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length && !fm[3]) fence = null;
    }
    if (!fence && /^\s{0,3}---\s*$/.test(l.text)) chunks.push([]);
    else chunks[chunks.length - 1]!.push(l);
  }

  const errors: Diagnostic[] = [];
  const slides: SlideInput[] = [];
  for (const chunk of chunks) {
    if (chunk.every((l) => !l.text.trim())) continue;
    const res = parseSlide(chunk, slides.length + 1);
    if ('error' in res) errors.push(res.error);
    else slides.push(res.slide);
  }
  if (errors.length) return { ok: false, errors };

  const meta: Record<string, unknown> = { ...(isRecord(front.meta) ? front.meta : {}) };
  const deck: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(front)) {
    if (k === 'meta') continue;
    if (META_KEYS.includes(k)) meta[k] = v;
    else deck[k] = v;
  }
  if (Object.keys(meta).length) deck.meta = meta;
  deck.slides = slides;
  return { ok: true, value: deck as DeckInput };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function parseSlide(lines: Line[], n: number): { slide: SlideInput } | { error: Diagnostic } {
  const slide: SlideInput = {};
  let i = 0;
  while (i < lines.length && !lines[i]!.text.trim()) i++;
  // Optional attribute line: ::: layout=title transition=zoom duration=90 id=intro
  const attr = /^:::\s+(.*)$/.exec(lines[i]?.text ?? '');
  if (attr) {
    for (const pair of attr[1]!.trim().split(/\s+/)) {
      const m = /^(layout|transition|duration|id)=(\S+)$/.exec(pair);
      if (!m) {
        return {
          error: {
            level: 'error',
            where: `slide ${n} (line ${lines[i]!.no})`,
            message: `unknown slide attribute "${pair}" (use layout=, transition=, duration= or id=)`,
          },
        };
      }
      const [, k, v] = m;
      (slide as Record<string, unknown>)[k!] = k === 'duration' ? Number(v) : v;
    }
    i++;
  }

  // Speaker notes: from a line starting with "Note:" (outside fences) to the end.
  let body = lines.slice(i);
  let fence: string | null = null;
  for (let j = 0; j < body.length; j++) {
    const t = body[j]!.text;
    const fm = FENCE.exec(t);
    if (fm) fence = fence ? null : fm[2]!;
    if (!fence && /^Notes?:/.test(t)) {
      const notes = [t.replace(/^Notes?:\s*/, ''), ...body.slice(j + 1).map((l) => l.text)]
        .join('\n')
        .trim();
      if (notes) slide.notes = notes;
      body = body.slice(0, j);
      break;
    }
  }

  const blocks = parseBlocks(body.map((l) => l.text));
  const firstHeading = blocks.find((b) => b.type === 'heading');
  if (firstHeading && firstHeading.type === 'heading' && (firstHeading.level ?? 2) <= 2) {
    slide.title = firstHeading.text;
  }
  slide.blocks = blocks;
  // Put title first for readable conversions.
  const ordered: SlideInput = {};
  for (const k of ['id', 'title', 'layout', 'transition', 'duration', 'blocks', 'notes'] as const) {
    if (slide[k] !== undefined) (ordered as Record<string, unknown>)[k] = slide[k];
  }
  return { slide: ordered };
}

const UL = /^\s{0,3}[-*+]\s+(.*)$/;
const OL = /^\s{0,3}\d{1,9}[.)]\s+(.*)$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const IMAGE =
  /^\s{0,3}!\[((?:[^\]\\]|\\.)*)\]\(\s*(\S+?)(?:\s+(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'))?\s*\)\s*$/;

/** Join soft-wrapped lines with spaces; trailing two spaces or a backslash make a hard break. */
function joinLines(ls: string[]): string {
  let out = '';
  ls.forEach((l, idx) => {
    const last = idx === ls.length - 1;
    if (last) {
      out += l.trim();
      return;
    }
    if (/ {2,}$/.test(l)) out += l.trim() + '\n';
    else if (/\\$/.test(l) && !/\\\\$/.test(l)) out += l.trim().slice(0, -1) + '\n';
    else out += l.trim() + ' ';
  });
  return out;
}

export function parseBlocks(lines: string[]): BlockInput[] {
  const blocks: BlockInput[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    const fm = FENCE.exec(line);
    if (fm) {
      const indent = fm[1]!.length;
      const marker = fm[2]!;
      const code: string[] = [];
      i++;
      while (i < lines.length) {
        const c = FENCE.exec(lines[i]!);
        if (c && c[2]![0] === marker[0] && c[2]!.length >= marker.length && !c[3]) {
          i++;
          break;
        }
        code.push(lines[i]!.replace(new RegExp(`^ {0,${indent}}`), ''));
        i++;
      }
      blocks.push(
        fm[3]
          ? { type: 'code', lang: fm[3], code: code.join('\n') }
          : { type: 'code', code: code.join('\n') },
      );
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      blocks.push({ type: 'heading', level: h[1]!.length as 1, text: h[2]! });
      i++;
      continue;
    }
    const img = IMAGE.exec(line);
    if (img) {
      const b: BlockInput = { type: 'image', src: img[2]!, alt: img[1]!.replace(/\\(.)/g, '$1') };
      const cap = img[3] ?? img[4];
      if (cap) (b as { caption?: string }).caption = cap.replace(/\\(.)/g, '$1');
      blocks.push(b);
      i++;
      continue;
    }
    if (UL.test(line) || OL.test(line)) {
      const ordered = OL.test(line) && !UL.test(line);
      const re = ordered ? OL : UL;
      const items: string[][] = [];
      while (i < lines.length) {
        const l = lines[i]!;
        const m = re.exec(l);
        if (m) items.push([m[1]!]);
        else if (l.trim() && /^\s{2,}\S/.test(l) && items.length) items[items.length - 1]!.push(l);
        else break;
        i++;
      }
      blocks.push(
        ordered
          ? { type: 'list', ordered: true, items: items.map(joinLines) }
          : { type: 'list', items: items.map(joinLines) },
      );
      continue;
    }
    if (QUOTE.test(line)) {
      const q: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i]!)) {
        q.push(QUOTE.exec(lines[i]!)![1]!);
        i++;
      }
      let cite: string | undefined;
      const last = q[q.length - 1] ?? '';
      const cm = /^(?:—|--)\s*(.+)$/.exec(last.trim());
      if (cm && q.length > 1) {
        cite = cm[1]!;
        q.pop();
      }
      const text = q
        .join('\n')
        .split(/\n\s*\n/)
        .map((p) => joinLines(p.split('\n')))
        .join('\n');
      blocks.push(cite ? { type: 'quote', text, cite } : { type: 'quote', text });
      continue;
    }
    // Paragraph: until blank line or another block start.
    const para: string[] = [];
    while (i < lines.length) {
      const l = lines[i]!;
      if (
        !l.trim() ||
        FENCE.test(l) ||
        HEADING.test(l) ||
        UL.test(l) ||
        OL.test(l) ||
        QUOTE.test(l) ||
        IMAGE.test(l)
      )
        break;
      para.push(l);
      i++;
    }
    blocks.push({ type: 'text', text: joinLines(para) });
  }
  return blocks;
}
