import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { decryptJson } from '@gracesoft/lectern/crypto';
import { payload, read, run, tempProject } from './helpers.js';

const PASS = 'correct horse battery staple';
const SECRET_TITLE = 'Quarterly Roadmap Zebra';
const SECRET_TEXT = 'Project Kingfisher launches';
const SECRET_NOTE = 'Mention the Albatross budget';

function project(config = '') {
  return tempProject({
    ...(config ? { 'lectern.config.ts': config } : {}),
    'assets/diagram.svg':
      '<svg xmlns="http://www.w3.org/2000/svg"><title>Kingfisher diagram</title></svg>',
    'decks/talk/deck.json': {
      version: 1,
      meta: { title: SECRET_TITLE },
      slides: [
        {
          title: 'Secret slide title',
          blocks: [
            { type: 'heading', text: SECRET_TEXT },
            { type: 'image', src: 'assets/diagram.svg', alt: 'Kingfisher diagram' },
          ],
          notes: SECRET_NOTE,
          children: [
            {
              title: 'Child',
              blocks: [{ type: 'text', text: 'child text' }],
              notes: 'child Albatross note',
            },
          ],
        },
      ],
    },
    'decks/open/deck.json': {
      version: 1,
      meta: { title: 'Open deck' },
      slides: [{ blocks: [{ type: 'text', text: 'public' }], notes: 'Open speaker notes' }],
    },
  });
}

/** Every file under dir, as latin1 text (binary-safe grep). */
function grepDir(dir: string): string {
  let all = '';
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    all += statSync(p).isDirectory()
      ? grepDir(p)
      : `\n${name}\n${readFileSync(p).toString('latin1')}`;
  }
  return all;
}

afterEach(() => {
  delete process.env.LECTERN_PASSPHRASE;
  delete process.env.LECTERN_PASSPHRASE_TALK;
  delete process.env.MY_TALK_PASS;
});

describe('encrypted builds', () => {
  it('output contains no plaintext slide content, titles or notes (grep over dist/)', async () => {
    const root = project();
    process.env.LECTERN_PASSPHRASE = PASS;
    const r = await run(root, 'build', '--deck', 'talk', '--encrypt');
    expect(r.code).toBe(0);
    const everything = grepDir(join(root, 'dist'));
    for (const s of [
      SECRET_TITLE,
      SECRET_TEXT,
      SECRET_NOTE,
      'Secret slide title',
      'child text',
      'Albatross',
      'Kingfisher',
      'diagram.svg',
    ]) {
      expect(everything, s).not.toContain(s);
    }
    expect(read(root, 'dist/talk/index.html')).toContain('<title>Protected deck</title>');
  });

  it('decrypts with the passphrase; images travel inside the ciphertext', async () => {
    const root = project();
    process.env.LECTERN_PASSPHRASE = PASS;
    await run(root, 'build', '--deck', 'talk', '--encrypt');
    const p = payload(read(root, 'dist/talk/index.html'));
    const bundle = await decryptJson<any>(p, PASS);
    expect(bundle.deck.meta.title).toBe(SECRET_TITLE);
    expect(Buffer.from(bundle.assets['assets/diagram.svg'].data, 'base64').toString()).toContain(
      'Kingfisher',
    );
    await expect(decryptJson(p, 'nope nope nope')).rejects.toThrow();
  });

  it('passphrase is never written to output, logs or source maps', async () => {
    const root = project();
    process.env.LECTERN_PASSPHRASE = PASS;
    const r = await run(root, 'build', '--encrypt');
    expect(r.out + r.err).not.toContain(PASS);
    expect(grepDir(join(root, 'dist'))).not.toContain(PASS);
    expect(grepDir(join(root, 'dist'))).not.toMatch(/sourceMappingURL/);
  });

  it('accepts the passphrase from environment variables (per-deck first) and refuses short ones', async () => {
    const root = project(
      `export default { decks: { talk: { encrypt: true, passphraseEnv: 'MY_TALK_PASS' } } };`,
    );
    process.env.MY_TALK_PASS = PASS;
    process.env.LECTERN_PASSPHRASE = 'different passphrase';
    expect((await run(root, 'build', '--deck', 'talk')).code).toBe(0);
    await expect(
      decryptJson(payload(read(root, 'dist/talk/index.html')), PASS),
    ).resolves.toBeTruthy();
    delete process.env.MY_TALK_PASS;
    process.env.LECTERN_PASSPHRASE_TALK = 'short';
    const r = await run(root, 'build', '--deck', 'talk');
    expect(r.code).toBe(1);
    expect(r.err).toContain('too short');
  });

  it('accepts the passphrase from an interactive prompt (programmatic API)', async () => {
    const { build, loadConfig } = await import('../src/index.js');
    const { createLogger } = await import('../src/log.js');
    const root = project();
    const asked: string[] = [];
    const res = await build(
      await loadConfig(root),
      { deck: 'talk', encrypt: true, passphrase: async (slug) => (asked.push(slug), PASS) },
      createLogger({ quiet: true }),
    );
    expect(res.ok).toBe(true);
    expect(asked).toEqual(['talk']);
  });

  it('without a passphrase source, fails with guidance (non-interactive)', async () => {
    const root = project();
    const r = await run(root, 'build', '--deck', 'talk', '--encrypt');
    expect(r.code).toBe(1);
    expect(r.err).toContain('set LECTERN_PASSPHRASE_TALK or LECTERN_PASSPHRASE');
  });

  it('refuses a passphrase found in deck or config files at build time', async () => {
    const root = project(`export default { decks: { talk: { encrypt: true } } }; // ${PASS}`);
    process.env.LECTERN_PASSPHRASE = PASS;
    const r = await run(root, 'build', '--deck', 'talk');
    expect(r.code).toBe(1);
    expect(r.err).toContain('lectern.config.ts contains the deck passphrase');
  });
});

