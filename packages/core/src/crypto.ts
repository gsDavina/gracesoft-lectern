/**
 * `@gracesoft/lectern/crypto` — passphrase protection with real encryption.
 *
 * AES-256-GCM, key derived with PBKDF2-HMAC-SHA-256 (decision D5: WebCrypto, zero deps).
 * Works in Node ≥ 20 (build time) and every modern browser (unlock), via `crypto.subtle`.
 * A fresh random salt and IV are generated for every encryption.
 */

export const KDF_MIN_ITERATIONS = 600_000; // OWASP 2023 guidance for PBKDF2-HMAC-SHA-256
export const KDF_DEFAULT_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export interface EncryptedPayload {
  v: 1;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA-256';
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

export class DecryptError extends Error {
  constructor(message = 'Wrong passphrase or damaged deck.') {
    super(message);
    this.name = 'DecryptError';
  }
}

function subtle(): SubtleCrypto {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c?.subtle)
    throw new Error('WebCrypto is not available (a secure context or Node ≥ 20 is required).');
  return c.subtle;
}

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const s = subtle();
  const base = await s.importKey(
    'raw',
    new TextEncoder().encode(passphrase.normalize('NFC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return s.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function isEncryptedPayload(v: unknown): v is EncryptedPayload {
  const p = v as EncryptedPayload;
  return !!p && typeof p === 'object' && p.alg === 'AES-256-GCM' && typeof p.data === 'string';
}

export async function encryptJson(
  value: unknown,
  passphrase: string,
  opts: { iterations?: number } = {},
): Promise<EncryptedPayload> {
  if (!passphrase) throw new Error('A passphrase is required.');
  const iterations = opts.iterations ?? KDF_DEFAULT_ITERATIONS;
  if (iterations < KDF_MIN_ITERATIONS)
    throw new Error(`PBKDF2 iterations must be at least ${KDF_MIN_ITERATIONS}.`);
  const c = (globalThis as { crypto: Crypto }).crypto;
  const salt = c.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = c.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(passphrase, salt, iterations);
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const data = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, plain));
  return {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA-256',
    iterations,
    salt: b64(salt),
    iv: b64(iv),
    data: b64(data),
  };
}

export async function decryptJson<T = unknown>(
  payload: EncryptedPayload,
  passphrase: string,
): Promise<T> {
  if (!isEncryptedPayload(payload) || payload.v !== 1)
    throw new DecryptError('Unsupported encrypted deck format.');
  if (payload.iterations < KDF_MIN_ITERATIONS)
    throw new DecryptError('Key derivation parameters are too weak.');
  let plain: ArrayBuffer;
  try {
    const key = await deriveKey(passphrase, unb64(payload.salt), payload.iterations);
    plain = await subtle().decrypt(
      { name: 'AES-GCM', iv: unb64(payload.iv) },
      key,
      unb64(payload.data),
    );
  } catch {
    throw new DecryptError();
  }
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}
