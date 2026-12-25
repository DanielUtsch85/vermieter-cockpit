import type {
  AmendWegSpecialAssessmentInputDto,
  CreateWegSpecialAssessmentInputDto,
  PageDto,
  VoidWegInputDto,
  WegAnnualStatementDto,
  WegAnnualStatementInputDto,
  WegAnnualStatementListItemDto,
  WegAssessmentUsesInputDto,
  WegSpecialAssessmentDto,
  WegSpecialAssessmentListItemDto,
  WegStatementComparisonDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, ifMatchForVersion, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';
import { checkRealm } from './transactions';
import type { Read } from './wegs';

export type {
  AmendWegSpecialAssessmentInputDto,
  CreateWegSpecialAssessmentInputDto,
  WegAnnualStatementDto,
  WegAnnualStatementInputDto,
  WegAnnualStatementListItemDto,
  WegAssessmentUsesInputDto,
  WegSpecialAssessmentDto,
  WegSpecialAssessmentListItemDto,
  WegStatementComparisonDto,
};

/**
 * The cockpit's area „WEG“, code PR 2 (weg.md amendment of 2026-12-24, VC-X-127 rules 7–9, 10 and 12): a membership's
 * Jahresabrechnungen (§50) with their comparison (§51) and its Sonderumlagen (§51A). The creates take the
 * `Idempotency-Key` of the intent; replace, confirm, amend, uses and void take `If-Match` (the ETag of the single read,
 * else the version) and no key. Never the `settlement-proposal` (code PR 3) or a `tax-meaning` read (question 3).
 *
 * Every answer names its Realm and is checked as every Realm-bound DTO; an answer for another statement, assessment or
 * membership than the one asked for is refused, never shown (ui-guide.md §7.3).
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const unexpected = (what: string) => new ApiError(200, CLIENT_CODES.unexpected, `The answer names another ${what} than the one asked for.`);

interface Expected {
  readonly id?: string;
  readonly membershipId?: string;
}

function checkStatement<T extends WegAnnualStatementListItemDto>(client: DeClient, data: T, expected: Expected): T {
  checkRealm(client.realmId, [data]);
  if (typeof data.statementId !== 'string') throw unexpected('statement');
  if (expected.id !== undefined && !same(data.statementId, expected.id)) throw unexpected('statement');
  if (expected.membershipId !== undefined && !same(data.membershipId, expected.membershipId)) throw unexpected('membership');
  return data;
}

function checkAssessment<T extends WegSpecialAssessmentListItemDto>(client: DeClient, data: T, expected: Expected): T {
  checkRealm(client.realmId, [data]);
  if (typeof data.assessmentId !== 'string') throw unexpected('assessment');
  if (expected.id !== undefined && !same(data.assessmentId, expected.id)) throw unexpected('assessment');
  if (expected.membershipId !== undefined && !same(data.membershipId, expected.membershipId)) throw unexpected('membership');
  return data;
}

/** Every entry of a membership, `VOID` ones included (the tabs show their status), first page of 200. */
const ALL = { page: '1', pageSize: '200' } as const;

/* ------------------------------------------------------------------ Jahresabrechnungen (§50, §51) */

export async function listStatements(client: DeClient, membershipId: string, signal?: AbortSignal): Promise<PageDto<WegAnnualStatementListItemDto>> {
  const { data } = await client.get<PageDto<WegAnnualStatementListItemDto>>(apiPath`/weg-memberships/${membershipId}/annual-statements`, {
    query: { status: 'DRAFT,CONFIRMED,SUPERSEDED,VOID', ...ALL },
    ...withSignal(signal),
  });
  for (const item of data.items) checkStatement(client, item, { membershipId });
  return data;
}

export async function getStatement(client: DeClient, statementId: string, signal?: AbortSignal): Promise<Read<WegAnnualStatementDto>> {
  const { data, etag } = await client.get<WegAnnualStatementDto>(apiPath`/weg-annual-statements/${statementId}`, withSignal(signal));
  checkStatement(client, data, { id: statementId });
  return { data, etag: etag ?? ifMatchForVersion(data.version) };
}

/** `POST /weg-memberships/{id}/annual-statements` with the `Idempotency-Key` of the intent: a `DRAFT` with the whole content. */
export async function createStatement(
  client: DeClient,
  membershipId: string,
  body: WegAnnualStatementInputDto,
  idempotencyKey: string,
): Promise<WegAnnualStatementDto> {
  const { data } = await client.post<WegAnnualStatementDto>(apiPath`/weg-memberships/${membershipId}/annual-statements`, { body, idempotencyKey });
  checkStatement(client, data, { membershipId });
  if (data.financialYear !== body.financialYear) throw unexpected('statement');
  return data;
}

/** `PUT /weg-annual-statements/{id}`: the whole content again, while `DRAFT` (ui-guide.md §6.10). */
export async function replaceStatement(
  client: DeClient,
  statementId: string,
  body: WegAnnualStatementInputDto,
  ifMatch: string,
): Promise<WegAnnualStatementDto> {
  const { data } = await client.put<WegAnnualStatementDto>(apiPath`/weg-annual-statements/${statementId}`, { body, ifMatch });
  return checkStatement(client, data, { id: statementId });
}

/** `POST …/confirm` with an empty body; `supersedes` is part of the content (set by a replace first). */
export async function confirmStatement(client: DeClient, statementId: string, ifMatch: string): Promise<WegAnnualStatementDto> {
  const { data } = await client.post<WegAnnualStatementDto>(apiPath`/weg-annual-statements/${statementId}/confirm`, { body: {}, ifMatch });
  return checkStatement(client, data, { id: statementId });
}

export async function voidStatement(client: DeClient, statementId: string, body: VoidWegInputDto, ifMatch: string): Promise<WegAnnualStatementDto> {
  const { data } = await client.post<WegAnnualStatementDto>(apiPath`/weg-annual-statements/${statementId}/void`, { body, ifMatch });
  return checkStatement(client, data, { id: statementId });
}

/** `GET …/comparison` (§51): only for a `CONFIRMED` or `SUPERSEDED` statement (the caller never reads it for another). */
export async function getComparison(client: DeClient, statementId: string, signal?: AbortSignal): Promise<WegStatementComparisonDto> {
  const { data } = await client.get<WegStatementComparisonDto>(apiPath`/weg-annual-statements/${statementId}/comparison`, withSignal(signal));
  if (typeof data.statementId !== 'string' || !same(data.statementId, statementId)) throw unexpected('statement');
  return data;
}

/* ------------------------------------------------------------------ Sonderumlagen (§51A) */

/** Without `asOf`: the backend derives `covered`, `overdue` and the status at today in Europe/Berlin (rule 9). */
export async function listAssessments(client: DeClient, membershipId: string, signal?: AbortSignal): Promise<PageDto<WegSpecialAssessmentListItemDto>> {
  const { data } = await client.get<PageDto<WegSpecialAssessmentListItemDto>>(apiPath`/weg-memberships/${membershipId}/special-assessments`, {
    query: { status: 'ACTIVE,SETTLED,VOID', ...ALL },
    ...withSignal(signal),
  });
  for (const item of data.items) checkAssessment(client, item, { membershipId });
  return data;
}

export async function getAssessment(client: DeClient, assessmentId: string, signal?: AbortSignal): Promise<Read<WegSpecialAssessmentDto>> {
  const { data, etag } = await client.get<WegSpecialAssessmentDto>(apiPath`/weg-special-assessments/${assessmentId}`, withSignal(signal));
  checkAssessment(client, data, { id: assessmentId });
  return { data, etag: etag ?? ifMatchForVersion(data.version) };
}

export async function createAssessment(
  client: DeClient,
  membershipId: string,
  body: CreateWegSpecialAssessmentInputDto,
  idempotencyKey: string,
): Promise<WegSpecialAssessmentDto> {
  const { data } = await client.post<WegSpecialAssessmentDto>(apiPath`/weg-memberships/${membershipId}/special-assessments`, { body, idempotencyKey });
  checkAssessment(client, data, { membershipId });
  if (data.resolutionDate !== body.resolutionDate) throw unexpected('assessment');
  return data;
}

/** `POST …/amend`: the whole content but `resolutionDate` (fixed with the membership, §51A). */
export async function amendAssessment(
  client: DeClient,
  assessmentId: string,
  body: AmendWegSpecialAssessmentInputDto,
  ifMatch: string,
): Promise<WegSpecialAssessmentDto> {
  const { data } = await client.post<WegSpecialAssessmentDto>(apiPath`/weg-special-assessments/${assessmentId}/amend`, { body, ifMatch });
  return checkAssessment(client, data, { id: assessmentId });
}

/** `PUT …/uses`: the whole list again; a use never creates a booking (ui-guide.md §6.10). */
export async function replaceUses(client: DeClient, assessmentId: string, body: WegAssessmentUsesInputDto, ifMatch: string): Promise<WegSpecialAssessmentDto> {
  const { data } = await client.put<WegSpecialAssessmentDto>(apiPath`/weg-special-assessments/${assessmentId}/uses`, { body, ifMatch });
  return checkAssessment(client, data, { id: assessmentId });
}

export async function voidAssessment(client: DeClient, assessmentId: string, body: VoidWegInputDto, ifMatch: string): Promise<WegSpecialAssessmentDto> {
  const { data } = await client.post<WegSpecialAssessmentDto>(apiPath`/weg-special-assessments/${assessmentId}/void`, { body, ifMatch });
  return checkAssessment(client, data, { id: assessmentId });
}
