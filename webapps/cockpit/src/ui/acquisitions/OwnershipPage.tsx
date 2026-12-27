import { useState, type FormEvent } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { CreateOwnershipInputDto, OwnershipChangeDto, OwnershipChangeInputDto, OwnershipDto, OwnershipsOnDayDto } from '../../api/ownerships';
import type { PageDto } from '../../api/transactions';
import { checkOwnership, EMPTY_OWNERSHIP_FORM, type OwnershipForm } from '../../erwerbe/acquisition-draft';
import { navigate } from '../../navigation';
import { pageCount } from '../../transactions/list-params';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandRefusal, useIntentCommand } from '../forms/form-parts';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, ReadProblem, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { acquisitionRefusalText, completenessText, dayText, problemText, type RefusalNames } from './acquisition-labels';
import { activeParties, partyText, propertyText, type AcquisitionNames } from './names';
import { ChangePanel, OwnershipTable, RefusalList, RowActions, type OwnershipHrefs, type RowCommands } from './OwnershipParts';
import { useDraftOf } from '../forms/draft-guard';

/** The page's own parameters: `?stichtag=YYYY-MM-DD` (default today) and `?seite=` of the history (rule 6). */
export function readOwnershipParams(search: string, today: string): { readonly stichtag: string; readonly page: number } {
  const query = new URLSearchParams(search);
  const day = query.get('stichtag') ?? '';
  const page = Number(query.get('seite') ?? '1');
  return { stichtag: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : today, page: Number.isInteger(page) && page > 0 ? page : 1 };
}

export const OWNERSHIP_PAGE_SIZE = 50;

/**
 * The ownership of a property (acquisition.md amendment of 2026-12-25, VC-X-128 rule 6, decided question 3): „Stichtag“
 * (in the URL) with the rows on that day, `completeness` and `shareSum` as sent; below, the history, `VOID` rows marked,
 * 50 per page. Stichtag and period stay apart (ui-guide.md §6.7). Commands outside a purchase, never with an
 * `acquisitionId`: „Eigentum erfassen“, „Eigentumswechsel erfassen“ (effective on the Stichtag), and per row „Beenden“ and
 * „Ungültig setzen“; the Acquisition of a row is linked.
 */
