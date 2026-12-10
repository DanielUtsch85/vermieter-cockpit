import { useMutation } from '@tanstack/react-query';
import { ApiError, CLIENT_CODES } from '../../api/errors';
import type { CsvDialect, KassenbuchFile } from '../../api/exports';
import { realmKey } from '../../query';
import { saveFile } from '../save-file';
import { ErrorState, LoadingState, Notice, secondaryButtonClass } from '../states';

/** The key of the download (ui-guide.md §7.3: Realm and session first); a command, never cached as a read. */
export const exportKeys = {
  kassenbuch: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'exports', 'transactions-csv'),
};

/** The two buttons (Entscheidung des Projektinhabers, 2026-12-10): the exact file and the one for a German Excel. */
export const DOWNLOAD_LABELS: Readonly<Record<CsvDialect, string>> = {
  rfc4180: 'Kassenbuch herunterladen',
  'excel-de': 'Kassenbuch herunterladen für Excel',
};

const bookings = (count: number) => `${count} ${count === 1 ? 'Buchung' : 'Buchungen'}`;

/**
 * What the file holds, from the list's `total` (Entscheidung des Projektinhabers, 2026-12-10): „mit den aktuellen
 * Filtern, 58 Buchungen“, without a filter „alle Buchungen des Bestands“. Every filter of the list is sent (§58S takes
 * all of §30.1's), so the sentence names no exception.
 */
export function downloadScope(filtered: boolean, total: number): string {
  return filtered ? `Mit den aktuellen Filtern, ${bookings(total)}.` : `Alle Buchungen des Bestands, ${bookings(total)}.`;
}

/** The hint under a refused download, where the refusal says more than its status (§58S's limit, a broken transfer). */
function refusalHint(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (error.status === 409 && error.details?.['reason'] === 'EXPORT_TOO_LARGE') {
    const { total, limit } = error.details;
    const counts = typeof total === 'number' && typeof limit === 'number' ? ` (${total} Buchungen, höchstens ${limit})` : '';
    return `Das Kassenbuch ist für eine Datei zu groß${counts}. Bitte die Filter enger fassen, z. B. auf ein Jahr.`;
  }
  if (error.code === CLIENT_CODES.network) return 'Die Datei ist nicht vollständig angekommen; es wurde nichts gespeichert.';
  return undefined;
}

/**
 * „Kassenbuch herunterladen“ over the transaction list (Issue #441): two buttons, one per dialect of §58S, each one
 * request per click, sent only from the click (never on render). The file is fetched through the API client (token and
 * `organizationid`) and handed to the browser by `save`; a refusal is an `ErrorState` as everywhere (ui-guide.md §7.4).
 */
export function KassenbuchDownload(props: {
  readonly realmId: string;
  readonly epoch: number;
  /** Whether the list has a filter: the sentence over the buttons says so. */
  readonly filtered: boolean;
  /** The list's `total`: how many Transactions the filters select, over every page. */
  readonly total: number;
  readonly download: (dialect: CsvDialect) => Promise<KassenbuchFile>;
  readonly save?: (blob: Blob, filename: string) => void;
}) {
  const save = props.save ?? saveFile;
  const mutation = useMutation({
    mutationKey: exportKeys.kassenbuch(props.realmId, props.epoch),
    mutationFn: (dialect: CsvDialect) => props.download(dialect),
  });
  // One request per click: both buttons are disabled while one runs, so a second click sends nothing.
  const start = (dialect: CsvDialect) => {
    // Saved only by this call's own callback: a page left before the answer saves nothing (TanStack skips it then).
    mutation.mutate(dialect, { onSuccess: (file) => save(file.blob, file.filename) });
  };
  const hint = mutation.isError ? refusalHint(mutation.error) : undefined;
  return (
    <div role="group" aria-labelledby="kassenbuch-umfang" className="flex flex-col gap-3">
      <p id="kassenbuch-umfang">{downloadScope(props.filtered, props.total)}</p>
      <div className="flex flex-wrap items-center gap-3">
        {(['rfc4180', 'excel-de'] as const).map((dialect) => (
          <button
            key={dialect}
            type="button"
            className={`${secondaryButtonClass} disabled:opacity-60`}
            disabled={mutation.isPending}
            aria-describedby="kassenbuch-umfang kassenbuch-hinweis"
            onClick={() => start(dialect)}
          >
            {DOWNLOAD_LABELS[dialect]}
          </button>
        ))}
      </div>
      <p id="kassenbuch-hinweis" className="text-label text-muted">
        Die Datei enthält alle Seiten der Liste, die älteste Buchung zuerst. „… für Excel“ öffnet sich in einem deutschen Excel (Semikolon, Dezimalkomma); die
        andere Datei ist das genaue Format für andere Programme.
      </p>
      {mutation.isPending && <LoadingState label="Kassenbuch wird erstellt …" />}
      {mutation.isSuccess && (
        <Notice tone="success">
          <p>{`Heruntergeladen: ${mutation.data.filename}${mutation.data.transactionCount === undefined ? '' : `, ${bookings(mutation.data.transactionCount)}`}.`}</p>
        </Notice>
      )}
      {mutation.isError && <ErrorState error={mutation.error}>{hint !== undefined && <p className="mt-2">{hint}</p>}</ErrorState>}
    </div>
  );
}
