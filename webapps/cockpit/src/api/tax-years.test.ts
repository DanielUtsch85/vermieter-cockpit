import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { USED_ROUTES } from '../gate/backend-pin';
import {
  acknowledgement,
  ACKNOWLEDGEMENT,
  AUDIT_RECORD,
  classification,
  CLASSIFICATION,
  FINGERPRINT,
  loadTaxFixtures,
  NORA,
  PROPERTY,
  SPLIT_REPAIR,
  view,
  YEAR,
  type TaxFixtures,
} from '../taxes/fixtures.test-support';
import { REALM_A } from '../transactions/fixtures.test-support';
import { createDeClient } from './client';
import { CLIENT_CODES } from './errors';
import { countingTokens, json, scriptedFetch, type Call } from './fetch.test-support';
import {
  acknowledgeChange,
  createTaxClassification,
  getTaxClassification,
  listAcknowledgements,
  listClassificationHistory,
  reviewTaxClassification,
  withdrawAcknowledgement,
} from './tax-classifications';
import { getTaxYear } from './tax-years';

/**
 * The client contract of „Steuern“, code PRs 1 and 2 (VC-X-131 rules 2, 5, 7 and 8; tests 6, 7, 9 and 10; mutations „an
 * AfA route added to USED_ROUTES“ and „If-Match left out of a review command“): path, query and headers as they leave the
 * browser, the answers the client refuses, and the integration gate:
 * every request of the area is a route of `USED_ROUTES`, every route of „Steuern“ there is used, none is an AfA route.
 */

let f: TaxFixtures;
const reached: Call[] = [];

beforeAll(async () => {
  f = await loadTaxFixtures();
});

function client(...answers: Parameters<typeof scriptedFetch>) {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: REALM_A, fetch }), calls };
}

const request = (call: Call | undefined) => {
  const url = new URL(call?.url ?? '', 'https://cockpit.internal');
  return { method: call?.method, path: url.pathname, search: url.search };
};

function routeOf(call: Call): string | undefined {
  const path = new URL(call.url, 'https://cockpit.internal').pathname;
  const used = USED_ROUTES.find(([method, template]) => method === call.method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(path));
  return used === undefined ? undefined : `${used[0]} ${used[1]}`;
}

/** The routes of „Steuern“ (the Parties and PropertyReferences it reads for names are step 2's and the financing area's). */
const isSteuernRoute = (path: string) =>
  /\/tax-(years|meanings|rules|classifications)|\/tax-meaning$|anschaffungsnahe/.test(path) && !/tax-confirmations/.test(path);
const AFA = /depreciation|afa|anschaffungsnahe|building-value|cost-classif/i;

describe('GET …/tax-years/{year} (rule 2)', () => {
  it('the property level without a query, the owner level with ownerPartyId; each answer as sent', async () => {
    const property = view(f);
    const owner = view(f, { ownerPartyId: NORA });
    const { client: de, calls } = client(json(200, property), json(200, owner));
    expect(await getTaxYear(de, PROPERTY, YEAR, null)).toEqual(property);
    expect(await getTaxYear(de, PROPERTY, YEAR, NORA)).toEqual(owner);
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: `/api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`, search: '' },
      { method: 'GET', path: `/api/v1/property-references/${PROPERTY}/tax-years/${YEAR}`, search: `?ownerPartyId=${NORA}` },
    ]);
    reached.push(...calls);
  });

  it('an answer of another property, year, owner or level is refused (test 10)', async () => {
    const cases: readonly [Record<string, unknown>, string | null][] = [
      [{ propertyReferenceId: NORA }, null],
      [{ year: YEAR - 1 }, null],
      [{ level: 'OWNER' }, null],
      [{ ownerPartyId: NORA, level: 'OWNER' }, null],
      [{ ownerPartyId: PROPERTY, level: 'OWNER' }, NORA],
      [{ ownerPartyId: NORA, level: 'PROPERTY' }, NORA],
    ];
    for (const [overrides, ownerPartyId] of cases) {
      const answer = view(f, { ownerPartyId, overrides });
      const { client: de, calls } = client(json(200, answer));
      await expect(getTaxYear(de, PROPERTY, YEAR, ownerPartyId)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
      reached.push(...calls);
    }
  });
});

