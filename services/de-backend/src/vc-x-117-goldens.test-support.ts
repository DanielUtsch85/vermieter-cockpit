import { createHash } from 'node:crypto';

/**
 * VC-X-117 (api-design.md §90A, decided question 7): the goldens keep every answer recorded before the change; only an
 * entry whose field codes moved from `INVALID_FORMAT` to `INVALID_ENUM` was written again (`VC_X117_RERECORD=1`), and it
 * carries `vcX117Before`: the sha256 of the entry as recorded before (a text golden: the entry's JSON; a hashed golden:
 * the recorded hash of the route's answers). An entry may differ from its earlier record only in that code: mapped back
 * with `asBeforeVcX117`, it is the earlier record, byte for byte (checked here on every run, and by
 * `vc-x-117-goldens.test.ts` on the files).
 */
export const VC_X117_MARK = 'vcX117Before';

export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * An answer as it was before VC-X-117: every field error `INVALID_ENUM` read as `INVALID_FORMAT`, except `lettingEnd`,
 * which answered `INVALID_ENUM` already (§58V amendment, rule 3). Works on raw JSON text and on text inside a JSON string.
 */
export function asBeforeVcX117(text: string): string {
  return text.replace(/(\\?"field\\?":\\?"((?:[^"\\]|\\.)*?)\\?",\\?"code\\?":\\?")INVALID_ENUM(?=\\?")/g, (all: string, head: string, field: string) =>
    field === 'lettingEnd' ? all : `${head}INVALID_FORMAT`,
  );
}

/**
 * `asBeforeVcX117` on every string of a recorded value. A recorded weak ETag of the body (`W/"<length>-<hash>"`, the hash
 * marked) names the body's length in bytes, which the shorter code changed: it is read with the length of the body mapped
 * back. Nothing else is changed.
 */
export function asBeforeVcX117Deep<T>(value: T): T {
  if (typeof value === 'string') return asBeforeVcX117(value) as T;
  if (Array.isArray(value)) return value.map((v: unknown) => asBeforeVcX117Deep(v)) as T;
  if (typeof value === 'object' && value !== null) {
    const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, asBeforeVcX117Deep(v)])) as Record<string, unknown>;
    const { etag, text } = out;
    if (typeof etag === 'string' && typeof text === 'string' && text !== (value as Record<string, unknown>)['text'])
      out['etag'] = etag.replace(/^W\/"[0-9a-f]+-<hash>"$/, `W/"${Buffer.byteLength(text).toString(16)}-<hash>"`);
    return out as T;
  }
  return value;
}

type Marked<T> = T & { readonly vcX117Before?: string };

/** A recorded entry without its VC-X-117 mark, as the test compares it. */
export function withoutMark<T extends object>(entry: Marked<T> | undefined): T | undefined {
  if (entry === undefined) return undefined;
  const { vcX117Before: _mark, ...rest } = entry;
  return rest as T;
}

/**
 * The record written again for VC-X-117 (`VC_X117_RERECORD=1`): an entry that answers as recorded is kept as it is; an
 * entry that differs is written anew with its mark, and only if it differs in nothing but the code. `before` of an entry:
 * its text form (a text golden) or, for a hashed golden, the hash of its answers mapped back (`beforeHash`).
 */
export function rerecordVcX117<T extends object>(
  now: Readonly<Record<string, T>>,
  recorded: Readonly<Record<string, Marked<T>>>,
  beforeHash?: (key: string) => string | undefined,
): Record<string, Marked<T>> {
  const out: Record<string, Marked<T>> = {};
  for (const [key, answer] of Object.entries(now)) {
    const earlier = recorded[key];
    if (earlier === undefined) throw new Error(`VC-X-117 re-record: ${key} has no earlier record`);
    if (JSON.stringify(answer) === JSON.stringify(withoutMark(earlier))) {
      out[key] = earlier;
      continue;
    }
    if (earlier.vcX117Before !== undefined) throw new Error(`VC-X-117 re-record: ${key} was written again already and differs`);
    const earlierText = JSON.stringify(earlier);
    if (beforeHash === undefined) {
      if (JSON.stringify(asBeforeVcX117Deep(answer)) !== earlierText) throw new Error(`VC-X-117 re-record: ${key} differs in more than the code`);
      out[key] = { ...answer, [VC_X117_MARK]: sha256(earlierText) };
    } else {
      const hash = (earlier as { sha256?: string }).sha256;
      if (hash === undefined || beforeHash(key) !== hash) throw new Error(`VC-X-117 re-record: ${key} differs in more than the code`);
      out[key] = { ...answer, [VC_X117_MARK]: hash };
    }
  }
  return out;
}

export const RERECORD_VC_X117 = process.env['VC_X117_RERECORD'] === '1';
