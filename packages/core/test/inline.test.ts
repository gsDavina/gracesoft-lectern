import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import {
  inlineToHtml,
  parseInline,
  renderInline,
  safeUrl,
  inlineToText,
} from '../src/model/inline';
import { parseDeck } from '../src/model';

const html = (s: string) => inlineToHtml(parseInline(s));
const dom = new JSDOM('<!doctype html><p></p>');
const domHtml = (s: string) => {
  const p = dom.window.document.createElement('p');
  p.appendChild(renderInline(s, dom.window.document));
  return p.innerHTML;
};

describe('inline markdown', () => {
  it('renders emphasis, strong, strike, code and links', () => {
    expect(html('**bold** *em* _em_ ~~del~~ `x < y`')).toBe(
      '<strong>bold</strong> <em>em</em> <em>em</em> <del>del</del> <code>x &lt; y</code>',
    );
    expect(html('[GraceSoft](https://gracesoft.dev "Home")')).toBe(
      '<a href="https://gracesoft.dev" title="Home">GraceSoft</a>',
    );
    expect(html('snake_case_name and 2*3*4')).toBe('snake_case_name and 2<em>3</em>4');
    expect(html('\\*literal\\*')).toBe('*literal*');
    expect(html('***both***')).toBe('<strong><em>both</em></strong>');
  });

  it('turns newlines into line breaks', () => {
    expect(html('a\nb')).toBe('a<br>b');
  });

  it('gives plain text for titles', () => {
    expect(inlineToText(parseInline('Hello **Lectern** [x](/y)'))).toBe('Hello Lectern x');
  });
});

describe('content safety', () => {
  const cases = [
    '<b>bold</b>',
    '<div class="x">block</div>',
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)>',
  ];
  it.each(cases)('escapes raw HTML %s instead of rendering it', (src) => {
    const out = domHtml(src);
    expect(out).not.toMatch(/<(b|div|script|img|svg)[\s>]/);
    expect(out).toContain('&lt;');
    const p = dom.window.document.createElement('p');
    p.appendChild(renderInline(src, dom.window.document));
    expect(p.textContent).toBe(src);
    expect(p.children.length).toBe(0);
    expect(html(src)).not.toMatch(/<(b|div|script|img|svg)[\s>]/);
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
  ])('neutralises dangerous link URL %j', (url) => {
    const out = domHtml(`[click](${url.replace(/ /g, '')})`);
    expect(out).not.toContain('<a');
    expect(safeUrl(url)).toBeNull();
  });

  it('keeps safe links', () => {
    for (const u of [
      'https://a.b/c',
      'http://x.y',
      'mailto:a@b.c',
      '/abs',
      './rel',
      '#frag',
      'rel/path',
    ]) {
      expect(safeUrl(u)).toBe(u);
    }
  });

  it('escapes link titles and image alt text', () => {
    expect(html('[x](/y "a\\"><script>")')).toBe(
      '<a href="/y" title="a&quot;&gt;&lt;script&gt;">x</a>',
    );
    const r = parseDeck(
      JSON.stringify({
        version: 1,
        slides: [{ blocks: [{ type: 'image', src: 'a.png', alt: '"><script>alert(1)</script>' }] }],
      }),
    );
    expect(r.ok).toBe(true);
  });

  it('rejects image src with javascript: or data:', () => {
    for (const src of [
      'javascript:alert(1)',
      'data:image/svg+xml,<svg onload=alert(1)>',
      ' JAVASCRIPT:x',
    ]) {
      const r = parseDeck(
        JSON.stringify({ version: 1, slides: [{ blocks: [{ type: 'image', src, alt: '' }] }] }),
      );
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors[0]!.where).toBe('slide 1, block 1, src');
    }
  });
});
