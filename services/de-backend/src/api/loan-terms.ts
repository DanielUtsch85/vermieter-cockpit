import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import {
  PAYMENT_INTERVALS,
  REPAYMENT_MODELS,
  TERMS_STATUSES,
  formatRate,
  parseRate,
  type CreateLoanTerms,
  type GetLoanSchedule,
  type BookedSplitDeviation,
  type SpecialRepaymentRow,
  type GetPaymentProposal,
  type PaymentProposalResult,
  type ListLoanTerms,
  type LoanScheduleResult,
  type LoanTermsView,
  type NumberedScheduleEntry,
  type RebasedOn,
  type VoidLoanTerms,
} from '../application/index.js';
import { Money, zod3 } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { eurCents, signedEurCents } from './cents.js';
import { businessDate, optionalText, readId } from './acquisitions.js';
import { readRouteInput } from './route-input.js';
import { jsonBody, money, NO_QUERY, readBody, readIfMatch, readQuery, refuseQuery, RESOURCE_ID, sendValidationError } from './validation.js';

/** Percent p.a. as a decimal string, at most three decimals, `0 ≤ r < 100`; a JSON number is refused (no float in transit). */
const rate = zod3.transform(z.string(), (value, ctx) => {
  const parsed = parseRate(value);
  if (parsed !== undefined) return parsed;
  ctx.addIssue({ code: 'custom', params: { code: /^\d+(\.\d{1,3})?$/.test(value) ? 'OUT_OF_RANGE' : 'INVALID_FORMAT' } });
  return z.NEVER;
});

/**
 * §58O: a JSON integer in {1, 3, 6, 12}; a string, a fraction or `null` → `INVALID_FORMAT`, another integer →
 * `OUT_OF_RANGE` (JSON `3.0` is the number 3).
 */
const paymentInterval = zod3.transform(z.unknown(), (value, ctx) => {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    ctx.addIssue({ code: 'custom', params: { code: 'INVALID_FORMAT' } });
    return z.NEVER;
  }
  const found = PAYMENT_INTERVALS.find((n) => n === value);
  if (found !== undefined) return found;
  ctx.addIssue({ code: 'custom', params: { code: 'OUT_OF_RANGE' } });
  return z.NEVER;
});

export const createBody = z
  .object({
    validFrom: businessDate,
    interestRate: rate,
    repaymentModel: z.enum(REPAYMENT_MODELS),
    scheduledPayment: money.optional(),
    firstPaymentDate: businessDate,
    principalAtStart: money.optional(),
    fixedRateUntil: businessDate.nullish(),
    initialRepaymentRate: rate.nullish(),
    specialRepaymentLimit: money.nullish(),
    notes: optionalText(2000).nullish(),
    paymentIntervalMonths: paymentInterval.optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    // Refinements run even after a field failed to parse: only check what parsed.
    if (body.repaymentModel === 'ANNUITY' && body.scheduledPayment === undefined) {
      ctx.addIssue({ code: 'custom', path: ['scheduledPayment'], params: { code: 'REQUIRED' } });
    }
    if (body.repaymentModel === 'INTEREST_ONLY' && body.scheduledPayment !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['scheduledPayment'], params: { code: 'NOT_ALLOWED_FOR_MODEL' } });
    }
    for (const field of ['scheduledPayment', 'principalAtStart'] as const) {
      const amount = body[field];
      if (amount instanceof Money && !amount.isPositive()) ctx.addIssue({ code: 'custom', path: [field, 'amount'], params: { code: 'NOT_POSITIVE' } });
    }
    for (const field of ['firstPaymentDate', 'fixedRateUntil'] as const) {
      const date = body[field];
      if (typeof date === 'string' && typeof body.validFrom === 'string' && date < body.validFrom) {
        ctx.addIssue({ code: 'custom', path: [field], params: { code: 'BEFORE_VALID_FROM' } });
      }
    }
  });

const voidBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
const listQuery = z.object({ status: z.enum(TERMS_STATUSES).optional() });

const proposalQuery = z.object({
  transactionId: zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase()),
});

const scheduleQuery = z
  .object({ from: businessDate.optional(), to: businessDate.optional() })
  .refine((query) => typeof query.from !== 'string' || typeof query.to !== 'string' || query.from <= query.to, {
    path: ['to'],
    params: { code: 'BEFORE_FROM' },
  });

export interface LoanTermsCommands {
  readonly create: CreateLoanTerms;
  readonly void: VoidLoanTerms;
  readonly list: ListLoanTerms;
  readonly schedule: GetLoanSchedule;
  readonly proposal: GetPaymentProposal;
}

