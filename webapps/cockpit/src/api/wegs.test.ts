import { describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import { page, PROPERTY, REALM_A, REALM_B } from '../transactions/fixtures.test-support';
import {
  ASSESSMENT,
  assessment,
  comparison,
  hausgeldProposal,
  membership,
  MEMBERSHIP,
  MEMBERSHIP_OTHER,
  plan,
  PLAN,
  settlementProposal,
  PLAN_2,
  statement,
  STATEMENT,
  STATEMENT_2,
  weg,
  WEG,
  WEG_OTHER,
} from '../weg/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch, type Call } from './fetch.test-support';
import {
  amendMembership,
  amendWeg,
  createMembership,
  createPlan,
  createWeg,
  endMembership,
  getMembership,
  getWeg,
  listMemberships,
  listPlans,
  listWegs,
  voidMembership,
  voidPlan,
  voidWeg,
} from './wegs';
import {
  amendAssessment,
  confirmStatement,
  createAssessment,
  createStatement,
  getAssessment,
  getComparison,
  getStatement,
  listAssessments,
  listStatements,
  replaceStatement,
  replaceUses,
  voidAssessment,
  voidStatement,
} from './weg-statements';
import { getHausgeldProposal, getSettlementProposal, listUnitMemberships } from './weg-proposals';
import { TX } from '../transactions/fixtures.test-support';

/**
 * The client contract of the area „WEG“, code PRs 1 to 3 (VC-X-127 rules 2–9, 11 and 12): path, query, `If-Match` and
 * `Idempotency-Key` as they leave the browser, the answers the client refuses, and the integration gate: every WEG
 * request is a route of `USED_ROUTES` and every WEG route of `USED_ROUTES` is used. Synthetic data only.
 */

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const request = (call: Call | undefined) => {
  const url = new URL(call?.url ?? '', 'https://cockpit.internal');
  return { method: call?.method, path: url.pathname, search: url.search, ifMatch: call?.headers.get('if-match'), key: call?.headers.get('idempotency-key') };
};

function routeOf(call: Call): string | undefined {
  const path = new URL(call.url, 'https://cockpit.internal').pathname;
  const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
  return used === undefined ? undefined : `${used[0]} ${used[1]}`;
}

/** The routes of the area „WEG“, with the split editor's reads of code PR 3 (a Wohnung's memberships, the two proposals). */
const isWegRoute = (path: string) =>
  path.startsWith('/api/v1/wegs') || path.startsWith('/api/v1/weg-') || path.endsWith('/weg-memberships') || /(hausgeld|settlement)-proposal$/.test(path);
const VOID = { reason: 'Test' };
const PLAN_BODY = {
  financialYear: 2026,
  effectiveFrom: '2026-01-01',
  monthlyHausgeld: { amount: '300.00', currency: 'EUR' as const },
  monthlyReserveContribution: { amount: '50.00', currency: 'EUR' as const },
  recoverableCosts: { amount: '2400.00', currency: 'EUR' as const },
  nonRecoverableCosts: { amount: '1200.00', currency: 'EUR' as const },
};

const STATEMENT_BODY = {
  financialYear: 2026,
  periodFrom: '2026-01-01',
  periodUntil: '2026-12-31',
  costLines: [
    {
      position: 1,
      account: 'Hausmeister',
      group: 'RECOVERABLE' as const,
      allocationKey: 'MEA',
      totalAmount: { amount: '12000.00', currency: 'EUR' as const },
      unitShare: { amount: '150.60', currency: 'EUR' as const },
    },
  ],
  recoverableSubtotal: { amount: '150.60', currency: 'EUR' as const },
  nonRecoverableSubtotal: { amount: '0.00', currency: 'EUR' as const },
  totalCosts: { amount: '150.60', currency: 'EUR' as const },
  hausgeldRequested: { amount: '120.00', currency: 'EUR' as const },
  hausgeldPaid: { amount: '120.00', currency: 'EUR' as const },
  settlementPeak: { amount: '30.60', currency: 'EUR' as const },
};
const ASSESSMENT_BODY = {
  description: 'Dachsanierung',
  purpose: 'MAINTENANCE' as const,
  unitShare: { amount: '1000.00', currency: 'EUR' as const },
  instalments: [{ position: 1, dueDate: '2026-04-01', amount: { amount: '1000.00', currency: 'EUR' as const } }],
};
/** The requests of the tests below, for the gate. */
const reached: Call[] = [];

describe('the requests (rules 2–9)', () => {
  it('reads with their query; the ETag of a read, else the version; commands with If-Match and no key, creates with the key and no If-Match', async () => {
    const { client: de, calls } = client(
      json(200, page([weg()])),
      json(200, weg(), { etag: '"7"' }),
      json(200, weg()),
      json(201, weg()),
      json(200, weg()),
      json(200, weg()),
      json(200, page([membership()])),
      json(200, membership()),
      json(201, membership()),
      json(200, membership()),
      json(200, membership()),
      json(200, membership()),
      json(200, page([plan()])),
      json(201, plan()),
      json(200, plan()),
    );
    await listWegs(de, { status: 'ACTIVE', page: '1', pageSize: '50' });
    expect((await getWeg(de, WEG)).etag).toBe('"7"');
    expect((await getWeg(de, WEG)).etag).toBe('"3"');
    await createWeg(de, { displayName: 'WEG Teststraße 1', financialYearStartMonth: 1 }, 'key-1');
    await amendWeg(de, WEG, { notes: null }, '"3"');
    await voidWeg(de, WEG, VOID, '"3"');
    await listMemberships(de, WEG);
    await getMembership(de, MEMBERSHIP);
    await createMembership(de, WEG, { propertyReferenceId: PROPERTY, miteigentumsanteil: '125.5/10000', validFrom: '2026-01-01' }, 'key-2');
    await amendMembership(de, MEMBERSHIP, { notes: 'x' }, '"2"');
    await endMembership(de, MEMBERSHIP, { validUntil: '2026-12-31' }, '"2"');
    await voidMembership(de, MEMBERSHIP, VOID, '"2"');
    await listPlans(de, MEMBERSHIP);
    await createPlan(de, MEMBERSHIP, PLAN_BODY, 'key-3');
    await voidPlan(de, PLAN, VOID, '"1"');
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: '/api/v1/wegs', search: '?status=ACTIVE&page=1&pageSize=50', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/wegs/${WEG}`, search: '', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/wegs/${WEG}`, search: '', ifMatch: null, key: null },
      { method: 'POST', path: '/api/v1/wegs', search: '', ifMatch: null, key: 'key-1' },
      { method: 'POST', path: `/api/v1/wegs/${WEG}/amend`, search: '', ifMatch: '"3"', key: null },
      { method: 'POST', path: `/api/v1/wegs/${WEG}/void`, search: '', ifMatch: '"3"', key: null },
      { method: 'GET', path: `/api/v1/wegs/${WEG}/memberships`, search: '?status=ACTIVE%2CVOID&page=1&pageSize=200', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/weg-memberships/${MEMBERSHIP}`, search: '', ifMatch: null, key: null },
      { method: 'POST', path: `/api/v1/wegs/${WEG}/memberships`, search: '', ifMatch: null, key: 'key-2' },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/amend`, search: '', ifMatch: '"2"', key: null },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/end`, search: '', ifMatch: '"2"', key: null },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/void`, search: '', ifMatch: '"2"', key: null },
      {
        method: 'GET',
        path: `/api/v1/weg-memberships/${MEMBERSHIP}/economic-plans`,
        search: '?status=ACTIVE%2CVOID&page=1&pageSize=200',
        ifMatch: null,
        key: null,
      },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/economic-plans`, search: '', ifMatch: null, key: 'key-3' },
      { method: 'POST', path: `/api/v1/weg-economic-plans/${PLAN}/void`, search: '', ifMatch: '"1"', key: null },
    ]);
    reached.push(...calls);
  });

  it('code PR 2: the statements and assessments with their query; replace, confirm, amend, uses and void with If-Match, the creates with the key', async () => {
    const { client: de, calls } = client(
      json(200, page([statement()])),
      json(200, statement(), { etag: '"4"' }),
      json(201, statement()),
      json(200, statement({ version: 5 })),
      json(200, statement({ status: 'CONFIRMED' })),
      json(200, statement({ status: 'VOID' })),
      json(200, comparison()),
      json(200, page([assessment()])),
      json(200, assessment()),
      json(201, assessment()),
      json(200, assessment()),
      json(200, assessment()),
      json(200, assessment()),
    );
    await listStatements(de, MEMBERSHIP);
    expect((await getStatement(de, STATEMENT)).etag).toBe('"4"');
    await createStatement(de, MEMBERSHIP, STATEMENT_BODY, 'key-4');
    await replaceStatement(de, STATEMENT, STATEMENT_BODY, '"4"');
    await confirmStatement(de, STATEMENT, '"5"');
    await voidStatement(de, STATEMENT, VOID, '"4"');
    await getComparison(de, STATEMENT);
    await listAssessments(de, MEMBERSHIP);
    expect((await getAssessment(de, ASSESSMENT)).etag).toBe('"2"');
    await createAssessment(de, MEMBERSHIP, { ...ASSESSMENT_BODY, resolutionDate: '2026-03-10' }, 'key-5');
    await amendAssessment(de, ASSESSMENT, ASSESSMENT_BODY, '"2"');
    await replaceUses(de, ASSESSMENT, { uses: [] }, '"2"');
    await voidAssessment(de, ASSESSMENT, VOID, '"2"');
    expect(calls.map(request)).toEqual([
      {
        method: 'GET',
        path: `/api/v1/weg-memberships/${MEMBERSHIP}/annual-statements`,
        search: '?status=DRAFT%2CCONFIRMED%2CSUPERSEDED%2CVOID&page=1&pageSize=200',
        ifMatch: null,
        key: null,
      },
      { method: 'GET', path: `/api/v1/weg-annual-statements/${STATEMENT}`, search: '', ifMatch: null, key: null },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/annual-statements`, search: '', ifMatch: null, key: 'key-4' },
      { method: 'PUT', path: `/api/v1/weg-annual-statements/${STATEMENT}`, search: '', ifMatch: '"4"', key: null },
      { method: 'POST', path: `/api/v1/weg-annual-statements/${STATEMENT}/confirm`, search: '', ifMatch: '"5"', key: null },
      { method: 'POST', path: `/api/v1/weg-annual-statements/${STATEMENT}/void`, search: '', ifMatch: '"4"', key: null },
      { method: 'GET', path: `/api/v1/weg-annual-statements/${STATEMENT}/comparison`, search: '', ifMatch: null, key: null },
      {
        method: 'GET',
        path: `/api/v1/weg-memberships/${MEMBERSHIP}/special-assessments`,
        search: '?status=ACTIVE%2CSETTLED%2CVOID&page=1&pageSize=200',
        ifMatch: null,
        key: null,
      },
      // No `asOf`: the backend derives at today in Europe/Berlin (rule 9).
      { method: 'GET', path: `/api/v1/weg-special-assessments/${ASSESSMENT}`, search: '', ifMatch: null, key: null },
      { method: 'POST', path: `/api/v1/weg-memberships/${MEMBERSHIP}/special-assessments`, search: '', ifMatch: null, key: 'key-5' },
      { method: 'POST', path: `/api/v1/weg-special-assessments/${ASSESSMENT}/amend`, search: '', ifMatch: '"2"', key: null },
      { method: 'PUT', path: `/api/v1/weg-special-assessments/${ASSESSMENT}/uses`, search: '', ifMatch: '"2"', key: null },
      { method: 'POST', path: `/api/v1/weg-special-assessments/${ASSESSMENT}/void`, search: '', ifMatch: '"2"', key: null },
    ]);
    // The confirm sends an empty body (supersedes is part of the content, §50).
    expect(calls[4]?.body).toBe('{}');
    reached.push(...calls);
  });

  it('code PR 3: the memberships of a Wohnung and the two proposals, reads with their query and neither If-Match nor key', async () => {
    const { client: de, calls } = client(
      json(200, page([membership()])),
      json(200, hausgeldProposal()),
      json(200, hausgeldProposal()),
      json(200, settlementProposal()),
    );
    await listUnitMemberships(de, PROPERTY);
    await getHausgeldProposal(de, TX, PROPERTY);
    await getHausgeldProposal(de, TX, undefined);
    await getSettlementProposal(de, TX, STATEMENT);
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: `/api/v1/property-references/${PROPERTY}/weg-memberships`, search: '?page=1&pageSize=200', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/transactions/${TX}/hausgeld-proposal`, search: `?propertyReferenceId=${PROPERTY}`, ifMatch: null, key: null },
      // Without a chosen Wohnung the backend reads the booking's own (§49.6).
      { method: 'GET', path: `/api/v1/transactions/${TX}/hausgeld-proposal`, search: '', ifMatch: null, key: null },
      { method: 'GET', path: `/api/v1/transactions/${TX}/settlement-proposal`, search: `?statementId=${STATEMENT}`, ifMatch: null, key: null },
    ]);
    reached.push(...calls);
  });

  it('the integration gate (rule 12): every request reaches a WEG route of USED_ROUTES, and every such route is used', () => {
    const routes = reached.map(routeOf);
    expect(routes).toHaveLength(32);
    expect(routes).not.toContain(undefined);
    expect(new Set(routes)).toEqual(new Set(USED_ROUTES.filter(([, path]) => isWegRoute(path)).map(([method, path]) => `${method} ${path}`)));
  });

  it('an answer of another Realm, WEG, membership or plan is refused, never shown', async () => {
    const refused = async (promise: Promise<unknown>, code: string = CLIENT_CODES.unexpected) => expect(promise).rejects.toMatchObject({ code });
    const { client: de } = client(
      json(200, page([weg({ mreRealmId: REALM_B })])),
      json(200, weg({ wegId: WEG_OTHER })),
      json(200, page([membership({ wegId: WEG_OTHER })])),
      json(200, membership({ membershipId: MEMBERSHIP_OTHER })),
      json(200, page([plan({ membershipId: MEMBERSHIP_OTHER })])),
      json(200, plan({ economicPlanId: PLAN_2 })),
    );
    await refused(listWegs(de, {}), CLIENT_CODES.realmMismatch);
    await refused(getWeg(de, WEG));
    await refused(listMemberships(de, WEG));
    await refused(getMembership(de, MEMBERSHIP));
    await refused(listPlans(de, MEMBERSHIP));
    await refused(voidPlan(de, PLAN, VOID, '"1"'));
  });

  it('code PR 2: an answer of another Realm, statement, assessment or membership is refused, never shown', async () => {
    const refused = async (promise: Promise<unknown>, code: string = CLIENT_CODES.unexpected) => expect(promise).rejects.toMatchObject({ code });
    const { client: de } = client(
      json(200, page([statement({ mreRealmId: REALM_B })])),
      json(200, statement({ statementId: STATEMENT_2 })),
      json(200, page([statement({ membershipId: MEMBERSHIP_OTHER })])),
      json(200, comparison({ statementId: STATEMENT_2 })),
      json(200, page([assessment({ membershipId: MEMBERSHIP_OTHER })])),
      json(200, assessment({ assessmentId: STATEMENT_2 })),
    );
    await refused(listStatements(de, MEMBERSHIP), CLIENT_CODES.realmMismatch);
    await refused(getStatement(de, STATEMENT));
    await refused(listStatements(de, MEMBERSHIP));
    await refused(getComparison(de, STATEMENT));
    await refused(listAssessments(de, MEMBERSHIP));
    await refused(voidAssessment(de, ASSESSMENT, VOID, '"2"'));
  });

  it('code PR 3: an answer of another Realm, Wohnung, booking or statement is refused, never shown', async () => {
    const refused = async (promise: Promise<unknown>, code: string = CLIENT_CODES.unexpected) => expect(promise).rejects.toMatchObject({ code });
    const { client: de } = client(
      json(200, page([membership({ mreRealmId: REALM_B })])),
      json(200, page([membership({ propertyReferenceId: TX })])),
      json(200, hausgeldProposal({ transactionId: STATEMENT })),
      json(200, hausgeldProposal({ propertyReferenceId: TX })),
      json(200, settlementProposal({ transactionId: STATEMENT })),
      json(200, settlementProposal({ statementId: STATEMENT_2 })),
    );
    await refused(listUnitMemberships(de, PROPERTY), CLIENT_CODES.realmMismatch);
    await refused(listUnitMemberships(de, PROPERTY));
    await refused(getHausgeldProposal(de, TX, undefined));
    await refused(getHausgeldProposal(de, TX, PROPERTY));
    await refused(getSettlementProposal(de, TX, STATEMENT));
    await refused(getSettlementProposal(de, TX, STATEMENT));
  });
});
