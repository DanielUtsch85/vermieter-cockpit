import {
  coverageOf,
  matchedTotalOf,
  type Coverage,
  type RentReturnHints,
  type RentTenantTermQueries,
  type ReturnHint,
} from '../domains/rent-reconciliation/index.js';
import { Money } from '../shared/index.js';
import type { RealmPrincipal } from './access.js';
import { MreUnavailableError } from './errors.js';
import type { MreMonthReader, MreSentNoticeView, MreStatus, MreTermStateView } from './rent-reconciliations.js';

/**
 * The month overview (api-design.md §37.8, #440, backlog VC-X-86): every rent term of one month from MRE's month read
 * beside DE's reconciliations of the month, with the Soll, the confirmed sum, the open amount and the coverage. One MRE
 * call, one DE read, never a write; no name of a Tenant is read or kept (mre-integration.md §20.1). §37.9 (VC-X-94) adds
 * MRE's own state of each term beside DE's coverage, never merged with it, and the month's totals.
 */

export interface MonthTermItem {
  readonly mreTenantId: string;
  readonly mreRentTerm: string;
  /** Whether MRE's month read listed the pair; `null` unless `AVAILABLE`. */
  readonly inMre: boolean | null;
  readonly amountDue: Money | null;
  readonly matchedTotal: Money;
  readonly reconciliationCount: number;
  readonly coverage: Coverage | null;
  readonly openAmount: Money | null;
  /** MRE's own state of the term („laut MRE“, §37.9 rule 3); `null` unless `AVAILABLE` and `inMre`. Never feeds `coverage`. */
  readonly mre: MreTermStateView | null;
  /** The notices MRE recorded as sent for the term (§37.12 rule 2), newest first; `null` unless `AVAILABLE` and `inMre`. */
  readonly notices: readonly MreSentNoticeView[] | null;
  /**
   * §37.15 (VC-X-137): „Miete zurückgebucht, Zuordnung prüfen“, one per `CONFIRMED` reconciliation of the term that a
   * counted return reaches, ordered by reconciliation id; empty when there is none. Computed on read; changes nothing
   * else of the item (coverage, open amount, totals stay).
   */
  readonly returnHints: readonly ReturnHint[];
}

/**
 * §37.9 rule 4: summed over the items with an `amountDue` only, so DE-only terms are not in any of them.
 * `amountDue − matchedTotal = openAmount − overpaidAmount` holds exactly.
 */
export interface MonthTotals {
  readonly amountDue: Money;
  readonly matchedTotal: Money;
  /** The positive `openAmount`s only: what is still owed. An overpayment never offsets it. */
  readonly openAmount: Money;
  /** Σ |`openAmount`| of the items with a negative `openAmount`. */
  readonly overpaidAmount: Money;
}

export interface MonthTerms {
  /** `YYYY-MM`. */
  readonly month: string;
  /** `AVAILABLE` or `UNAVAILABLE`; `NOT_RETURNED` does not occur (the read asks no single Tenant or term). */
  readonly mreStatus: Exclude<MreStatus, 'NOT_RETURNED'>;
  readonly items: readonly MonthTermItem[];
  /** `null` unless `AVAILABLE` (§37.9 rule 4). */
  readonly totals: MonthTotals | null;
}

export type GetMonthTerms = (input: {
  readonly principal: RealmPrincipal;
  readonly authorizationHeader: string;
  /** `YYYY-MM`, validated at the API. */
  readonly month: string;
}) => Promise<MonthTerms>;

/** The pair's key; ids are 24 hex digits and term keys 10 digits, so the separator cannot occur in either. */
const pairKey = (mreTenantId: string, mreRentTerm: string) => `${mreTenantId}/${mreRentTerm}`;

type MreSide =
  | {
      readonly status: 'AVAILABLE';
      readonly due: ReadonlyMap<
        string,
        {
          readonly mreTenantId: string;
          readonly term: string;
          readonly amountDue: Money;
          readonly mre: MreTermStateView;
          readonly notices: readonly MreSentNoticeView[];
        }
      >;
    }
  | { readonly status: 'UNAVAILABLE' };

/**
 * MRE's side, read live outside any database transaction: one month read. A failed read is `UNAVAILABLE` with no MRE
 * figure at all, never the rents that parsed (decision 3); a refused token or caller stays an error (§37.1).
 */
async function readMreSide(readMreMonth: MreMonthReader, authorizationHeader: string, mreRealmId: string, month: string): Promise<MreSide> {
  const prefix = `${month.slice(0, 4)}${month.slice(5, 7)}`;
  try {
    const due = new Map<
      string,
      {
        readonly mreTenantId: string;
        readonly term: string;
        readonly amountDue: Money;
        readonly mre: MreTermStateView;
        readonly notices: readonly MreSentNoticeView[];
      }
    >();
    for (const rent of await readMreMonth(authorizationHeader, mreRealmId, Number(month.slice(0, 4)), Number(month.slice(5, 7)))) {
      // Only the month's own keys; a key listed twice for the same Tenant keeps the last amount read (as §37.7).
      if (rent.term.startsWith(prefix))
        due.set(pairKey(rent.mreTenantId, rent.term), {
          mreTenantId: rent.mreTenantId,
          term: rent.term,
          amountDue: rent.amountDue,
          mre: rent.mre,
          notices: rent.notices,
        });
    }
    return { status: 'AVAILABLE', due };
  } catch (error) {
    if (error instanceof MreUnavailableError) return { status: 'UNAVAILABLE' };
    throw error;
  }
}

