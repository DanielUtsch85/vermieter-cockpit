import { describe, expect, it } from 'vitest';
import {
  acknowledgeAttributionChange,
  createUseStatement,
  getTaxYearView,
  useStatementFingerprint,
  voidUseStatement,
  type RealmPrincipal,
  type UsePeriod,
  type UseStatementRequest,
} from './application/index.js';
import { Money, type BusinessDate } from './shared/index.js';
import { sha256Fingerprinter as fingerprinter } from './infrastructure/hashing/index.js';
import { stageAudit } from './infrastructure/postgres/audit-stage.test-support.js';
import { createDatabase } from './infrastructure/postgres/database.js';
import { PostgresTaxStatementRepository } from './infrastructure/postgres/tax-statement-repository.js';
import { OTHER_REALM, REALM, actor, databaseUrl, useTaxYearDatabase } from './infrastructure/postgres/tax-year.test-support.js';
import { PostgresUseStatementRepository } from './infrastructure/postgres/use-statement-repository.js';

/**
 * VC-X-134 persistence (api-design.md §58ZA "Routes", migration 0098): create, list and void through the repository and
 * the use cases (the order of checks, one `VALID` per year, the key, `If-Match`, the no-op void, the AuditRecords), the
 * Realm, two concurrent creates; the view's block `use` and `USE_STATUS_MISSING` from the database; a statement created
 * after its year's end raises `ATTRIBUTION_INPUT_CHANGED` and is acknowledged (decided question 11). The guards of 0098
 * are tested in `use-statement-schema.test.ts`. Synthetic values only.
 */
const eur = (amount: string) => Money.of(amount, 'EUR');
const principal = (mreRealmId = REALM): RealmPrincipal => ({ mreRealmId, email: actor.actorId }) as RealmPrincipal;
const now = () => new Date('2028-03-01T10:00:00Z');
const period = (from: string, until: string, use: UsePeriod['use'] = 'FULL_RENT'): UsePeriod => ({
  from: from as BusinessDate,
  until: until as BusinessDate,
  use,
  agreedRent: null,
  agreedRentEvidence: null,
  localRent: null,
  localRentBasis: null,
  localRentEvidence: null,
  forecast: null,
  forecastEvidence: null,
});
const reduced = (from: string, until: string): UsePeriod => ({
  ...period(from, until, 'REDUCED_RENT'),
  agreedRent: eur('500.00'),
  agreedRentEvidence: ['Mietvertrag (synthetisch)'],
  localRent: eur('1200.00'),
  localRentBasis: 'MIETSPIEGEL',
  localRentEvidence: ['Mietspiegel 2027 (synthetisch)'],
  forecast: 'NEGATIVE',
  forecastEvidence: ['Prognose (synthetisch)'],
});
const request = (periods: readonly UsePeriod[], year = 2027, notes: string | null = null): UseStatementRequest => ({ year, periods, notes });

