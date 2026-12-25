import type { CsvDialect } from '@vermieter-cockpit/de-backend/client-contract';
import type { DeClient } from './client';

export type { CsvDialect };

/**
 * The Kassenbuch as CSV (api-design.md §58S, `GET /exports/transactions.csv`; Issue #441): the Realm's Transactions of
 * the list's filters, every page, oldest booking first, in one of the two dialects. The route is in `USED_ROUTES`
 * (gate/backend-pin.ts); no other export route is called. `rows=splits` is not offered (Entscheidung des
 * Projektinhabers, 2026-12-10: two buttons, both dialects).
 */
export interface KassenbuchFile {
  readonly blob: Blob;
  /** The server's name (`kassenbuch-<YYYY-MM-DD>.csv`, `…-excel-de.csv`), else a fixed name of the dialect. */
  readonly filename: string;
  /** `X-Export-Transaction-Count`: how many Transactions the file holds, when the answer says it. */
  readonly transactionCount: number | undefined;
}

/** The name used when the answer names none (`Content-Disposition` missing or unreadable). */
export const FALLBACK_FILENAMES: Readonly<Record<CsvDialect, string>> = {
  rfc4180: 'kassenbuch.csv',
  'excel-de': 'kassenbuch-excel-de.csv',
};

/**
 * Downloads the Kassenbuch with exactly the list's filters (`toFilterQuery`: no `page`, no `pageSize`) and the dialect,
 * through the client (token, `organizationid`), as a file. Refusals are the client's `ApiError`.
 */
export async function downloadKassenbuch(
  client: DeClient,
  filters: Readonly<Record<string, string>>,
  dialect: CsvDialect,
  signal?: AbortSignal,
): Promise<KassenbuchFile> {
  const { blob, filename, headers } = await client.download('/exports/transactions.csv', 'text/csv', {
    query: { ...filters, dialect },
    ...(signal === undefined ? {} : { signal }),
  });
  const count = headers.get('x-export-transaction-count');
  return {
    blob,
    filename: filename ?? FALLBACK_FILENAMES[dialect],
    transactionCount: count !== null && /^\d+$/.test(count) ? Number(count) : undefined,
  };
}

/** One property's file (api-design.md §58S, `GET /property-references/{id}/export.json`). */
export interface PropertyExportFile {
  readonly blob: Blob;
  /** The server's name (`objekt-<propertyReferenceId>-<YYYY-MM-DD>.json`: ids and a date only), else `objekt-export.json`. */
  readonly filename: string;
}

/** The name used when the answer names none; it carries no personal data. */
export const PROPERTY_EXPORT_FALLBACK_FILENAME = 'objekt-export.json';

/**
 * Downloads the JSON export of one PropertyReference (§58S; Entscheidung des Projektinhabers, 2026-12-25, point 3)
 * through the client (token, `organizationid`), as a file; the route takes no query parameter. Refusals are the
 * client's `ApiError`: `404` for an unknown reference, `409 EXPORT_TOO_LARGE` above the backend's limit.
 */
export async function downloadPropertyExport(client: DeClient, propertyReferenceId: string, signal?: AbortSignal): Promise<PropertyExportFile> {
  const { blob, filename } = await client.download(
    `/property-references/${encodeURIComponent(propertyReferenceId)}/export.json`,
    'application/json',
    signal === undefined ? {} : { signal },
  );
  return { blob, filename: filename ?? PROPERTY_EXPORT_FALLBACK_FILENAME };
}