const header = (call: Call | undefined, name: string) => call?.headers.get(name) ?? null;
const bodyOf = (call: Call | undefined): unknown => JSON.parse(call?.body ?? 'null');
const SOURCE = { sourceType: 'TRANSACTION_SPLIT', sourceId: SPLIT_REPAIR, sourcePosition: null };

describe('the classifications of a source (rule 7)', () => {
  it('the single read keeps its ETag for If-Match; the history is the source’s; each review step sends If-Match (test 6)', async () => {
    const one = classification(f);
    const { client: de, calls } = client(
      json(200, one, { etag: '"3"' }),
      json(200, { items: [classification(f, { id: CLASSIFICATION, version: 1 }), one] }),
      json(200, { ...one, version: 4 }),
      json(200, { ...one, version: 4 }),
      json(200, one),
    );
    const read = await getTaxClassification(de, CLASSIFICATION);
    expect(read).toEqual({ classification: one, ifMatch: '"3"' });
    expect(await listClassificationHistory(de, SOURCE)).toHaveLength(2);
    expect(await reviewTaxClassification(de, read, { kind: 'confirm' })).toBe(true);
    expect(await reviewTaxClassification(de, read, { kind: 'advisor-confirm', body: { advisorPartyId: NORA } })).toBe(true);
    expect(await reviewTaxClassification(de, read, { kind: 'mark-needs-review', body: { reason: 'Rechnung fehlt' } })).toBe(false);
    expect(calls.map(request)).toEqual([
      { method: 'GET', path: `/api/v1/tax-classifications/${CLASSIFICATION}`, search: '' },
      { method: 'GET', path: '/api/v1/tax-classifications', search: `?sourceType=TRANSACTION_SPLIT&sourceId=${SPLIT_REPAIR}` },
      { method: 'POST', path: `/api/v1/tax-classifications/${CLASSIFICATION}/confirm`, search: '' },
      { method: 'POST', path: `/api/v1/tax-classifications/${CLASSIFICATION}/advisor-confirm`, search: '' },
      { method: 'POST', path: `/api/v1/tax-classifications/${CLASSIFICATION}/mark-needs-review`, search: '' },
    ]);
    expect(calls.slice(2).map((c) => header(c, 'if-match'))).toEqual(['"3"', '"3"', '"3"']);
    expect(calls.slice(2).map(bodyOf)).toEqual([{}, { advisorPartyId: NORA }, { reason: 'Rechnung fehlt' }]);
    expect(calls.map((c) => header(c, 'idempotency-key'))).toEqual([null, null, null, null, null]);
    reached.push(...calls);
  });

  it('„Neu einordnen“ sends its Idempotency-Key and no If-Match; another classification or source is refused (test 10)', async () => {
    const body = {
      sourceType: 'TRANSACTION_SPLIT' as const,
      sourceId: SPLIT_REPAIR,
      taxCategory: 'MAINTENANCE' as const,
      treatment: 'DEDUCTIBLE' as const,
      supersedes: CLASSIFICATION,
    };
    const { client: de, calls } = client(
      json(201, classification(f)),
      json(200, classification(f, { id: ACKNOWLEDGEMENT })),
      json(200, { items: [classification(f, { sourceId: PROPERTY })] }),
      json(201, classification(f, { sourcePosition: 2 })),
    );
    await createTaxClassification(de, body, 'key-1');
    expect(header(calls[0], 'idempotency-key')).toBe('key-1');
    expect(header(calls[0], 'if-match')).toBeNull();
    expect(bodyOf(calls[0])).toEqual(body);
    await expect(getTaxClassification(de, CLASSIFICATION)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(listClassificationHistory(de, SOURCE)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    await expect(createTaxClassification(de, body, 'key-2')).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    reached.push(...calls);
  });
});

describe('the acknowledgements of a year (rule 8)', () => {
  it('the list, „Zur Kenntnis nehmen“ with its key and the entry’s values as given, „Zurücknehmen“ with If-Match (tests 6 and 7)', async () => {
    const active = acknowledgement(f);
    const { client: de, calls } = client(
      json(200, { items: [active] }),
      json(201, active),
      json(200, active),
      json(200, { ...active, status: 'WITHDRAWN', version: 2 }),
      json(200, { items: [acknowledgement(f, { year: YEAR - 1 })] }),
    );
    expect(await listAcknowledgements(de, PROPERTY, YEAR)).toEqual([active]);
    const body = { auditRecordId: AUDIT_RECORD, kind: 'RENT_DUE_DAYS_AMENDED' as const, expectedFingerprint: FINGERPRINT, reason: 'Gesehen' };
    expect(await acknowledgeChange(de, PROPERTY, YEAR, body, 'key-a')).toBe(true);
    expect(await acknowledgeChange(de, PROPERTY, YEAR, body, 'key-a')).toBe(false);
    expect(await withdrawAcknowledgement(de, active, { reason: 'Irrtum' })).toBe(true);
    await expect(listAcknowledgements(de, PROPERTY, YEAR)).rejects.toMatchObject({ code: CLIENT_CODES.unexpected });
    const ack = `/api/v1/property-references/${PROPERTY}/tax-years/${YEAR}/acknowledgements`;
    expect(calls.map(request).map((r) => `${r.method} ${r.path}`)).toEqual([
      `GET ${ack}`,
      `POST ${ack}`,
      `POST ${ack}`,
      `POST ${ack}/${ACKNOWLEDGEMENT}/withdraw`,
      `GET ${ack}`,
    ]);
    expect(calls[1]?.body).toBe(JSON.stringify(body));
    expect([header(calls[1], 'idempotency-key'), header(calls[1], 'if-match')]).toEqual(['key-a', null]);
    expect([header(calls[3], 'if-match'), bodyOf(calls[3])]).toEqual(['"1"', { reason: 'Irrtum' }]);
    reached.push(...calls);
  });
});

describe('the integration gate (test 9)', () => {
  afterAll(() => {
    reached.length = 0;
  });

  it('every request reaches a route of USED_ROUTES, every route of „Steuern“ there is used, and none is an AfA route', () => {
    const routes = reached.map(routeOf);
    expect(routes).not.toContain(undefined);
    const steuern = USED_ROUTES.filter(([, path]) => isSteuernRoute(path)).map(([method, path]) => `${method} ${path}`);
    expect(new Set(routes)).toEqual(new Set(steuern));
    expect(steuern).toEqual([
      'GET /api/v1/property-references/:propertyReferenceId/tax-years/:year',
      'GET /api/v1/tax-classifications',
      'POST /api/v1/tax-classifications',
      'GET /api/v1/tax-classifications/:classificationId',
      'POST /api/v1/tax-classifications/:classificationId/confirm',
      'POST /api/v1/tax-classifications/:classificationId/advisor-confirm',
      'POST /api/v1/tax-classifications/:classificationId/mark-needs-review',
      'GET /api/v1/property-references/:propertyReferenceId/tax-years/:year/acknowledgements',
      'POST /api/v1/property-references/:propertyReferenceId/tax-years/:year/acknowledgements',
      'POST /api/v1/property-references/:propertyReferenceId/tax-years/:year/acknowledgements/:acknowledgementId/withdraw',
    ]);
    expect(steuern.filter((route) => AFA.test(route))).toEqual([]);
    // VC-X-131: no AfA route anywhere in USED_ROUTES (the Erwerbe gate asserts the same, api/acquisitions.test.ts).
    expect(USED_ROUTES.filter(([, path]) => AFA.test(path))).toEqual([]);
  });
});
