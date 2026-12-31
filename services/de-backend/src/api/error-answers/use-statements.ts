import { UseStatementExistsError, UseStatementNotFoundError, UseStatementRefusedError } from '../../application/index.js';
import { answer, on } from './answer.js';

/** The answers to the errors of the use statements (api-design.md §58ZA "Routes", VC-X-134; part of the central table). */
export const USE_STATEMENT_ANSWERS = [
  on(UseStatementRefusedError, (error) => {
    const { kind, ...details } = error.refusal;
    return answer(422, kind, 'The use statement is refused.', details);
  }),
  // §58ZA: `409 USE_STATEMENT_EXISTS` with `details.statementId`, in the shape of every 409 (as §41.3's ALLOCATION_NOT_LAST).
  on(UseStatementExistsError, (error) =>
    answer(409, 'CONFLICT', 'A VALID use statement exists for the year; void it first.', { reason: 'USE_STATEMENT_EXISTS', statementId: error.statementId }),
  ),
  on(UseStatementNotFoundError, (error) => answer(404, 'NOT_FOUND', 'Use statement not found.', { statementId: error.statementId })),
];
