import { describe, expect, it } from 'vitest';
import { PROPERTIES, databaseUrl, eur, useAcc8, type Json } from './phase-8-acceptance.test-support.js';

/**
 * VC-X-138 end to end over HTTP (api/taxation.md §58B „Amendment of 2026-12-26: a capitalised source in the window without
 * a link“, rule 4; Anweisung des Projektinhabers, 2026-12-26, B4; Entscheidung des Projektinhabers, 2026-12-27). The
 * issue's figures (#619): threshold 29,700.00 (building 198,000.00 × 15 %), transfer 2026-03-15; a Standardhebung of
 * 24,000.00 `MAINTENANCE`/`CAPITALIZED` without the link and painting of 10,000.00 `DEDUCTIBLE`, both performed in April
 * 2027, read with the window closed. The raise is listed and holds the check open; classed `EXCLUDED`/`EXTENSION` (VC-X-138 Part 2) it leaves the bounds;
 * linked to the Acquisition it is summed. The reading is research, not confirmed by a professional (beratungsfragen.md
 * §14). Synthetic data only.
 */
describe.skipIf(databaseUrl === undefined)('a capitalised source without a link through the API (VC-X-138)', () => {
  const api = useAcc8('anschaffungsnahe_unlinked_e2e');
  const { at, call, json, classify, booked } = api;
  const reasons = (c: Json) => (c.flags.find((f: Json) => f.code === 'NOT_FINAL')?.details.reasons ?? []) as string[];
  const ids = (list: Json[]) => list.map((e: Json) => e.sourceId);

  it('listed, NOT_COMPUTABLE CAPITALIZED_NOT_LINKED; the field rules; the extension and the link each clear the list', { timeout: 180_000 }, async () => {
    at('2026-03-01');
    const pr = await api.link(PROPERTIES[0] as string);
    const owner = await api.party('Eigentümerin A (synthetisch)');
    const { acquisitionId: q } = await api.purchase({
      pr,
      buyers: [owner],
      share: '1/1',
      price: '264000.00',
      contract: '2026-03-01',
      transfer: '2026-03-15',
      allocation: { total: '264000.00', land: '66000.00', building: '198000.00' },
    });
    await api.own(pr, owner, '1/1', '2026-03-15', q);
    await api.confirm(q);
    const account = await api.account();
    at('2027-07-01');
    const april = { from: '2027-04-01', until: '2027-04-30' };
    const [raise] = await booked(account, 'OUTFLOW', '2027-05-20', [
      { amount: eur('24000.00'), financialCategoryCode: 'MAINTENANCE', propertyReferenceId: pr },
    ]);
    const [paint] = await booked(account, 'OUTFLOW', '2027-06-10', [
      { amount: eur('10000.00'), financialCategoryCode: 'MAINTENANCE', propertyReferenceId: pr },
    ]);
    const raiseBody = { sourceId: raise, taxCategory: 'MAINTENANCE', netAmount: eur('24000.00'), performance: april };
    const unlinked = await classify({ ...raiseBody, treatment: 'CAPITALIZED' });
    await classify({ sourceId: paint, taxCategory: 'MAINTENANCE', treatment: 'DEDUCTIBLE', netAmount: eur('10000.00'), performance: april });

    at('2029-08-01');
    const open = await api.check(q);
    expect([open.status, open.notComputableReason, open.sum.amount, open.sumUpper.amount, open.final]).toEqual([
      'NOT_COMPUTABLE',
      'CAPITALIZED_NOT_LINKED',
      '10000.00',
      '34000.00',
      false,
    ]);
    expect(open.unlinkedCapitalized.map((e: Json) => [e.sourceId, e.reason, e.amountUsed.amount])).toEqual([[raise, 'CAPITALIZED_NOT_LINKED', '24000.00']]);
    expect([ids(open.sources), reasons(open)]).toEqual([[paint], ['CAPITALIZED_NOT_LINKED']]);

    // The field rules (400, nothing written): only with CAPITALIZED on an Erhaltung line, and never with the link.
    // Changed explicitly with VC-X-138 Part 2 (§58B Amendment of 2026-12-27): the marker is `anschaffungsnaheTreatment`
    // `EXCLUDED`/`EXTENSION` now; the old field is refused as an unknown field (decided question 7: §58X's 400 INVALID_FORMAT at it).
    const fields = async (body: Record<string, unknown>) =>
      (
        await json(
          await call('POST', '/tax-classifications', { sourceType: 'TRANSACTION_SPLIT', reviewState: 'USER_CONFIRMED', supersedes: unlinked, ...body }),
          400,
        )
      ).error.details.fields;
    const extensionFields = { anschaffungsnaheTreatment: 'EXCLUDED', anschaffungsnaheExclusionReason: 'EXTENSION' };
    const refused = [{ field: 'anschaffungsnaheExclusionReason', code: 'NOT_ALLOWED_WITH_TREATMENT' }];
    expect(await fields({ ...raiseBody, treatment: 'DEDUCTIBLE', ...extensionFields })).toEqual(refused);
    const linkedRefused = [{ field: 'anschaffungsnaheTreatment', code: 'NOT_ALLOWED_WITH_TREATMENT' }];
    expect(await fields({ ...raiseBody, treatment: 'CAPITALIZED', anschaffungsnaheAcquisitionId: q, ...extensionFields })).toEqual(linkedRefused);
    expect(await fields({ sourceId: raise, taxCategory: 'OTHER_EXPENSE', treatment: 'CAPITALIZED', ...extensionFields })).toContainEqual(linkedRefused[0]);
    expect(await fields({ ...raiseBody, treatment: 'CAPITALIZED', anschaffungsnaheExtension: true })).toEqual([
      { field: 'anschaffungsnaheExtension', code: 'INVALID_FORMAT' },
    ]);

    // Classed EXCLUDED/EXTENSION: in no bound, listed in excluded, the reason gone, NOT_ABOVE_THRESHOLD by the painting alone.
    const extension = await classify({ ...raiseBody, treatment: 'CAPITALIZED', ...extensionFields, supersedes: unlinked });
    // Stored and audited (TAX_CLASSIFIED); the harness serves no GET of a classification, so read past the API.
    const stored = await api
      .pool()
      .query(`SELECT anschaffungsnahe_treatment AS t, anschaffungsnahe_exclusion_reason AS r FROM tax_classification WHERE id = $1`, [extension]);
    const audit = await api.pool().query(`SELECT metadata FROM audit_record WHERE entity_id = $1 AND action = 'TAX_CLASSIFIED'`, [extension]);
    expect([
      stored.rows[0].t,
      stored.rows[0].r,
      audit.rows[0].metadata.anschaffungsnaheTreatment,
      audit.rows[0].metadata.anschaffungsnaheExclusionReason,
    ]).toEqual(['EXCLUDED', 'EXTENSION', 'EXCLUDED', 'EXTENSION']);
    const before = await api.pool().query(`SELECT metadata FROM audit_record WHERE entity_id = $1 AND action = 'TAX_CLASSIFIED'`, [unlinked]);
    expect(before.rows[0].metadata).not.toHaveProperty('anschaffungsnaheTreatment');
    const skipped = await api.check(q);
    expect([skipped.status, skipped.sum.amount, skipped.sumUpper.amount, skipped.unlinkedCapitalized, reasons(skipped)]).toEqual([
      'NOT_ABOVE_THRESHOLD',
      '10000.00',
      '10000.00',
      [],
      [],
    ]);
    expect(skipped.excluded.map((e: Json) => [e.sourceId, e.reason, e.exclusionReason])).toEqual([[raise, 'ANSCHAFFUNGSNAHE_EXCLUDED', 'EXTENSION']]);
    expect(skipped.final).toBe(true);

    // Linked to the Acquisition instead: summed, 34,000.00 above the threshold.
    await classify({ ...raiseBody, treatment: 'CAPITALIZED', anschaffungsnaheAcquisitionId: q, supersedes: extension });
    const linked = await api.check(q);
    expect([linked.status, linked.sum.amount, ids(linked.sources).sort(), linked.unlinkedCapitalized]).toEqual([
      'ABOVE_THRESHOLD',
      '34000.00',
      [paint, raise].sort(),
      [],
    ]);
    expect(reasons(linked)).not.toContain('CAPITALIZED_NOT_LINKED');
  });
});