/** Loan terms (api-design.md §41.2, backlog VC-3-02) and the schedule derived from them (§41.4, VC-3-04). */
export function loanTermsRoutes(commands: LoanTermsCommands): Router {
  const router = express.Router();

  router.post('/loans/:loanId/terms', jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'loanId', idempotency: true, bodySchema: createBody });
    if (input === undefined) return;
    const loanId = input.id;
    const body = input.bodyData;
    commands
      .create({
        principal: principalOf(res),
        loanId,
        validFrom: body.validFrom,
        interestRate: body.interestRate,
        repaymentModel: body.repaymentModel,
        scheduledPayment: body.scheduledPayment ?? null,
        firstPaymentDate: body.firstPaymentDate,
        principalAtStart: body.principalAtStart ?? null,
        fixedRateUntil: body.fixedRateUntil ?? null,
        initialRepaymentRate: body.initialRepaymentRate ?? null,
        specialRepaymentLimit: body.specialRepaymentLimit ?? null,
        notes: body.notes ?? null,
        paymentIntervalMonths: body.paymentIntervalMonths ?? 1,
        ...input.idempotency,
      })
      .then(({ terms, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        sendTerms(res.status(201), terms);
      })
      .catch(next);
  });

  router.post('/loans/:loanId/terms/:termsId/void', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const loanId = readId(req.params['loanId'], 'loanId', res);
    if (loanId === undefined) return;
    const termsId = readId(req.params['termsId'], 'termsId', res);
    if (termsId === undefined) return;
    const ifMatch = readIfMatch(req, res);
    if (ifMatch === undefined) return;
    if (refuseQuery(res, query)) return;
    const parsed = readBody(voidBody, req);
    if (!parsed.ok) {
      sendValidationError(res, parsed.errors);
      return;
    }
    commands
      .void({
        principal: principalOf(res),
        loanId,
        termsId,
        reason: parsed.data.reason,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then(({ terms }) => sendTerms(res, terms))
      .catch(next);
  });

  router.get('/loans/:loanId/terms', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: listQuery, id: 'loanId' });
    if (input === undefined) return;
    const loanId = input.id;
    commands
      .list({ principal: principalOf(res), loanId, ...(input.queryData.status === undefined ? {} : { status: input.queryData.status }) })
      .then((items) => res.json({ items: items.map(toDto) }))
      .catch(next);
  });

  router.get('/loans/:loanId/schedule', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: scheduleQuery, id: 'loanId' });
    if (input === undefined) return;
    const loanId = input.id;
    const { from, to } = input.queryData;
    commands
      .schedule({ principal: principalOf(res), loanId, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) })
      .then((schedule) => res.json(toScheduleDto(loanId, from ?? null, to ?? null, schedule)))
      .catch(next);
  });

  router.get('/loans/:loanId/payment-proposal', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: proposalQuery, id: 'loanId' });
    if (input === undefined) return;
    const loanId = input.id;
    commands
      .proposal({ principal: principalOf(res), loanId, transactionId: input.queryData.transactionId })
      .then((proposal) => res.json(toProposalDto(proposal)))
      .catch(next);
  });

  return router;
}

/** Signed cents as Money (a difference may be negative). */

const split = (s: { readonly interest: bigint; readonly principal: bigint }) => ({ interest: eurCents(s.interest), principal: eurCents(s.principal) });

const proposalFlag = (f: PaymentProposalResult['flags'][number]) => {
  switch (f.code) {
    case 'AMOUNT_DIFFERS_FROM_SCHEDULE':
      return { code: f.code, details: { difference: signedEurCents(f.difference) } };
    case 'PURPOSE_SPLIT_NOT_MATCHING':
      return { code: f.code, details: { format: f.format, stated: f.stated === null ? null : split(f.stated) } };
    case 'SPLIT_DIFFERS_FROM_SCHEDULE':
      return { code: f.code, details: { purposeText: split(f.purposeText), schedule: split(f.schedule) } };
    default:
      return { code: f.code };
  }
};

const bookedSplitFlag = (f: BookedSplitDeviation) => ({
  code: f.code,
  details: { transactionId: f.transactionId, booked: split(f.booked), planned: split(f.planned) },
});

/** §58O question 12 (b): where the plan was last re-anchored on the actual remaining debt; `null` without a booked payment. */
export const rebasedOnDto = (r: RebasedOn | null) =>
  r === null
    ? null
    : {
        kind: r.kind,
        bookingDate: r.bookingDate,
        entryNumber: r.entryNumber,
        actualBalance: eurCents(r.actualBalance),
        transactionId: r.transactionId,
        flags: r.flags.map(bookedSplitFlag),
      };

