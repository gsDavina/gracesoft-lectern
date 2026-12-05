import { describe, expect, it } from 'vitest';
import { checkStylePath, parseDeck } from '../src/model';

const withTheme = (theme: string) =>
  parseDeck(JSON.stringify({ version: 1, meta: { theme }, slides: [{}] }));

describe('style path rules', () => {
  it('accepts built-in names, relative and same-origin absolute paths', () => {
    expect(checkStylePath('dark')).toMatchObject({ ok: true, kind: 'builtin' });
    expect(checkStylePath('./themes/brand.css')).toMatchObject({ ok: true, kind: 'path' });
    expect(checkStylePath('themes/brand.css')).toMatchObject({ ok: true, kind: 'path' });
    expect(checkStylePath('/themes/brand.css')).toMatchObject({ ok: true, kind: 'path' });
    expect(withTheme('./themes/brand.css').ok).toBe(true);
  });

  it('rejects cross-origin URLs', () => {
    expect(checkStylePath('https://evil.example/t.css').ok).toBe(false);
    const r = withTheme('http://evil.example/t.css');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.where).toBe('meta.theme');
  });

  it('rejects protocol-relative URLs', () => {
    expect(checkStylePath('//evil.example/t.css').ok).toBe(false);
    expect(checkStylePath('\\\\evil.example\\t.css').ok).toBe(false);
  });

  it('rejects other schemes and unknown names', () => {
    expect(checkStylePath('javascript:alert(1)').ok).toBe(false);
    expect(checkStylePath('data:text/css,body{}').ok).toBe(false);
    expect(checkStylePath('neon').ok).toBe(false);
  });
});
