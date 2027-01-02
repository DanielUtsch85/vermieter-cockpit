import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { appForInventory, listRoutes, type InventoryRoute } from './api/route-inventory.js';
import { countedApp, fill, key, UUID, valueOf } from './api/route-walk.test-support.js';
import { querySchemaKeys, schemaFieldPaths } from './api/schema-fields.test-support.js';
import type * as Validation from './api/validation.js';
import { asBeforeVcX117, rerecordVcX117, RERECORD_VC_X117, sha256, VC_X117_MARK, withoutMark } from './vc-x-117-goldens.test-support.js';

/** The schemas `readBody` and `readQuery` were called with, by method and path as sent (VC-X-66, schema fields). */
const seen = vi.hoisted(() => ({ body: new Map<string, Set<unknown>>(), query: new Map<string, Set<unknown>>() }));
vi.mock('./api/validation.js', async (importOriginal) => {
  const original = await importOriginal<typeof Validation>();
  const note = (map: Map<string, Set<unknown>>, schema: unknown, req: { method: string; originalUrl: string }) => {
    const at = `${req.method} ${req.originalUrl.split('?')[0] as string}`;
    map.set(at, (map.get(at) ?? new Set()).add(schema));
  };
  return {
    ...original,
    readBody: (...args: Parameters<typeof original.readBody>) => {
      note(seen.body, args[0], args[1]);
      return original.readBody(...args);
    },
    readQuery: (...args: Parameters<typeof original.readQuery>) => {
      note(seen.query, args[0], args[1]);
      return original.readQuery(...args);
    },
  };
});

/**
 * VC-X-65 (Zod 3 → 4): every accepted and refused input of every route answers as before the upgrade, byte for byte.
 *
 * `before-vc-x-65.json` was recorded by this file on main b97f2d7 (Zod 3.25.76) with `VC_X65_RECORD_BEFORE=1`. No
 * database: the app runs with every command rejecting and counted (the walk of VC-X-61 and VC-X-69), so an input the
 * route accepts reaches its command (`500`) and the command's arguments are recorded beside the answer.
 *
 * Bodies (the 91 JSON commands): from `{}`, every field an answer names is set to each value of a fixed list (wrong
 * types, `null`, arrays, objects, unknown fields, dates, ids, amounts with bad scale, sign, currency, number) and then to
 * each candidate string of the record (the upper-case literals of the sources on b97f2d7, for enumerations); the value
 * that leaves the fewest errors is kept and the walk goes on, so nested objects and arrays are reached, until the
 * command runs or nothing improves. Then every field of the last body is set to each fixed value once more, and an
 * unknown field is put into every object of it. Queries (every GET): each parameter name of §58W's catalogue with
 * probe values; the names a route knows are then sent with every value of a fixed list, alone and all at once.
 *
 * Each route's requests and answers (status, raw text, the command's arguments) are hashed in order; the record keeps
 * the hash, the number of requests, the first and the last answer, so a difference names the route. Instants and today's
 * date are marked. Synthetic values only.
 *
 * VC-X-147 (§59J amendment of 2026-12-27, question 1: `movablePartShare` required on a new cost classification) wrote the
 * entry of `POST …/costs/{costId}/classifications` again, by this walk with the record's candidates; every other entry is
 * the record of b97f2d7. The candidates hold neither `SHARED` nor `PROPERTY_ONLY`, so the walk now ends on `400`
 * `movablePartShare REQUIRED`; the accepted bodies are tested in `api/acquisition-cost-classifications.test.ts`.
 */
