import type { LoanLettingEndedProposalDto } from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { checkLoan, withSignal } from './loans';

export type { LoanLettingEndedProposalDto };

/** The inputs of the proposal read: never stored, never in the URL (VC-X-121, decided question 2). */
export interface ProposalInputs {
  readonly propertyReferenceId: string;
  /** EUR as the API's decimal string (`150000.00`); absent: no number (`proposal: null`). */
  readonly usableProceeds?: string;
  /** A business day, not before the end of letting; absent: the end of letting. */
  readonly asOf?: string;
}

/**
 * `GET /loans/{loanId}/reviews/letting-ended` (api-design.md §58V amendment of 2026-12-22, rule 7; VC-X-121 rule 2): the
 * review with what DE knows and the proposal of a ratio, a read only: the cockpit applies nothing. Exactly the three
 * parameters are sent. The answer names the Loan and the PropertyReference asked for, or it is refused, never shown.
 */
export async function getLettingEndedProposal(
  client: DeClient,
  loanId: string,
  inputs: ProposalInputs,
  signal?: AbortSignal,
): Promise<LoanLettingEndedProposalDto> {
  const query: Record<string, string> = { propertyReferenceId: inputs.propertyReferenceId };
  if (inputs.usableProceeds !== undefined) query['usableProceeds'] = inputs.usableProceeds;
  if (inputs.asOf !== undefined) query['asOf'] = inputs.asOf;
  const { data } = await client.get<LoanLettingEndedProposalDto>(apiPath`/loans/${loanId}/reviews/letting-ended`, { query, ...withSignal(signal) });
  checkLoan(loanId, [data]);
  if (typeof data.propertyReferenceId !== 'string' || data.propertyReferenceId.toLowerCase() !== inputs.propertyReferenceId.toLowerCase()) {
    throw new ApiError(200, CLIENT_CODES.unexpected, 'The answer names another object than the one asked for.');
  }
  return data;
}
