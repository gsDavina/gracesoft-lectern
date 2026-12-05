import { stringify } from 'yaml';
import type { BlockInput, DeckInput, SlideInput } from './schema.js';

/**
 * Serialise deck input (JSON shape) to the flat Markdown format. Markdown is flat (D1):
 * child slides follow their parent as ordinary slides and columns are flattened in order.
 * Fragment flags are not representable in Markdown and are dropped.
 */
export function deckToMarkdown(input: DeckInput): string {
  const front: Record<string, unknown> = { version: input.version };
  for (const [k, v] of Object.entries(input.meta ?? {})) if (v !== undefined) front[k] = v;
  if (input.features && Object.keys(input.features).length) front.features = input.features;
  const slides: SlideInput[] = [];
  for (const s of input.slides) {
    slides.push(s);
    for (const c of s.children ?? []) slides.push(c as SlideInput);
  }
  const body = slides.map(slideToMarkdown).join('\n\n---\n\n');
  return `---\n${stringify(front).trimEnd()}\n---\n\n${body}\n`;
}

function slideToMarkdown(s: SlideInput): string {
  const parts: string[] = [];
  const attrs: string[] = [];
  if (s.layout && s.layout !== 'default') attrs.push(`layout=${s.layout}`);
  if (s.transition) attrs.push(`transition=${s.transition}`);
  if (s.duration !== undefined) attrs.push(`duration=${s.duration}`);
  if (s.id) attrs.push(`id=${s.id}`);
  if (attrs.length) parts.push(`::: ${attrs.join(' ')}`);
  const blocks = s.blocks ?? [];
  const firstHeading = blocks.find((b) => b.type === 'heading');
  if (
    s.title &&
    !(
      firstHeading &&
      firstHeading.type === 'heading' &&
      firstHeading.text === s.title &&
      (firstHeading.level ?? 2) <= 2
    )
  ) {
    parts.push(`## ${s.title}`);
  }
  for (const b of blocks) parts.push(...blockToMarkdown(b));
  if (s.notes) parts.push(`Note: ${s.notes}`);
  return parts.join('\n\n');
}

function blockToMarkdown(b: BlockInput): string[] {
  switch (b.type) {
    case 'heading':
      return [`${'#'.repeat(b.level ?? 2)} ${b.text}`];
    case 'text':
      return b.text.split(/\n\s*\n/).map((p) => p.replace(/\n/g, '  \n'));
    case 'list':
      return [
        b.items
          .map((it, i) => `${b.ordered ? `${i + 1}.` : '-'} ${it.replace(/\n/g, '  \n  ')}`)
          .join('\n'),
      ];
    case 'code': {
      const fence = b.code.includes('```') ? '~~~~' : '```';
      return [`${fence}${b.lang ?? ''}\n${b.code}\n${fence}`];
    }
    case 'image':
      return [
        `![${b.alt.replace(/([[\]\\])/g, '\\$1')}](${b.src}${b.caption ? ` "${b.caption.replace(/(["\\])/g, '\\$1')}"` : ''})`,
      ];
    case 'quote':
      return [
        [...b.text.split('\n').map((l) => `> ${l}`), ...(b.cite ? [`> — ${b.cite}`] : [])].join(
          '\n',
        ),
      ];
    case 'columns':
      return b.columns.flat().flatMap(blockToMarkdown);
  }
}