const golden = join(dirname(fileURLToPath(import.meta.url)), 'error-answers-golden', 'before-vc-x-65.json');
const RECORD = process.env['VC_X65_RECORD_BEFORE'] === '1';
/**
 * VC-X-66 (Express 4 → 5; review hint on #324): the fields the schemas know but the walk above did not end on, each at
 * every fixed value, on the walk's last body; and the query keys a schema knows that the catalogue walk did not find.
 * Recorded by this file on main 5abb3f1 (Express 4.22.3) with `VC_X66_RECORD_BEFORE=1`, in a file of its own, so the
 * record of VC-X-65 stays as it is. VC-X-81 (§30.1A) wrote it again (the whole file run, `VC_X66_EXPRESS=4.22.3`): it
 * differs only in the three routes that gained the query key `rentAllocation` (`GET /transactions`, the
 * PropertyReference's list, `GET /exports/transactions.csv`): the key among `known` and `paths`, and those routes'
 * request count and hash; every other route and every body is the earlier record. VC-X-87 (§37.1, Issue #439) wrote it
 * again the same way: it differs only in `GET /rent-reconciliations`, which gained the query key `mreWriteBackState`.
 * VC-X-101 (§59H) wrote it again the same way: it differs only in the create and the amend of a depreciation asset, which
 * gained the item field `role` (`items.0.role` among `paths`, and those routes' request count and hash). VC-X-56 (§58M
 * Amendment) wrote it again the same way: it differs only in `POST /tax-classifications`, which gained the body field
 * `itemized` (among `paths`, and the route's request count and hash). VC-X-111 (§59I amendment) wrote it again the same
 * way: it differs only in the create and the amend of a depreciation asset, which gained the entry field
 * `confirmedRelease` (its eight paths among `paths`, and those routes' request count and hash). VC-X-138 (§58B Amendment
 * of 2026-12-26) wrote it again the same way: it differs only in `POST /tax-classifications`, which gained the body field
 * `anschaffungsnaheExtension` (among `paths`, and the route's request count and hash). VC-X-147 (§59J amendment of
 * 2026-12-27) wrote it again the same way: it differs only in `POST …/costs/{costId}/classifications`, which gained the
 * required body field `movablePartShare` (among `paths`, and the route's request count, hash and answers). VC-X-138
 * Part 2 (§58B Amendment of 2026-12-27) wrote it again the same way: it differs only in `POST /tax-classifications`,
 * whose body field `anschaffungsnaheExtension` became `anschaffungsnaheTreatment` and `anschaffungsnaheExclusionReason`
 * (among `paths`, and the route's request count and hash). VC-X-31 (§26.2A) wrote it again the same way: it differs
 * only in `POST …/ownership-changes`, which gained the item field `create.<i>.acquisitionId` (among `paths`, and the
 * route's request count and hash). VC-X-154 (§59I amendment of 2026-12-29) wrote it again the same way: it differs only
 * in the create and the amend of a depreciation asset, which gained the field `confirmedRelease.switchYearForecast` (its
 * path among `paths`, and those routes' request count and hash).
 *
 * VC-X-117 (api-design.md §90A, decided question 7: a text outside a fixed list is `INVALID_ENUM`) wrote both records
 * again only for the entries whose field codes moved (`VC_X117_RERECORD=1`, then Prettier): in `before-vc-x-65.json` 18
 * bodies and 27 queries, in `schema-fields-before-vc-x-66.json` 14 bodies and 4 queries; every other entry is the
 * earlier record. Each changed entry carries `vcX117Before`, its hash before, and on every run the route's answers read
 * back as before (`asBeforeVcX117`: `INVALID_ENUM` as `INVALID_FORMAT`, `lettingEnd` excepted) must hash to it: the entry
 * differs in nothing but the code.
 */
const schemaGolden = join(dirname(fileURLToPath(import.meta.url)), 'error-answers-golden', 'schema-fields-before-vc-x-66.json');
const RECORD_SCHEMA = process.env['VC_X66_RECORD_BEFORE'] === '1';
/** A file to write every request and answer to, for finding a difference (not committed). */
const DUMP = process.env['VC_X65_DUMP'];

const TENANT = '6512f0c2a1b2c3d4e5f60a61';
/**
 * GET routes added after both records: §32.6 (#369), tested in `api/imports.test.ts` and `bank-import.e2e.test.ts`; §37.7
 * (#364), tested in `api/rent-reconciliations.test.ts`; §37.8 (#440), tested in `api/rent-month-terms.test.ts`; §37.10
 * (VC-X-97), tested in `api/rent-tenant-history.test.ts`; §37.11 (VC-X-98), tested in `api/mre-properties.test.ts`; §37.12
 * (VC-X-100), tested in `mre-rent-notice-send.e2e.test.ts`; §37.13 (VC-X-103), tested in `api/mre-tenant-lease.test.ts`;
 * §58V amendment of 2026-12-22, rule 7 (VC-X-115), tested in `api/loans.test.ts` and `loan-letting-ended-review.e2e.test.ts`;
 * §59J amendment of 2026-12-27 (VC-X-147), the purchase-part confirmations, tested in
 * `api/purchase-part-confirmations.test.ts`; the §59I amendment of 2026-12-29 (VC-X-155), the entry sheet, tested in
 * `api/depreciation-entry-sheet.test.ts`; §58ZA (VC-X-134), the use statements, tested in `api/use-statements.test.ts`; the
 * §59H amendment of 2027-01-01 (VC-X-158), the documented classifications of later items, tested in
 * `api/later-item-classifications.test.ts`; the history of a Loan's borrowers (VC-X-149),
 * tested in `api/loan-borrower-changes.test.ts` and `loan-borrower-history.e2e.test.ts`. In inventory order.
 */