export function toProposalDto(p: PaymentProposalResult) {
  const splits = [
    { financialCategoryCode: 'LOAN_INTEREST', amount: p.interest },
    { financialCategoryCode: 'LOAN_PRINCIPAL', amount: p.principal },
  ].filter((s) => s.amount > 0n);
  return {
    loanId: p.loanId,
    transactionId: p.transactionId,
    bookingDate: p.bookingDate,
    amount: eurCents(p.amount),
    scheduleEntry: {
      number: p.entry.number,
      paymentDate: p.entry.paymentDate,
      termsId: p.entry.termsId,
      interest: eurCents(p.entry.interest),
      principal: eurCents(p.entry.principal),
      payment: eurCents(p.entry.payment),
      balanceBefore: eurCents(p.entry.balanceBefore),
    },
    splits: splits.map((s) => ({ financialCategoryCode: s.financialCategoryCode, loanId: p.loanId, amount: eurCents(s.amount) })),
    unallocated: eurCents(p.unallocated),
    source: p.source,
    purposeFormat: p.purposeFormat,
    scheduleSplit: split(p.scheduleSplit),
    flags: p.flags.map(proposalFlag),
  };
}

export function toScheduleDto(
  loanId: string,
  from: string | null,
  to: string | null,
  { entries, summary, rebasedOn, deviations, specialRepayments }: LoanScheduleResult,
) {
  const entry = (e: NumberedScheduleEntry) => ({
    kind: 'INSTALMENT' as const,
    number: e.number,
    paymentDate: e.paymentDate,
    termsId: e.termsId,
    balanceBefore: eurCents(e.balanceBefore),
    interest: eurCents(e.interest),
    principal: eurCents(e.principal),
    payment: eurCents(e.payment),
    balanceAfter: eurCents(e.balanceAfter),
    flags: (deviations.get(e.number) ?? []).map(bookedSplitFlag),
  });
  return {
    loanId,
    from,
    to,
    items: interleaved(entries, specialRepayments, entry, specialRow),
    summary: {
      payments: summary.payments,
      firstPaymentDate: summary.firstPaymentDate,
      lastPaymentDate: summary.lastPaymentDate,
      totalInterest: eurCents(summary.totalInterest),
      totalPrincipal: eurCents(summary.totalPrincipal),
      balanceDue: eurCents(summary.balanceDue),
      endReason: summary.endReason,
      fixedRateEnd: summary.fixedRateEnd === null ? null : { date: summary.fixedRateEnd.date, balance: eurCents(summary.fixedRateEnd.balance) },
    },
    rebasedOn: rebasedOnDto(rebasedOn),
  };
}

/** VC-X-164 rule 2: a special repayment between the entries, not numbered; its flags informative. */
const specialRow = (r: SpecialRepaymentRow) => ({
  kind: 'SPECIAL_REPAYMENT' as const,
  bookingDate: r.bookingDate,
  valueDate: r.valueDate,
  amount: eurCents(r.amount),
  transactionId: r.transactionId,
  balanceAfter: eurCents(r.balanceAfter),
  flags: r.flags.map((code) => ({ code })),
});

/** VC-X-164 rule 2: entries and special repayments by date; a special repayment on an entry's date after that entry. */
function interleaved<E, S>(
  entries: readonly NumberedScheduleEntry[],
  specials: readonly SpecialRepaymentRow[],
  entry: (e: NumberedScheduleEntry) => E,
  special: (r: SpecialRepaymentRow) => S,
): (E | S)[] {
  const out: (E | S)[] = [];
  let i = 0;
  for (const e of entries) {
    for (; i < specials.length && (specials[i] as SpecialRepaymentRow).bookingDate < e.paymentDate; i++) out.push(special(specials[i] as SpecialRepaymentRow));
    out.push(entry(e));
  }
  for (; i < specials.length; i++) out.push(special(specials[i] as SpecialRepaymentRow));
  return out;
}

function sendTerms(res: Response, terms: LoanTermsView): void {
  res.setHeader('ETag', `"${terms.version}"`);
  res.json(toDto(terms));
}

export function toDto(t: LoanTermsView) {
  return {
    termsId: t.id,
    loanId: t.loanId,
    status: t.status,
    validFrom: t.validFrom,
    validUntil: t.validUntil,
    interestRate: formatRate(t.interestRate),
    repaymentModel: t.repaymentModel,
    scheduledPayment: t.scheduledPayment?.toJSON() ?? null,
    firstPaymentDate: t.firstPaymentDate,
    principalAtStart: t.principalAtStart?.toJSON() ?? null,
    fixedRateUntil: t.fixedRateUntil,
    initialRepaymentRate: t.initialRepaymentRate === null ? null : formatRate(t.initialRepaymentRate),
    specialRepaymentLimit: t.specialRepaymentLimit?.toJSON() ?? null,
    notes: t.notes,
    paymentIntervalMonths: t.paymentIntervalMonths,
    voidedAt: t.voidedAt?.toISOString() ?? null,
    voidReason: t.voidReason,
    createdAt: t.createdAt.toISOString(),
    version: t.version,
  };
}
