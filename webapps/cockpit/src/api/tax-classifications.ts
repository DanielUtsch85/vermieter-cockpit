import type {
  AdvisorConfirmInputDto,
  CreateAcknowledgementInputDto,
  CreateTaxClassificationInputDto,
  MarkNeedsReviewInputDto,
  TaxClassificationDto,
  TaxYearAcknowledgementDto,
  VoidInputDto,
} from '@vermieter-cockpit/de-backend/client-contract';
import { apiPath, ifMatchForVersion, type DeClient } from './client';
import { ApiError, CLIENT_CODES } from './errors';
import { withSignal } from './loans';

export type {
  AdvisorConfirmInputDto,
  CreateAcknowledgementInputDto,
  CreateTaxClassificationInputDto,
  MarkNeedsReviewInputDto,
  TaxClassificationDto,
  TaxYearAcknowledgementDto,
};

/**
 * The commands of „Steuern“, code PR 2 (taxation.md amendment of 2026-12-25, VC-X-131 rules 7 and 8): a classification
 * with its history, its three review steps and „Neu einordnen“ (§56, §57), and the acknowledgements of a year (§58E
 * Part 2). Every review step and every withdraw sends `If-Match` (the classification's `ETag` as read, the
 * acknowledgement's `version`); each create sends the intent's `Idempotency-Key`. An answer naming another
 * classification, source, property or year is refused, never shown (ui-guide.md §7.3).
 */

const same = (a: unknown, b: string | null | undefined) =>
  typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === null && (b === null || b === undefined);
const unexpected = (what: string) => new ApiError(200, CLIENT_CODES.unexpected, `The answer names another ${what} than the one asked for.`);

/** The source of an item as §56 names it: type, id and, for a WEG source, its position. */
export interface TaxSource {
  readonly sourceType: string;
  readonly sourceId: string;
  readonly sourcePosition: number | null;
}

function checkSource(data: TaxClassificationDto, source: TaxSource): TaxClassificationDto {
  if (data.sourceType !== source.sourceType || !same(data.sourceId, source.sourceId) || (data.sourcePosition ?? null) !== source.sourcePosition) {
    throw unexpected('source');
  }
  return data;
}

function checkClassification(data: TaxClassificationDto, classificationId: string): TaxClassificationDto {
  if (!same(data.classificationId, classificationId)) throw unexpected('classification');
  return data;
}

/** A classification with the `ETag` it was read with: the `If-Match` of its next review step. */
export interface ReadClassification {
  readonly classification: TaxClassificationDto;
  readonly ifMatch: string;
}

/** `GET /tax-classifications/{classificationId}` (§56), with its `ETag`. */
export async function getTaxClassification(client: DeClient, classificationId: string, signal?: AbortSignal): Promise<ReadClassification> {
  const { data, etag } = await client.get<TaxClassificationDto>(apiPath`/tax-classifications/${classificationId}`, withSignal(signal));
  const classification = checkClassification(data, classificationId);
  return { classification, ifMatch: etag ?? ifMatchForVersion(classification.version) };
}

/** `GET /tax-classifications?sourceType=&sourceId=[&sourcePosition=]`: the history of a source, oldest first (§56). */
export async function listClassificationHistory(client: DeClient, source: TaxSource, signal?: AbortSignal): Promise<readonly TaxClassificationDto[]> {
  const query = {
    sourceType: source.sourceType,
    sourceId: source.sourceId,
    ...(source.sourcePosition === null ? {} : { sourcePosition: source.sourcePosition }),
  };
  const { data } = await client.get<{ readonly items: readonly TaxClassificationDto[] }>('/tax-classifications', { query, ...withSignal(signal) });
  return data.items.map((item) => checkSource(item, source));
}

/** `POST /tax-classifications` („Neu einordnen“) with the intent's `Idempotency-Key`; no `If-Match` (`supersedes` is its precondition). */
export async function createTaxClassification(client: DeClient, body: CreateTaxClassificationInputDto, idempotencyKey: string): Promise<TaxClassificationDto> {
  const { data } = await client.post<TaxClassificationDto>('/tax-classifications', { body, idempotencyKey });
  return checkSource(data, { sourceType: body.sourceType, sourceId: body.sourceId, sourcePosition: body.sourcePosition ?? null });
}

/** The three review steps of §57 and their bodies. */
export type ReviewStep =
  | { readonly kind: 'confirm' }
  | { readonly kind: 'advisor-confirm'; readonly body: AdvisorConfirmInputDto }
  | { readonly kind: 'mark-needs-review'; readonly body: MarkNeedsReviewInputDto };

/** `POST /tax-classifications/{id}/{step}` with `If-Match`; `true` when the classification changed, `false` for the no-op. */
export async function reviewTaxClassification(client: DeClient, read: ReadClassification, step: ReviewStep): Promise<boolean> {
  const { classificationId, version } = read.classification;
  const body = step.kind === 'confirm' ? {} : step.body;
  const { data } = await client.post<TaxClassificationDto>(apiPath`/tax-classifications/${classificationId}/${step.kind}`, { body, ifMatch: read.ifMatch });
  return checkClassification(data, classificationId).version !== version;
}

function checkAcknowledgement(data: TaxYearAcknowledgementDto, propertyReferenceId: string, year: number): TaxYearAcknowledgementDto {
  if (!same(data.propertyReferenceId, propertyReferenceId) || data.year !== year) throw unexpected('property or year');
  return data;
}

/** `GET …/tax-years/{year}/acknowledgements`: every acknowledgement of the year, withdrawn ones included, newest first. */
export async function listAcknowledgements(
  client: DeClient,
  propertyReferenceId: string,
  year: number,
  signal?: AbortSignal,
): Promise<readonly TaxYearAcknowledgementDto[]> {
  const { data } = await client.get<{ readonly items: readonly TaxYearAcknowledgementDto[] }>(
    apiPath`/property-references/${propertyReferenceId}/tax-years/${String(year)}/acknowledgements`,
    withSignal(signal),
  );
  return data.items.map((item) => checkAcknowledgement(item, propertyReferenceId, year));
}

/** `POST …/acknowledgements` („Zur Kenntnis nehmen“) with the intent's `Idempotency-Key`; `false` when it already existed (`200`). */
export async function acknowledgeChange(
  client: DeClient,
  propertyReferenceId: string,
  year: number,
  body: CreateAcknowledgementInputDto,
  idempotencyKey: string,
): Promise<boolean> {
  const { status, data } = await client.post<TaxYearAcknowledgementDto>(
    apiPath`/property-references/${propertyReferenceId}/tax-years/${String(year)}/acknowledgements`,
    { body, idempotencyKey },
  );
  checkAcknowledgement(data, propertyReferenceId, year);
  return status === 201;
}

/** `POST …/acknowledgements/{acknowledgementId}/withdraw` („Zurücknehmen“) with its `version` as `If-Match`. */
export async function withdrawAcknowledgement(client: DeClient, acknowledgement: TaxYearAcknowledgementDto, body: VoidInputDto): Promise<boolean> {
  const { propertyReferenceId, year, acknowledgementId, version } = acknowledgement;
  const { data } = await client.post<TaxYearAcknowledgementDto>(
    apiPath`/property-references/${propertyReferenceId}/tax-years/${String(year)}/acknowledgements/${acknowledgementId}/withdraw`,
    { body, ifMatch: ifMatchForVersion(version) },
  );
  if (!same(checkAcknowledgement(data, propertyReferenceId, year).acknowledgementId, acknowledgementId)) throw unexpected('acknowledgement');
  return data.version !== version;
}
