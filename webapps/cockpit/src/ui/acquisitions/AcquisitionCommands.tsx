import { useState, type ReactNode } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { AcquisitionDto } from '../../api/acquisitions';
import { ApiError } from '../../api/errors';
import type { OwnershipDto } from '../../api/ownerships';
import { checkAlign, checkTransfer, EMPTY_EVIDENCE_FORM, type EvidenceForm } from '../../erwerbe/acquisition-draft';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandAnswer, useF4Command, VoidAction, type VoidLabels } from '../forms/command-parts';
import { CommandRefusal, useIntentCommand } from '../forms/form-parts';
import { buttonClass, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { acquisitionRefusalText, dayText, problemText, type RefusalNames } from './acquisition-labels';
import { partyText, type AcquisitionNames } from './names';
import { RefusalList, type OwnershipHrefs } from './OwnershipParts';
import { useDraftOf, useFollowCurrent } from '../forms/draft-guard';

/**
 * The commands of the tab „Überblick“ (acquisition.md amendment of 2026-12-25, VC-X-128 rules 4 and 10): „Übergang
 * erfassen“ (§58N) and „Eigentum an den Übergang angleichen“ (§58Q) with `If-Match` and the `Idempotency-Key` of the
 * intent, „Bestätigen“ and „Stornieren“ with `If-Match`. Each opens in place, asks before it sends, and shows every
 * refusal with its reasons and rows; a `412` keeps the draft with „Aktuellen Stand laden“.
 */

export interface AcquisitionCommandCalls {
  readonly transfer: (
    body: { economicTransferDate: string; sourceReferences: string[]; notes?: string },
    ifMatch: string,
    key: string,
  ) => Promise<AcquisitionDto>;
  readonly align: (body: { sourceReferences: string[]; notes?: string }, ifMatch: string, key: string) => Promise<unknown>;
  readonly confirm: (ifMatch: string) => Promise<AcquisitionDto>;
  readonly cancel: (reason: string, ifMatch: string) => Promise<AcquisitionDto>;
}

const CANCEL_LABELS: VoidLabels = { open: 'Stornieren', confirm: 'Ja, stornieren', sending: 'Wird storniert …', what: 'Nicht storniert' };

const is412 = (error: unknown) => error instanceof ApiError && error.status === 412;

/** „Übergang erfassen“ or „Eigentum an den Übergang angleichen“: the evidence (≥ 1 source), the Rückfrage, one key per intent. */
function EvidencePanel(props: {
  readonly id: string;
  readonly kind: 'transfer' | 'align';
  readonly acquisition: AcquisitionDto;
  readonly etag: string;
  readonly calls: AcquisitionCommandCalls;
  readonly names: RefusalNames;
  readonly hrefs: OwnershipHrefs;
  readonly onSettled: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<EvidenceForm>(EMPTY_EVIDENCE_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'send'>();
  const follow = useFollowCurrent();
  const transfer = props.kind === 'transfer';
  const command = useIntentCommand({
    run: (body: never, key: string) => (transfer ? props.calls.transfer(body, props.etag, key) : props.calls.align(body, props.etag, key)),
    newKey: props.newKey ?? newIdempotencyKey,
    onRefused: () => {
      step.close();
    },
    onDone: () => {
      setOpen(false);
      setForm(EMPTY_EVIDENCE_FORM);
      setTried(false);
      props.onSettled();
    },
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered, active: open });
  const checked = transfer ? checkTransfer(form) : checkAlign(form);
  const problems = (key: 'date' | 'sources' | 'notes') =>
    tried && !checked.ok
      ? checked.problems
          .filter((p) => (key === 'date' ? p === 'DATE_INVALID' : key === 'notes' ? p === 'NOTES_TOO_LONG' : p !== 'DATE_INVALID' && p !== 'NOTES_TOO_LONG'))
          .map(problemText)
      : [];
  const set = <K extends keyof EvidenceForm>(key: K, value: string) => {
    command.changed();
    step.cancel();
    setForm((current) => ({ ...current, [key]: value }));
  };
  const title = transfer ? 'Übergang erfassen' : 'Eigentum an den Übergang angleichen';
  if (!open) {
    return (
      <div id={props.id}>
        <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
          {title}
        </button>
      </div>
    );
  }
  const field = (key: 'date' | 'sources' | 'notes', label: string, input: ReactNode) => {
    const messages = problems(key);
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={`${props.id}-${key}`} className="font-semibold">
          {label}
        </label>
        {input}
        {messages.length > 0 && <p className="text-label text-danger-text">{messages.join(' ')}</p>}
      </div>
    );
  };
  const refusal = command.refusal;
  return (
    <div id={props.id} className="flex flex-col gap-3 rounded-card border border-border p-4">
      <h3 className="font-semibold">{title}</h3>
      {!transfer && (
        <p>{`Die Zeilen der Verkäufer werden bis zum Tag vor dem Übergang ${dayText(props.acquisition.economicTransferDate)} verlängert, die der Käufer beginnen am Übergang.`}</p>
      )}
      {refusal !== undefined && (
        <CommandRefusal
          refusal={refusal}
          what={transfer ? 'Übergang nicht erfasst' : 'Nicht angeglichen'}
          retryText="Ob das angekommen ist, ist unklar. „Erneut senden“ schickt dasselbe mit demselben Schlüssel; doppelt wird nichts."
          sending={command.sending}
          onRetry={command.retry}
          refusalText={acquisitionRefusalText}
        >
          <RefusalList error={refusal.error} names={props.names} hrefs={props.hrefs} />
          {is412(refusal.error) && (
            <div className="mt-3">
              <p>Das wurde seit dem Laden geändert. Es wurde nichts gesendet.</p>
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => {
                  follow();
                  props.onSettled();
                }}
              >
                Aktuellen Stand laden
              </button>
            </div>
          )}
        </CommandRefusal>
      )}
      {transfer &&
        field(
          'date',
          'Übergang von Besitz, Nutzen und Lasten',
          <input id={`${props.id}-date`} type="date" className={inputClass} value={form.date} onChange={(e) => set('date', e.target.value)} />,
        )}
      {field(
        'sources',
        'Quellen (Pflicht, eine je Zeile)',
        <textarea
          id={`${props.id}-sources`}
          rows={2}
          className={inputClass}
          value={form.sourceReferences}
          onChange={(e) => set('sourceReferences', e.target.value)}
        />,
      )}
      {field(
        'notes',
        'Notizen (optional)',
        <textarea id={`${props.id}-notes`} rows={2} className={inputClass} value={form.notes} onChange={(e) => set('notes', e.target.value)} />,
      )}
      {step.asking === 'send' && checked.ok ? (
        <ConfirmStep
          id={`${props.id}-frage`}
          title={transfer ? 'Übergang jetzt erfassen?' : 'Eigentum jetzt an den Übergang angleichen?'}
          confirmLabel={transfer ? 'Ja, Übergang erfassen' : 'Ja, angleichen'}
          sendingLabel="Wird gesendet …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(checked.body as never)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            {transfer && <li>{`Übergang: ${dayText(form.date.trim())} (danach nicht mehr änderbar)`}</li>}
            <li>{`Quellen: ${(checked.body.sourceReferences ?? []).join('; ')}`}</li>
          </ul>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('send')}
            type="button"
            className={buttonClass}
            disabled={command.sending}
            onClick={() => {
              setTried(true);
              if (checked.ok) step.ask('send');
            }}
          >
            Angaben prüfen
          </button>
          <button type="button" className={secondaryButtonClass} disabled={command.sending} onClick={() => setOpen(false)}>
            Abbrechen
          </button>
        </div>
      )}
    </div>
  );
}

