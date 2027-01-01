import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fieldErrors, parse, refusedAsFormat } from './validation.js';

/**
 * VC-X-65: the §90 code of every issue zod raises itself, as Zod 3 gave it (api-design §90: a missing value `REQUIRED`,
 * anything else `INVALID_FORMAT`, a route's own code from `params.code`). Zod 4 reports a missing enumeration value as
 * `invalid_value` and drops the input from a finished issue, so `parse` decides the code while the issue is raised.
 * Every expectation is what Zod 3.25.76 answered on main b97f2d7, except a text outside a fixed list: `INVALID_ENUM` since
 * VC-X-117 (api-design.md §90A). No database; synthetic values only.
 */
const codes = (schema: z.ZodType, value: unknown) => {
  const result = parse(schema, value);
  return result.success ? 'ok' : fieldErrors(result.error).map((f) => `${f.field} ${f.code}`);
};

describe('the code of each issue zod raises (Zod 3 answers)', () => {
  const body = z
    .object({
      text: z.string(),
      kind: z.enum(['A', 'B']),
      fixed: z.literal('MRE'),
      list: z.array(z.string()),
      when: z.string().regex(/^\d{4}$/),
    })
    .strict();

  it('a missing string, enumeration and array are REQUIRED; a missing literal is INVALID_FORMAT (Zod 3 invalid_literal)', () => {
    expect(codes(body, {})).toEqual(['text REQUIRED', 'kind REQUIRED', 'fixed INVALID_FORMAT', 'list REQUIRED', 'when REQUIRED']);
  });

  it('a wrong value of another kind is INVALID_FORMAT, null included', () => {
    expect(codes(body, { text: null, kind: null, fixed: null, list: 'x', when: '12' })).toEqual([
      'text INVALID_FORMAT',
      'kind INVALID_FORMAT',
      'fixed INVALID_FORMAT',
      'list INVALID_FORMAT',
      'when INVALID_FORMAT',
    ]);
    expect(codes(body, { text: 'x', kind: 5, fixed: 'MRE', list: [], when: '2027' })).toEqual(['kind INVALID_FORMAT']);
  });

  // VC-X-117 (api-design.md §90A rule 1, decided questions 3 and 4): a text outside the fixed list is INVALID_ENUM.
  it('VC-X-117: a text outside an enumeration or a text literal is INVALID_ENUM, the empty text and another case too', () => {
    expect(codes(body, { text: 'x', kind: 'C', fixed: 'X', list: [], when: '2027' })).toEqual(['kind INVALID_ENUM', 'fixed INVALID_ENUM']);
    expect(codes(body, { text: 'x', kind: '', fixed: 'mre', list: [], when: '2027' })).toEqual(['kind INVALID_ENUM', 'fixed INVALID_ENUM']);
    expect(codes(body, { text: 'x', kind: 'a', fixed: 'MRE', list: [], when: '2027' })).toEqual(['kind INVALID_ENUM']);
    // Another type stays INVALID_FORMAT, a missing one REQUIRED (the literal INVALID_FORMAT, as before).
    expect(codes(body, { text: 'x', kind: 5, fixed: 5, list: [], when: '2027' })).toEqual(['kind INVALID_FORMAT', 'fixed INVALID_FORMAT']);
    expect(codes(body, { text: 'x', list: [], when: '2027' })).toEqual(['kind REQUIRED', 'fixed INVALID_FORMAT']);
  });

  it('VC-X-117: a nullable, a defaulted and an array enumeration; several fields each with its own code, in order', () => {
    const more = z
      .object({ treatment: z.enum(['A']).nullable(), basis: z.enum(['MANUAL', 'X']).default('MANUAL'), list: z.array(z.enum(['A', 'B'])), n: z.number() })
      .strict();
    expect(codes(more, { treatment: null, list: ['A'], n: 1 })).toBe('ok');
    expect(codes(more, { treatment: 'B', basis: 'Y', list: ['A', 'C', 7], n: 'x' })).toEqual([
      'treatment INVALID_ENUM',
      'basis INVALID_ENUM',
      'list.1 INVALID_ENUM',
      'list.2 INVALID_FORMAT',
      'n INVALID_FORMAT',
    ]);
  });

  it('VC-X-117: the flags true/false and a literal of another type stay INVALID_FORMAT (decided question 4)', () => {
    const flags = z.object({ both: z.enum(['true', 'false']), yes: z.enum(['true']), on: z.literal(true) }).strict();
    expect(codes(flags, { both: 'TRUE', yes: 'false', on: false })).toEqual(['both INVALID_FORMAT', 'yes INVALID_FORMAT', 'on INVALID_FORMAT']);
    expect(codes(flags, { both: '', yes: '', on: 'true' })).toEqual(['both INVALID_FORMAT', 'yes INVALID_FORMAT', 'on INVALID_FORMAT']);
  });

  it('VC-X-117: a known but refused state keeps INVALID_FORMAT (`refusedAsFormat`, decided question 5), another text INVALID_ENUM', () => {
    const state = z.object({ reviewState: refusedAsFormat(z.enum(['CONFIRMED']), ['SUGGESTED']).optional() }).strict();
    expect(codes(state, { reviewState: 'SUGGESTED' })).toEqual(['reviewState INVALID_FORMAT']);
    expect(codes(state, { reviewState: 'NOPE' })).toEqual(['reviewState INVALID_ENUM']);
    expect(codes(state, {})).toBe('ok');
  });

  it('a route code from params; a refinement without one is INVALID_FORMAT, even with a message of its own', () => {
    const refined = z
      .object({ n: z.string() })
      .strict()
      .superRefine((_b, ctx) => {
        ctx.addIssue({ code: 'custom', path: ['n'], params: { code: 'OUT_OF_RANGE' } });
        ctx.addIssue({ code: 'custom', path: ['n'] });
        ctx.addIssue({ code: 'custom', path: ['n'], message: 'REQUIRED' });
      });
    expect(codes(refined, { n: 'x' })).toEqual(['n OUT_OF_RANGE', 'n INVALID_FORMAT', 'n INVALID_FORMAT']);
  });

  it('the whole value is (body); an unknown key stays INVALID_FORMAT at its container for fieldErrors', () => {
    expect(codes(body, [])).toEqual(['(body) INVALID_FORMAT']);
    expect(codes(body, undefined)).toEqual(['(body) REQUIRED']);
  });

  it('counter-check: an error parsed without `parse` is refused, its codes would be guesses', () => {
    const plain = body.safeParse({});
    expect(plain.success).toBe(false);
    if (!plain.success) expect(() => fieldErrors(plain.error)).toThrow('validation: a zod error not parsed with `parse`');
  });
});