export function OwnershipPageView(props: {
  readonly propertyReferenceId: string;
  readonly stichtag: string;
  readonly page: number;
  readonly day: Loadable<OwnershipsOnDayDto>;
  readonly history: Loadable<PageDto<OwnershipDto>>;
  readonly names: AcquisitionNames;
  readonly refusal: RefusalNames;
  readonly hrefs: OwnershipHrefs;
  readonly pageHref: (stichtag: string, page: number) => string;
  readonly create: (body: CreateOwnershipInputDto, key: string) => Promise<OwnershipDto>;
  readonly change: (body: OwnershipChangeInputDto, key: string) => Promise<{ readonly changed: boolean; readonly data: OwnershipChangeDto }>;
  readonly rowCommands: RowCommands;
  readonly onRetry: () => void;
  readonly onSettled: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const [open, setOpen] = useState<'create' | 'change' | undefined>(undefined);
  const [day, setDay] = useState(props.stichtag);
  const name = propertyText(props.names, props.propertyReferenceId);
  const actions = (row: OwnershipDto) => <RowActions row={row} names={props.names} canVoid commands={props.rowCommands} onSettled={props.onSettled} />;
  const newKey = props.newKey === undefined ? {} : { newKey: props.newKey };
  return (
    <>
      <PageTitle title={`Eigentum: ${name}`} />
      <section aria-labelledby="eigentum-stichtag" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="eigentum-stichtag" className="text-section font-semibold">
          {`Eigentum am Stichtag ${dayText(props.stichtag)}`}
        </h2>
        <form
          role="search"
          aria-label="Stichtag wählen"
          className="flex flex-wrap items-end gap-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (/^\d{4}-\d{2}-\d{2}$/.test(day)) navigate(props.pageHref(day, 1));
          }}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="eigentum-tag" className="font-semibold">
              Stichtag
            </label>
            <input id="eigentum-tag" type="date" className={inputClass} value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <button type="submit" className={buttonClass}>
            Anzeigen
          </button>
        </form>
        {props.day.status === 'pending' && <LoadingState label="Eigentum wird geladen …" />}
        {props.day.status === 'error' && <ReadProblem error={props.day.error} onRetry={props.onRetry} />}
        {props.day.status === 'success' && (
          <>
            <p>{`${completenessText(props.day.data.completeness)}, Summe der Anteile ${props.day.data.shareSum}`}</p>
            <OwnershipTable
              caption={`Eigentum am ${dayText(props.stichtag)}`}
              rows={props.day.data.items}
              names={props.names}
              hrefs={props.hrefs}
              withAcquisition
            />
          </>
        )}
        {open === 'create' && <CreatePanel {...props} onClose={() => setOpen(undefined)} {...newKey} />}
        {open === 'change' && props.day.status === 'success' && (
          <ChangePanel
            id="eigentum-wechsel"
            effectiveDate={props.stichtag}
            acquisitionId={null}
            closable={props.day.data.items}
            preTicked={[]}
            names={props.names}
            refusal={props.refusal}
            hrefs={props.hrefs}
            send={props.change}
            onDone={() => {
              setOpen(undefined);
              props.onSettled();
            }}
            onCancel={() => setOpen(undefined)}
            {...newKey}
          />
        )}
        {open === undefined && (
          <div className="flex flex-wrap gap-4">
            <button type="button" className={secondaryButtonClass} onClick={() => setOpen('create')}>
              Eigentum erfassen
            </button>
            <button type="button" className={secondaryButtonClass} onClick={() => setOpen('change')}>
              Eigentumswechsel erfassen
            </button>
          </div>
        )}
      </section>
      <section aria-labelledby="eigentum-historie" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="eigentum-historie" className="text-section font-semibold">
          Alle Eigentumszeilen
        </h2>
        {props.history.status === 'pending' && <LoadingState label="Eigentumszeilen werden geladen …" />}
        {props.history.status === 'error' && <ReadProblem error={props.history.error} onRetry={props.onRetry} />}
        {props.history.status === 'success' && (
          <>
            <OwnershipTable
              caption="Alle Eigentumszeilen"
              rows={props.history.data.items}
              names={props.names}
              hrefs={props.hrefs}
              withAcquisition
              actions={actions}
            />
            <HistoryPages page={props.history.data} pageHref={(page) => props.pageHref(props.stichtag, page)} />
          </>
        )}
      </section>
    </>
  );
}

function HistoryPages(props: { readonly page: PageDto<OwnershipDto>; readonly pageHref: (page: number) => string }) {
  const pages = pageCount(props.page.total, props.page.pageSize);
  const current = props.page.page;
  return (
    <nav aria-label="Seiten der Eigentumszeilen" className="flex flex-wrap items-center gap-4">
      {current > 1 ? <Link href={props.pageHref(current - 1)}>Vorherige Seite</Link> : <span className="text-muted">Vorherige Seite</span>}
      <p className="tabular-nums">{`Seite ${current} von ${pages} · ${props.page.total} ${props.page.total === 1 ? 'Zeile' : 'Zeilen'}`}</p>
      {current < pages ? <Link href={props.pageHref(current + 1)}>Nächste Seite</Link> : <span className="text-muted">Nächste Seite</span>}
    </nav>
  );
}

