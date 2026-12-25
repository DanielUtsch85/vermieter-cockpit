import { useMutation } from '@tanstack/react-query';
import { ApiError, CLIENT_CODES } from '../../api/errors';
import type { PropertyExportFile } from '../../api/exports';
import { realmKey } from '../../query';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { saveFile } from '../save-file';
import { ErrorState, LoadingState, Notice, secondaryButtonClass } from '../states';

/** The key of the download (ui-guide.md §7.3: Realm and session first); a command, never cached as a read. */
export const propertyExportKey = (realmId: string, epoch: number, propertyReferenceId: string) =>
  realmKey(realmId, epoch, 'exports', 'property', propertyReferenceId);

export const PROPERTY_EXPORT_LABEL = 'Daten exportieren (JSON)';
export const PROPERTY_EXPORT_TITLE = 'Daten dieses Objekts exportieren?';
export const PROPERTY_EXPORT_CONFIRM = 'Ja, exportieren';

/** The hint under a refused export, where the refusal says more than its status (§58S's limit, a gone link, a broken transfer). */
function refusalHint(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (error.status === 404) return 'Die Verknüpfung dieses Objekts gibt es im Cockpit nicht mehr; bitte die Seite neu laden.';
  if (error.status === 409 && error.details?.['reason'] === 'EXPORT_TOO_LARGE') {
    const { total, limit } = error.details;
    const counts = typeof total === 'number' && typeof limit === 'number' ? ` (${total} Einträge, höchstens ${limit})` : '';
    return `Die Daten dieses Objekts sind für eine Datei zu groß${counts}.`;
  }
  if (error.code === CLIENT_CODES.network) return 'Die Datei ist nicht vollständig angekommen; es wurde nichts gespeichert.';
  return undefined;
}

/**
 * „Daten exportieren (JSON)“ on the property detail (api-design.md §58S; Entscheidung des Projektinhabers, 2026-12-25,
 * point 3: „Ein Knopf im Bereich „Objekte“ an der Detailseite, mit Rückfrage, Download ohne Zwischenspeicher“). The
 * button opens a Rückfrage that says what the file holds; only „Ja, exportieren“ sends the one request. The file is
 * fetched through the API client and handed to the browser by `save` (an object URL, revoked after its lifetime);
 * nothing is kept in the browser's storage or the query cache.
 */
export function PropertyExport(props: {
  readonly realmId: string;
  readonly epoch: number;
  readonly propertyReferenceId: string;
  readonly download: () => Promise<PropertyExportFile>;
  readonly save?: (blob: Blob, filename: string) => void;
}) {
  const save = props.save ?? saveFile;
  const step = useConfirmStep<'export'>();
  const mutation = useMutation({
    mutationKey: propertyExportKey(props.realmId, props.epoch, props.propertyReferenceId),
    mutationFn: () => props.download(),
  });
  const confirm = () => {
    // Saved only by this call's own callback: a page left before the answer saves nothing.
    mutation.mutate(undefined, {
      onSuccess: (file) => save(file.blob, file.filename),
      onSettled: () => step.close(),
    });
  };
  const hint = mutation.isError ? refusalHint(mutation.error) : undefined;
  return (
    <div className="mt-2 flex flex-col gap-2">
      {step.asking === 'export' ? (
        <ConfirmStep
          id="objekt-export"
          title={PROPERTY_EXPORT_TITLE}
          confirmLabel={PROPERTY_EXPORT_CONFIRM}
          sendingLabel="Wird exportiert …"
          sending={mutation.isPending}
          disabled={false}
          onConfirm={confirm}
          onCancel={step.cancel}
        >
          <p className="mt-2">
            Die Datei enthält alles, was das Cockpit zu diesem Objekt führt: die Verknüpfung, Eigentum, Erwerbe mit Kosten, Zahlungen und der Aufteilung
            Grund/Gebäude, Darlehen, WEG-Mitgliedschaften, Kautionen und die beteiligten Personen.
          </p>
          <p className="mt-2">
            Sie enthält personenbezogene Daten (Namen, E-Mail-Adressen und Telefonnummern, Anschriften, Beträge). Das Cockpit speichert sie nicht; die Datei
            liegt danach nur dort, wo der Browser sie ablegt.
          </p>
        </ConfirmStep>
      ) : (
        <p>
          <button
            type="button"
            ref={step.trigger('export')}
            className={`${secondaryButtonClass} disabled:opacity-60`}
            disabled={mutation.isPending}
            onClick={() => {
              mutation.reset();
              step.ask('export');
            }}
          >
            {PROPERTY_EXPORT_LABEL}
          </button>
        </p>
      )}
      {mutation.isPending && <LoadingState label="Export wird erstellt …" />}
      {mutation.isSuccess && <Notice tone="success">{`Heruntergeladen: ${mutation.data.filename}.`}</Notice>}
      {mutation.isError && <ErrorState error={mutation.error}>{hint !== undefined && <p className="mt-2">{hint}</p>}</ErrorState>}
    </div>
  );
}
