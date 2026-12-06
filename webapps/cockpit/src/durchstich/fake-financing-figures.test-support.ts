import { envelope, json } from '../api/fetch.test-support';
import { newId, NOW } from './fake-model.test-support';
import type { Money, RealMappings } from './real-mappings.test-support';

/**
 * The figures of the financing fake (Issue #409, step F2; api-design.md §41.4, §41.6), split from
 * fake-financing.test-support.ts to keep each file within its size limit. Every figure is the financing domain's own
 * (`reconciledPlan`, `remainingDebt`, `paymentsInYear`, `statementViews`, `checkStatement`) over the fake's Loans,
 * periods and sets, and every answer goes through the routes' own mappings (`toScheduleDto`, `toDebtDto`,
 * `toStatementDto`); the statement's body is read with the route's own schema. Booked payments are the test's
 * (`payments`): the cockpit cannot book a Loan payment before step F3.
 */

/** A Loan as the fake keeps it (fake-financing.test-support.ts), the domain's `Loan`. */
interface LoanLike {
  readonly id: string;
  readonly mreRealmId: string;
  readonly status: string;
  readonly principalOriginal: Money;
}

interface EntryLike {
  readonly id: string;
  readonly loanId: string;
  readonly status: 'VALID' | 'VOID';
  readonly validFrom: string;
  readonly data: Record<string, unknown>;
}

/** A counted split of a confirmed payment (the domain's `CountedSplit`), amounts in cents. */
export interface BookedSplit {
  readonly loanId: string;
  readonly transactionId: string;
  readonly bookingDate: string;
  readonly category: 'LOAN_INTEREST' | 'LOAN_PRINCIPAL';
  readonly amount: bigint;
}

export interface FiguresFake {
  readonly statements: Record<string, unknown>[];
  readonly payments: BookedSplit[];
  route(realm: string, loan: LoanLike, method: string, sub: string, search: URLSearchParams, headers: Headers, body: unknown): Response | undefined;
}