const ADDED_SINCE_RECORD = [
  '/api/v1/acquisitions/:acquisitionId/purchase-part-confirmations',
  '/api/v1/depreciation-assets/:assetId/later-item-classifications',
  '/api/v1/depreciation-assets/:assetId/shorter-life-entries/:acquisitionId/entry-sheet.md',
  '/api/v1/imports',
  '/api/v1/loans/:loanId/borrower-changes',
  '/api/v1/loans/:loanId/reviews/letting-ended',
  '/api/v1/mre-lease-drifts',
  '/api/v1/mre-properties/:mrePropertyId',
  '/api/v1/mre-rent-notices/sending',
  '/api/v1/mre-tenants/:mreTenantId/lease',
  '/api/v1/property-references/:propertyReferenceId/use-statements',
  '/api/v1/rent-reconciliations/months/:month',
  '/api/v1/rent-reconciliations/tenants',
  '/api/v1/rent-reconciliations/tenants/:mreTenantId/history',
  '/api/v1/rent-reconciliations/terms/:mreTenantId',
];
const EXEMPT_BODY = ['/api/v1/imports/bank-transactions'];
/**
 * JSON commands added after both records: §37.11's amend (VC-X-98), tested in `api/mre-properties.test.ts`; §37.12's send
 * (VC-X-100), tested in `mre-rent-notice-send.e2e.test.ts`; §37.13's lease amend (VC-X-103) and drift check, tested
 * in `api/mre-tenant-lease.test.ts`; §37.15's acknowledgement of a returned rent (VC-X-137), tested in
 * `api/body-fields.test.ts` and `rent-chargeback.e2e.test.ts`; the §59J amendment's confirm and withdraw (VC-X-147),
 * tested in `api/purchase-part-confirmations.test.ts` and `infrastructure/postgres/purchase-part-confirmation.test.ts`;
 * §58ZA's create and void of a use statement (VC-X-134), tested in `api/use-statements.test.ts` and
 * `use-statement-repository.test.ts`; the §59H amendment's record and withdraw (VC-X-158), tested in
 * `api/later-item-classifications.test.ts` and `infrastructure/postgres/later-item-classification.test.ts`; the change and the void of a
 * Loan's borrowers (VC-X-149), tested in `api/loan-borrower-changes.test.ts` and `loan-borrower-history.e2e.test.ts`.
 */
const ADDED_COMMANDS_SINCE_RECORD = [
  '/api/v1/acquisitions/:acquisitionId/purchase-part-confirmations',
  '/api/v1/acquisitions/:acquisitionId/purchase-part-confirmations/:confirmationId/withdraw',
  '/api/v1/depreciation-assets/:assetId/later-item-classifications',
  '/api/v1/depreciation-assets/:assetId/later-item-classifications/:laterItemClassificationId/withdraw',
  '/api/v1/loans/:loanId/borrower-changes',
  '/api/v1/loans/:loanId/borrower-changes/:borrowerPeriodId/void',
  '/api/v1/mre-properties/:mrePropertyId/amend',
  '/api/v1/mre-rent-notices/send',
  '/api/v1/mre-tenants/:mreTenantId/lease/amend',
  '/api/v1/mre-tenants/:mreTenantId/lease/drift-checked',
  '/api/v1/property-references/:propertyReferenceId/use-statements',
  '/api/v1/rent-reconciliations/:reconciliationId/acknowledge-return',
  '/api/v1/use-statements/:statementId/void',
];
const EXEMPT_QUERY = ['/health/live', '/health/ready'];

/** The required parameters of the routes that have any, at valid values (as in `api/query-parameters.test.ts`). */
const REQUIRED: Readonly<Record<string, string>> = {
  'GET /api/v1/loans/:loanId/payment-proposal': `transactionId=${UUID}`,
  'GET /api/v1/loans/:loanId/payments': 'year=2027',
  'GET /api/v1/property-references/:propertyReferenceId/tax-meanings': 'year=2027',
  'GET /api/v1/rent-reconciliations/split-proposal': `transactionId=${UUID}&mreTenantId=${TENANT}&mreRentTerm=2027010100`,
  'GET /api/v1/rental-contract-references': `mreTenantId=${TENANT}`,
  'GET /api/v1/tax-classifications': `sourceType=TRANSACTION_SPLIT&sourceId=${UUID}`,
  'GET /api/v1/transactions/:transactionId/settlement-proposal': `statementId=${UUID}`,
};

/** §58W's parameter catalogue (the route table), every name once, and a few names no route knows. */
const QUERY_NAMES = [
  'accountType',
  'acquisitionCostId',
  'acquisitionId',
  'administratorPartyId',
  'asOf',
  'bookingDateFrom',
  'bookingDateTo',
  'checkMre',
  'counting',
  'current',
  'dialect',
  'externalId',
  'externalReferenceState',
  'externalSystem',
  'financialAccountId',
  'financialCategoryCode',
  'financialYear',
  'from',
  'holdingFinancialAccountId',
  'loanId',
  'mreRentTerm',
  'mreTenantId',
  'name',
  'origin',
  'ownerPartyId',
  'page',
  'pageSize',
  'partyId',
  'partyType',
  'perProperty',
  'propertyReferenceId',
  'provenance',
  'purpose',
  'reviewState',
  'reviewable',
  'rows',
  'sourceId',
  'sourcePosition',
  'sourceType',
  'state',
  'statementId',
  'status',
  'taxCategory',
  'to',
  'transactionId',
  'year',
  'include',
  'sort',
];

/** Probe values: a name is known to a route when one of them answers otherwise than an unknown name. */
const PROBES = ['', 'x', '1', '2027', UUID, 'true', 'ACTIVE', '2027-01-15', 'null', TENANT, '2027010100', 'TRANSACTION_SPLIT'];