/** The first term key of the month and of the month after it (`YYYYMM0000`). */
function monthRange(month: string): { readonly fromTerm: string; readonly beforeTerm: string } {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7));
  const next = index === 12 ? { year: year + 1, month: 1 } : { year, month: index + 1 };
  return { fromTerm: `${month.slice(0, 4)}${month.slice(5, 7)}0000`, beforeTerm: `${next.year}${String(next.month).padStart(2, '0')}0000` };
}

/**
 * Decision 5's group: 1 = not `MATCHED` without any reconciliation, 2 = every other item not `MATCHED`, 3 = `MATCHED`.
 * A `null` coverage is not `MATCHED`, so open.
 */
const groupOf = (item: MonthTermItem) => (item.coverage === 'MATCHED' ? 3 : item.reconciliationCount === 0 ? 1 : 2);
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The route's order (decision 5): group, then `mreTenantId`, then `mreRentTerm`, each ascending, compared as text. */
export function compareMonthTerms(a: MonthTermItem, b: MonthTermItem): number {
  return groupOf(a) - groupOf(b) || compareText(a.mreTenantId, b.mreTenantId) || compareText(a.mreRentTerm, b.mreRentTerm);
}

/** §37.9 rule 4: the month's sums over the items MRE listed (those with an `amountDue`). */
export function totalsOf(items: readonly MonthTermItem[]): MonthTotals {
  const listed = items.filter((i) => i.amountDue !== null);
  const open = listed.map((i) => i.openAmount).filter((m): m is Money => m !== null);
  return {
    amountDue: Money.sum(
      listed.map((i) => i.amountDue as Money),
      'EUR',
    ),
    matchedTotal: Money.sum(
      listed.map((i) => i.matchedTotal),
      'EUR',
    ),
    openAmount: Money.sum(
      open.filter((m) => m.isPositive()),
      'EUR',
    ),
    overpaidAmount: Money.sum(
      open.filter((m) => m.isNegative()).map((m) => m.negate()),
      'EUR',
    ),
  };
}

/**
 * §37.8: one item per (`mreTenantId`, `mreRentTerm`) found on either side, open terms first. DE's side is answered
 * whatever `mreStatus` is (BR-MRE-004): an outage never hides DE's matches.
 */
export function getMonthTerms(deps: {
  readonly queries: RentTenantTermQueries;
  readonly readMreMonth: MreMonthReader;
  readonly returnHints: Pick<RentReturnHints, 'hintsFor'>;
}): GetMonthTerms {
  return async ({ principal, authorizationHeader, month }) => {
    const mre = await readMreSide(deps.readMreMonth, authorizationHeader, principal.mreRealmId, month);
    const { fromTerm, beforeTerm } = monthRange(month);
    const de = await deps.queries.monthTerms(principal.mreRealmId, fromTerm, beforeTerm);
    const hints = await deps.returnHints.hintsFor(
      principal.mreRealmId,
      de.filter((r) => r.status === 'CONFIRMED').map((r) => r.reconciliationId),
    );
    const pairs = new Map<string, { readonly mreTenantId: string; readonly term: string }>();
    for (const r of de) pairs.set(pairKey(r.mreTenantId, r.mreRentTerm), { mreTenantId: r.mreTenantId, term: r.mreRentTerm });
    if (mre.status === 'AVAILABLE') for (const [key, rent] of mre.due) pairs.set(key, rent);
    const items = [...pairs.entries()]
      .map(([key, { mreTenantId, term }]): MonthTermItem => {
        const own = de.filter((r) => r.mreTenantId === mreTenantId && r.mreRentTerm === term);
        const matchedTotal = matchedTotalOf(own);
        const listed = mre.status === 'AVAILABLE' ? mre.due.get(key) : undefined;
        const amountDue = listed?.amountDue ?? null;
        const covered = amountDue === null ? null : coverageOf(amountDue, matchedTotal);
        return {
          mreTenantId,
          mreRentTerm: term,
          inMre: mre.status === 'AVAILABLE' ? mre.due.has(key) : null,
          amountDue,
          matchedTotal,
          reconciliationCount: own.length,
          coverage: covered?.coverage ?? null,
          openAmount: covered?.openAmount ?? null,
          mre: listed?.mre ?? null,
          notices: listed?.notices ?? null,
          returnHints: own
            .map((r) => hints.get(r.reconciliationId))
            .filter((h): h is ReturnHint => h !== undefined)
            .sort((a, b) => compareText(a.reconciliationId, b.reconciliationId)),
        };
      })
      .sort(compareMonthTerms);
    return { month, mreStatus: mre.status, items, totals: mre.status === 'AVAILABLE' ? totalsOf(items) : null };
  };
}
