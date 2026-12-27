import { useState, type ReactNode } from 'react';
import { ifMatchForVersion } from '../../api/client';
import { WithDraftBase } from '../forms/draft-base';
import { newIdempotencyKey } from '../../api/client';
import type { OwnershipChangeDto, OwnershipChangeInputDto, OwnershipDto } from '../../api/ownerships';
import { checkChange, checkClose, type NewOwnerRow, type OwnershipProblem } from '../../erwerbe/acquisition-draft';
import { Badge } from '../Badge';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandAnswer, useF4Command, VoidAction } from '../forms/command-parts';
import { CommandRefusal, useIntentCommand } from '../forms/form-parts';
import { Link } from '../Link';
import { buttonClass, Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { acquisitionRefusalText, dayText, ownershipStatusLabel, problemText, refusalLines, refusalOwnershipIds, type RefusalNames } from './acquisition-labels';
import { allParties, partyText, type AcquisitionNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

/**
 * The parts the tab „Eigentum“ and the ownership page share (acquisition.md amendment of 2026-12-25, VC-X-128 rules 5,
 * 6 and 10): the table of rows, „Beenden“ and „Ungültig setzen“ per row with `If-Match` (the row's version), the ownership
 * change of §26.2, and a refusal's rows and violations as lines with links.
 */

export interface OwnershipHrefs {
  /** The ownership page of the property, where every row is listed. */
  readonly ownership: () => string;
  readonly acquisition: (acquisitionId: string) => string;
}

/** A refusal's lines (rule 11, rule 4) and the rows it names, below its text. */
export function RefusalList(props: {
  readonly error: unknown;
  readonly names: RefusalNames;
  readonly hrefs: OwnershipHrefs;
  /** The commands a line points to (`TRANSFER_DATE_MISSING`, `SELLER_SHARE_CHANGED_BEFORE_TRANSFER`), where offered. */
  readonly actions?: Partial<Record<'transfer' | 'align', ReactNode>>;
}) {
  const lines = refusalLines(props.error, props.names);
  const listed = new Set(lines.flatMap((l) => l.ownershipIds));
  const others = refusalOwnershipIds(props.error).filter((id) => !listed.has(id));
  if (lines.length === 0 && others.length === 0) return null;
  const rowLink = (id: string) => <Link key={id} href={props.hrefs.ownership()}>{`Eigentumszeile ${id.slice(0, 8)}`}</Link>;
  return (
    <ul aria-label="Gründe" className="flex flex-col gap-2">
      {lines.map((l, i) => (
        <li key={`${l.code}-${i}`} data-code={l.code}>
          <span>{l.text}</span>
          {l.ownershipIds.length > 0 && <span className="ml-2 inline-flex gap-2">{l.ownershipIds.map(rowLink)}</span>}
          {l.action !== undefined && props.actions?.[l.action] !== undefined && <div className="mt-1">{props.actions[l.action]}</div>}
        </li>
      ))}
      {others.map((id) => (
        <li key={id}>{rowLink(id)}</li>
      ))}
    </ul>
  );
}

export interface RowCommands {
  readonly close: (row: OwnershipDto, validUntil: string) => Promise<OwnershipDto>;
  readonly void: (row: OwnershipDto, reason: string) => Promise<OwnershipDto>;
}

/** The rows as a table (cards below `sm`): Eigentümer, Anteil, von, bis, Status, the Acquisition where linked, and the row's commands. */
export function OwnershipTable(props: {
  readonly caption: string;
  readonly rows: readonly OwnershipDto[];
  readonly names: AcquisitionNames;
  readonly hrefs: OwnershipHrefs;
  readonly withAcquisition: boolean;
  readonly actions?: (row: OwnershipDto) => ReactNode;
}) {
  if (props.rows.length === 0) return <p className="text-muted">Keine Eigentumszeilen.</p>;
  const head = (text: string) => (
    <th scope="col" className="p-3">
      {text}
    </th>
  );
  return (
    <div className="rounded-card border border-border bg-surface p-4 sm:p-0">
      <table className="w-full text-left max-sm:block">
        <caption className="sr-only">{props.caption}</caption>
        <thead className="border-b border-border text-label text-muted max-sm:sr-only">
          <tr>
            {head('Eigentümer')}
            {head('Anteil')}
            {head('von')}
            {head('bis')}
            {head('Status')}
            {props.withAcquisition && head('Erwerb')}
          </tr>
        </thead>
        <tbody className="divide-y divide-border max-sm:block">
          {props.rows.map((row) => (
            <tr key={row.ownershipId} className={`max-sm:block max-sm:py-2 ${row.status === 'VOID' ? 'text-muted' : ''}`} data-ownership={row.ownershipId}>
              <Cell label="Eigentümer">{partyText(props.names, row.ownerPartyId)}</Cell>
              <Cell label="Anteil">{row.share}</Cell>
              <Cell label="von">{dayText(row.validFrom)}</Cell>
              <Cell label="bis">{row.validUntil === null ? 'offen' : dayText(row.validUntil)}</Cell>
              <Cell label="Status">
                <Badge label={ownershipStatusLabel(row.status)} />
              </Cell>
              {props.withAcquisition && (
                <Cell label="Erwerb">
                  {row.acquisitionId === null ? (
                    '–'
                  ) : (
                    <Link href={props.hrefs.acquisition(row.acquisitionId)}>{`Erwerb ${row.acquisitionId.slice(0, 8)}`}</Link>
                  )}
                </Cell>
              )}
              {props.actions !== undefined && row.status === 'VALID' && <td className="p-3 max-sm:block max-sm:px-0">{props.actions(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <td
      data-label={label}
      className="p-3 max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:px-0 max-sm:py-1 max-sm:before:shrink-0 max-sm:before:text-label max-sm:before:text-muted max-sm:before:content-[attr(data-label)]"
    >
      <div className="min-w-0 break-words max-sm:text-right">{children}</div>
    </td>
  );
}

/**
 * „Beenden“ and „Ungültig setzen“ of one `VALID` row, each with its Rückfrage and `If-Match` (the row's version). „Ungültig
 * setzen“ is not offered on a row of a `CONFIRMED` Acquisition (rule 5; mutation 7): such a row is ended, not voided.
 */
export function RowActions(props: {
  readonly row: OwnershipDto;
  readonly names: AcquisitionNames;
  readonly canVoid: boolean;
  readonly commands: RowCommands;
  readonly onSettled: () => void;
}) {
  // §47.3 rule 6: while a draft is open, the row (and so the If-Match of its version) it started from.
  return (
    <WithDraftBase value={props.row} ifMatch={ifMatchForVersion(props.row.version)}>
      {(row) => <RowActionsOf {...props} row={row} />}
    </WithDraftBase>
  );
}

function RowActionsOf(props: Parameters<typeof RowActions>[0]) {
  const { row } = props;
  const owner = partyText(props.names, row.ownerPartyId);
  const moved = (after: OwnershipDto) => after.version !== row.version;
  return (
    <div className="flex flex-col gap-2">
      <CloseAction row={row} owner={owner} send={(day) => props.commands.close(row, day).then(moved)} onSettled={props.onSettled} />
      {props.canVoid && (
        <VoidAction
          id={`zeile-${row.ownershipId}-ungueltig`}
          title={`Eigentumszeile von ${owner} ungültig setzen?`}
          warning={<p>{`Die Zeile ab ${dayText(row.validFrom)} (Anteil ${row.share}) bleibt lesbar, zählt aber nicht mehr.`}</p>}
          send={(reason) => props.commands.void(row, reason).then(moved)}
          onSettled={props.onSettled}
          refusalText={acquisitionRefusalText}
        />
      )}
    </div>
  );
}

function CloseAction(props: {
  readonly row: OwnershipDto;
  readonly owner: string;
  readonly send: (day: string) => Promise<boolean>;
  readonly onSettled: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'close'>();
  const command = useF4Command<'close'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: () => setOpen(false) });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(day, { answered: command.stage.kind === 'done' ? command.stage : undefined, active: open });
  const checked = checkClose(day);
  const id = `zeile-${props.row.ownershipId}-beenden`;
  const answer = <CommandAnswer stage={command.stage} what="Nicht beendet" refusalText={acquisitionRefusalText} onReload={props.onSettled} />;
  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        {answer}
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
            Beenden
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {answer}
      <label htmlFor={`${id}-tag`} className="font-semibold">
        Letzter Tag
      </label>
      <input id={`${id}-tag`} type="date" className={inputClass} value={day} onChange={(e) => setDay(e.target.value)} aria-invalid={tried && !checked.ok} />
      {tried && !checked.ok && <p className="text-label text-danger-text">{problemText('DATE_INVALID')}</p>}
      {step.asking === 'close' && checked.ok ? (
        <ConfirmStep
          id={`${id}-frage`}
          level={4}
          title={`Eigentumszeile von ${props.owner} beenden?`}
          confirmLabel="Ja, beenden"
          sendingLabel="Wird beendet …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('close', () => props.send(checked.body.validUntil))}
          onCancel={step.cancel}
        >
          <p>{`Die Zeile ab ${dayText(props.row.validFrom)} (Anteil ${props.row.share}) endet am ${dayText(checked.body.validUntil)}.`}</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('close')}
            type="button"
            className={buttonClass}
            onClick={() => {
              setTried(true);
              if (checked.ok) step.ask('close');
            }}
          >
            Weiter
          </button>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(false)}>
            Abbrechen
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * „Eigentumswechsel erfassen“ (§26.2): the rows to end on the day before (pre-ticked where given, each can be unticked),
 * the new rows with a share as entered (never prefilled), and the reason; the effective date and the Acquisition come
 * from the caller (rule 5: the transfer date and this Acquisition; rule 6: the chosen day and none). One
 * `Idempotency-Key` per intent; the Rückfrage lists what is ended and what is created.
 */
export function ChangePanel(props: {
  readonly id: string;
  readonly effectiveDate: string;
  readonly acquisitionId: string | null;
  /** The rows valid on the day before that can be ended, and those ticked at the start. */
  readonly closable: readonly OwnershipDto[];
  readonly preTicked: readonly string[];
  /** Fixed owners of the new rows (the buyers on the tab „Eigentum“); free rows otherwise. */
  readonly owners?: readonly string[];
  readonly names: AcquisitionNames;
  readonly refusal: RefusalNames;
  readonly hrefs: OwnershipHrefs;
  readonly send: (body: OwnershipChangeInputDto, key: string) => Promise<{ readonly changed: boolean; readonly data: OwnershipChangeDto }>;
  readonly onDone: () => void;
  readonly onCancel: () => void;
  readonly newKey?: () => string;
}) {
  const [close, setClose] = useState<readonly string[]>(props.preTicked);
  const [create, setCreate] = useState<readonly NewOwnerRow[]>(() => (props.owners ?? ['']).map((ownerPartyId) => ({ ownerPartyId, share: '' })));
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [unchanged, setUnchanged] = useState(false);
  const step = useConfirmStep<'change'>();
  const command = useIntentCommand({
    run: props.send,
    newKey: props.newKey ?? newIdempotencyKey,
    onRefused: step.close,
    onDone: (result) => {
      step.close();
      if (result.changed) props.onDone();
      else setUnchanged(true);
    },
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf({ close, create, reason }, { answered: command.answered });
  const checked = checkChange({ close, create, reason }, props.effectiveDate, props.acquisitionId);
  const problems: readonly OwnershipProblem[] = tried && !checked.ok ? checked.problems : [];
  const edit = (next: () => void) => {
    command.changed();
    step.cancel();
    setUnchanged(false);
    next();
  };
  const setRow = (i: number, row: Partial<NewOwnerRow>) => edit(() => setCreate((rows) => rows.map((r, j) => (j === i ? { ...r, ...row } : r))));
  const fixed = props.owners !== undefined;
  const parties = allParties(props.names);
  const nameOf = (row: OwnershipDto) => partyText(props.names, row.ownerPartyId);
  return (
    <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
      <h3 className="font-semibold">Eigentumswechsel erfassen</h3>
      <p>{`Wirksam am ${dayText(props.effectiveDate)}; beendete Zeilen enden am Tag davor.`}</p>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what="Kein Eigentumswechsel erfasst"
          retryText="Ob der Wechsel erfasst wurde, ist unklar. „Erneut senden“ schickt dasselbe mit demselben Schlüssel; doppelt wird nichts."
          sending={command.sending}
          onRetry={command.retry}
          refusalText={acquisitionRefusalText}
        >
          <RefusalList error={command.refusal.error} names={props.refusal} hrefs={props.hrefs} />
        </CommandRefusal>
      )}
      {unchanged && (
        <div role="status">
          <Notice tone="info">Bereits so erfasst.</Notice>
        </div>
      )}
      <fieldset className="flex flex-col gap-1">
        <legend className="font-semibold">Zeilen beenden</legend>
        {props.closable.length === 0 && <p className="text-muted">Keine gültige Zeile am Tag davor.</p>}
        {props.closable.map((row) => (
          <label key={row.ownershipId} className="flex min-h-touch items-center gap-2">
            <input
              type="checkbox"
              checked={close.includes(row.ownershipId)}
              onChange={(e) => edit(() => setClose((ids) => (e.target.checked ? [...ids, row.ownershipId] : ids.filter((id) => id !== row.ownershipId))))}
            />
            {`${nameOf(row)}, Anteil ${row.share}, ab ${dayText(row.validFrom)}`}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">Neue Zeilen</legend>
        {create.map((row, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-3">
            {fixed ? (
              <p className="self-center">{partyText(props.names, row.ownerPartyId)}</p>
            ) : (
              <select
                aria-label={`Eigentümer ${i + 1}`}
                className={inputClass}
                value={row.ownerPartyId}
                onChange={(e) => setRow(i, { ownerPartyId: e.target.value })}
              >
                <option value="">Bitte wählen</option>
                {parties.map((p) => (
                  <option key={p.partyId} value={p.partyId}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            )}
            <input
              aria-label={`Anteil von ${row.ownerPartyId === '' ? `Eigentümer ${i + 1}` : partyText(props.names, row.ownerPartyId)}`}
              type="text"
              autoComplete="off"
              placeholder="z. B. 1/2"
              className={inputClass}
              value={row.share}
              onChange={(e) => setRow(i, { share: e.target.value })}
            />
            {!fixed && (
              <button type="button" className={secondaryButtonClass} onClick={() => edit(() => setCreate((rows) => rows.filter((_, j) => j !== i)))}>
                Zeile entfernen
              </button>
            )}
          </div>
        ))}
        {!fixed && (
          <div>
            <button type="button" className={secondaryButtonClass} onClick={() => edit(() => setCreate((rows) => [...rows, { ownerPartyId: '', share: '' }]))}>
              Zeile hinzufügen
            </button>
          </div>
        )}
      </fieldset>
      <label htmlFor={`${props.id}-grund`} className="font-semibold">
        Grund
      </label>
      <textarea id={`${props.id}-grund`} rows={2} className={inputClass} value={reason} onChange={(e) => edit(() => setReason(e.target.value))} />
      {problems.length > 0 && <p className="text-label text-danger-text">{problems.map(problemText).join(' ')}</p>}
      {step.asking === 'change' && checked.ok ? (
        <ConfirmStep
          id={`${props.id}-frage`}
          title="Eigentumswechsel jetzt erfassen?"
          confirmLabel="Ja, Eigentumswechsel erfassen"
          sendingLabel="Wird erfasst …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(checked.body)}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            {props.closable
              .filter((row) => close.includes(row.ownershipId))
              .map((row) => (
                <li key={row.ownershipId}>{`Endet am Tag vor dem ${dayText(props.effectiveDate)}: ${nameOf(row)}, Anteil ${row.share}`}</li>
              ))}
            {(checked.body.create ?? []).map((row) => (
              <li key={row.ownerPartyId}>{`Neu ab ${dayText(props.effectiveDate)}: ${partyText(props.names, row.ownerPartyId)}, Anteil ${row.share}`}</li>
            ))}
            <li>{`Grund: „${checked.body.reason}“`}</li>
          </ul>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('change')}
            type="button"
            className={buttonClass}
            disabled={command.sending}
            onClick={() => {
              setTried(true);
              if (checked.ok) step.ask('change');
            }}
          >
            Angaben prüfen
          </button>
          <button type="button" className={secondaryButtonClass} disabled={command.sending} onClick={props.onCancel}>
            Abbrechen
          </button>
        </div>
      )}
    </div>
  );
}