/** The values every known parameter is sent with. */
const QUERY_VALUES = [
  ...PROBES,
  ' ',
  '0',
  '-1',
  '1.5',
  '2',
  '50',
  '199',
  '200',
  '201',
  '999999',
  '1000000',
  '1000001',
  '1e3',
  '0x10',
  ' 1',
  'Infinity',
  'NaN',
  'false',
  'TRUE',
  'yes',
  '2027-02-30',
  '2027-13-01',
  '27-01-15',
  '2027-01-15T00:00:00Z',
  '1999',
  '9999',
  '10000',
  'not-an-id',
  UUID.toUpperCase(),
  `${UUID},${UUID}`,
  'ACTIVE,CLOSED',
  'ACTIVE,',
  ',',
  'ACTIVE,ACTIVE',
  'CLOSED',
  'VOIDED',
  'DRAFT',
  'CONFIRMED',
  'CANCELLED',
  'PERSON',
  'ORGANIZATION',
  'IMPORTED',
  'MANUAL',
  'OPEN',
  'RESOLVED',
  'WITHDRAWN',
  'CURRENT',
  'SUPERSEDED',
  'BANK_ACCOUNT',
  'CASH',
  'MRE',
  'ALL',
  'DETAIL',
  'SUMMARY',
  'EXCEL_DE',
  'RFC4180',
  'a%2Cb',
  'ä',
];

const MONEY = (amount: unknown, currency: unknown = 'EUR') => ({ amount, currency });
/** The values every body field is set to. */
const BODY_VALUES: unknown[] = [
  'x',
  '',
  1,
  0,
  -1,
  1.5,
  2027,
  1e21,
  true,
  false,
  null,
  [],
  {},
  [{}],
  ['x'],
  [UUID],
  { zzz: 1 },
  [{ zzz: 1 }],
  '2027-01-15',
  '2027-01-01',
  '2027-02-30',
  '2027-01-15T00:00:00Z',
  '2027',
  '2027-01',
  UUID,
  'not-an-id',
  TENANT,
  '2027010100',
  '1',
  '0.5',
  '1/2',
  '1/1',
  '100.00',
  'a'.repeat(64),
  '0'.repeat(64),
  MONEY('100.00'),
  MONEY('0.00'),
  MONEY('1.005'),
  MONEY('-1.00'),
  MONEY(100),
  MONEY('abc'),
  MONEY('100.00', 'USD'),
  MONEY('100.00', 'eur'),
  MONEY('99999999999999999999.00'),
  { amount: '100.00' },
  { currency: 'EUR' },
  { ...MONEY('100.00'), zzz: 1 },
  { ...MONEY('1.005'), zzz: 1 },
  { ...MONEY(100), zzz: 1 },
  [{ day: 1, from: '2027-01-01' }],
  // Lengths, ranges and counts around the bounds the schemas use (a trimmed text, a position, a month, a year).
  '  ',
  'x'.repeat(201),
  'x'.repeat(2001),
  'x'.repeat(10001),
  12.5,
  13,
  40.5,
  1001,
  1000.5,
  1899,
  2200.5,
  -0.5,
  Array.from({ length: 11 }, () => 'x'),
  Array.from({ length: 11 }, () => UUID),
  // Over a bound with wrong elements: Zod 4 stops an array at its maximum, Zod 3 also checked every element.
  Array.from({ length: 11 }, () => 1),
  Array.from({ length: 51 }, () => ({})),
  Array.from({ length: 51 }, () => 'x'),
  [1],
  [null],
  [UUID, UUID],
];

/** The body or query value of a path: `a.0.b` sets `a[0].b`, creating arrays for numeric segments. */
function setAt(body: unknown, path: string, value: unknown): unknown {
  const root = structuredClone(body) as Record<string, unknown>;
  const parts = path.split('.');
  let at: Record<string, unknown> = root;
  parts.forEach((part, i) => {
    if (i === parts.length - 1) {
      at[part] = structuredClone(value);
      return;
    }
    const next = at[part];
    if (typeof next !== 'object' || next === null) at[part] = /^\d+$/.test(parts[i + 1] as string) ? [] : {};
    at = at[part] as Record<string, unknown>;
  });
  return root;
}

/** Every leaf path of a body (an empty object or array is a leaf), and every object path ('' the body itself). */
function pathsOf(value: unknown, at = ''): { leaves: string[]; objects: string[] } {
  const out = { leaves: [] as string[], objects: [] as string[] };
  const join = (k: string) => (at === '' ? k : `${at}.${k}`);
  if (Array.isArray(value) && value.length > 0) value.forEach((item, i) => merge(out, pathsOf(item, join(String(i)))));
  else if (typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length > 0) {
    out.objects.push(at);
    for (const [k, v] of Object.entries(value)) merge(out, pathsOf(v, join(k)));
  } else if (at !== '') out.leaves.push(at);
  return out;
}
function merge(into: { leaves: string[]; objects: string[] }, from: { leaves: string[]; objects: string[] }) {
  into.leaves.push(...from.leaves);
  into.objects.push(...from.objects);
}

