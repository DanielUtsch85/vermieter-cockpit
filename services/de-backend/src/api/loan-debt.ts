import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import { zod3 } from '../shared/index.js';
import {
  STATEMENT_STATUSES,
  formatShare,
  type CreateBalanceStatement,
  type GetLoanPayments,
  type GetRemainingDebt,
  type ListBalanceStatements,
  type RemainingDebt,
  type RemainingDebtPerProperty,
  type StatementView,
  type VoidBalanceStatement,
} from '../application/index.js';
import { principalOf } from './access-middleware.js';
import { eurCents, signedEurCents } from './cents.js';
import { businessDate, optionalText, readId } from './acquisitions.js';
import { readRouteInput } from './route-input.js';
import { jsonBody, money, NO_QUERY, readBody, readIfMatch, readQuery, refuseQuery, sendValidationError } from './validation.js';
import { rebasedOnDto } from './loan-terms.js';

const perProperty = zod3.transform(z.enum(['true', 'false']), (value) => value === 'true').optional();

const debtQuery = z.object({ asOf: businessDate.optional(), perProperty });

const paymentsQuery = z.object({
  year: zod3.transform(z.string(), (value, ctx) => {
    const year = /^\d{4}$/.test(value) ? Number(value) : undefined;
    if (year !== undefined && year >= 2000 && year <= 2100) return year;
    ctx.addIssue({ code: 'custom', params: { code: year === undefined ? 'INVALID_FORMAT' : 'OUT_OF_RANGE' } });
    return z.NEVER;
  }),
  perProperty,
});

export const createBody = z
  .object({
    statementDate: businessDate,
    // `money` refuses a negative amount (NEGATIVE_AMOUNT); 0.00 is a valid balance.
    balance: money,
    source: z.string().trim().min(1).max(200),
    notes: optionalText(2000).nullish(),
  })
  .strict();

const voidBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
const listQuery = z.object({ status: z.enum(STATEMENT_STATUSES).optional() });

export interface LoanDebtCommands {
  readonly remainingDebt: GetRemainingDebt;
  readonly payments: GetLoanPayments;
  readonly createStatement: CreateBalanceStatement;
  readonly voidStatement: VoidBalanceStatement;
  readonly listStatements: ListBalanceStatements;
}

/** Remaining debt, payments and lender statements (api-design.md §41.6, backlog VC-3-06). */
export function loanDebtRoutes(commands: LoanDebtCommands): Router {
  const router = express.Router();

  router.get('/loans/:loanId/remaining-debt', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: debtQuery, id: 'loanId' });
    if (input === undefined) return;
    const loanId = input.id;
    const { asOf } = input.queryData;
    commands
      .remainingDebt({ principal: principalOf(res), loanId, perProperty: input.queryData.perProperty ?? false, ...(asOf === undefined ? {} : { asOf }) })
      .then((debt) => res.json(toDebtDto(loanId, debt)))
      .catch(next);
  });

  router.get('/loans/:loanId/payments', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: paymentsQuery, id: 'loanId' });
    if (input === undefined) return;
    const loanId = input.id;
    commands
      .payments({ principal: principalOf(res), loanId, year: input.queryData.year, perProperty: input.queryData.perProperty ?? false })
      .then((p) => res.json(toPaymentsDto(loanId, p)))
      .catch(next);
  });

  router.post('/loans/:loanId/balance-statements', jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'loanId', idempotency: true, bodySchema: createBody });
    if (input === undefined) return;
    const loanId = input.id;
    const body = input.bodyData;
    commands
      .createStatement({
        principal: principalOf(res),
        loanId,
        statementDate: body.statementDate,
        balance: body.balance,
        source: body.source,
        notes: body.notes ?? null,
        ...input.idempotency,
      })
      .then(({ statement, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        sendStatement(res.status(201), statement);
      })
      .catch(next);
  });

  router.post('/loans/:loanId/balance-statements/:statementId/void', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const loanId = readId(req.params['loanId'], 'loanId', res);
    if (loanId === undefined) return;
    const statementId = readId(req.params['statementId'], 'statementId', res);
    if (statementId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(voidBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    commands
      .voidStatement({
        principal: principalOf(res),
        loanId,
        statementId,
        reason: parsed.data.reason,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then(({ statement }) => sendStatement(res, statement))
      .catch(next);
  });

  router.get('/loans/:loanId/balance-statements', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: listQuery, id: 'loanId' });
    if (input === undefined) return;
    const loanId = input.id;
    commands
      .listStatements({ principal: principalOf(res), loanId, ...(input.queryData.status === undefined ? {} : { status: input.queryData.status }) })
      .then((items) => res.json({ items: items.map(toStatementDto) }))
      .catch(next);
  });

  return router;
}

/** Signed cents as Money (an actual remaining debt or a difference may be negative). */
const signedOrNull = (cents: bigint | null) => (cents === null ? null : signedEurCents(cents));

