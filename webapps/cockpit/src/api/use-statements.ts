import type { CreateUseStatementInputDto, UseStatementDto, VoidUseStatementInputDto } from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, ifMatchForVersion, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';

export type { CreateUseStatementInputDto, UseStatementDto, VoidUseStatementInputDto };

/**
 * The use statements of „Nutzung im Jahr“ (taxation.md §58ZA, VC-X-134 code PR 2; ui-guide.md §6.13): the year's list
 * (`GET …/use-statements?year=`, read on „Angaben anzeigen“ and before „Ungültig setzen“ for the version), the create
 * with the intent's `Idempotency-Key` and no `If-Match`, and the void with `If-Match: "{version}"` and no key. An answer
 * naming another PropertyReference, year or statement is refused, never shown (ui-guide.md §7.3).
 */

const same = (a: unknown, b: string) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();
const unexpected = (what: string) => new ApiError(200, CLIENT_CODES.unexpected, `The answer names another ${what} than the one asked for.`);

function checkStatement(data: UseStatementDto, propertyReferenceId: string, year: number): UseStatementDto {
  if (!same(data.propertyReferenceId, propertyReferenceId) || data.year !== year) throw unexpected('property or year');
  return data;
}

/** `GET /property-references/{id}/use-statements?year=`: the year's `VALID` and `VOID` statements, by `createdAt`. */
export async function listUseStatements(
  client: DeClient,
  propertyReferenceId: string,
  year: number,
  signal?: AbortSignal,
): Promise<readonly UseStatementDto[]> {
  const { data } = await client.get<{ readonly items: readonly UseStatementDto[] }>(apiPath`/property-references/${propertyReferenceId}/use-statements`, {
    query: { year: String(year) },
    ...withSignal(signal),
  });
  return data.items.map((item) => checkStatement(item, propertyReferenceId, year));
}

/** `POST /property-references/{id}/use-statements` („Ja, Nutzung angeben“) with the intent's `Idempotency-Key`; a replay answers as a `201`. */
export async function createUseStatement(
  client: DeClient,
  propertyReferenceId: string,
  body: CreateUseStatementInputDto,
  idempotencyKey: string,
): Promise<UseStatementDto> {
  const { data } = await client.post<UseStatementDto>(apiPath`/property-references/${propertyReferenceId}/use-statements`, { body, idempotencyKey });
  return checkStatement(data, propertyReferenceId, body.year);
}

/**
 * `POST /use-statements/{statementId}/void` („Ja, ungültig setzen“) with the version read as `If-Match`, never an
 * `Idempotency-Key`; `true` when this void changed the statement, `false` for a statement already `VOID` (`200`
 * unchanged, its first reason kept, before `If-Match` is compared: the version read or a reason other than the one sent).
 */
export async function voidUseStatement(client: DeClient, statement: UseStatementDto, body: VoidUseStatementInputDto): Promise<boolean> {
  const { statementId, propertyReferenceId, year, version } = statement;
  const { data } = await client.post<UseStatementDto>(apiPath`/use-statements/${statementId}/void`, { body, ifMatch: ifMatchForVersion(version) });
  if (!same(checkStatement(data, propertyReferenceId, year).statementId, statementId)) throw unexpected('statement');
  return data.version !== version && data.voidReason === body.reason;
}
