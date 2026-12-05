export interface Logger {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

const tty = !!process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code: number, s: string) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);

export function createLogger(
  opts: { quiet?: boolean } = {},
): Logger & { warnings: number; errors: number } {
  const l = {
    warnings: 0,
    errors: 0,
    info(msg: string) {
      if (!opts.quiet) console.log(msg);
    },
    warn(msg: string) {
      l.warnings++;
      console.warn(`${c(33, 'warning')} ${msg}`);
    },
    error(msg: string) {
      l.errors++;
      console.error(`${c(31, 'error')} ${msg}`);
    },
  };
  return l;
}
