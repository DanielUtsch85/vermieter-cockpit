import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import type { CreateBorrowerChange, GetBorrowerPeriodOn, ListBorrowerChanges, LoanBorrowerPeriodView, VoidBorrowerChange } from '../application/index.js';
import { zod3 } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { businessDate, readId } from './acquisitions.js';
import { readRouteInput } from './route-input.js';
import { jsonBody, NO_QUERY, readBody, readIfMatch, readQuery, refuseQuery, RESOURCE_ID, sendValidationError } from './validation.js';

const uuid = zod3.transform(z.string().regex(RESOURCE_ID), (id) => id.toLowerCase());

/** §41.1's borrowers: 1–20 Parties, no duplicates (`DUPLICATE` at the later position). */
const borrowers = zod3
  .array(uuid)
  .min(1)
  .max(20)
  .superRefine((ids, ctx) => {
    ids.forEach((id, i) => {
      if (ids.indexOf(id) !== i) ctx.addIssue({ code: 'custom', path: [i], params: { code: 'DUPLICATE' } });
    });
  });

/** Rule 3: strict; `reason` 1–500, trimmed, required (the debtor change's document). */
export const changeBody = z.object({ validFrom: businessDate, borrowerPartyIds: borrowers, reason: z.string().trim().min(1).max(500) }).strict();

const voidBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();

const listQuery = z.object({ asOf: businessDate.optional() });

export interface LoanBorrowerChangeCommands {
  readonly create: CreateBorrowerChange;
  readonly void: VoidBorrowerChange;
  readonly list: ListBorrowerChanges;
  readonly on: GetBorrowerPeriodOn;
}

/** A dated history of a Loan's borrowers (`financing.md` "Amendment of 2027-01-01", rules 3 and 4; VC-X-149). */
export function loanBorrowerChangeRoutes(commands: LoanBorrowerChangeCommands): Router {
  const router = express.Router();

  router.post('/loans/:loanId/borrower-changes', jsonBody('32kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'loanId', ifMatch: true, idempotency: true, bodySchema: changeBody });
    if (input === undefined) return;
    const body = input.bodyData;
    commands
      .create({
        principal: principalOf(res),
        loanId: input.id,
        validFrom: body.validFrom,
        borrowerPartyIds: body.borrowerPartyIds,
        reason: body.reason,
        ...input.expected,
        ...input.idempotency,
      })
      .then(({ period, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        sendPeriod(res.status(201), period);
      })
      .catch(next);
  });

  router.post('/loans/:loanId/borrower-changes/:borrowerPeriodId/void', jsonBody('16kb'), (req, res, next) => {
    const query = readQuery(NO_QUERY, req);
    const loanId = readId(req.params['loanId'], 'loanId', res);
    if (loanId === undefined) return;
    const borrowerPeriodId = readId(req.params['borrowerPeriodId'], 'borrowerPeriodId', res);
    if (borrowerPeriodId === undefined) return;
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
        borrowerPeriodId,
        reason: parsed.data.reason,
        ...(ifMatch.versions === undefined ? {} : { expectedVersions: ifMatch.versions }),
      })
      .then(({ period }) => sendPeriod(res, period))
      .catch(next);
  });

  router.get('/loans/:loanId/borrower-changes', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: listQuery, id: 'loanId' });
    if (input === undefined) return;
    const loanId = input.id;
    const { asOf } = input.queryData;
    const principal = principalOf(res);
    (asOf === undefined
      ? commands.list({ principal, loanId }).then((items) => ({ items: items.map(toDto) }))
      : commands.on({ principal, loanId, asOf }).then((period) => ({ asOf, period: period === null ? null : toDto(period) }))
    )
      .then((body) => res.json(body))
      .catch(next);
  });

  return router;
}

/** A single period with its version as `ETag` (the void's `If-Match`, as §41.3's sets). */
function sendPeriod(res: Response, period: LoanBorrowerPeriodView): void {
  res.setHeader('ETag', `"${period.version}"`);
  res.json(toDto(period));
}

export function toDto(p: LoanBorrowerPeriodView) {
  return {
    borrowerPeriodId: p.id,
    loanId: p.loanId,
    status: p.status,
    validFrom: p.validFrom,
    validUntil: p.validUntil,
    borrowerPartyIds: [...p.borrowerPartyIds],
    reason: p.reason,
    createdAt: p.createdAt.toISOString(),
    voidedAt: p.voidedAt?.toISOString() ?? null,
    voidReason: p.voidReason,
    version: p.version,
  };
}
