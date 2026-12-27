import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { newIdempotencyKey, type DeClient } from '../../api/client';
import {
  amendMreTenantLease,
  leaseConflictOf,
  readMreTenantLease,
  type AmendedLease,
  type AmendMreTenantLeaseInputDto,
  type EditableLease,
} from '../../api/mre-tenant-lease';
import { getTenantHistory } from '../../api/rent-reconciliations';
import {
  amountsLaut,
  changeOf,
  EDITABLE_OF,
  initialValues,
  LEASE_CHANGE_LABELS,
  LEASE_FORM_PROBLEM_TEXTS,
  notEditableText,
  type LeaseChangeKind,
  type LeaseFormProblem,
  type LeaseFormValues,
} from '../../rent/lease-change';
import { currentMonth, stepMonth } from '../../rent/month-overview';
import { ConfirmStep } from '../ConfirmStep';
import { DateText } from '../format';
import { buttonClass, isRetryable, LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { LeaseDifference, LeasePreviewText, LaufMre, AmountsFields } from './LeaseParts';
import { LeaseRefusal } from './lease-refusal';
import { tenantKeys } from './tenant-keys';
import { useDraft, useDraftOf } from '../forms/draft-guard';

const KINDS: readonly LeaseChangeKind[] = ['TERMINATE', 'EXTEND', 'AMOUNTS_FROM'];
const inputClass = 'rounded-input border border-border bg-surface px-2 py-1';

export interface LeaseEditorProps {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  readonly mreTenantId: string;
  /** „In MRE öffnen“ for this Tenant (an incomplete lease is completed there, edge case 1). */
  readonly mreHref: string;
  /** The current property names from the browser's MRE read, by id; for the choice of the line. */
  readonly propertyNames: ReadonlyMap<string, string>;
  /** A new key for one confirmed change; injectable for tests. */
  readonly newKey?: () => string;
}

/**
 * „Vertrag ändern“ on the card „Mietvertrag“ (api-design.md §37.13 rule 8, VC-X-103): reads the lease through the DE
 * backend (rule 4), offers the changes `editable` allows, one dialog each with the values „laut MRE“, a preview from the
 * lease and the rent history already loaded, and a `ConfirmStep`. After a change the lease, the history, the drifts and
 * MRE's Tenant list are read again; a drift warning stays as a `Notice` until dismissed. Nothing of the name is sent.
 */
export function LeaseEditor(props: LeaseEditorProps) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<AmendedLease | undefined>(undefined);
  const [drift, setDrift] = useState<readonly string[]>([]);
  const finished = (result: AmendedLease) => {
    setDone(result);
    if (result.driftedTerms.length > 0) setDrift(result.driftedTerms);
    setOpen(false);
  };
  return (
    <div className="mt-4 flex flex-col gap-3">
      {drift.length > 0 && (
        <div role="alert">
          <Notice tone="warning">
            <p className="font-semibold">Mietplan in MRE prüfen</p>
            <p>
              {`Die Änderung ist in MRE gespeichert, aber MRE hat ${drift.length === 1 ? 'einen früheren Termin' : `${drift.length} frühere Termine`} oder Zahlungen anders gehalten als erwartet. DE hat nichts zurückgeändert; die offene Aufgabe nennt die Termine.`}
            </p>
            <div className="mt-2 flex flex-wrap gap-4">
              <a
                href="#mietplan-pruefen"
                onClick={(event) => {
                  event.preventDefault();
                  document.getElementById('mietplan-pruefen')?.focus();
                }}
              >
                Zur offenen Aufgabe
              </a>
              <button type="button" className={secondaryButtonClass} onClick={() => setDrift([])}>
                Hinweis ausblenden
              </button>
            </div>
          </Notice>
        </div>
      )}
      {done !== undefined && !open && (
        <Notice tone="success">
          {`Vertrag in MRE geändert. ${done.affectedTerms.dueChanged} ${done.affectedTerms.dueChanged === 1 ? 'Termin' : 'Termine'} mit geändertem Soll, davon ${done.affectedTerms.withMrePayment} mit Zahlung in MRE und ${done.affectedTerms.withDeMatch} mit Zuordnung aus dem Bankabgleich.`}
        </Notice>
      )}
      {open ? (
        <LeaseChanges {...props} newKey={props.newKey ?? newIdempotencyKey} onDone={finished} onClose={() => setOpen(false)} />
      ) : (
        <p>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
            Vertrag ändern
          </button>
        </p>
      )}
    </div>
  );
}

