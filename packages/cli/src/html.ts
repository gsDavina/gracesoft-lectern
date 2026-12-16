import { escapeHtml } from '@gracesoft/lectern/model';

export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";

const LINE_SEP = new RegExp(String.fromCharCode(0x2028), 'g');
const PARA_SEP = new RegExp(String.fromCharCode(0x2029), 'g');

/** Serialise data for a `<script type="application/json">` block (no `</script>` breakouts). */
export function jsonForHtml(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(LINE_SEP, '\\u2028')
    .replace(PARA_SEP, '\\u2029');
}

export interface PageOptions {
  title: string;
  lang: string;
  payload: unknown;
  csp: boolean;
  /** Extra classic scripts (e.g. the dev reload client). */
  scripts?: string[];
  /** Extra connect-src for the dev server's event stream. */
  devConnect?: boolean;
}

/** A built deck page. No inline scripts or styles: works under a strict CSP and from file://. */
export function deckPage(o: PageOptions): string {
  const csp = o.csp ? `\n    <meta http-equiv="Content-Security-Policy" content="${CSP}">` : '';
  const scripts = ['lectern.js', ...(o.scripts ?? [])]
    .map((s) => `    <script src="${escapeHtml(s)}"></script>`)
    .join('\n');
  return `<!doctype html>
<html lang="${escapeHtml(o.lang)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">${csp}
    <meta name="referrer" content="no-referrer">
    <meta name="generator" content="GraceSoft Lectern">
    <title>${escapeHtml(o.title)}</title>
    <link rel="icon" href="favicon.svg" type="image/svg+xml">
    <link rel="stylesheet" href="lectern.css">
    <link rel="stylesheet" href="page.css">
  </head>
  <body>
    <main id="gs-root"><noscript>This presentation needs JavaScript.</noscript></main>
    <script type="application/json" id="gs-deck">${jsonForHtml(o.payload)}</script>
${scripts}
  </body>
</html>
`;
}

export const PAGE_CSS = `html, body { margin: 0; height: 100%; background: #000; }
#gs-root { height: 100%; }
`;

export interface IndexEntry {
  slug: string;
  title: string;
  author?: string;
  slides: number;
  protected: boolean;
}

export function indexPage(title: string, entries: IndexEntry[], csp: boolean): string {
  const meta = csp ? `\n    <meta http-equiv="Content-Security-Policy" content="${CSP}">` : '';
  const items = entries
    .map(
      (e) => `      <li>
        <a href="${escapeHtml(e.slug)}/index.html">${escapeHtml(e.title)}</a>
        <span class="meta">${e.protected ? '🔒 protected' : `${e.slides} slide${e.slides === 1 ? '' : 's'}${e.author ? ` · ${escapeHtml(e.author)}` : ''}`}</span>
      </li>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">${meta}
    <title>${escapeHtml(title)}</title>
    <link rel="icon" href="favicon.svg" type="image/svg+xml">
    <link rel="stylesheet" href="index.css">
  </head>
  <body>
    <main>
      <h1>${escapeHtml(title)}</h1>
      <ul class="decks">
${items}
      </ul>
    </main>
  </body>
</html>
`;
}

export const INDEX_CSS = `:root { color-scheme: light dark; font: 18px/1.5 system-ui, sans-serif; }
body { margin: 0; }
main { max-width: 760px; margin: 0 auto; padding: 48px 24px; }
h1 { font-size: 32px; margin: 0 0 24px; }
.decks { list-style: none; padding: 0; margin: 0; display: grid; gap: 12px; }
.decks li { padding: 16px 20px; border: 1px solid #8884; border-radius: 12px; display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.decks a { font-weight: 600; color: #372aac; }
@media (prefers-color-scheme: dark) { .decks a { color: #b9afff; } }
.meta { opacity: 0.75; }
`;

/**
 * The Lectern "LT" mark on a white tile, written as `favicon.svg` beside every built page.
 * No `<style>`, so it renders under the strict CSP the dev server sends with every file.
 */
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-80 -299.49 1090 1090">
  <rect x="-80" y="-299.49" width="1090" height="1090" rx="200" fill="#fff"/>
  <path fill="#372aac" d="M97,0h137.18l-74.83,380.89h231.42l-22.18,110.13H0L97,0Z"/>
  <path fill="#000" d="M643.86,92.59h-155.2L507.36,0h422.64l-18.71,92.59h-154.5l-78.98,398.43h-112.25L643.86,92.59Z"/>
</svg>
`;
