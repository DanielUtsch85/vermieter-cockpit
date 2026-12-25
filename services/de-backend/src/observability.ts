import { createHmac, randomBytes } from 'node:crypto';
import { processLine } from './api/index.js';

/**
 * VC-X-10 (api-design.md §93A rules 5 and 10): the process lines as JSON on stdout, and the tag of a client address.
 * Outside the layers, like `wiring.ts`, because it needs `node:crypto`; `main.ts` hands both to the app.
 */

/** Rule 5: `{ ts, level, msg }` on stdout, the text as before in `msg`; stdout only (rule 12). */
export const processLog = {
  info: (msg: string): void => {
    process.stdout.write(`${processLine('info', msg)}\n`);
  },
  error: (msg: string): void => {
    process.stdout.write(`${processLine('error', msg)}\n`);
  },
};

/** One request line on stdout. */
export const writeStdout = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

/**
 * Rule 10: the first 8 hex digits of an HMAC-SHA-256 of the address, with a key drawn at each start: never the address,
 * not comparable across restarts, equal for one address within a process.
 */
export function clientTagger(key: Buffer = randomBytes(32)): (address: string) => string {
  return (address) => createHmac('sha256', key).update(address).digest('hex').slice(0, 8);
}