const today = new Date().toISOString().slice(0, 10);
/**
 * The dates this walk sends itself (`2027-01-01`, `2027-01-15`, …). On a day equal to one of them, an answer that echoes
 * the value is not today's date: marking it would change the record on that day alone (the walk was red on 2027-01-01).
 */
const SENT_DATES = new Set(readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\d{4}-\d{2}-\d{2}/g) ?? []);
/** Instants and today's date marked, so a record stays valid on another day. */
const normalize = (text: string) => {
  const instants = text.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})/g, '<instant>');
  return SENT_DATES.has(today) ? instants : instants.replaceAll(today, '<today>');
};

type Recorded = { requests: number; sha256: string; first: string; last: string; known?: string[]; paths?: string[]; vcX117Before?: string };

/** VC-X-117: the hash of each route's answers read as before (`asBeforeVcX117`), by route, of the walk that ran last. */
const beforeHashes = new Map<string, string>();
/**
 * VC-X-117: a route answers as recorded, and its answers read as before VC-X-117 hash to the record before it (the entry's
 * `vcX117Before`, or its own hash where the entry was not written again): it differs in nothing but the code.
 */
function expectAsRecorded(now: Readonly<Record<string, Recorded>>, recorded: Readonly<Record<string, Recorded>> | undefined) {
  expect(Object.keys(now)).toEqual(Object.keys(recorded ?? {}));
  for (const [route, answered] of Object.entries(now)) {
    const entry = recorded?.[route];
    expect(answered, route).toEqual(withoutMark(entry));
    expect(beforeHashes.get(route), `${route} before VC-X-117`).toBe(entry?.[VC_X117_MARK] ?? entry?.sha256);
  }
}
/** VC-X-117 (`VC_X117_RERECORD=1`): writes again only the entries whose codes moved, marked (`rerecordVcX117`). */
const rerecorded = (now: Readonly<Record<string, Recorded>>, recorded: Readonly<Record<string, Recorded>>) =>
  rerecordVcX117(now, recorded, (route) => beforeHashes.get(route));
type Golden = { zod: string; candidates: string[]; bodies: Record<string, Recorded>; queries: Record<string, Recorded> };

/** The upper-case string literals of the sources (enumeration candidates), harvested at the record only. */
function harvestCandidates(): string[] {
  const src = dirname(fileURLToPath(import.meta.url));
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.ts') && !entry.name.includes('.test'))
        for (const m of readFileSync(path, 'utf8').matchAll(/'([A-Z][A-Z0-9_]+)'/g)) found.add(m[1] as string);
    }
  };
  walk(src);
  return [...found].sort();
}

const before: Golden | undefined = RECORD ? undefined : (JSON.parse(readFileSync(golden, 'utf8')) as Golden);
const candidates = before?.candidates ?? harvestCandidates();

const { calls, raw, start, stop } = countedApp();
beforeAll(start);
afterAll(stop);
const routes = listRoutes(appForInventory());
const dump: string[] = [];

/** One route's log: every request and its answer, hashed in order. */
class Log {
  readonly lines: string[] = [];
  constructor(readonly route: string) {}
  add(request: string, status: number, text: string, args?: string) {
    this.lines.push(normalize(`${request} -> ${status} ${text}${args === undefined ? '' : ` args=${args}`}`));
  }
  done(first: string, last: string, known?: string[], paths?: string[]): Recorded {
    if (DUMP !== undefined) dump.push(...this.lines.map((l) => `${this.route} ${l}`));
    const text = this.lines.join('\n');
    beforeHashes.set(this.route, sha256(asBeforeVcX117(text)));
    return {
      requests: this.lines.length,
      sha256: sha256(text),
      first: normalize(first),
      last: normalize(last),
      ...(known === undefined ? {} : { known }),
      ...(paths === undefined ? {} : { paths }),
    };
  }
}

type Probe = { status: number; text: string; errors: number; fields: string[] };
const parse = (status: number, text: string): Probe => {
  const fields = text.startsWith('{') ? ((JSON.parse(text) as { error?: { details?: { fields?: { field: string }[] } } }).error?.details?.fields ?? []) : [];
  // A request that reached its command (500 after the checks) counts as better than any refusal.
  return { status, text, errors: status === 500 ? -1 : fields.length, fields: fields.map((f) => f.field) };
};

/** Sends one request alone and records the command's arguments when it reached one. */
async function sequential(log: Log, method: string, url: string, body?: unknown): Promise<Probe> {
  calls.length = 0;
  const { status, text } = await raw(method, url, body === undefined ? undefined : JSON.stringify(body));
  const args = calls.length === 0 ? undefined : JSON.stringify(calls, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));
  log.add(`${method} ${url} ${body === undefined ? '' : JSON.stringify(body)}`, status, text, args);
  return parse(status, text);
}