describe('audience builds and per-deck settings', () => {
  it('--strip-notes output contains no notes text (grep)', async () => {
    const root = project();
    expect((await run(root, 'build', '--strip-notes')).code).toBe(0);
    const all = grepDir(join(root, 'dist'));
    expect(all).not.toContain(SECRET_NOTE);
    expect(all).not.toContain('child Albatross note');
    expect(all).not.toContain('Open speaker notes');
    expect(payload(read(root, 'dist/talk/index.html')).features.print.notes).toBe('none');
  });

  it('audience and presenter builds come from the same deck', async () => {
    const root = project();
    expect((await run(root, 'build', '--deck', 'talk', '--out', 'out/presenter')).code).toBe(0);
    expect(
      (await run(root, 'build', '--deck', 'talk', '--strip-notes', '--out', 'out/audience')).code,
    ).toBe(0);
    expect(read(root, 'out/presenter/talk/index.html')).toContain(SECRET_NOTE);
    expect(read(root, 'out/audience/talk/index.html')).not.toContain(SECRET_NOTE);
    expect(read(root, 'out/audience/talk/index.html')).toContain(SECRET_TEXT);
  });

  it('per-deck passphrase and strip-notes settings apply independently', async () => {
    const root = project(
      `export default { decks: { talk: { encrypt: true }, open: { stripNotes: true } } };`,
    );
    process.env.LECTERN_PASSPHRASE = PASS;
    expect((await run(root, 'build')).code).toBe(0);
    const talk = payload(read(root, 'dist/talk/index.html'));
    expect(talk.alg).toBe('AES-256-GCM');
    const bundle = await decryptJson<any>(talk, PASS);
    expect(bundle.deck.slides[0].notes).toBe(SECRET_NOTE); // encrypted, notes kept
    const open = payload(read(root, 'dist/open/index.html'));
    expect(open.meta.title).toBe('Open deck'); // not encrypted
    expect(open.slides[0].notes).toBeUndefined(); // notes stripped
    const index = read(root, 'dist/index.html');
    expect(index).not.toContain(SECRET_TITLE);
    expect(index).toContain('protected');
  });
});
