import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import {
  FORECASTS,
  LOCAL_RENT_BASES,
  MAX_USE_EVIDENCE,
  MAX_USE_PERIODS,
  USES,
  type CreateUseStatement,
  type ListUseStatements,
  type UsePeriod,
  type UseStatement,
  type VoidUseStatement,
} from '../application/index.js';
import { zod3 } from '../shared/index.js';
import { principalOf } from './access-middleware.js';
import { businessDate, optionalText } from './acquisitions.js';
import { readRouteInput } from './route-input.js';
import { integerIn, jsonBody, money } from './validation.js';

/**
 * The use statements of a PropertyReference per tax year (api-design.md §58ZA "Routes", VC-X-134 code PR 1; Entscheidung
 * des Projektinhabers, 2026-12-31): create (`Idempotency-Key`), list per year, void (`If-Match`). Strict bodies and
 * queries (§58W, §58X): the shape is checked here (`400`, all field errors at once), §58ZA's rules by the use case
 * (`422`), one `VALID` statement per year (`409`). Called by the cockpit's „Nutzung im Jahr“ since code PR 2 (ui-guide §6.13).
 */

export interface UseStatementCommands {
  readonly create: CreateUseStatement;
  readonly list: ListUseStatements;
  readonly void: VoidUseStatement;
}

const evidence = zod3.array(z.string().trim().min(1).max(500)).min(1).max(MAX_USE_EVIDENCE);

const period = z
  .object({
    from: businessDate,
    until: businessDate,
    use: z.enum(USES),
    agreedRent: money.nullish(),
    agreedRentEvidence: evidence.nullish(),
    localRent: money.nullish(),
    localRentBasis: z.enum(LOCAL_RENT_BASES).nullish(),
    localRentEvidence: evidence.nullish(),
    forecast: z.enum(FORECASTS).nullish(),
    forecastEvidence: evidence.nullish(),
  })
  .strict();

// Exported for the client contract's type only.
export const createUseStatementBody = z
  .object({
    year: integerIn(2000, 2100),
    periods: zod3.array(period).min(1).max(MAX_USE_PERIODS),
    notes: optionalText(2000).nullish(),
  })
  .strict();

// Exported for the client contract's type only (VC-X-134 code PR 2, the cockpit's „Ungültig setzen“).
export const voidUseStatementBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();

/** `year` is required, 2000–2100 (§58C's range): the list is one year's. */
const listQuery = z.object({
  year: zod3.transform(z.string(), (value, ctx) => {
    if (!/^\d{1,9}$/.test(value)) ctx.addIssue({ code: 'custom', params: { code: 'INVALID_FORMAT' } });
    else if (Number(value) < 2000 || Number(value) > 2100) ctx.addIssue({ code: 'custom', params: { code: 'OUT_OF_RANGE' } });
    else return Number(value);
    return z.NEVER;
  }),
});

const PATH = '/property-references/:propertyReferenceId/use-statements';

export function useStatementRoutes(commands: UseStatementCommands): Router {
  const router = express.Router();

  router.post(PATH, jsonBody('64kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'propertyReferenceId', idempotency: true, bodySchema: createUseStatementBody });
    if (input === undefined) return;
    const body = input.bodyData;
    commands
      .create({
        principal: principalOf(res),
        propertyReferenceId: input.id,
        year: body.year,
        periods: body.periods.map((p): UsePeriod => ({
          from: p.from,
          until: p.until,
          use: p.use,
          agreedRent: p.agreedRent ?? null,
          agreedRentEvidence: p.agreedRentEvidence ?? null,
          localRent: p.localRent ?? null,
          localRentBasis: p.localRentBasis ?? null,
          localRentEvidence: p.localRentEvidence ?? null,
          forecast: p.forecast ?? null,
          forecastEvidence: p.forecastEvidence ?? null,
        })),
        notes: body.notes ?? null,
        ...input.idempotency,
      })
      .then(({ statement, replayed }) => {
        if (replayed) res.setHeader('Idempotent-Replayed', 'true');
        // No route reads one statement: the Location names the year's list.
        res.setHeader('Location', `/api/v1/property-references/${statement.propertyReferenceId}/use-statements?year=${statement.year}`);
        send(res.status(201), statement);
      })
      .catch(next);
  });

  router.get(PATH, (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: listQuery, id: 'propertyReferenceId' });
    if (input === undefined) return;
    commands
      .list({ principal: principalOf(res), propertyReferenceId: input.id, year: input.queryData.year })
      .then((items) => res.json({ items: items.map(useStatementDto) }))
      .catch(next);
  });

  router.post('/use-statements/:statementId/void', jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'statementId', ifMatch: true, bodySchema: voidUseStatementBody });
    if (input === undefined) return;
    commands
      .void({ principal: principalOf(res), statementId: input.id, reason: input.bodyData.reason, ...input.expected })
      .then(({ statement }) => send(res, statement))
      .catch(next);
  });

  return router;
}

/** A statement with its version as `ETag` for the next `If-Match` (api-design.md §16.1). */
function send(res: Response, statement: UseStatement): void {
  res.setHeader('ETag', `"${statement.version}"`);
  res.json(useStatementDto(statement));
}

export const useStatementDto = (s: UseStatement) => ({
  statementId: s.id,
  propertyReferenceId: s.propertyReferenceId,
  year: s.year,
  status: s.status,
  periods: s.periods.map((p) => ({
    from: p.from,
    until: p.until,
    use: p.use,
    agreedRent: p.agreedRent?.toJSON() ?? null,
    agreedRentEvidence: p.agreedRentEvidence === null ? null : [...p.agreedRentEvidence],
    localRent: p.localRent?.toJSON() ?? null,
    localRentBasis: p.localRentBasis,
    localRentEvidence: p.localRentEvidence === null ? null : [...p.localRentEvidence],
    forecast: p.forecast,
    forecastEvidence: p.forecastEvidence === null ? null : [...p.forecastEvidence],
  })),
  notes: s.notes,
  voidedAt: s.voidedAt?.toISOString() ?? null,
  voidReason: s.voidReason,
  createdAt: s.createdAt.toISOString(),
  version: s.version,
});