/** Sends many requests at once (no arguments recorded: calls of parallel requests cannot be told apart). */
async function parallel(log: Log, method: string, requests: { url: string; body?: unknown }[]): Promise<Probe[]> {
  const out: Probe[] = [];
  for (let i = 0; i < requests.length; i += 32) {
    const chunk = requests.slice(i, i + 32);
    const answers = await Promise.all(chunk.map((r) => raw(method, r.url, r.body === undefined ? undefined : JSON.stringify(r.body))));
    answers.forEach((a, j) => {
      const r = chunk[j] as { url: string; body?: unknown };
      log.add(`${method} ${r.url} ${r.body === undefined ? '' : JSON.stringify(r.body)}`, a.status, a.text);
      out.push(parse(a.status, a.text));
    });
  }
  calls.length = 0;
  return out;
}

/**
 * The index of the probe to keep for `field`, or -1: the one with the fewest errors among those that leave nothing at or
 * under the field, if it is better than `current`; else (once per field, `deeper`) the first that clears the field with
 * as many errors as before, or the first that leaves the field itself without an error but names fields under it (an
 * object or array whose own fields the walk then reaches).
 */
function best(probes: Probe[], current: Probe, field: string, deeper: Set<string>): number {
  let at = -1;
  probes.forEach((p, i) => {
    const under = p.fields.some((f) => f === field || f.startsWith(`${field}.`));
    if (!under && p.errors < (at === -1 ? current.errors : (probes[at] as Probe).errors)) at = i;
  });
  if (at !== -1 || deeper.has(field)) return at;
  deeper.add(field);
  // Once per field: a value that clears the field as many errors as before (the next required field shows) counts too.
  at = probes.findIndex((p) => p.errors === current.errors && !p.fields.some((f) => f === field || f.startsWith(`${field}.`)));
  if (at !== -1) return at;
  return probes.findIndex((p) => p.status !== 500 && !p.fields.includes(field) && p.fields.some((f) => f.startsWith(`${field}.`)));
}

/** Bodies an amend starts from when `{}` is refused as empty (`(body)` REQUIRED): one field each. */
const SEEDS: unknown[] = [{ description: 'x' }, { displayName: 'x' }, { notes: 'x' }, { name: 'x' }, { reason: 'x' }];

async function walkBody(r: InventoryRoute): Promise<Recorded> {
  const log = new Log(key(r));
  const url = fill(r.path, valueOf);
  let body: unknown = {};
  let current = await sequential(log, r.method, url, body);
  const first = current.text;
  for (const shape of [[], { zzz: 1 }, { zzz: 1, yyy: 2 }]) await sequential(log, r.method, url, shape);
  // A field no value improves is not tried again (each candidate sweep is a thousand requests).
  const hopeless = new Set<string>();
  const deeper = new Set<string>();
  if (current.fields.length === 1 && current.fields[0] === '(body)') {
    const seeds = SEEDS.map((seed) => ({ url, body: seed }));
    const at = best(await parallel(log, r.method, seeds), current, '(body)', deeper);
    if (at !== -1) {
      body = seeds[at]?.body;
      current = await sequential(log, r.method, url, body);
    }
  }
  for (let round = 0; round < 60 && current.status !== 500; round++) {
    const fields = [...new Set(current.fields)].filter((f) => f !== '(body)' && !f.endsWith('zzz') && !hopeless.has(f));
    let improved = false;
    for (const field of fields) {
      const fixed = BODY_VALUES.map((v) => ({ url, body: setAt(body, field, v) }));
      let probes = await parallel(log, r.method, fixed);
      let at = best(probes, current, field, deeper);
      let chosen = at === -1 ? undefined : fixed[at]?.body;
      if (chosen === undefined) {
        const named = candidates.map((v) => ({ url, body: setAt(body, field, v) }));
        probes = await parallel(log, r.method, named);
        at = best(probes, current, field, deeper);
        chosen = at === -1 ? undefined : named[at]?.body;
      }
      if (chosen !== undefined) {
        body = chosen;
        current = await sequential(log, r.method, url, body);
        improved = true;
        break;
      }
      hopeless.add(field);
    }
    if (!improved) break;
  }
  // The last body, every field at every fixed value, and an unknown field in every object.
  const { leaves, objects } = pathsOf(body);
  for (const leaf of leaves)
    await parallel(
      log,
      r.method,
      BODY_VALUES.map((v) => ({ url, body: setAt(body, leaf, v) })),
    );
  for (const object of objects) await sequential(log, r.method, url, setAt(body, object === '' ? 'zzz' : `${object}.zzz`, 1));
  const last = await sequential(log, r.method, url, body);
  lastBodies.set(key(r), body);
  return log.done(first, `${JSON.stringify(body)} -> ${last.status} ${last.text}`);
}

/** The last body of each route's walk and the query names the walk found known (for the schema fields of VC-X-66). */
const lastBodies = new Map<string, unknown>();
const knownNames = new Map<string, string[]>();

/** The schemas a route was read with (`readBody` or `readQuery`), as the walk sent it. */
function schemasOf(map: Map<string, Set<unknown>>, r: InventoryRoute): z.ZodType[] {
  return [...(map.get(`${r.method} ${fill(r.path, valueOf)}`) ?? [])] as z.ZodType[];
}

