import type {
  AmendWegInputDto,
  AmendWegMembershipInputDto,
  CreateWegEconomicPlanInputDto,
  CreateWegInputDto,
  CreateWegMembershipInputDto,
  EndWegMembershipInputDto,
  PageDto,
  VoidWegInputDto,
  WegDto,
  WegEconomicPlanDto,
  WegMembershipDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, ifMatchForVersion, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';
import { checkRealm } from './transactions';

export type {
  AmendWegInputDto,
  AmendWegMembershipInputDto,
  CreateWegEconomicPlanInputDto,
  CreateWegInputDto,
  CreateWegMembershipInputDto,
  EndWegMembershipInputDto,
  VoidWegInputDto,
  WegDto,
  WegEconomicPlanDto,
  WegMembershipDto,
};

/**
 * The cockpit's area „WEG“, code PR 1 (weg.md amendment of 2026-12-24, VC-X-127 rules 2–6, 10 and 12): the Realm's WEGs,
 * one WEG, its memberships and their Wirtschaftspläne, the creates with the `Idempotency-Key` of the intent and every
 * other command with `If-Match` (the resource's ETag, else its version) and no key. No route outside `USED_ROUTES`
 * (gate/backend-pin.ts) is called.
 *
 * Every answer names its Realm (`mreRealmId`) and is checked as every Realm-bound DTO; an answer for another WEG,
 * membership or plan than the one asked for is refused, never shown (ui-guide.md §7.3).
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const unexpected = (what: string) => new ApiError(200, CLIENT_CODES.unexpected, `The answer names another ${what} than the one asked for.`);

function checkWeg(client: DeClient, wegId: string, data: WegDto): WegDto {
  checkRealm(client.realmId, [data]);
  if (typeof data.wegId !== 'string' || !same(data.wegId, wegId)) throw unexpected('WEG');
  return data;
}

function checkMembership(client: DeClient, data: WegMembershipDto, expected: { readonly membershipId?: string; readonly wegId?: string }): WegMembershipDto {
  checkRealm(client.realmId, [data]);
  if (typeof data.membershipId !== 'string') throw unexpected('membership');
  if (expected.membershipId !== undefined && !same(data.membershipId, expected.membershipId)) throw unexpected('membership');
  if (expected.wegId !== undefined && !same(data.wegId, expected.wegId)) throw unexpected('WEG');
  return data;
}

function checkPlan(
  client: DeClient,
  data: WegEconomicPlanDto,
  expected: { readonly economicPlanId?: string; readonly membershipId?: string },
): WegEconomicPlanDto {
  checkRealm(client.realmId, [data]);
  if (typeof data.economicPlanId !== 'string') throw unexpected('plan');
  if (expected.economicPlanId !== undefined && !same(data.economicPlanId, expected.economicPlanId)) throw unexpected('plan');
  if (expected.membershipId !== undefined && !same(data.membershipId, expected.membershipId)) throw unexpected('membership');
  return data;
}

/** A single read with the `ETag` it came with; every command sends it as `If-Match`. */
export interface Read<T> {
  readonly data: T;
  readonly etag: string;
}

/* ------------------------------------------------------------------ WEGs (§49.1) */

/** `GET /wegs` with the list's query (weg/weg-list-params.ts: `status`, `administratorPartyId`, `propertyReferenceId`, paging). */
export async function listWegs(client: DeClient, query: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<PageDto<WegDto>> {
  const { data } = await client.get<PageDto<WegDto>>('/wegs', { query, ...withSignal(signal) });
  checkRealm(client.realmId, data.items);
  return data;
}

export async function getWeg(client: DeClient, wegId: string, signal?: AbortSignal): Promise<Read<WegDto>> {
  const { data, etag } = await client.get<WegDto>(apiPath`/wegs/${wegId}`, withSignal(signal));
  checkWeg(client, wegId, data);
  return { data, etag: etag ?? ifMatchForVersion(data.version) };
}

/** `POST /wegs` with the `Idempotency-Key` of the user's intent: a replay answers the WEG of the first request. */
export async function createWeg(client: DeClient, body: CreateWegInputDto, idempotencyKey: string): Promise<WegDto> {
  const { data } = await client.post<WegDto>('/wegs', { body, idempotencyKey });
  checkRealm(client.realmId, [data]);
  if (typeof data.wegId !== 'string' || data.displayName !== body.displayName.trim()) throw unexpected('WEG');
  return data;
}

/** `POST /wegs/{id}/amend`: only the changed fields. */
export async function amendWeg(client: DeClient, wegId: string, body: AmendWegInputDto, ifMatch: string): Promise<WegDto> {
  const { data } = await client.post<WegDto>(apiPath`/wegs/${wegId}/amend`, { body, ifMatch });
  return checkWeg(client, wegId, data);
}

export async function voidWeg(client: DeClient, wegId: string, body: VoidWegInputDto, ifMatch: string): Promise<WegDto> {
  const { data } = await client.post<WegDto>(apiPath`/wegs/${wegId}/void`, { body, ifMatch });
  return checkWeg(client, wegId, data);
}

/* ------------------------------------------------------------------ Mitgliedschaften (§49.2) */

/** Every membership of a WEG, `VOID` ones included (the tab shows their status), first page of 200. */
export async function listMemberships(client: DeClient, wegId: string, signal?: AbortSignal): Promise<PageDto<WegMembershipDto>> {
  const { data } = await client.get<PageDto<WegMembershipDto>>(apiPath`/wegs/${wegId}/memberships`, {
    query: { status: 'ACTIVE,VOID', page: '1', pageSize: '200' },
    ...withSignal(signal),
  });
  for (const item of data.items) checkMembership(client, item, { wegId });
  return data;
}

/** `GET /weg-memberships/{id}`: the membership a refusal names (`OVERLAPPING_WEG_MEMBERSHIP`, rule 4), with its dates. */
export async function getMembership(client: DeClient, membershipId: string, signal?: AbortSignal): Promise<WegMembershipDto> {
  const { data } = await client.get<WegMembershipDto>(apiPath`/weg-memberships/${membershipId}`, withSignal(signal));
  return checkMembership(client, data, { membershipId });
}

/** `POST /wegs/{id}/memberships` with the `Idempotency-Key` of the intent; `miteigentumsanteil` as `"n/d"` (question 5). */
export async function createMembership(client: DeClient, wegId: string, body: CreateWegMembershipInputDto, idempotencyKey: string): Promise<WegMembershipDto> {
  const { data } = await client.post<WegMembershipDto>(apiPath`/wegs/${wegId}/memberships`, { body, idempotencyKey });
  checkMembership(client, data, { wegId });
  if (!same(data.propertyReferenceId, body.propertyReferenceId)) throw unexpected('unit');
  return data;
}

async function membershipCommand(client: DeClient, membershipId: string, tail: 'amend' | 'end' | 'void', body: unknown, ifMatch: string) {
  const { data } = await client.post<WegMembershipDto>(apiPath`/weg-memberships/${membershipId}/${tail}`, { body, ifMatch });
  return checkMembership(client, data, { membershipId });
}

/** `POST …/amend`: `sourceReferences` and `notes` only (the rest is fixed, §49.2). */
export const amendMembership = (client: DeClient, id: string, body: AmendWegMembershipInputDto, ifMatch: string) =>
  membershipCommand(client, id, 'amend', body, ifMatch);

export const endMembership = (client: DeClient, id: string, body: EndWegMembershipInputDto, ifMatch: string) =>
  membershipCommand(client, id, 'end', body, ifMatch);

export const voidMembership = (client: DeClient, id: string, body: VoidWegInputDto, ifMatch: string) => membershipCommand(client, id, 'void', body, ifMatch);

/* ------------------------------------------------------------------ Wirtschaftspläne (§49.5) */

/** Every plan of a membership, `VOID` ones included, first page of 200 (a plan per year, rarely more). */
export async function listPlans(client: DeClient, membershipId: string, signal?: AbortSignal): Promise<PageDto<WegEconomicPlanDto>> {
  const { data } = await client.get<PageDto<WegEconomicPlanDto>>(apiPath`/weg-memberships/${membershipId}/economic-plans`, {
    query: { status: 'ACTIVE,VOID', page: '1', pageSize: '200' },
    ...withSignal(signal),
  });
  for (const item of data.items) checkPlan(client, item, { membershipId });
  return data;
}

/** `POST /weg-memberships/{id}/economic-plans` with the `Idempotency-Key` of the intent. Never a booking (ui-guide.md §6.10). */
export async function createPlan(
  client: DeClient,
  membershipId: string,
  body: CreateWegEconomicPlanInputDto,
  idempotencyKey: string,
): Promise<WegEconomicPlanDto> {
  const { data } = await client.post<WegEconomicPlanDto>(apiPath`/weg-memberships/${membershipId}/economic-plans`, { body, idempotencyKey });
  return checkPlan(client, data, { membershipId });
}

export async function voidPlan(client: DeClient, economicPlanId: string, body: VoidWegInputDto, ifMatch: string): Promise<WegEconomicPlanDto> {
  const { data } = await client.post<WegEconomicPlanDto>(apiPath`/weg-economic-plans/${economicPlanId}/void`, { body, ifMatch });
  return checkPlan(client, data, { economicPlanId });
}
