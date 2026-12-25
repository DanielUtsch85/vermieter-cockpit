import type { AcquisitionTransferDateInputDto, AlignAcquisitionInputDto, CreateAcquisitionInputDto } from '../api/acquisitions';
import type { CloseOwnershipInputDto, CreateOwnershipInputDto, OwnershipChangeInputDto } from '../api/ownerships';
import { lines, MAX_NOTES, MAX_REFERENCE_LENGTH, MAX_REFERENCES, type DraftResult } from '../financing/loan-draft';
import { checkReason } from '../rent/reconciliation-rules';
import { parseAmountInput } from '../transactions/split-amount';

/**
 * The forms of the area „Erwerbe“, code PR 1 (acquisition.md amendment of 2026-12-25, VC-X-128 rules 3–6), as pure
 * functions: the typed values in, the request body or the problems out. Only what the form can know is checked; every
 * rule between values and against the stored state (`BEFORE_CONTRACT_DATE` of a later transfer, `PARTY_INACTIVE`,
 * `OVERLAPPING_OWNERSHIP`, `OWNERSHIP_TOTAL_EXCEEDS_ONE`, …) is the backend's. Shares are sent as typed („1/2“, decided
 * question 4): never prefilled, reduced or summed here; amounts as the API's decimal strings.
 */

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (value: string) => BUSINESS_DATE.test(value.trim());
const optionalText = (value: string) => (value.trim() === '' ? undefined : value.trim());
export const MAX_PARTIES = 20;

export type AcquisitionProblem =
  | 'PROPERTY_MISSING'
  | 'PRICE_INVALID'
  | 'SHARE_INVALID'
  | 'CONTRACT_DATE_INVALID'
  | 'TRANSFER_DATE_INVALID'
  | 'TRANSFER_BEFORE_CONTRACT'
  | 'REGISTRY_DATE_INVALID'
  | 'REGISTRY_BEFORE_CONTRACT'
  | 'BUYERS_MISSING'
  | 'TOO_MANY_BUYERS'
  | 'TOO_MANY_SELLERS'
  | 'BUYER_IS_SELLER'
  | 'TOO_MANY_SOURCES'
  | 'SOURCE_TOO_LONG'
  | 'NOTES_TOO_LONG';

export interface AcquisitionForm {
  readonly propertyReferenceId: string;
  readonly purchasePrice: string;
  /** „Erworbener Anteil“: „1/1“ by default (rule 3), sent as typed. */
  readonly acquiredShare: string;
  readonly contractDate: string;
  readonly economicTransferDate: string;
  readonly landRegistryTransferDate: string;
  readonly buyerPartyIds: readonly string[];
  readonly sellerPartyIds: readonly string[];
  /** „Quellen“: one per line. */
  readonly sourceReferences: string;
  readonly notes: string;
}

export const EMPTY_ACQUISITION_FORM: AcquisitionForm = {
  propertyReferenceId: '',
  purchasePrice: '',
  acquiredShare: '1/1',
  contractDate: '',
  economicTransferDate: '',
  landRegistryTransferDate: '',
  buyerPartyIds: [],
  sellerPartyIds: [],
  sourceReferences: '',
  notes: '',
};

type SourceProblem = 'TOO_MANY_SOURCES' | 'SOURCE_TOO_LONG';

function sourceProblems(text: string): SourceProblem[] {
  const list = lines(text);
  return [
    ...(list.length > MAX_REFERENCES ? (['TOO_MANY_SOURCES'] as const) : []),
    ...(list.some((line) => line.length > MAX_REFERENCE_LENGTH) ? (['SOURCE_TOO_LONG'] as const) : []),
  ];
}

