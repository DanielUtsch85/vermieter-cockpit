import { type UseStatement, type UseStatementRefusal, type UseStatementRepository, type UseStatementRequest } from '../domains/taxation/index.js';
import type { RealmPrincipal } from './access.js';
import { IdempotencyKeyConflictError, VersionConflictError } from './errors.js';
import { PropertyReferenceNotFoundError } from './refresh-property-reference.js';

/**
 * The use statements of a PropertyReference per tax year (api-design.md §58ZA "Routes", VC-X-134 code PR 1), in the
 * caller's verified Realm. Input arrives validated in shape from the API boundary (`400`); the rules of §58ZA refuse
 * with `422`, one `VALID` statement per year with `409`.
 */

/** A rule of §58ZA refuses the statement (→ 422 with the refusal's code and details). */
export class UseStatementRefusedError extends Error {
  override readonly name = 'UseStatementRefusedError';

  constructor(readonly refusal: UseStatementRefusal) {
    super(refusal.kind);
  }
}

/** One `VALID` statement per PropertyReference and year (→ 409, `reason = "USE_STATEMENT_EXISTS"`). */
export class UseStatementExistsError extends Error {
  override readonly name = 'UseStatementExistsError';

  constructor(readonly statementId: string) {
    super(`Use statement ${statementId} is VALID for the year`);
  }
}

export class UseStatementNotFoundError extends Error {
  override readonly name = 'UseStatementNotFoundError';

  constructor(readonly statementId: string) {
    super(`Use statement ${statementId} not found`);
  }
}

const actorOf = (principal: RealmPrincipal) => ({ actorType: 'USER', actorId: principal.email }) as const;

/** §15: the fingerprint of the normalized request (ids lower-case, money as JSON, absent inputs as `null`). */
export function useStatementFingerprint(propertyReferenceId: string, request: UseStatementRequest): string {
  return JSON.stringify([
    propertyReferenceId.toLowerCase(),
    request.year,
    request.periods.map((p) => [
      p.from,
      p.until,
      p.use,
      p.agreedRent?.toJSON() ?? null,
      p.agreedRentEvidence,
      p.localRent?.toJSON() ?? null,
      p.localRentBasis,
      p.localRentEvidence,
      p.forecast,
      p.forecastEvidence,
    ]),
    request.notes,
  ]);
}

export interface CreateUseStatementInput extends UseStatementRequest {
  readonly principal: RealmPrincipal;
  readonly propertyReferenceId: string;
  readonly idempotencyKey?: string;
}

export type CreateUseStatement = (input: CreateUseStatementInput) => Promise<{ readonly statement: UseStatement; readonly replayed: boolean }>;

/** `POST …/use-statements`: the key, the PropertyReference (`404`), the rules of §58ZA (`422`), one `VALID` per year (`409`). */
export function createUseStatement(deps: { readonly repository: UseStatementRepository }): CreateUseStatement {
  return async ({ principal, propertyReferenceId, idempotencyKey, ...request }) => {
    const outcome = await deps.repository.create(
      propertyReferenceId,
      principal.mreRealmId,
      request,
      actorOf(principal),
      idempotencyKey === undefined ? undefined : { key: idempotencyKey, fingerprint: useStatementFingerprint(propertyReferenceId, request) },
    );
    switch (outcome.kind) {
      case 'CREATED':
        return { statement: outcome.statement, replayed: false };
      case 'REPLAYED':
        return { statement: outcome.statement, replayed: true };
      case 'IDEMPOTENCY_CONFLICT':
        throw new IdempotencyKeyConflictError('Idempotency-Key was already used with a different payload');
      case 'PROPERTY_REFERENCE_NOT_FOUND':
        throw new PropertyReferenceNotFoundError(propertyReferenceId);
      case 'USE_STATEMENT_EXISTS':
        throw new UseStatementExistsError(outcome.statementId);
      case 'REFUSED':
        throw new UseStatementRefusedError(outcome.refusal);
    }
  };
}

export type VoidUseStatement = (input: {
  readonly principal: RealmPrincipal;
  readonly statementId: string;
  readonly reason: string;
  readonly expectedVersions?: readonly number[];
}) => Promise<{ readonly statement: UseStatement; readonly changed: boolean }>;

/** `POST /use-statements/{id}/void`: `404` → already `VOID` (no-op, the first reason kept) → `If-Match` (`412`) → `200`. */
export function voidUseStatement(deps: { readonly repository: UseStatementRepository; readonly now?: () => Date }): VoidUseStatement {
  const now = deps.now ?? (() => new Date());
  return async ({ principal, statementId, reason, expectedVersions }) => {
    const outcome = await deps.repository.void(statementId, principal.mreRealmId, reason, now(), actorOf(principal), expectedVersions);
    switch (outcome.kind) {
      case 'VOIDED':
        return { statement: outcome.statement, changed: outcome.changed };
      case 'NOT_FOUND':
        throw new UseStatementNotFoundError(statementId);
      case 'VERSION_CONFLICT':
        throw new VersionConflictError(outcome.expectedVersions, outcome.currentVersion);
    }
  };
}

export type ListUseStatements = (input: {
  readonly principal: RealmPrincipal;
  readonly propertyReferenceId: string;
  readonly year: number;
}) => Promise<readonly UseStatement[]>;

/** `GET …/use-statements?year=`: every statement of the year, `VALID` and `VOID`, by `createdAt`. */
export function listUseStatements(deps: { readonly repository: UseStatementRepository }): ListUseStatements {
  return async ({ principal, propertyReferenceId, year }) => {
    const items = await deps.repository.list(propertyReferenceId, principal.mreRealmId, year);
    if (items === undefined) throw new PropertyReferenceNotFoundError(propertyReferenceId);
    return items;
  };
}
