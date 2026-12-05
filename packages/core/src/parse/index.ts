import { markdownToDeckInput } from './markdown.js';
import { parseJson, validateDeck, type DeckDefaults, type DeckResult } from './validate.js';

export type DeckFormat = 'json' | 'md';

export function formatFromFilename(filename: string): DeckFormat {
  return /\.(md|markdown)$/i.test(filename) ? 'md' : 'json';
}

/** Parse deck source (JSON or Markdown) into the validated, normalised model. */
export function parseDeck(
  source: string,
  opts: { format?: DeckFormat; filename?: string; defaults?: DeckDefaults } = {},
): DeckResult {
  const format = opts.format ?? (opts.filename ? formatFromFilename(opts.filename) : 'json');
  if (!source.trim()) {
    return {
      ok: false,
      errors: [{ level: 'error', where: '', message: 'deck is empty' }],
      warnings: [],
    };
  }
  if (format === 'md') {
    const md = markdownToDeckInput(source);
    if (!md.ok) return { ok: false, errors: md.errors, warnings: [] };
    if (!md.value.slides.length) {
      return {
        ok: false,
        errors: [{ level: 'error', where: '', message: 'deck has no slides' }],
        warnings: [],
      };
    }
    return validateDeck(md.value, opts.defaults);
  }
  const j = parseJson(source);
  if (!j.ok) return { ok: false, errors: [j.error], warnings: [] };
  return validateDeck(j.value, opts.defaults);
}