export function checkAcquisition(form: AcquisitionForm): DraftResult<CreateAcquisitionInputDto, AcquisitionProblem> {
  const problems: AcquisitionProblem[] = [];
  if (form.propertyReferenceId === '') problems.push('PROPERTY_MISSING');
  const price = parseAmountInput(form.purchasePrice);
  if (!price.ok || price.cents === '0') problems.push('PRICE_INVALID');
  if (form.acquiredShare.trim() === '') problems.push('SHARE_INVALID');
  const contract = form.contractDate.trim();
  if (!isDate(contract)) problems.push('CONTRACT_DATE_INVALID');
  const transfer = form.economicTransferDate.trim();
  if (transfer !== '' && !isDate(transfer)) problems.push('TRANSFER_DATE_INVALID');
  else if (transfer !== '' && isDate(contract) && transfer < contract) problems.push('TRANSFER_BEFORE_CONTRACT');
  const registry = form.landRegistryTransferDate.trim();
  if (registry !== '' && !isDate(registry)) problems.push('REGISTRY_DATE_INVALID');
  else if (registry !== '' && isDate(contract) && registry < contract) problems.push('REGISTRY_BEFORE_CONTRACT');
  if (form.buyerPartyIds.length === 0) problems.push('BUYERS_MISSING');
  if (form.buyerPartyIds.length > MAX_PARTIES) problems.push('TOO_MANY_BUYERS');
  if (form.sellerPartyIds.length > MAX_PARTIES) problems.push('TOO_MANY_SELLERS');
  if (form.sellerPartyIds.some((id) => form.buyerPartyIds.includes(id))) problems.push('BUYER_IS_SELLER');
  problems.push(...sourceProblems(form.sourceReferences));
  if (form.notes.trim().length > MAX_NOTES) problems.push('NOTES_TOO_LONG');
  if (problems.length > 0 || !price.ok) return { ok: false, problems };
  const sources = lines(form.sourceReferences);
  const notes = optionalText(form.notes);
  return {
    ok: true,
    body: {
      propertyReferenceId: form.propertyReferenceId,
      purchasePrice: { amount: price.amount, currency: 'EUR' },
      acquiredShare: form.acquiredShare.trim(),
      contractDate: contract,
      ...(transfer === '' ? {} : { economicTransferDate: transfer }),
      ...(registry === '' ? {} : { landRegistryTransferDate: registry }),
      buyerPartyIds: [...form.buyerPartyIds],
      sellerPartyIds: [...form.sellerPartyIds],
      ...(sources.length === 0 ? {} : { sourceReferences: [...sources] }),
      ...(notes === undefined ? {} : { notes }),
    },
  };
}

/* ------------------------------------------------------------------ Übergang (§58N) and Angleichen (§58Q) */

export type EvidenceProblem = 'DATE_INVALID' | 'SOURCES_MISSING' | SourceProblem | 'NOTES_TOO_LONG';

export interface EvidenceForm {
  readonly date: string;
  readonly sourceReferences: string;
  readonly notes: string;
}

export const EMPTY_EVIDENCE_FORM: EvidenceForm = { date: '', sourceReferences: '', notes: '' };

function evidenceProblems(form: EvidenceForm): EvidenceProblem[] {
  const problems: EvidenceProblem[] = [];
  if (lines(form.sourceReferences).length === 0) problems.push('SOURCES_MISSING');
  problems.push(...sourceProblems(form.sourceReferences));
  if (form.notes.trim().length > MAX_NOTES) problems.push('NOTES_TOO_LONG');
  return problems;
}

const evidenceBody = (form: EvidenceForm) => {
  const notes = optionalText(form.notes);
  return { sourceReferences: [...lines(form.sourceReferences)], ...(notes === undefined ? {} : { notes }) };
};

/** „Übergang erfassen“ (rule 4): the date and at least one source (§58N: `REQUIRED`). */
export function checkTransfer(form: EvidenceForm): DraftResult<AcquisitionTransferDateInputDto, EvidenceProblem> {
  const problems = evidenceProblems(form);
  if (!isDate(form.date)) problems.unshift('DATE_INVALID');
  return problems.length > 0 ? { ok: false, problems } : { ok: true, body: { economicTransferDate: form.date.trim(), ...evidenceBody(form) } };
}

/** „Eigentum an den Übergang angleichen“ (§58Q): at least one source, no date (every new date follows from the transfer). */
export function checkAlign(form: EvidenceForm): DraftResult<AlignAcquisitionInputDto, EvidenceProblem> {
  const problems = evidenceProblems(form);
  return problems.length > 0 ? { ok: false, problems } : { ok: true, body: evidenceBody(form) };
}

/* ------------------------------------------------------------------ Ownerships (§25, §26.2) */

