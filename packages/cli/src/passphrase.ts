import { createInterface } from 'node:readline';

/** Read a line without echoing it (for passphrases). */
export function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl as unknown as {
      _writeToOutput: (s: string) => void;
      output: NodeJS.WriteStream;
    };
    let muted = false;
    out._writeToOutput = (s: string) => {
      if (!muted) out.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
    rl.on('SIGINT', () => {
      rl.close();
      reject(new Error('Cancelled.'));
    });
  });
}

/**
 * Passphrase from an environment variable, else an interactive prompt (asked twice).
 * Never from deck or config files, and never logged.
 */
export async function getPassphrase(slug: string, envNames: string[]): Promise<string> {
  for (const name of envNames) {
    const v = process.env[name];
    if (v) {
      if (v.length < 8)
        throw new Error(`passphrase in ${name} is too short (minimum 8 characters)`);
      return v;
    }
  }
  if (!process.stdin.isTTY) {
    throw new Error(
      `no passphrase for "${slug}": set ${envNames.join(' or ')} or run interactively`,
    );
  }
  const a = await promptHidden(`Passphrase for "${slug}": `);
  if (a.length < 8) throw new Error('passphrase is too short (minimum 8 characters)');
  const b = await promptHidden('Repeat passphrase: ');
  if (a !== b) throw new Error('passphrases do not match');
  return a;
}