/** VC-X-66: every field a body schema knows that is not a leaf of the walk's last body, at every fixed value. */
async function walkSchemaFields(r: InventoryRoute): Promise<Recorded> {
  const log = new Log(key(r));
  const url = fill(r.path, valueOf);
  const body = lastBodies.get(key(r)) ?? {};
  const leaves = new Set(pathsOf(body).leaves);
  const paths = [...new Set(schemasOf(seen.body, r).flatMap((schema) => schemaFieldPaths(schema)))].filter((p) => !leaves.has(p));
  const first = await sequential(log, r.method, url, body);
  for (const path of paths)
    await parallel(
      log,
      r.method,
      BODY_VALUES.map((v) => ({ url, body: setAt(body, path, v) })),
    );
  const last = await sequential(log, r.method, url, body);
  return log.done(first.text, last.text, undefined, paths);
}

/** VC-X-66: every query key a schema knows that the catalogue walk did not find, at every value of the list. */
async function walkSchemaKeys(r: InventoryRoute): Promise<Recorded> {
  const log = new Log(key(r));
  const required = REQUIRED[key(r)];
  const base = fill(r.path, valueOf);
  const known = new Set(knownNames.get(key(r)) ?? []);
  const keys = [...new Set(schemasOf(seen.query, r).flatMap((schema) => querySchemaKeys(schema)))];
  const missing = keys.filter((k) => !known.has(k));
  const first = await sequential(log, r.method, required === undefined ? base : `${base}?${required}`);
  for (const name of missing) {
    const others = (required ?? '').split('&').filter((p) => p !== '' && !p.startsWith(`${name}=`));
    for (const v of QUERY_VALUES) await sequential(log, r.method, `${base}?${[...others, `${name}=${encodeURIComponent(v)}`].join('&')}`);
  }
  return log.done(first.text, first.text, keys, missing);
}

async function walkQuery(r: InventoryRoute): Promise<Recorded> {
  const log = new Log(key(r));
  const required = REQUIRED[key(r)];
  const base = fill(r.path, valueOf);
  const url = (query: string) => `${base}?${[required, query].filter((q) => q !== undefined && q !== '').join('&')}`;
  const first = await sequential(log, r.method, required === undefined ? base : url(''));
  await sequential(log, r.method, base);
  const known: string[] = [];
  for (const name of QUERY_NAMES) {
    if (required?.split('&').some((p) => p.startsWith(`${name}=`))) {
      known.push(name);
      continue;
    }
    // An unknown name is refused after the schema's own errors, in the order sent: `zzz` then the name. A known name
    // is checked by the schema (its error before `zzz`) or accepted (only `zzz`): either way the answer differs.
    const unknown = (await parallel(log, r.method, [{ url: url('zzz=1&yyyy=x') }]))[0] as Probe;
    const probes = await parallel(log, r.method, [{ url: url(`zzz=1&${name}=x`) }, ...PROBES.map((v) => ({ url: url(`${name}=${encodeURIComponent(v)}`) }))]);
    const asUnknown = unknown.text.replace('"yyyy"', JSON.stringify(name));
    if ((probes[0] as Probe).text !== asUnknown) {
      known.push(name);
      continue;
    }
    // Counter-check of the order rule: a probe the schema accepts also marks the name known.
    if (probes.slice(1).some((p) => p.status !== 400)) known.push(name);
  }
  for (const name of known) {
    const others = (required ?? '').split('&').filter((p) => p !== '' && !p.startsWith(`${name}=`));
    const at = (v: string) => `${base}?${[...others, `${name}=${encodeURIComponent(v)}`].join('&')}`;
    for (const v of QUERY_VALUES) await sequential(log, r.method, at(v));
    await sequential(log, r.method, `${base}?${others.join('&')}`);
  }
  for (const v of ['x', '', '0', '2027', 'ACTIVE']) await sequential(log, r.method, `${base}?${known.map((n) => `${n}=${encodeURIComponent(v)}`).join('&')}`);
  const last = await sequential(log, r.method, url('zzz=1&yyy=2'));
  knownNames.set(key(r), known);
  return log.done(first.text, last.text, known);
}

