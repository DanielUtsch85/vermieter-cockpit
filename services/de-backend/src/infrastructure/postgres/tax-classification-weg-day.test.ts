import { describe, expect, it, vi } from 'vitest';
import type * as TaxPropertyContext from './tax-property-context.js';
import { PostgresTaxClassificationRepository } from './tax-classification-repository.js';
import { actor, databaseUrl, REALM, useTaxWegDatabase } from './tax-weg.test-support.js';

/**
 * VC-X-141 (api-design.md §96A, Entscheidung des Projektinhabers, 2026-12-27, Uhr für den WEG-Geschäftstag): the
 * classification store takes the WEG business day from the clock it is given, as a day in Europe/Berlin. The day the
 * store hands `wegContextOf` is recorded; the store and the database run for real. 23:30 UTC on 31 December is already
 * 1 January in Berlin; 22:59:59 UTC is still 31 December. Figures and names are synthetic.
 */
const seen = vi.hoisted(() => [] as string[]);
vi.mock('./tax-property-context.js', async (importOriginal) => {
  const original = await importOriginal<typeof TaxPropertyContext>();
  return {
    ...original,
    wegContextOf: (...args: Parameters<typeof original.wegContextOf>) => {
      seen.push(args[3]);
      return original.wegContextOf(...args);
    },
  };
});

describe.skipIf(databaseUrl === undefined)('the WEG business day of the classification store comes from its clock (§96A)', () => {
  const { ctx, member, statement, request } = useTaxWegDatabase('tax_weg_day_test');

  it('31.12. 23:30 UTC is 1.1. in Berlin: create and review of a withdrawal use 2027-01-01', async () => {
    const repository = new PostgresTaxClassificationRepository(ctx.db, undefined, () => new Date('2026-12-31T23:30:00Z'));
    const st = await statement((await member()).membershipId);
    seen.length = 0;
    const created = await repository.createClassification(request('WEG_RESERVE_WITHDRAWAL', st, 1), actor);
    expect(created.kind).toBe('CREATED');
    expect(seen).toEqual(['2027-01-01']);
    if (created.kind !== 'CREATED') return;
    seen.length = 0;
    expect((await repository.reviewClassification(created.classification.id, REALM, { kind: 'CONFIRM' }, actor)).kind).toBe('REVIEWED');
    expect(seen).toEqual(['2027-01-01']);
  });

  it('counter-check: 22:59:59 UTC on 31.12. is still 2026-12-31 in Berlin', async () => {
    const repository = new PostgresTaxClassificationRepository(ctx.db, undefined, () => new Date('2026-12-31T22:59:59Z'));
    const st = await statement((await member()).membershipId);
    seen.length = 0;
    expect((await repository.createClassification(request('WEG_RESERVE_WITHDRAWAL', st, 1), actor)).kind).toBe('CREATED');
    expect(seen).toEqual(['2026-12-31']);
  });
});
