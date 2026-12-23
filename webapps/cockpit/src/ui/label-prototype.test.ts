import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/errors';
import { describeFieldError } from './error-text';
import {
  acquisitionStatusText,
  basisText,
  closingReasonText,
  entryStatusLabel,
  financingRefusalText,
  intervalText,
  loanStatusLabel,
  repaymentModelText,
} from './financing/financing-labels';
import { endReasonText, flagText } from './financing/figure-labels';
import {
  ambiguityText,
  batchStatusText,
  importRefusalText,
  orderText,
  previousExportText,
  resolutionText,
  rowErrorText,
  rowFieldText,
} from './imports/import-labels';
import {
  confidenceText,
  mrePaymentTypeText,
  reconciliationStatusLabel,
  suggestionReasonText,
  writeBackErrorText,
  writeBackStateLabel,
} from './rent/rent-labels';
import { accountStatusLabel, correctionRoleLabel, directionLabel, provenanceLabel, statusLabel } from './transactions/labels';

/**
 * Review of #355, H1: the label tables look a code up with `Object.hasOwn`, so a code from the server or MRE that is
 * the name of an `Object.prototype` member (`toString`, `constructor`, …) is an unknown code and shown with its code,
 * never the prototype's function. One line per table; each must turn red when its `hasOwn` becomes `in`.
 */

const KEYS = ['toString', 'constructor', 'hasOwnProperty', 'valueOf', '__proto__'] as const;

const TABLES: readonly (readonly [table: string, actual: (key: string) => unknown, expected: (key: string) => unknown])[] = [
  ['transactions STATUS', (k) => statusLabel(k).text, (k) => `Unbekannter Status (${k})`],
  ['transactions PROVENANCE', (k) => provenanceLabel(k).text, (k) => `Unbekannte Herkunft (${k})`],
  ['transactions DIRECTION', (k) => directionLabel(k).text, (k) => `Unbekannte Richtung (${k})`],
  ['transactions CORRECTION_ROLE', (k) => correctionRoleLabel(k).text, (k) => `Unbekannte Rolle (${k})`],
  ['transactions ACCOUNT_STATUS', (k) => accountStatusLabel(k).text, (k) => `unbekannter Status (${k})`],
  ['rent reconciliation status', (k) => reconciliationStatusLabel(k).text, (k) => `Unbekannter Status (${k})`],
  ['rent write-back state', (k) => writeBackStateLabel(k).text, (k) => `MRE: unbekannter Stand (${k})`],
  ['rent MRE_PAYMENT_TYPES', (k) => mrePaymentTypeText(k), (k) => `Unbekannte Zahlungsart (${k})`],
  ['rent CONFIDENCE', (k) => confidenceText(k), (k) => `unbekannt (${k})`],
  ['rent SUGGESTION_REASON', (k) => suggestionReasonText(k), (k) => `Unbekannter Grund (${k})`],
  ['rent WRITE_BACK_ERRORS', (k) => writeBackErrorText(k), (k) => `Fehler ${k}`],
  ['import BATCH_STATUS', (k) => batchStatusText(k), (k) => `Unbekannter Status (${k})`],
  ['import AMBIGUITY', (k) => ambiguityText(k), (k) => `Unbekannter Grund (${k})`],
  ['import RESOLUTION', (k) => resolutionText(k), (k) => `Unbekannte Entscheidung (${k})`],
  ['import ORDER', (k) => orderText(k), (k) => `unbekannte Reihenfolge (${k})`],
  ['import PREVIOUS_EXPORT', (k) => previousExportText(k), (k) => `Unbekanntes Ergebnis (${k})`],
  ['import ROW_CODES', (k) => rowErrorText({ field: 'betrag', code: k }), (k) => ({ name: 'Unbekanntes Feld (betrag)', text: `Code ${k}` })],
  ['import ROW_FIELDS', (k) => rowFieldText(k), (k) => `Unbekanntes Feld (${k})`],
  ['import IMPORT_ERROR', (k) => importRefusalText(new ApiError(422, 'IMPORT_ERROR', 'x', { reason: k }))[0], (k) => `Grund ${k}.`],
  ['import IBAN_REASONS', (k) => importRefusalText(new ApiError(422, 'ACCOUNT_IBAN_MISMATCH', 'x', { reason: k }))[0], (k) => `Grund ${k}.`],
  ['financing LOAN_STATUS', (k) => loanStatusLabel(k).text, (k) => `Unbekannter Status (${k})`],
  ['financing ENTRY_STATUS', (k) => entryStatusLabel(k).text, (k) => `Unbekannter Status (${k})`],
  ['financing REPAYMENT_MODEL', (k) => repaymentModelText(k), (k) => `Unbekannte Tilgungsart (${k})`],
  ['financing BASIS', (k) => basisText(k), (k) => `Unbekannte Grundlage (${k})`],
  ['financing CLOSING_REASON', (k) => closingReasonText(k), (k) => `Unbekannter Grund (${k})`],
  ['financing ACQUISITION_STATUS', (k) => acquisitionStatusText(k), (k) => `unbekannter Status (${k})`],
  ['financing INTERVAL', (k) => intervalText(k as unknown as number), (k) => `alle ${k} Monate`],
  ['financing UNPROCESSABLE', (k) => financingRefusalText(new ApiError(422, k, 'x'), 'Nichts'), (k) => `Nichts: der Server hat die Angaben abgelehnt (${k}).`],
  [
    'financing CONFLICT_REASONS',
    (k) => financingRefusalText(new ApiError(409, 'CONFLICT', 'x', { reason: k }), 'Nichts'),
    // Step F4 (§41 amendment of 2026-12-23, rule 8): an unknown reason is named neutrally.
    (k) => `Nichts: Der Vorgang wurde abgelehnt (${k}). Bitte die Seite neu laden.`,
  ],
  ['financing END_REASON', (k) => endReasonText(k), (k) => `Unbekanntes Planende (${k}).`],
  ['financing plan flags', (k) => flagText({ code: k, details: { transactionId: k } }).text, (k) => `Hinweis des Servers ohne deutsche Beschreibung (${k}).`],
  ['error-text SPECIAL_FIELD_NAMES and FIELD_CODE_TEXTS', (k) => describeFieldError({ field: k, code: k }), (k) => ({ name: k, text: `Code ${k}` })],
];

describe('prototype keys are unknown codes in every hasOwn label table (review of #355, H1)', () => {
  it.each(TABLES)('%s shows a prototype key with its code', (_table, actual, expected) => {
    for (const key of KEYS) expect(actual(key), key).toEqual(expected(key));
  });
});