describe.skipIf(databaseUrl === undefined)('the use statements through PostgreSQL (§58ZA, VC-X-134)', () => {
  const { ctx, propertyReference } = useTaxYearDatabase('use_statement_repository_test');
  const repository = () => new PostgresUseStatementRepository(createDatabase(ctx.pool));
  const create = (pr: string, r: UseStatementRequest, o: { realm?: string; key?: string } = {}) =>
    createUseStatement({ repository: repository() })({
      principal: principal(o.realm),
      propertyReferenceId: pr,
      ...r,
      ...(o.key === undefined ? {} : { idempotencyKey: o.key }),
    });
  const audits = async (id: string) =>
    (
      await ctx.pool.query(
        `SELECT action, previous_version, new_version, metadata FROM audit_record WHERE entity_type = 'UseStatement' AND entity_id = $1 ORDER BY occurred_at, id`,
        [id],
      )
    ).rows;
  const view = (pr: string, year = 2027, realm = REALM) =>
    getTaxYearView({ repository: ctx.classifications, fingerprinter, now })({ principal: principal(realm), propertyReferenceId: pr, year, ownerPartyId: null });

  it('created and read back exactly (money, evidence, notes), with its CREATED AuditRecord; listed per year by createdAt', async () => {
    const pr = await propertyReference();
    const { statement, replayed } = await create(
      pr,
      request([period('2027-01-01', '2027-06-30', 'OWN_USE_OR_FREE'), reduced('2027-07-01', '2027-12-31')], 2027, 'Tochter (synthetisch)'),
    );
    expect(replayed).toBe(false);
    expect(statement).toMatchObject({ propertyReferenceId: pr, year: 2027, status: 'VALID', version: 1, notes: 'Tochter (synthetisch)', voidedAt: null });
    expect(statement.periods).toEqual([period('2027-01-01', '2027-06-30', 'OWN_USE_OR_FREE'), reduced('2027-07-01', '2027-12-31')]);
    expect(await audits(statement.id)).toEqual([
      expect.objectContaining({
        action: 'CREATED',
        new_version: 1,
        metadata: expect.objectContaining({ propertyReferenceId: pr, taxYear: 2027, notes: 'Tochter (synthetisch)' }),
      }),
    ]);
    expect(await repository().list(pr, REALM, 2027)).toEqual([statement]);
    expect(await repository().list(pr, REALM, 2028)).toEqual([]);
  });

  it('the order of checks: the PropertyReference (404, also another Realm’s), the rules (422), one VALID per year (409 with its id)', async () => {
    const pr = await propertyReference();
    const other = await propertyReference(OTHER_REALM);
    await expect(create(other, request([period('2027-01-01', '2027-12-31')]))).rejects.toMatchObject({ name: 'PropertyReferenceNotFoundError' });
    await expect(create('not-a-uuid', request([period('2027-01-01', '2027-12-31')]))).rejects.toMatchObject({ name: 'PropertyReferenceNotFoundError' });
    await expect(create(pr, request([period('2027-01-01', '2027-06-30'), period('2027-06-01', '2027-12-31')]))).rejects.toMatchObject({
      name: 'UseStatementRefusedError',
      refusal: { kind: 'PERIODS_OVERLAP', index: 1 },
    });
    const { statement } = await create(pr, request([period('2027-01-01', '2027-12-31')]));
    await expect(create(pr, request([period('2027-01-01', '2027-12-31', 'VACANT')]))).rejects.toMatchObject({
      name: 'UseStatementExistsError',
      statementId: statement.id,
    });
    // Counter-checks: another year; the refusal of the rules comes before the 409.
    await expect(create(pr, request([period('2028-01-01', '2028-12-31')], 2028))).resolves.toMatchObject({ replayed: false });
    await expect(create(pr, request([period('2026-01-01', '2027-12-31')]))).rejects.toMatchObject({ refusal: { kind: 'PERIOD_OUTSIDE_YEAR' } });
    expect(await repository().list(pr, OTHER_REALM, 2027)).toBeUndefined();
  });

  it('the Idempotency-Key: the same payload replays the statement without a second record; another payload is a conflict', async () => {
    const pr = await propertyReference();
    const r = request([period('2027-01-01', '2027-12-31')]);
    const first = await create(pr, r, { key: 'use-k1' });
    const again = await create(pr, r, { key: 'use-k1' });
    expect([again.replayed, again.statement.id, again.statement.periods]).toEqual([true, first.statement.id, first.statement.periods]);
    expect(await audits(first.statement.id)).toHaveLength(1);
    await expect(create(pr, request([period('2027-01-01', '2027-12-31', 'VACANT')]), { key: 'use-k1' })).rejects.toMatchObject({
      name: 'IdempotencyKeyConflictError',
    });
    expect(useStatementFingerprint(pr.toUpperCase(), r)).toBe(useStatementFingerprint(pr, r));
  });

  it('void: If-Match checked (412), VALID → VOID with version 2 and its VOIDED record; again a no-op keeping the first reason; then a new one', async () => {
    const pr = await propertyReference();
    const { statement } = await create(pr, request([period('2027-01-01', '2027-12-31')]));
    const doVoid = (reason: string, expectedVersions?: readonly number[], realm = REALM) =>
      voidUseStatement({ repository: repository(), now })({
        principal: principal(realm),
        statementId: statement.id,
        reason,
        ...(expectedVersions === undefined ? {} : { expectedVersions }),
      });
    await expect(doVoid('falsch erfasst', [2])).rejects.toMatchObject({ name: 'VersionConflictError', currentVersion: 1 });
    await expect(doVoid('falsch erfasst', undefined, OTHER_REALM)).rejects.toMatchObject({ name: 'UseStatementNotFoundError' });
    const voided = await doVoid('falsch erfasst', [1]);
    expect([voided.changed, voided.statement.status, voided.statement.version, voided.statement.voidReason]).toEqual([true, 'VOID', 2, 'falsch erfasst']);
    const again = await doVoid('anderer Grund', [7]);
    expect([again.changed, again.statement.voidReason, again.statement.version]).toEqual([false, 'falsch erfasst', 2]);
    expect((await audits(statement.id)).map((a) => [a.action, a.previous_version, a.new_version])).toEqual([
      ['CREATED', null, 1],
      ['VOIDED', 1, 2],
    ]);
    const next = await create(pr, request([period('2027-01-01', '2027-12-31', 'VACANT')]));
    expect((await repository().list(pr, REALM, 2027))?.map((s) => [s.id, s.status])).toEqual([
      [statement.id, 'VOID'],
      [next.statement.id, 'VALID'],
    ]);
  });

  it('two concurrent creates of one property and year: one created, the other 409 naming it', async () => {
    const pr = await propertyReference();
    const outcomes = await Promise.allSettled([
      create(pr, request([period('2027-01-01', '2027-12-31')])),
      create(pr, request([period('2027-01-01', '2027-12-31', 'VACANT')])),
    ]);
    const created = outcomes.filter((o) => o.status === 'fulfilled');
    const refused = outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected');
    expect([created.length, refused.length]).toEqual([1, 1]);
    const winner = (created[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof create>>>).value.statement.id;
    expect(refused[0]?.reason).toMatchObject({ name: 'UseStatementExistsError', statementId: winner });
  });

  it('the view: USE_STATUS_MISSING without a statement; the block use from the VALID one, the flag gone; back after the void', async () => {
    const pr = await propertyReference();
    const before = await view(pr);
    expect(before.use).toEqual({ statementId: null, periods: [], uncovered: [], ruleVersion: 'DE_REDUCED_RENT@1' });
    expect(before.review.open.map((o) => o.code)).toContain('USE_STATUS_MISSING');
    const { statement } = await create(pr, request([reduced('2027-01-01', '2027-12-31')]));
    const after = await view(pr);
    expect(after.use).toMatchObject({
      statementId: statement.id,
      periods: [{ tier: 'PARTIAL', share: { numerator: '5', denominator: '12' }, applied: false }],
    });
    expect(after.review.open.map((o) => o.code)).not.toContain('USE_STATUS_MISSING');
    expect(after.review.open.map((o) => o.code)).toContain('USE_REDUCTION_NOT_APPLIED');
    expect(after.review.info.map((o) => o.code)).toContain('USE_REDUCED_RENT');
    // Another Realm's view does not read the statement (its PropertyReference is not found there at all).
    await expect(view(pr, 2027, OTHER_REALM)).rejects.toMatchObject({ name: 'PropertyReferenceNotFoundError' });
    await voidUseStatement({ repository: repository(), now })({ principal: principal(), statementId: statement.id, reason: 'falsch erfasst' });
    expect((await view(pr)).use.statementId).toBeNull();
  });

  it('created after 31 December of its year: ATTRIBUTION_INPUT_CHANGED in that year, acknowledged (kind USE_STATEMENT_CREATED); inside the year none', async () => {
    const pr = await propertyReference();
    const { statement } = await create(pr, request([period('2027-01-01', '2027-12-31')]));
    const record = (await ctx.pool.query(`SELECT id FROM audit_record WHERE entity_type = 'UseStatement' AND entity_id = $1`, [statement.id])).rows[0]
      .id as string;
    await stageAudit(ctx.pool, `UPDATE audit_record SET occurred_at = $2 WHERE id = $1`, [record, '2027-11-01T10:00:00Z']);
    expect((await view(pr)).flags.map((f) => f.code)).not.toContain('ATTRIBUTION_INPUT_CHANGED');
    await stageAudit(ctx.pool, `UPDATE audit_record SET occurred_at = $2 WHERE id = $1`, [record, '2028-02-10T10:00:00Z']);
    const flagged = await view(pr);
    const entries = (flagged.flags.find((f) => f.code === 'ATTRIBUTION_INPUT_CHANGED')?.details ?? []) as {
      kind: string;
      auditRecordId: string;
      changeFingerprint: string;
    }[];
    expect(entries.map((e) => [e.kind, e.auditRecordId])).toEqual([['USE_STATEMENT_CREATED', record]]);
    expect(flagged.review.open.map((o) => o.code)).toContain('ATTRIBUTION_INPUT_CHANGED');
    const acknowledged = await acknowledgeAttributionChange({ repository: new PostgresTaxStatementRepository(createDatabase(ctx.pool)), fingerprinter, now })({
      principal: principal(),
      propertyReferenceId: pr,
      year: 2027,
      auditRecordId: record,
      kind: 'USE_STATEMENT_CREATED',
      expectedFingerprint: entries[0]?.changeFingerprint ?? '',
      reason: 'Erklärung 2027 noch nicht abgegeben (synthetisch)',
    });
    expect(acknowledged.acknowledgement.change).toMatchObject({ kind: 'USE_STATEMENT_CREATED', entityType: 'UseStatement', entityId: statement.id });
    const after = await view(pr);
    expect(after.review.open.map((o) => o.code)).not.toContain('ATTRIBUTION_INPUT_CHANGED');
    expect(after.review.info.map((o) => o.code)).toContain('ATTRIBUTION_INPUT_CHANGED');
  });
});
