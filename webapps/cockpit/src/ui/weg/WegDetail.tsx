import { useState, type ReactNode } from 'react';
import { WithDraftBase } from '../forms/draft-base';
import { ApiError } from '../../api/errors';
import type { PageDto } from '../../api/transactions';
import type { AmendWegInputDto, Read, VoidWegInputDto, WegDto, WegMembershipDto } from '../../api/wegs';
import { onLinkClick, navigate } from '../../navigation';
import { WEG_TABS, type WegTab } from '../../routing';
import { checkAmendWeg, versionMoved, wegFormOf, type WegField, type WegForm } from '../../weg/weg-draft';
import { Badge } from '../Badge';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandAnswer, useF4Command, VoidAction } from '../forms/command-parts';
import { boundFieldErrors, DataRow, OptionalText } from '../forms/form-parts';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import type { Loadable } from '../RealmChoice';
import { buttonClass, LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { conflictReason, financialYearText, NO_MEMBERSHIP_TEXT, wegRefusalText, wegStatusLabel } from './weg-labels';
import { WEG_SERVER_FIELDS, WegFields, wegProblemsOf } from './WegCreate';
import { WegRefusalLinks, type WegHrefs } from './WegLinks';
import { isHouse, partyText, unitText, type WegNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

const TAB_LABELS: Readonly<Record<WegTab, string>> = {
  mitgliedschaften: 'Mitgliedschaften',
  wirtschaftsplan: 'Wirtschaftsplan',
  jahresabrechnung: 'Jahresabrechnung',
  sonderumlagen: 'Sonderumlagen',
};

export interface WegCommands {
  readonly amend: (body: AmendWegInputDto, ifMatch: string) => Promise<WegDto>;
  readonly void: (body: VoidWegInputDto, ifMatch: string) => Promise<WegDto>;
}

/**
 * One WEG (weg.md amendment of 2026-12-24, VC-X-127 rules 3 and 5): the header (Name, Verwalter, Wirtschaftsjahr, Notizen,
 * Status) with „Korrigieren“ and „Ungültig setzen“, the tabs as links (each its own URL), and above the tabs
 * „Wirtschaftsplan“, „Jahresabrechnung“ and „Sonderumlagen“ the chooser „Wohnung“ when the WEG has more than one
 * membership (code PR 2 shows the last two, rule 1).
 */
export function WegDetailView(props: {
  readonly read: Loadable<Read<WegDto>>;
  readonly memberships: Loadable<PageDto<WegMembershipDto>>;
  readonly chosen: WegMembershipDto | undefined;
  readonly names: WegNames;
  readonly tab: WegTab;
  readonly tabHref: (tab: WegTab) => string;
  readonly chooseHref: (membershipId: string) => string;
  readonly listHref: string;
  readonly hrefs: WegHrefs;
  readonly commands: WegCommands;
  readonly onRetry: () => void;
  readonly onSettled: () => void;
  readonly children: (weg: WegDto, memberships: readonly WegMembershipDto[]) => ReactNode;
}) {
  const { read, memberships } = props;
  if (read.status === 'pending' || memberships.status === 'pending') {
    return (
      <>
        <PageTitle title="WEG" />
        <LoadingState label="WEG wird geladen …" />
      </>
    );
  }
  if (read.status === 'error' || memberships.status === 'error') {
    const error = read.status === 'error' ? read.error : memberships.status === 'error' ? memberships.error : undefined;
    return (
      <>
        <PageTitle title="WEG" />
        <ReadProblem error={error} onRetry={props.onRetry}>
          {error instanceof ApiError && error.status === 404 && <Link href={props.listHref}>Zur WEG-Liste</Link>}
        </ReadProblem>
      </>
    );
  }
  const weg = read.data.data;
  const items = memberships.data.items;
  return (
    <>
      <PageTitle title={weg.displayName} />
      <section aria-labelledby="weg-kopf" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="weg-kopf" className="text-section font-semibold">
          Angaben zur WEG
        </h2>
        <dl className="divide-y divide-border">
          <DataRow label="Name">{weg.displayName}</DataRow>
          <DataRow label="Verwalter">{partyText(props.names, weg.administratorPartyId)}</DataRow>
          <DataRow label="Wirtschaftsjahr">{financialYearText(weg.financialYearStartMonth)}</DataRow>
          <DataRow label="Notizen">
            <OptionalText value={weg.notes} />
          </DataRow>
          <DataRow label="Status">
            <Badge label={wegStatusLabel(weg.status)} />
            {weg.status === 'VOID' && weg.voidReason !== null && <span className="ml-2">{`Grund: „${weg.voidReason}“`}</span>}
          </DataRow>
        </dl>
        {/* §47.3 rule 6: while a draft is open, the WEG and the If-Match it started from, not a read in between. */}
        <WithDraftBase value={weg} ifMatch={read.data.etag}>
          {(base, etag) => (
            <WegActions
              weg={base}
              etag={etag}
              memberships={items}
              names={props.names}
              hrefs={props.hrefs}
              commands={props.commands}
              onSettled={props.onSettled}
            />
          )}
        </WithDraftBase>
      </section>
      <nav aria-label="Teile der WEG">
        <ul className="flex flex-wrap gap-2">
          {WEG_TABS.map((tab) => (
            <li key={tab}>
              <a
                href={props.tabHref(tab)}
                aria-current={tab === props.tab ? 'page' : undefined}
                onClick={(event) => onLinkClick(event, props.tabHref(tab))}
                className={`inline-flex min-h-touch items-center rounded-input border px-4 ${tab === props.tab ? 'border-primary bg-info-bg font-semibold text-primary' : 'border-border bg-surface text-text'}`}
              >
                {TAB_LABELS[tab]}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {props.tab !== 'mitgliedschaften' && items.length === 0 ? (
        <Notice tone="info">{NO_MEMBERSHIP_TEXT}</Notice>
      ) : (
        <>
          {props.tab !== 'mitgliedschaften' && items.length > 1 && props.chosen !== undefined && (
            <MembershipChooser memberships={items} chosen={props.chosen} names={props.names} chooseHref={props.chooseHref} />
          )}
          {props.tab !== 'mitgliedschaften' && props.chosen !== undefined && isHouse(props.names, props.chosen.propertyReferenceId) && (
            <Notice tone="warning">Kein WEG-Objekt</Notice>
          )}
          {props.children(weg, items)}
        </>
      )}
    </>
  );
}

/** Rule 5: „Wohnung“ above the tab, the choice in the URL (`?mitgliedschaft=`). */
function MembershipChooser(props: {
  readonly memberships: readonly WegMembershipDto[];
  readonly chosen: WegMembershipDto;
  readonly names: WegNames;
  readonly chooseHref: (membershipId: string) => string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor="weg-wohnung" className="font-semibold">
        Wohnung
      </label>
      <select id="weg-wohnung" className={inputClass} value={props.chosen.membershipId} onChange={(e) => navigate(props.chooseHref(e.target.value))}>
        {props.memberships.map((m) => (
          <option key={m.membershipId} value={m.membershipId}>
            {`${unitText(props.names, m.propertyReferenceId)}${m.status === 'VOID' ? ' (ungültig)' : ''}`}
          </option>
        ))}
      </select>
    </div>
  );
}

const FIELD_LABELS: Readonly<Record<WegField, string>> = {
  displayName: 'Name',
  administratorPartyId: 'Verwalter',
  financialYearStartMonth: 'Wirtschaftsjahr',
  notes: 'Notizen',
};

/** „Korrigieren“ and „Ungültig setzen“ of an `ACTIVE` WEG (rule 3), with the WEG's ETag as `If-Match`. */
function WegActions(props: {
  readonly weg: WegDto;
  readonly etag: string;
  readonly memberships: readonly WegMembershipDto[];
  readonly names: WegNames;
  readonly hrefs: WegHrefs;
  readonly commands: WegCommands;
  readonly onSettled: () => void;
}) {
  const [amending, setAmending] = useState(false);
  const [voidRefusal, setVoidRefusal] = useState<unknown>(undefined);
  const { weg } = props;
  if (weg.status !== 'ACTIVE') return null;
  const hrefs = { transaction: props.hrefs.transaction };
  return (
    <div className="flex flex-col gap-4">
      {amending ? (
        <AmendPanel
          {...props}
          send={(body) => props.commands.amend(body, props.etag).then((after) => versionMoved(weg, after))}
          onClose={() => setAmending(false)}
        />
      ) : (
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setAmending(true)}>
            Korrigieren
          </button>
        </div>
      )}
      {!amending && (
        <>
          <VoidAction
            id="weg-ungueltig"
            title="WEG ungültig setzen?"
            warning={<p>Eine ungültige WEG bleibt lesbar, nimmt aber nichts Neues mehr auf. Es lässt sich nicht zurücknehmen.</p>}
            send={(reason) => props.commands.void({ reason }, props.etag).then((after) => versionMoved(weg, after))}
            onSettled={props.onSettled}
            onRefused={setVoidRefusal}
            hrefs={hrefs}
            refusalText={wegRefusalText}
          />
          <WegRefusalLinks error={voidRefusal} weg={weg} memberships={props.memberships} names={props.names} hrefs={props.hrefs} />
        </>
      )}
    </div>
  );
}

function AmendPanel(props: {
  readonly weg: WegDto;
  readonly names: WegNames;
  readonly send: (body: AmendWegInputDto) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const { weg, names } = props;
  const [form, setForm] = useState<WegForm>(() => wegFormOf(weg));
  const [tried, setTried] = useState(false);
  const [nothing, setNothing] = useState(false);
  const step = useConfirmStep<'amend'>();
  const command = useF4Command<'amend'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const checked = checkAmendWeg(weg, form);
  const refused = command.stage.kind === 'refused' ? command.stage.error : undefined;
  const set = <K extends keyof WegForm>(key: K, value: WegForm[K]) => {
    setNothing(false);
    step.cancel();
    setForm((current) => ({ ...current, [key]: value }));
  };
  const text = (field: WegField, value: AmendWegInputDto | WegDto): string => {
    if (field === 'displayName') return value.displayName ?? weg.displayName;
    if (field === 'administratorPartyId')
      return value.administratorPartyId === null || value.administratorPartyId === undefined ? 'keiner' : partyText(names, value.administratorPartyId);
    if (field === 'financialYearStartMonth') return financialYearText(value.financialYearStartMonth ?? weg.financialYearStartMonth);
    return value.notes === null || value.notes === undefined || value.notes === '' ? 'keine' : value.notes;
  };
  return (
    <form
      noValidate
      aria-labelledby="weg-korrektur-titel"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!checked.ok) return;
        if (checked.changed.length === 0) setNothing(true);
        else step.ask('amend');
      }}
    >
      <h3 id="weg-korrektur-titel" className="font-semibold">
        Korrigieren
      </h3>
      <CommandAnswer stage={command.stage} what="Nicht korrigiert" refusalText={wegRefusalText} onReload={props.onSettled} />
      {nothing && (
        <div role="status">
          <Notice tone="info">Nichts geändert.</Notice>
        </div>
      )}
      <fieldset disabled={command.sending} className="flex min-w-0 flex-col gap-4">
        <WegFields
          prefix="weg-korrektur"
          form={form}
          names={names}
          keepParty={weg.administratorPartyId}
          problems={wegProblemsOf(tried, checked.ok ? undefined : checked.problems)}
          server={boundFieldErrors(refused, WEG_SERVER_FIELDS)}
          partyInactive={conflictReason(refused) === 'PARTY_INACTIVE'}
          onChange={set}
        />
      </fieldset>
      {step.asking === 'amend' && checked.ok ? (
        <ConfirmStep
          id="weg-korrektur-frage"
          title="WEG jetzt korrigieren?"
          confirmLabel="Ja, korrigieren"
          sendingLabel="Wird korrigiert …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('amend', () => props.send(checked.body))}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            {checked.changed.map((field) => (
              <li key={field}>{`${FIELD_LABELS[field]}: ${text(field, weg)} → ${text(field, checked.body)}`}</li>
            ))}
          </ul>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button ref={step.trigger('amend')} type="submit" className={buttonClass} disabled={command.sending}>
            Angaben prüfen
          </button>
          <button type="button" className={secondaryButtonClass} disabled={command.sending} onClick={props.onClose}>
            Abbrechen
          </button>
        </div>
      )}
    </form>
  );
}
