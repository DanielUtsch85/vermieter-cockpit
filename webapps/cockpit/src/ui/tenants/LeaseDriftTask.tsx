import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { newIdempotencyKey, type DeClient } from '../../api/client';
import { checkMreLeaseDrift, listMreLeaseDrifts, newerDriftOf, type MreLeaseDriftDto } from '../../api/mre-tenant-lease';
import { TimestampText } from '../format';
import { Link } from '../Link';
import { TermDate } from '../rent/RentParts';
import { buttonClass, ErrorState, isRetryable, Notice, ReadProblem } from '../states';
import { tenantKeys } from './tenant-keys';

/**
 * The open task „Mietplan in MRE prüfen“ on the tenant detail (api-design.md §37.13, Entscheidung des Projektinhabers,
 * 2026-12-16, Punkt 1): the Tenant's open drift from `GET /mre-lease-drifts?mreTenantId=…`, with the terms MRE did not
 * keep as expected and the time, and „Geprüft“ for exactly that drift record. A newer drift (`409 NEWER_DRIFT`) is shown,
 * and the list is read again so the newer one is the one to check. DE's data only: shown whether MRE is up or not.
 */
export function LeaseDriftTask(props: {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly mreTenantId: string;
  readonly mreHref: string;
  /** A new key for one „Geprüft“; injectable for tests. */
  readonly newKey?: () => string;
}) {
  const queryClient = useQueryClient();
  const drifts = useQuery({
    queryKey: tenantKeys.tenantDrifts(props.realmId, props.epoch, props.mreTenantId),
    queryFn: ({ signal }) => listMreLeaseDrifts(props.client, { mreTenantId: props.mreTenantId }, signal),
  });
  const [sending, setSending] = useState(false);
  const [checked, setChecked] = useState(false);
  const [newer, setNewer] = useState<MreLeaseDriftDto | undefined>(undefined);
  const [refusal, setRefusal] = useState<unknown>(undefined);
  /** One key per drift record: a retry of the same „Geprüft“ sends the same key. */
  const intent = useRef<{ readonly auditRecordId: string; readonly key: string } | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (drifts.status === 'pending') return null;
  if (drifts.status === 'error') {
    return (
      <section aria-label="Mietplan in MRE prüfen">
        <ReadProblem error={drifts.error} onRetry={() => void drifts.refetch()}>
          <p>Ob für diesen Mieter eine Aufgabe „Mietplan in MRE prüfen“ offen ist, ist gerade nicht lesbar.</p>
        </ReadProblem>
      </section>
    );
  }
  const drift = drifts.data.items[0];
  const check = (d: MreLeaseDriftDto) => {
    if (sending) return;
    if (intent.current?.auditRecordId !== d.auditRecordId) intent.current = { auditRecordId: d.auditRecordId, key: (props.newKey ?? newIdempotencyKey)() };
    setSending(true);
    setRefusal(undefined);
    setNewer(undefined);
    checkMreLeaseDrift(props.client, props.mreTenantId, { auditRecordId: d.auditRecordId, idempotencyKey: intent.current.key })
      .then(
        () => {
          intent.current = undefined;
          if (mounted.current) setChecked(true);
        },
        (error: unknown) => {
          if (!mounted.current) return;
          const current = newerDriftOf(error, props.client.realmId);
          if (current !== undefined) {
            intent.current = undefined;
            setNewer(current);
            return;
          }
          setRefusal(error);
        },
      )
      .finally(() => {
        // The list (and the overview's count) read again: after „Geprüft“ without the task, after a 409 with the newer one.
        void queryClient.invalidateQueries({ queryKey: tenantKeys.drifts(props.realmId, props.epoch) });
        if (mounted.current) setSending(false);
      });
  };
  if (drift === undefined) {
    return checked ? <Notice tone="success">Als geprüft vermerkt: Die Aufgabe „Mietplan in MRE prüfen“ ist erledigt.</Notice> : null;
  }
  return (
    <section
      id="mietplan-pruefen"
      tabIndex={-1}
      aria-labelledby="mietplan-pruefen-titel"
      className="rounded-card border border-warning-text bg-warning-bg p-6 text-warning-text"
    >
      <h2 id="mietplan-pruefen-titel" className="mb-2 text-section font-semibold">
        Mietplan in MRE prüfen
      </h2>
      {newer !== undefined && (
        <div role="alert" className="mb-2">
          <p className="font-semibold">Inzwischen gibt es eine neuere Abweichung; die ältere wurde nicht als geprüft vermerkt.</p>
          {newer.auditRecordId !== drift.auditRecordId && <DriftText drift={newer} />}
        </div>
      )}
      <DriftText drift={drift} />
      <p className="mt-2">
        Bitte in MRE prüfen, ob Soll und Zahlungen dieser Termine stimmen; DE ändert in MRE nichts zurück. Danach „Geprüft“ wählen.{' '}
        <Link href={props.mreHref} title="Öffnet in einem neuen Tab" newTab>
          In MRE öffnen
        </Link>
      </p>
      {refusal !== undefined && (
        <div className="mt-2">
          <ErrorState error={refusal}>{isRetryable(refusal) && <p className="mt-2">„Geprüft“ sendet erneut mit demselben Schlüssel.</p>}</ErrorState>
        </div>
      )}
      <button type="button" className={`${buttonClass} mt-3`} disabled={sending} onClick={() => check(drift)}>
        {sending ? 'Wird vermerkt …' : 'Geprüft'}
      </button>
    </section>
  );
}

function DriftText({ drift }: { readonly drift: MreLeaseDriftDto }) {
  return (
    <>
      <p>
        {'Nach der Vertragsänderung am '}
        <TimestampText value={drift.driftAt} />
        {` hat MRE ${drift.terms.length === 1 ? 'einen früheren Termin' : `${drift.terms.length} frühere Termine`} oder deren Zahlungen anders gehalten als erwartet:`}
      </p>
      <ul aria-label="Abweichende Termine" className="list-disc pl-6">
        {drift.terms.map((t) => (
          <li key={t}>
            <TermDate term={t} />
          </li>
        ))}
      </ul>
    </>
  );
}
