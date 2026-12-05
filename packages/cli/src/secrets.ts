import { readFileSync } from 'node:fs';
import type { Diagnostic } from '@gracesoft/lectern/model';

const SECRET_KEY =
  /(^|[\s{,"'])(passphrase|password|passwd|client[_-]?secret|secret[_-]?key|api[_-]?key|private[_-]?key|access[_-]?token)\s*["']?\s*[:=]/im;

/**
 * Passphrases must come from a prompt or an environment variable — never from files that
 * get committed. Flags secret-looking keys and any known passphrase value found in the file.
 */
export function scanForSecrets(
  file: string,
  label: string,
  knownSecrets: string[] = [],
): Diagnostic[] {
  const text = readFileSync(file, 'utf8');
  const out: Diagnostic[] = [];
  const m = SECRET_KEY.exec(text);
  if (m) {
    const line = text.slice(0, m.index + m[1]!.length).split('\n').length;
    out.push({
      level: 'error',
      where: `${label}:${line}`,
      message: `"${m[2]}" found in ${label}; passphrases and secrets must come from an environment variable or the prompt, never from project files`,
    });
  }
  for (const s of knownSecrets) {
    if (s && s.length >= 4 && text.includes(s)) {
      out.push({
        level: 'error',
        where: label,
        message: `${label} contains the deck passphrase; remove it`,
      });
    }
  }
  return out;
}
