import { describe, expect, it } from 'vitest';
import {
  decryptJson,
  DecryptError,
  encryptJson,
  isEncryptedPayload,
  KDF_MIN_ITERATIONS,
} from '../src/crypto';

const secret = { title: 'Top secret', notes: 'launch on friday' };

describe('passphrase encryption', () => {
  it('round-trips with the correct passphrase', async () => {
    const p = await encryptJson(secret, 'correct horse battery');
    expect(isEncryptedPayload(p)).toBe(true);
    expect(await decryptJson(p, 'correct horse battery')).toEqual(secret);
  });

  it('wrong passphrase throws DecryptError and reveals nothing', async () => {
    const p = await encryptJson(secret, 'correct horse battery');
    await expect(decryptJson(p, 'wrong passphrase!')).rejects.toBeInstanceOf(DecryptError);
  });

  it('tampered ciphertext fails AES-GCM authentication', async () => {
    const p = await encryptJson(secret, 'correct horse battery');
    const bytes = Buffer.from(p.data, 'base64');
    bytes[5] = bytes[5]! ^ 0x01;
    await expect(
      decryptJson({ ...p, data: bytes.toString('base64') }, 'correct horse battery'),
    ).rejects.toBeInstanceOf(DecryptError);
    const iv = Buffer.from(p.iv, 'base64');
    iv[0] = iv[0]! ^ 0xff;
    await expect(
      decryptJson({ ...p, iv: iv.toString('base64') }, 'correct horse battery'),
    ).rejects.toBeInstanceOf(DecryptError);
  });

  it('uses a fresh random salt and IV for every encryption', async () => {
    const a = await encryptJson(secret, 'same passphrase');
    const b = await encryptJson(secret, 'same passphrase');
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.data).not.toBe(b.data);
    expect(Buffer.from(a.salt, 'base64')).toHaveLength(16);
    expect(Buffer.from(a.iv, 'base64')).toHaveLength(12);
  });

  it('meets the key-derivation minimum (PBKDF2-SHA-256, ≥ 600k iterations)', async () => {
    const p = await encryptJson(secret, 'some passphrase');
    expect(p).toMatchObject({ alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256' });
    expect(p.iterations).toBeGreaterThanOrEqual(600_000);
    expect(KDF_MIN_ITERATIONS).toBe(600_000);
    await expect(encryptJson(secret, 'x', { iterations: 1000 })).rejects.toThrow(/at least 600000/);
    await expect(decryptJson({ ...p, iterations: 1000 }, 'some passphrase')).rejects.toThrow(
      /too weak/,
    );
  });

  it('ciphertext contains no plaintext', async () => {
    const p = await encryptJson(secret, 'some passphrase');
    const s = JSON.stringify(p);
    expect(s).not.toContain('Top secret');
    expect(s).not.toContain('friday');
    expect(Buffer.from(p.data, 'base64').toString('latin1')).not.toContain('secret');
  });
});