describe('every answer of every route is unchanged by Zod 4 (VC-X-65)', () => {
  const commandRoutes = routes.filter((r) => (r.method === 'POST' || r.method === 'PUT') && !EXEMPT_BODY.includes(r.path));
  const bodyRoutes = commandRoutes.filter((r) => !ADDED_COMMANDS_SINCE_RECORD.includes(r.path));
  const getRoutes = routes.filter((r) => r.method === 'GET' && !EXEMPT_QUERY.includes(r.path));
  const queryRoutes = getRoutes.filter((r) => !ADDED_SINCE_RECORD.includes(r.path));

  it('the walk covers the 91 JSON commands and the 80 GET routes of the inventory', () => {
    expect(bodyRoutes).toHaveLength(91);
    expect(queryRoutes).toHaveLength(80);
    expect(commandRoutes.filter((r) => !bodyRoutes.includes(r)).map((r) => r.path)).toEqual(ADDED_COMMANDS_SINCE_RECORD);
    // The GET routes left out (§32.6, #369; §37.7, #364) are exactly those the records do not hold.
    const recorded = Object.keys(before?.queries ?? {});
    expect(getRoutes.filter((r) => !recorded.includes(key(r))).map((r) => r.path)).toEqual(ADDED_SINCE_RECORD);
  });

  it('every body answers as recorded before the upgrade, byte for byte', { timeout: 600_000 }, async () => {
    const now: Record<string, Recorded> = {};
    for (const r of bodyRoutes) now[key(r)] = await walkBody(r);
    if (RECORD) {
      const record: Golden = { zod: process.env['VC_X65_ZOD'] ?? '', candidates, bodies: now, queries: {} };
      writeFileSync(golden, `${JSON.stringify(record, null, 2)}\n`);
    } else {
      if (RERECORD_VC_X117 && before !== undefined) {
        before.bodies = rerecorded(now, before.bodies);
        writeFileSync(golden, `${JSON.stringify(before, null, 2)}\n`);
      }
      expectAsRecorded(now, before?.bodies);
    }
  });

  it('every query answers as recorded before the upgrade, byte for byte', { timeout: 600_000 }, async () => {
    const now: Record<string, Recorded> = {};
    for (const r of queryRoutes) now[key(r)] = await walkQuery(r);
    if (DUMP !== undefined) writeFileSync(DUMP, `${dump.join('\n')}\n`);
    if (RECORD) {
      const record = JSON.parse(readFileSync(golden, 'utf8')) as Golden;
      writeFileSync(golden, `${JSON.stringify({ ...record, queries: now }, null, 2)}\n`);
    } else {
      if (RERECORD_VC_X117 && before !== undefined) {
        before.queries = rerecorded(now, before.queries);
        writeFileSync(golden, `${JSON.stringify(before, null, 2)}\n`);
      }
      expectAsRecorded(now, before?.queries);
    }
  });

  it('VC-X-66: every field and query key the schemas know answers as recorded before Express 5, byte for byte', { timeout: 600_000 }, async () => {
    const bodies: Record<string, Recorded> = {};
    for (const r of bodyRoutes) bodies[key(r)] = await walkSchemaFields(r);
    const queries: Record<string, Recorded> = {};
    for (const r of queryRoutes) queries[key(r)] = await walkSchemaKeys(r);
    if (RECORD_SCHEMA) {
      writeFileSync(schemaGolden, `${JSON.stringify({ express: process.env['VC_X66_EXPRESS'] ?? '', bodies, queries }, null, 2)}\n`);
      return;
    }
    const recorded = JSON.parse(readFileSync(schemaGolden, 'utf8')) as { express: string; bodies: Record<string, Recorded>; queries: Record<string, Recorded> };
    if (RERECORD_VC_X117) {
      // Each route's hash is of this walk: it ran after the walks above, and a body and a query route never share a key.
      recorded.bodies = rerecorded(bodies, recorded.bodies);
      recorded.queries = rerecorded(queries, recorded.queries);
      writeFileSync(schemaGolden, `${JSON.stringify(recorded, null, 2)}\n`);
    }
    expectAsRecorded(bodies, recorded.bodies);
    expectAsRecorded(queries, recorded.queries);
  });

  it('VC-X-66 counter-check: the schemas name fields no answer of the walk reached, and every route was read with a schema', () => {
    const recorded = JSON.parse(readFileSync(schemaGolden, 'utf8')) as { bodies: Record<string, Recorded>; queries: Record<string, Recorded> };
    expect(Object.values(recorded.bodies).filter((b) => (b.paths ?? []).length > 0).length).toBeGreaterThan(30);
    expect(recorded.bodies['POST /api/v1/acquisitions/:acquisitionId/costs']?.paths).toEqual(expect.arrayContaining(['sourceReferences']));
    expect(recorded.queries['GET /api/v1/transactions']?.known).toEqual(expect.arrayContaining(['page', 'pageSize', 'status']));
    expect(Object.keys(recorded.queries)).toHaveLength(80);
  });

  it('counter-check: the walk reached commands and refusals on many routes, and knows parameters on the lists', () => {
    const golden =
      before ?? (JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'error-answers-golden', 'before-vc-x-65.json'), 'utf8')) as Golden);
    const reached = Object.values(golden.bodies).filter((b) => / -> 500 /.test(b.last)).length;
    expect(reached).toBeGreaterThan(60);
    expect(Object.values(golden.bodies).filter((b) => b.first.startsWith('{"error":{"code":"VALIDATION_ERROR"')).length).toBeGreaterThan(60);
    expect(golden.queries['GET /api/v1/transactions']?.known).toEqual(expect.arrayContaining(['page', 'pageSize', 'status', 'provenance', 'bookingDateFrom']));
  });
});