export function toDebtDto(loanId: string, d: RemainingDebt | RemainingDebtPerProperty) {
  return {
    loanId,
    asOf: d.asOf,
    debtFrom: d.debtFrom,
    principalOriginal: d.principalOriginal.toJSON(),
    principalPaid: signedEurCents(d.principalPaid),
    actual: signedEurCents(d.actual),
    planned: signedOrNull(d.planned),
    difference: signedOrNull(d.difference),
    // §58O question 12 (b): `planned` is the forecast from the last booked payment; the contract plan beside it.
    plannedAsContracted: signedOrNull(d.plannedAsContracted),
    differenceAsContracted: signedOrNull(d.differenceAsContracted),
    rebasedOn: rebasedOnDto(d.rebasedOn),
    planEndReason: d.planEndReason,
    latestStatement: d.latestStatement === null ? null : toStatementDto(d.latestStatement),
    closing:
      d.closing === null
        ? null
        : {
            closingDate: d.closing.closingDate,
            reason: d.closing.reason,
            refinancedByLoanId: d.closing.refinancedByLoanId,
            actualOnClosingDate: signedEurCents(d.closing.actualOnClosingDate),
          },
    fixedRateEnd: d.fixedRateEnd === null ? null : { date: d.fixedRateEnd.date, balance: eurCents(d.fixedRateEnd.balance) },
    // VC-X-164 rule 5: Loan level only.
    specialRepaymentsToDate: eurCents(d.specialRepaymentsToDate),
    ...('items' in d
      ? {
          allocationSetId: d.allocationSetId,
          items: d.items.map((i) => ({
            propertyReferenceId: i.propertyReferenceId,
            share: formatShare(i.share),
            actual: signedEurCents(i.actual),
            planned: signedOrNull(i.planned),
            difference: signedOrNull(i.difference),
          })),
          // §58V rule 7: beside items, never one of them; null without a part outside letting.
          outsideLetting:
            d.outsideLetting == null
              ? null
              : {
                  share: formatShare(d.outsideLetting.share),
                  actual: signedEurCents(d.outsideLetting.actual),
                  planned: signedOrNull(d.outsideLetting.planned),
                  difference: signedOrNull(d.outsideLetting.difference),
                },
        }
      : {}),
  };
}

/** `GET /loans/{id}/payments?year=` (api-design.md §41.6): the totals, and with `perProperty=true` `items` and `outsideLetting`. */
export function toPaymentsDto(loanId: string, p: Awaited<ReturnType<GetLoanPayments>>) {
  return {
    loanId,
    year: p.year,
    interest: eurCents(p.interest),
    principal: eurCents(p.principal),
    payments: p.payments,
    // §58Y Part C: informative; changes no figure.
    instalments: p.instalments,
    // VC-X-164 rule 4: each payment with its kind, and the sums per kind.
    transactions: p.transactions.map((t) => ({
      transactionId: t.transactionId,
      bookingDate: t.bookingDate,
      kind: t.kind,
      interest: eurCents(t.interest),
      principal: eurCents(t.principal),
    })),
    byKind: {
      instalment: {
        interest: eurCents(p.byKind.instalment.interest),
        principal: eurCents(p.byKind.instalment.principal),
        count: p.byKind.instalment.count,
      },
      specialRepayment: { principal: eurCents(p.byKind.specialRepayment.principal), count: p.byKind.specialRepayment.count },
    },
    ...(p.items === undefined
      ? {}
      : {
          items: p.items.map((i) => ({
            propertyReferenceId: i.propertyReferenceId,
            interest: eurCents(i.interest),
            principal: eurCents(i.principal),
            specialRepayment: eurCents(i.specialRepayment),
          })),
          // §58V rule 7: beside items, never one of them; null when no split of the year had a part outside letting.
          outsideLetting:
            p.outsideLetting == null
              ? null
              : {
                  interest: eurCents(p.outsideLetting.interest),
                  principal: eurCents(p.outsideLetting.principal),
                  specialRepayment: eurCents(p.outsideLetting.specialRepayment),
                },
        }),
  };
}

function sendStatement(res: Response, statement: StatementView): void {
  res.setHeader('ETag', `"${statement.version}"`);
  res.json(toStatementDto(statement));
}

export function toStatementDto(s: StatementView) {
  return {
    statementId: s.id,
    loanId: s.loanId,
    status: s.status,
    statementDate: s.statementDate,
    balance: s.balance.toJSON(),
    source: s.source,
    notes: s.notes,
    voidedAt: s.voidedAt?.toISOString() ?? null,
    voidReason: s.voidReason,
    createdAt: s.createdAt.toISOString(),
    version: s.version,
    comparison: { actualOnDate: signedEurCents(s.comparison.actualOnDate), difference: signedEurCents(s.comparison.difference) },
  };
}