export function createFiguresFake(
  real: RealMappings,
  state: {
    readonly terms: readonly EntryLike[];
    readonly sets: () => readonly unknown[];
    readonly idempotent: (realm: string, scope: string, headers: Headers, body: unknown, create: () => Response | { readonly dto: unknown }) => Response;
  },
): FiguresFake {
  const f = real.figures;
  const statements: Record<string, unknown>[] = [];
  const payments: BookedSplit[] = [];

  const periods = (loan: LoanLike) =>
    state.terms
      .filter((e) => e.loanId === loan.id && e.status === 'VALID')
      .sort((a, b) => (a.validFrom < b.validFrom ? -1 : 1))
      .map((e) => ({
        id: e.id,
        validFrom: e.validFrom,
        // The route's schema parsed the rate to thousandths of a percent already (`parseRate`).
        interestRate: e.data['interestRate'],
        repaymentModel: e.data['repaymentModel'],
        scheduledPayment: e.data['scheduledPayment'] ?? null,
        firstPaymentDate: e.data['firstPaymentDate'],
        principalAtStart: e.data['principalAtStart'] ?? null,
        fixedRateUntil: e.data['fixedRateUntil'] ?? null,
        paymentIntervalMonths: e.data['paymentIntervalMonths'] ?? 1,
      }));
  const splits = (loan: LoanLike) => payments.filter((p) => p.loanId === loan.id);
  const inputs = (loan: LoanLike) => ({
    loan,
    periods: periods(loan),
    sets: state.sets().filter((s) => (s as { loanId: string }).loanId === loan.id),
    splits: splits(loan),
    statements: statements.filter((s) => s['loanId'] === loan.id),
  });
  const notActive = (status: unknown) => envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ACTIVE', status });
  const strict = (search: URLSearchParams, known: readonly string[]) => {
    const unknown = [...search.keys()].find((name) => !known.includes(name));
    return unknown === undefined ? undefined : envelope(400, 'VALIDATION_ERROR', { fields: [{ field: unknown, code: 'UNKNOWN_PARAMETER' }] });
  };

  const schedule = (loan: LoanLike): Response => {
    const reconciled = f.reconciledPlan(loan, periods(loan), splits(loan));
    const { entries, summary } = reconciled.plan.schedule as { entries: unknown; summary: unknown };
    return json(
      200,
      f.toScheduleDto(loan.id, null, null, { entries, summary, rebasedOn: reconciled.rebases.at(-1) ?? null, deviations: reconciled.deviations }),
    );
  };

  const debt = (loan: LoanLike, search: URLSearchParams): Response => {
    const refused = strict(search, ['asOf', 'perProperty']);
    if (refused !== undefined) return refused;
    // The server's today in Berlin: NOW is 11.11.2026, 10:00 there.
    const asOf = search.get('asOf') ?? '2026-11-11';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'asOf', code: 'INVALID_FORMAT' }] });
    const outcome = f.remainingDebt(inputs(loan), asOf, search.get('perProperty') === 'true');
    if (outcome.kind === 'LOAN_NOT_ACTIVE') return notActive(outcome.status);
    if (outcome.kind === 'LOAN_NOT_ALLOCATED') return envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ALLOCATED', asOf: outcome.asOf });
    return json(200, f.toDebtDto(loan.id, outcome.debt));
  };

  /** The route's inline answer (loan-debt.ts), member for member. */
  const yearPayments = (loan: LoanLike, search: URLSearchParams): Response => {
    const refused = strict(search, ['year', 'perProperty']);
    if (refused !== undefined) return refused;
    const year = Number(search.get('year'));
    if (!/^\d{4}$/.test(search.get('year') ?? '') || year < 2000 || year > 2100) {
      return envelope(400, 'VALIDATION_ERROR', { fields: [{ field: 'year', code: 'OUT_OF_RANGE' }] });
    }
    const outcome = f.paymentsInYear(inputs(loan), year, search.get('perProperty') === 'true');
    if (outcome.kind === 'LOAN_NOT_ACTIVE') return notActive(outcome.status);
    if (outcome.kind === 'LOAN_NOT_ALLOCATED') return envelope(409, 'CONFLICT', { reason: 'LOAN_NOT_ALLOCATED', bookingDate: outcome.bookingDate });
    const p = outcome.payments as { year: number; interest: bigint; principal: bigint; payments: number };
    const split = (s: { interest: bigint; principal: bigint }) => ({ interest: f.eurCents(s.interest), principal: f.eurCents(s.principal) });
    const items = outcome.items as { propertyReferenceId: string; interest: bigint; principal: bigint }[] | undefined;
    const outside = outcome.outsideLetting as { interest: bigint; principal: bigint } | null | undefined;
    return json(200, {
      loanId: loan.id,
      year: p.year,
      interest: f.eurCents(p.interest),
      principal: f.eurCents(p.principal),
      payments: p.payments,
      ...(items === undefined
        ? {}
        : { items: items.map((i) => ({ propertyReferenceId: i.propertyReferenceId, ...split(i) })), outsideLetting: outside == null ? null : split(outside) }),
    });
  };

  const listStatements = (loan: LoanLike): Response => {
    if (loan.status === 'VOID') return notActive(loan.status);
    return json(200, { items: f.statementViews(inputs(loan)).map(f.toStatementDto) });
  };

  const createStatement = (realm: string, loan: LoanLike, headers: Headers, body: unknown): Response => {
    const read = real.readBody(real.schemas.createStatement, body);
    if (!read.ok) return envelope(400, 'VALIDATION_ERROR', { fields: read.errors });
    const d = read.data as { statementDate: string; balance: Money; source: string; notes?: string | null };
    return state.idempotent(realm, `loan.statement.create:${loan.id}`, headers, body, () => {
      if (loan.status === 'VOID') return notActive(loan.status);
      const refusal = f.checkStatement(loan, d.statementDate);
      if (refusal !== undefined) {
        const { kind, ...details } = refusal;
        return envelope(422, kind, details);
      }
      const stored = {
        id: newId(),
        loanId: loan.id,
        mreRealmId: realm,
        status: 'VALID',
        statementDate: d.statementDate,
        balance: d.balance,
        source: d.source,
        notes: d.notes ?? null,
        voidedAt: null,
        voidReason: null,
        createdAt: NOW,
        version: 1,
      };
      statements.push(stored);
      const view = f.statementViews(inputs(loan)).find((s) => (s as { id: string }).id === stored.id);
      return { dto: f.toStatementDto(view) };
    });
  };

  return {
    statements,
    payments,
    route: (realm, loan, method, sub, search, headers, body) => {
      if (method === 'GET' && sub === 'schedule') return schedule(loan);
      if (method === 'GET' && sub === 'remaining-debt') return debt(loan, search);
      if (method === 'GET' && sub === 'payments') return yearPayments(loan, search);
      if (method === 'GET' && sub === 'balance-statements') return listStatements(loan);
      if (method === 'POST' && sub === 'balance-statements') return createStatement(realm, loan, headers, body);
      return undefined;
    },
  };
}