/** Whether §58Q can apply: a transfer recorded after rows began at the contract, not aligned yet (the backend decides). */
const alignOffered = (a: AcquisitionDto) =>
  a.status !== 'CANCELLED' && a.economicTransferDate !== null && a.ownershipAlignedAt === null && a.transferDate !== a.economicTransferDate;

/** The commands of one Acquisition by its status (edge case 10: a cancelled one is read-only). */
export function AcquisitionActions(props: {
  readonly acquisition: AcquisitionDto;
  readonly etag: string;
  /** The `VALID` rows of this Acquisition, named in the Rückfrage of „Bestätigen“. */
  readonly rows: readonly OwnershipDto[];
  readonly names: AcquisitionNames;
  readonly refusal: RefusalNames;
  readonly hrefs: OwnershipHrefs;
  readonly calls: AcquisitionCommandCalls;
  readonly onSettled: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const a = props.acquisition;
  const [confirmRefusal, setConfirmRefusal] = useState<unknown>(undefined);
  const [cancelRefusal, setCancelRefusal] = useState<unknown>(undefined);
  const step = useConfirmStep<'confirm'>();
  const confirm = useF4Command<'confirm'>({ onSettled: props.onSettled, onAnswer: step.close, onRefused: setConfirmRefusal });
  if (a.status === 'CANCELLED') return null;
  const moved = (after: AcquisitionDto) => after.version !== a.version;
  const shared = {
    acquisition: a,
    etag: props.etag,
    calls: props.calls,
    names: props.refusal,
    hrefs: props.hrefs,
    onSettled: props.onSettled,
    newKey: props.newKey,
  };
  const actions = {
    transfer: a.economicTransferDate === null ? <a href="#erwerb-uebergang">Übergang erfassen</a> : undefined,
    align: alignOffered(a) ? <a href="#erwerb-angleichen">Eigentum an den Übergang angleichen</a> : undefined,
  };
  return (
    <div className="flex flex-col gap-4">
      {a.economicTransferDate === null && <EvidencePanel id="erwerb-uebergang" kind="transfer" {...shared} />}
      {alignOffered(a) && <EvidencePanel id="erwerb-angleichen" kind="align" {...shared} />}
      {a.status === 'DRAFT' && (
        <div className="flex flex-col gap-3">
          <CommandAnswer stage={confirm.stage} what="Nicht bestätigt" refusalText={acquisitionRefusalText} onReload={props.onSettled} />
          {confirm.stage.kind === 'refused' && <RefusalList error={confirmRefusal} names={props.refusal} hrefs={props.hrefs} actions={actions} />}
          {step.asking === 'confirm' ? (
            <ConfirmStep
              id="erwerb-bestaetigen-frage"
              title="Erwerb jetzt bestätigen?"
              confirmLabel="Ja, bestätigen"
              sendingLabel="Wird bestätigt …"
              sending={confirm.sending}
              disabled={false}
              onConfirm={() => confirm.run('confirm', () => props.calls.confirm(props.etag).then(moved))}
              onCancel={step.cancel}
            >
              <p>{`Übergang: ${dayText(a.economicTransferDate)}. Danach sind die Eigentumszeilen dieses Erwerbs fest; sie werden beendet, nicht ungültig gesetzt.`}</p>
              <ul className="mt-2 flex flex-col gap-1" aria-label="Eigentumszeilen">
                {props.rows.length === 0 && <li>Keine Eigentumszeile dieses Erwerbs.</li>}
                {props.rows.map((row) => (
                  <li key={row.ownershipId}>{`${partyText(props.names, row.ownerPartyId)}: Anteil ${row.share} ab ${dayText(row.validFrom)}`}</li>
                ))}
              </ul>
            </ConfirmStep>
          ) : (
            <div>
              <button ref={step.trigger('confirm')} type="button" className={buttonClass} disabled={confirm.sending} onClick={() => step.ask('confirm')}>
                Bestätigen
              </button>
            </div>
          )}
        </div>
      )}
      {a.status === 'DRAFT' && (
        <div>
          <VoidAction
            id="erwerb-stornieren"
            title="Erwerb stornieren?"
            labels={CANCEL_LABELS}
            warning={<p>Ein stornierter Erwerb bleibt lesbar, nimmt aber nichts mehr auf. Es lässt sich nicht zurücknehmen.</p>}
            send={(reason) => props.calls.cancel(reason, props.etag).then(moved)}
            onSettled={props.onSettled}
            onRefused={setCancelRefusal}
            refusalText={acquisitionRefusalText}
          />
          <RefusalList error={cancelRefusal} names={props.refusal} hrefs={props.hrefs} />
        </div>
      )}
    </div>
  );
}
