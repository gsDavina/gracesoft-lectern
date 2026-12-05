/**
 * Inline Markdown with raw HTML disabled. Supports **strong**, *em*, ~~del~~, `code`,
 * [links](url "title"), backslash escapes and hard line breaks. Everything else —
 * including any HTML — is literal text. Output is a token tree that is rendered with
 * DOM APIs (`textContent`), never `innerHTML`.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'br' }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'del'; c: Inline[] }
  | { t: 'link'; href: string; title?: string; c: Inline[] };

const ESCAPABLE = '\\`*_{}[]()#+-.!~>|"\'<';

/** Returns a safe URL or `null`. Allows http(s), mailto, fragments and relative paths. */
export function safeUrl(raw: string, opts: { allowMailto?: boolean } = {}): string | null {
  const url = raw.trim();
  if (!url) return null;
  // Strip characters browsers ignore when parsing schemes (control chars, whitespace).
  // eslint-disable-next-line no-control-regex
  const probe = url.replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
  const scheme = /^([a-z][a-z0-9+.-]*):/.exec(probe);
  if (scheme) {
    const s = scheme[1];
    if (s === 'http' || s === 'https') return url;
    if (s === 'mailto' && opts.allowMailto !== false) return url;
    return null;
  }
  // Protocol-relative URLs are fine for links (they are http/https), relative paths too.
  if (probe.startsWith('\\\\') || probe.startsWith('/\\')) return null;
  return url;
}

export function parseInline(src: string): Inline[] {
  return new InlineParser(src).parse();
}

class InlineParser {
  private i = 0;
  constructor(private readonly s: string) {}