export type OwnershipProblem = 'OWNER_MISSING' | 'OWNER_DUPLICATE' | 'SHARE_INVALID' | 'DATE_INVALID' | 'CREATE_MISSING' | 'REASON_MISSING' | 'REASON_TOO_LONG';

export interface NewOwnerRow {
  readonly ownerPartyId: string;
  /** As typed, never prefilled or computed (decided question 4). */
  readonly share: string;
}

export interface ChangeForm {
  /** The rows ended on the day before the effective date. */
  readonly close: readonly string[];
  readonly create: readonly NewOwnerRow[];
  readonly reason: string;
}

/**
 * „Eigentumswechsel erfassen“ (§26.2): the effective date is given by the caller (the transfer date on the tab „Eigentum“,
 * the chosen day on the ownership page) and so is the Acquisition (`null` outside a purchase); never typed here.
 */
export function checkChange(form: ChangeForm, effectiveDate: string, acquisitionId: string | null): DraftResult<OwnershipChangeInputDto, OwnershipProblem> {
  const problems: OwnershipProblem[] = [];
  if (!isDate(effectiveDate)) problems.push('DATE_INVALID');
  if (form.close.length === 0 && form.create.length === 0) problems.push('CREATE_MISSING');
  if (form.create.some((row) => row.ownerPartyId === '')) problems.push('OWNER_MISSING');
  if (form.create.some((row, i) => row.ownerPartyId !== '' && form.create.findIndex((other) => other.ownerPartyId === row.ownerPartyId) !== i)) {
    problems.push('OWNER_DUPLICATE');
  }
  if (form.create.some((row) => row.share.trim() === '')) problems.push('SHARE_INVALID');
  const reason = checkReason(form.reason);
  if (reason !== undefined) problems.push(reason);
  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    body: {
      effectiveDate: effectiveDate.trim(),
      reason: form.reason.trim(),
      close: [...form.close],
      create: form.create.map((row) => ({ ownerPartyId: row.ownerPartyId, share: row.share.trim() })),
      acquisitionId,
    },
  };
}

export interface OwnershipForm {
  readonly ownerPartyId: string;
  readonly share: string;
  readonly validFrom: string;
  readonly validUntil: string;
  readonly sourceReferences: string;
}

export const EMPTY_OWNERSHIP_FORM: OwnershipForm = { ownerPartyId: '', share: '', validFrom: '', validUntil: '', sourceReferences: '' };

/** „Eigentum erfassen“ outside a purchase (rule 6): `POST /ownerships` without `acquisitionId`. */
export function checkOwnership(form: OwnershipForm, propertyReferenceId: string): DraftResult<CreateOwnershipInputDto, OwnershipProblem | SourceProblem> {
  const problems: (OwnershipProblem | SourceProblem)[] = [];
  if (form.ownerPartyId === '') problems.push('OWNER_MISSING');
  if (form.share.trim() === '') problems.push('SHARE_INVALID');
  if (!isDate(form.validFrom) || (form.validUntil.trim() !== '' && !isDate(form.validUntil))) problems.push('DATE_INVALID');
  problems.push(...sourceProblems(form.sourceReferences));
  if (problems.length > 0) return { ok: false, problems };
  const sources = lines(form.sourceReferences);
  return {
    ok: true,
    body: {
      propertyReferenceId,
      ownerPartyId: form.ownerPartyId,
      share: form.share.trim(),
      validFrom: form.validFrom.trim(),
      ...(form.validUntil.trim() === '' ? {} : { validUntil: form.validUntil.trim() }),
      ...(sources.length === 0 ? {} : { sourceReferences: [...sources] }),
    },
  };
}

/** „Beenden“: the last day of the row. */
export function checkClose(validUntil: string): DraftResult<CloseOwnershipInputDto, 'DATE_INVALID'> {
  return isDate(validUntil) ? { ok: true, body: { validUntil: validUntil.trim() } } : { ok: false, problems: ['DATE_INVALID'] };
}

/** The day before a business date (`YYYY-MM-DD`), calendar arithmetic only: the sellers' rows valid then are pre-ticked. */
export function dayBefore(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, (d ?? 1) - 1));
  return day.toISOString().slice(0, 10);
}
