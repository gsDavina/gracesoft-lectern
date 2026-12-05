/** Theme/style path rules: built-in name, relative path or same-origin absolute path only. */

export const BUILTIN_THEMES = ['light', 'dark', 'gracesoft'] as const;
export type BuiltinTheme = (typeof BUILTIN_THEMES)[number];

export type StylePathResult =
  | { ok: true; kind: 'builtin'; name: BuiltinTheme }
  | { ok: true; kind: 'path'; path: string }
  | { ok: false; reason: string };

export function checkStylePath(value: string): StylePathResult {
  const v = value.trim();
  if (!v) return { ok: false, reason: 'theme must not be empty' };
  if ((BUILTIN_THEMES as readonly string[]).includes(v)) {
    return { ok: true, kind: 'builtin', name: v as BuiltinTheme };
  }
  if (v.startsWith('//') || v.startsWith('\\\\') || v.startsWith('/\\')) {
    return {
      ok: false,
      reason: `protocol-relative theme URL "${v}" is not allowed; use a relative or same-origin path`,
    };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) {
    return { ok: false, reason: `theme "${v}" must be a relative or same-origin path, not a URL` };
  }
  if (!/\.css$/i.test(v.split(/[?#]/)[0] ?? '')) {
    return {
      ok: false,
      reason: `theme "${v}" is neither a built-in theme (${BUILTIN_THEMES.join(', ')}) nor a .css path`,
    };
  }
  return { ok: true, kind: 'path', path: v };
}
