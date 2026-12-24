/**
 * VC-X-126 (api-design.md §16.2, test 2): a read answered again with the `ETag` of its first answer. Every `GET` and
 * `HEAD` under `/api/v1` answers `200` with its body and the same `ETag`, whatever `If-None-Match` says, and every answer
 * carries `Cache-Control: no-store`. Test support only (no test framework, by the architecture rule of `api/`).
 */

/**
 * The headers of a conditional read as a browser's revalidation sends them. `fetch` (undici) adds `Cache-Control:
 * no-cache` to a request that carries `If-None-Match` and no `Cache-Control` of its own (Fetch standard, HTTP-network-or-
 * cache fetch), and Express never answers `304` to `no-cache`: without `max-age=0` the probe could not fail.
 */
export const conditional = (value: string): Record<string, string> => ({ 'if-none-match': value, 'cache-control': 'max-age=0' });

/** One answer: the probe, its status, `ETag`, `Cache-Control` and raw body. */
export type ConditionalAnswer = readonly [probe: string, status: number, etag: string | null, cacheControl: string | null, body: string];

/** Sends one request to the read: its method and extra headers. */
export type ReadSender = (method: 'GET' | 'HEAD', extra: Record<string, string>) => Promise<Response>;

const answerOf = async (probe: string, res: Response): Promise<ConditionalAnswer> => [
  probe,
  res.status,
  res.headers.get('etag'),
  res.headers.get('cache-control'),
  await res.text(),
];

/** The first answer and the answers to `If-None-Match` with its tag and with `*`, by `GET` and `HEAD`. */
export async function conditionalReadAnswers(send: ReadSender) {
  const first = await answerOf('GET', await send('GET', {}));
  const etag = first[2] ?? '';
  const answers: ConditionalAnswer[] = [];
  for (const [method, value] of [
    ['GET', etag],
    ['GET', '*'],
    ['HEAD', etag],
    ['HEAD', '*'],
  ] as const)
    answers.push(await answerOf(`${method} If-None-Match: ${value}`, await send(method, conditional(value))));
  /** What every answer must be: `200`, the first answer's tag, `no-store`, the first body (`HEAD`: none). */
  const expected: ConditionalAnswer[] = answers.map(([probe]) => [probe, 200, etag, 'no-store', probe.startsWith('HEAD') ? '' : first[4]]);
  return { first, answers, expected };
}
