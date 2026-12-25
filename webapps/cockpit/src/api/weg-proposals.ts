import type { HausgeldProposalDto, PageDto, SettlementProposalDto, WegMembershipDto } from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';
import { checkRealm } from './transactions';

export type { HausgeldProposalDto, SettlementProposalDto };

/**
 * The cockpit's area „WEG“, code PR 3 (weg.md amendment of 2026-12-24, VC-X-127 rule 11): what a booking's split editor
 * reads of the WEG. The memberships of one Wohnung (§49.2), and the two proposals (§49.6, §51), reads that change
 * nothing: the cockpit applies them only to the editor's draft, the user saves with `PUT …/splits`. No route outside
 * `USED_ROUTES` (gate/backend-pin.ts) is called; an answer for another Realm, Wohnung, booking or statement is refused.
 */

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const unexpected = (what: string) => new ApiError(200, CLIENT_CODES.unexpected, `The answer names another ${what} than the one asked for.`);

/** `GET /property-references/{id}/weg-memberships`: the Wohnung's memberships (its history, first page of 200). */
export async function listUnitMemberships(client: DeClient, propertyReferenceId: string, signal?: AbortSignal): Promise<PageDto<WegMembershipDto>> {
  const { data } = await client.get<PageDto<WegMembershipDto>>(apiPath`/property-references/${propertyReferenceId}/weg-memberships`, {
    query: { page: '1', pageSize: '200' },
    ...withSignal(signal),
  });
  checkRealm(client.realmId, data.items);
  if (data.items.some((m) => typeof m.membershipId !== 'string' || !same(m.propertyReferenceId, propertyReferenceId))) throw unexpected('unit');
  return data;
}

/**
 * `GET /transactions/{id}/hausgeld-proposal` (§49.6), with the Wohnung where one is chosen; without one the backend reads
 * the booking's own (`NO_UNIT` when it has none).
 */
export async function getHausgeldProposal(
  client: DeClient,
  transactionId: string,
  propertyReferenceId: string | undefined,
  signal?: AbortSignal,
): Promise<HausgeldProposalDto> {
  const { data } = await client.get<HausgeldProposalDto>(apiPath`/transactions/${transactionId}/hausgeld-proposal`, {
    ...(propertyReferenceId === undefined ? {} : { query: { propertyReferenceId } }),
    ...withSignal(signal),
  });
  if (typeof data.transactionId !== 'string' || !same(data.transactionId, transactionId)) throw unexpected('booking');
  if (propertyReferenceId !== undefined && !same(data.propertyReferenceId, propertyReferenceId)) throw unexpected('unit');
  return data;
}

/** `GET /transactions/{id}/settlement-proposal?statementId=` (§51): the split of the statement's Abrechnungsspitze. */
export async function getSettlementProposal(
  client: DeClient,
  transactionId: string,
  statementId: string,
  signal?: AbortSignal,
): Promise<SettlementProposalDto> {
  const { data } = await client.get<SettlementProposalDto>(apiPath`/transactions/${transactionId}/settlement-proposal`, {
    query: { statementId },
    ...withSignal(signal),
  });
  if (typeof data.transactionId !== 'string' || !same(data.transactionId, transactionId)) throw unexpected('booking');
  if (!same(data.statementId, statementId)) throw unexpected('statement');
  return data;
}