/** „Eigentum erfassen“ (§25.1) without `acquisitionId`: an inheritance, a gift, a correction. */
function CreatePanel(props: {
  readonly propertyReferenceId: string;
  readonly names: AcquisitionNames;
  readonly refusal: RefusalNames;
  readonly hrefs: OwnershipHrefs;
  readonly create: (body: CreateOwnershipInputDto, key: string) => Promise<OwnershipDto>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const [form, setForm] = useState<OwnershipForm>(EMPTY_OWNERSHIP_FORM);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({
    run: props.create,
    newKey: props.newKey ?? newIdempotencyKey,
    onRefused: step.close,
    onDone: () => {
      props.onSettled();
      props.onClose();
    },
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const checked = checkOwnership(form, props.propertyReferenceId);
  const set = <K extends keyof OwnershipForm>(key: K, value: string) => {
    command.changed();
    step.cancel();
    setForm((current) => ({ ...current, [key]: value }));
  };
  const input = (key: keyof OwnershipForm, label: string, type: string) => (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={`eigentum-neu-${key}`} className="font-semibold">
        {label}
      </label>
      {key === 'sourceReferences' ? (
        <textarea id={`eigentum-neu-${key}`} rows={2} className={inputClass} value={form[key]} onChange={(e) => set(key, e.target.value)} />
      ) : (
        <input id={`eigentum-neu-${key}`} type={type} autoComplete="off" className={inputClass} value={form[key]} onChange={(e) => set(key, e.target.value)} />
      )}
    </div>
  );
  return (
    <div className="flex flex-col gap-4 rounded-card border border-border p-4">
      <h3 className="font-semibold">Eigentum erfassen</h3>
      {command.refusal !== undefined && (
        <CommandRefusal
          refusal={command.refusal}
          what="Keine Eigentumszeile erfasst"
          retryText="Ob die Zeile erfasst wurde, ist unklar. „Erneut senden“ schickt dasselbe mit demselben Schlüssel; doppelt wird nichts."
          sending={command.sending}
          onRetry={command.retry}
          refusalText={acquisitionRefusalText}
        >
          <RefusalList error={command.refusal.error} names={props.refusal} hrefs={props.hrefs} />
        </CommandRefusal>
      )}
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor="eigentum-neu-owner" className="font-semibold">
          Eigentümer
        </label>
        <select id="eigentum-neu-owner" className={inputClass} value={form.ownerPartyId} onChange={(e) => set('ownerPartyId', e.target.value)}>
          <option value="">Bitte wählen</option>
          {activeParties(props.names).map((p) => (
            <option key={p.partyId} value={p.partyId}>
              {p.displayName}
            </option>
          ))}
        </select>
      </div>
      {input('share', 'Anteil (z. B. 1/2)', 'text')}
      {input('validFrom', 'von', 'date')}
      {input('validUntil', 'bis (optional)', 'date')}
      {input('sourceReferences', 'Quellen (optional, eine je Zeile)', 'text')}
      {tried && !checked.ok && <p className="text-label text-danger-text">{checked.problems.map(problemText).join(' ')}</p>}
      {step.asking === 'create' && checked.ok ? (
        <ConfirmStep
          id="eigentum-neu-frage"
          title="Eigentum jetzt erfassen?"
          confirmLabel="Ja, Eigentum erfassen"
          sendingLabel="Wird erfasst …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(checked.body)}
          onCancel={step.cancel}
        >
          <p>{`${partyText(props.names, checked.body.ownerPartyId)}: Anteil ${checked.body.share} ab ${dayText(checked.body.validFrom)}${checked.body.validUntil === undefined || checked.body.validUntil === null ? '' : ` bis ${dayText(checked.body.validUntil)}`}, ohne Erwerb.`}</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('create')}
            type="button"
            className={buttonClass}
            disabled={command.sending}
            onClick={() => {
              setTried(true);
              if (checked.ok) step.ask('create');
            }}
          >
            Angaben prüfen
          </button>
          <button type="button" className={secondaryButtonClass} disabled={command.sending} onClick={props.onClose}>
            Abbrechen
          </button>
        </div>
      )}
    </div>
  );
}