  parse(stop?: string): Inline[] {
    const out: Inline[] = [];
    let buf = '';
    const flush = () => {
      if (buf) {
        const last = out[out.length - 1];
        if (last && last.t === 'text') last.v += buf;
        else out.push({ t: 'text', v: buf });
        buf = '';
      }
    };
    const s = this.s;
    while (this.i < s.length) {
      if (stop && s.startsWith(stop, this.i)) {
        flush();
        return out;
      }
      const ch = s[this.i]!;
      if (ch === '\\' && this.i + 1 < s.length) {
        const nx = s[this.i + 1]!;
        if (nx === '\n') {
          flush();
          out.push({ t: 'br' });
          this.i += 2;
          continue;
        }
        if (ESCAPABLE.includes(nx)) {
          buf += nx;
          this.i += 2;
          continue;
        }
      }
      if (ch === '\n') {
        // Two trailing spaces or a single newline both become a line break.
        buf = buf.replace(/ +$/, '');
        flush();
        out.push({ t: 'br' });
        this.i++;
        continue;
      }
      if (ch === '`') {
        const run = /^`+/.exec(s.slice(this.i))![0];
        const end = s.indexOf(run, this.i + run.length);
        if (end !== -1) {
          flush();
          let code = s.slice(this.i + run.length, end);
          if (code.startsWith(' ') && code.endsWith(' ') && code.trim()) code = code.slice(1, -1);
          out.push({ t: 'code', v: code });
          this.i = end + run.length;
          continue;
        }
        buf += run;
        this.i += run.length;
        continue;
      }
      const delim = this.delimiter();
      if (delim) {
        const { marker, kind } = delim;
        const close = this.findClose(marker, this.i + marker.length);
        if (close !== -1) {
          flush();
          const inner = new InlineParser(s.slice(this.i + marker.length, close)).parse();
          out.push({ t: kind, c: inner });
          this.i = close + marker.length;
          continue;
        }
        buf += marker;
        this.i += marker.length;
        continue;
      }
      if (ch === '[') {
        const link = this.link();
        if (link) {
          flush();
          if (link.t === 'link') out.push(link);
          else out.push(...(link as { c: Inline[] }).c);
          continue;
        }
      }
      buf += ch;
      this.i++;
    }
    flush();
    return out;
  }

  private delimiter(): { marker: string; kind: 'strong' | 'em' | 'del' } | null {
    const rest = this.s.slice(this.i, this.i + 2);
    if (rest === '**' || rest === '__') return { marker: rest, kind: 'strong' };
    if (rest === '~~') return { marker: rest, kind: 'del' };
    const ch = this.s[this.i];
    if (ch === '*' || ch === '_') {
      // Intraword underscores (snake_case) are literal.
      if (ch === '_' && /\w/.test(this.s[this.i - 1] ?? '')) return null;
      return { marker: ch, kind: 'em' };
    }
    return null;
  }

  private findClose(marker: string, from: number): number {
    const s = this.s;
    if (s[from] === ' ' || from >= s.length) return -1;
    let j = from;
    while (j < s.length) {
      if (s[j] === '\\') {
        j += 2;
        continue;
      }
      if (s[j] === '`') {
        const run = /^`+/.exec(s.slice(j))![0];
        const end = s.indexOf(run, j + run.length);
        j = end === -1 ? j + run.length : end + run.length;
        continue;
      }
      if (s.startsWith(marker, j) && j > from && s[j - 1] !== ' ') {
        // In a run longer than the marker (e.g. "***"), close on the last possible position.
        if (marker.length === 2 && s[j + 2] === marker[0]) {
          j++;
          continue;
        }
        // For single-char em, don't close on the first half of a strong marker.
        if (marker.length === 1 && s[j + 1] === marker) {
          const after = this.findClose(marker + marker, j + 2);
          if (after !== -1) {
            j = after + 2;
            continue;
          }
        }
        if (marker === '_' && /\w/.test(s[j + 1] ?? '')) {
          j++;
          continue;
        }
        return j;
      }
      j++;
    }
    return -1;
  }

  private link(): Inline | { t: 'unsafe'; c: Inline[] } | null {
    const s = this.s;
    let depth = 0;
    let j = this.i;
    for (; j < s.length; j++) {
      if (s[j] === '\\') {
        j++;
        continue;
      }
      if (s[j] === '[') depth++;
      else if (s[j] === ']') {
        depth--;
        if (depth === 0) break;
      }
    }
    if (depth !== 0 || s[j + 1] !== '(') return null;
    const textEnd = j;
    let k = j + 2;
    let parens = 1;
    for (; k < s.length; k++) {
      if (s[k] === '\\') {
        k++;
        continue;
      }
      if (s[k] === '(') parens++;
      else if (s[k] === ')') {
        parens--;
        if (parens === 0) break;
      }
    }
    if (parens !== 0) return null;
    const target = s.slice(j + 2, k).trim();
    const m =
      /^(\S+)(?:\s+(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'))?$/.exec(target) ??
      /^()$/.exec(target);
    if (!m) return null;
    const rawTitle = m[2] ?? m[3];
    const children = new InlineParser(s.slice(this.i + 1, textEnd)).parse();
    this.i = k + 1;
    const href = safeUrl(m[1] ?? '');
    if (!href) return { t: 'unsafe', c: children };
    const title = rawTitle?.replace(/\\(.)/g, '$1');
    return title ? { t: 'link', href, title, c: children } : { t: 'link', href, c: children };
  }
}

const HTML_ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML_ESC[c]!);
}

/** Serialise inline tokens to escaped HTML (used for static output such as index pages). */
export function inlineToHtml(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      switch (n.t) {
        case 'text':
          return escapeHtml(n.v);
        case 'code':
          return `<code>${escapeHtml(n.v)}</code>`;
        case 'br':
          return '<br>';
        case 'strong':
          return `<strong>${inlineToHtml(n.c)}</strong>`;
        case 'em':
          return `<em>${inlineToHtml(n.c)}</em>`;
        case 'del':
          return `<del>${inlineToHtml(n.c)}</del>`;
        case 'link':
          return `<a href="${escapeHtml(n.href)}"${n.title ? ` title="${escapeHtml(n.title)}"` : ''}>${inlineToHtml(n.c)}</a>`;
      }
    })
    .join('');
}

/** Plain text content (for titles, aria labels, word counts). */
export function inlineToText(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      switch (n.t) {
        case 'text':
        case 'code':
          return n.v;
        case 'br':
          return '\n';
        default:
          return inlineToText(n.c);
      }
    })
    .join('');
}

/** Render inline Markdown into DOM nodes without ever parsing HTML. */
export function renderInline(src: string, doc: Document = document): DocumentFragment {
  const frag = doc.createDocumentFragment();
  appendInline(frag, parseInline(src), doc);
  return frag;
}

function appendInline(parent: Node, nodes: Inline[], doc: Document): void {
  for (const n of nodes) {
    switch (n.t) {
      case 'text':
        parent.appendChild(doc.createTextNode(n.v));
        break;
      case 'code': {
        const el = doc.createElement('code');
        el.textContent = n.v;
        parent.appendChild(el);
        break;
      }
      case 'br':
        parent.appendChild(doc.createElement('br'));
        break;
      case 'link': {
        const a = doc.createElement('a');
        a.setAttribute('href', n.href);
        if (n.title) a.title = n.title;
        if (/^https?:/i.test(n.href)) a.rel = 'noopener noreferrer';
        appendInline(a, n.c, doc);
        parent.appendChild(a);
        break;
      }
      default: {
        const el = doc.createElement(n.t);
        appendInline(el, n.c, doc);
        parent.appendChild(el);
      }
    }
  }
}

/** Remove a leading byte-order mark. */
export function stripBom(s: string): string {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}