function LeaseChanges(
  props: LeaseEditorProps & { readonly newKey: () => string; readonly onDone: (result: AmendedLease) => void; readonly onClose: () => void },
) {
  const read = useQuery({
    queryKey: tenantKeys.lease(props.realmId, props.epoch, props.mreTenantId),
    queryFn: ({ signal }) => readMreTenantLease(props.client, props.mreTenantId, signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const [kind, setKind] = useState<LeaseChangeKind | undefined>(undefined);
  if (read.status === 'pending') return <LoadingState label="Vertrag wird zum Ändern geladen …" />;
  if (read.status === 'error') {
    return (
      <ReadProblem error={read.error} onRetry={() => void read.refetch()}>
        <p>Der Vertrag zum Ändern kommt über das DE-Backend aus MRE und ist gerade nicht lesbar.</p>
        <button type="button" className={secondaryButtonClass} onClick={props.onClose}>
          Abbrechen
        </button>
      </ReadProblem>
    );
  }
  if (kind !== undefined) {
    return <LeaseDialog {...props} kind={kind} loaded={read.data} onCancel={() => setKind(undefined)} onReload={() => void read.refetch()} />;
  }
  const { editable } = read.data.lease;
  return (
    <section aria-labelledby="vertrag-aendern" className="flex flex-col gap-2">
      <h3 id="vertrag-aendern" className="font-semibold">
        Vertrag ändern
      </h3>
      <p className="text-muted">Gespeichert wird in MicroRealEstate, über das DE-Backend. Frühere Monate bleiben unverändert.</p>
      <ul className="flex flex-col gap-2">
        {KINDS.map((k) => {
          const possible = editable[EDITABLE_OF[k]];
          return (
            <li key={k} className="flex flex-col gap-1">
              <button
                type="button"
                className={`${secondaryButtonClass} self-start`}
                disabled={!possible.possible}
                aria-describedby={possible.possible ? undefined : `vertrag-${k}-grund`}
                onClick={() => setKind(k)}
              >
                {LEASE_CHANGE_LABELS[k]}
              </button>
              {!possible.possible && (
                <p id={`vertrag-${k}-grund`} className="text-label text-muted">
                  {notEditableText(possible.reason)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <p>
        <button type="button" className={secondaryButtonClass} onClick={props.onClose}>
          Schließen
        </button>
      </p>
    </section>
  );
}

interface Intent {
  readonly key: string;
  readonly payload: string;
}

function LeaseDialog(
  props: LeaseEditorProps & {
    readonly newKey: () => string;
    readonly kind: LeaseChangeKind;
    readonly loaded: EditableLease;
    readonly onDone: (result: AmendedLease) => void;
    readonly onCancel: () => void;
    readonly onReload: () => void;
  },
) {
  const { kind } = props;
  const queryClient = useQueryClient();
  // The history the detail page already loaded (same key): the preview counts from it, no request of its own.
  const history = useQuery({
    queryKey: tenantKeys.history(props.realmId, props.epoch, props.mreTenantId),
    queryFn: ({ signal }) => getTenantHistory(props.client, props.mreTenantId, signal),
  });
  const nextMonth = stepMonth(currentMonth(new Date()), 1);
  const [base, setBase] = useState<EditableLease>(props.loaded);
  const [values, setValues] = useState<LeaseFormValues>(() => initialValues(props.loaded.lease, nextMonth));
  const [problems, setProblems] = useState<readonly LeaseFormProblem[]>([]);
  const [change, setChange] = useState<AmendMreTenantLeaseInputDto | undefined>(undefined);
  const [conflict, setConflict] = useState<EditableLease | undefined>(undefined);
  const [refusal, setRefusal] = useState<{ readonly error: unknown; readonly retry: boolean } | undefined>(undefined);
  const [sending, setSending] = useState(false);
  // mre-integration.md §47.3 rule 1: the form's changed inputs, or its request on the way, are the page's draft.
  useDraftOf(values);
  useDraft(sending);
  const intent = useRef<Intent | undefined>(undefined);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const problem = useRef<HTMLDivElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (refusal !== undefined || conflict !== undefined) problem.current?.focus();
  }, [refusal, conflict]);

  const update = (next: Partial<LeaseFormValues>) => {
    setValues((current) => {
      const merged = { ...current, ...next };
      // Another line or month: its amounts „laut MRE“ are the new start.
      const moved = next.mrePropertyId !== undefined || next.effectiveMonth !== undefined;
      return moved ? { ...merged, ...amountsLaut(base.lease, merged.mrePropertyId, merged.effectiveMonth) } : merged;
    });
    setProblems([]);
    setRefusal(undefined);
  };
  const next = (event: FormEvent) => {
    event.preventDefault();
    const result = changeOf(kind, base.lease, values);
    if (!result.ok) {
      setProblems(result.problems);
      return;
    }
    setChange(result.change);
  };

  const send = () => {
    if (change === undefined || history.data === undefined || inFlight.current) return;
    const payload = JSON.stringify([base.etag, change]);
    if (intent.current?.payload !== payload) intent.current = { key: props.newKey(), payload };
    const key = intent.current.key;
    inFlight.current = true;
    setSending(true);
    setRefusal(undefined);
    amendMreTenantLease(props.client, props.mreTenantId, { ifMatch: base.etag, idempotencyKey: key, change })
      .then(
        (result) => {
          intent.current = undefined;
          // MRE's Tenant list (the card), the history and DE's coverage, the drifts with the overview's count, the lease.
          void queryClient.invalidateQueries({ queryKey: tenantKeys.list(props.realmId, props.epoch) });
          void queryClient.invalidateQueries({ queryKey: tenantKeys.history(props.realmId, props.epoch, props.mreTenantId) });
          void queryClient.invalidateQueries({ queryKey: tenantKeys.drifts(props.realmId, props.epoch) });
          void queryClient.invalidateQueries({ queryKey: tenantKeys.lease(props.realmId, props.epoch, props.mreTenantId) });
          if (mounted.current) props.onDone(result);
        },
        (error: unknown) => {
          if (!mounted.current) return;
          const now = leaseConflictOf(error, props.mreTenantId);
          if (now !== undefined) {
            intent.current = undefined;
            setConflict(now);
            setChange(undefined);
            return;
          }
          setRefusal({ error, retry: isRetryable(error) });
        },
      )
      .finally(() => {
        inFlight.current = false;
        if (mounted.current) setSending(false);
      });
  };
  /** „Neu laden“ after a `412`: the dialog takes MRE's state now; the input stays, nothing is sent. */
  const reload = () => {
    if (conflict === undefined) return;
    setBase(conflict);
    setConflict(undefined);
    void queryClient.invalidateQueries({ queryKey: tenantKeys.list(props.realmId, props.epoch) });
    props.onReload();
  };

  const title = LEASE_CHANGE_LABELS[kind];
  const lease = base.lease;
  return (
    <section aria-labelledby="vertrag-dialog" className="flex flex-col gap-3">
      <h3 id="vertrag-dialog" className="font-semibold">
        {title}
      </h3>
      {conflict !== undefined && (
        <div ref={problem} tabIndex={-1} role="alert" className="rounded-card border border-warning-text bg-warning-bg p-4">
          <p className="font-semibold">Der Vertrag wurde inzwischen in MRE geändert. Es wurde nichts gesendet.</p>
          <LeaseDifference shown={lease} now={conflict.lease} propertyNames={props.propertyNames} />
          <p className="mt-2">„Neu laden“ übernimmt den jetzigen Stand aus MRE; Ihre Eingabe bleibt, gesendet wird erst nach erneuter Bestätigung.</p>
          <button type="button" className={`${buttonClass} mt-2`} onClick={reload}>
            Neu laden
          </button>
        </div>
      )}
      <LaufMre kind={kind} lease={lease} propertyNames={props.propertyNames} />
      {change === undefined ? (
        <form aria-label={title} noValidate onSubmit={next} className="flex flex-col gap-3">
          {kind === 'TERMINATE' && (
            <DateField
              id="vertrag-kuendigung"
              label="Gekündigt zum"
              value={values.terminationDate}
              onChange={(terminationDate) => update({ terminationDate })}
            />
          )}
          {kind === 'EXTEND' && <DateField id="vertrag-ende" label="Neues Mietende" value={values.endDate} onChange={(endDate) => update({ endDate })} />}
          {kind === 'AMOUNTS_FROM' && <AmountsFields lease={lease} values={values} propertyNames={props.propertyNames} onChange={update} />}
          {problems.length > 0 && (
            <ul aria-label="Eingaben prüfen" className="list-disc pl-6 text-danger-text">
              {problems.map((p) => (
                <li key={p}>{LEASE_FORM_PROBLEM_TEXTS[p]}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-4">
            <button type="submit" className={buttonClass} disabled={conflict !== undefined}>
              Weiter
            </button>
            <button type="button" className={secondaryButtonClass} onClick={props.onCancel}>
              Abbrechen
            </button>
          </div>
        </form>
      ) : (
        <ConfirmStep
          id="vertrag-bestaetigen"
          title={`${title}: bestätigen`}
          confirmLabel="In MRE ändern"
          sendingLabel="Wird in MRE geändert …"
          sending={sending}
          // Rule 8, question 7: never sent without the preview and its terms one by one.
          disabled={history.data === undefined}
          describedBy={history.data === undefined ? 'vertrag-ohne-vorschau' : undefined}
          onConfirm={send}
          onCancel={() => {
            setChange(undefined);
            setRefusal(undefined);
          }}
        >
          <LeasePreviewText
            change={change}
            lease={lease}
            history={history.data}
            historyFailed={history.status === 'error'}
            onRetry={() => void history.refetch()}
          />
          {refusal !== undefined && (
            <div ref={problem} tabIndex={-1} className="mt-3">
              <LeaseRefusal error={refusal.error} mreHref={props.mreHref}>
                {refusal.retry && intent.current !== undefined && (
                  <p className="mt-2">Ob die Änderung in MRE angekommen ist, ist unklar. „In MRE ändern“ schickt dieselben Angaben mit demselben Schlüssel.</p>
                )}
              </LeaseRefusal>
            </div>
          )}
        </ConfirmStep>
      )}
      {lease.terminationDate !== null && kind !== 'TERMINATE' && (
        <p className="text-label text-muted">
          {'Gekündigt zum '}
          <DateText value={lease.terminationDate} />
        </p>
      )}
    </section>
  );
}

function DateField({
  id,
  label,
  value,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <input id={id} type="date" className={`${inputClass} max-w-xs`} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}
