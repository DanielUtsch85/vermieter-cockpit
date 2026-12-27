import { useState, type ReactNode } from 'react';
import { ifMatchForVersion } from '../../api/client';
import { useDraftBase } from '../forms/draft-base';
import type { AmendWegMembershipInputDto, EndWegMembershipInputDto, WegDto, WegMembershipDto } from '../../api/wegs';
import { meaText } from '../../weg/mea';
import { checkAmendMembership, checkEndMembership, membershipAmendFormOf, versionMoved, type MembershipAmendForm } from '../../weg/weg-draft';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandAnswer, useF4Command, VoidAction } from '../forms/command-parts';
import { boundFieldErrors, FormField, TextList } from '../forms/form-parts';
import { Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { dayText, END_PROBLEM_TEXTS, MEMBERSHIP_AMEND_PROBLEM_TEXTS, NOT_AMENDABLE_TEXT, wegRefusalText } from './weg-labels';
import { WegRefusalLinks, type WegHrefs } from './WegLinks';
import { PanelButtons, SourcesAndNotes, untilText, type MembershipCommands } from './WegMemberships';
import { unitText, type WegNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

/**
 * The commands of one membership (weg.md amendment of 2026-12-24, VC-X-127 rule 4): „Korrigieren“ (Quellen and Notizen
 * only, the rest read-only), „Mitgliedschaft beenden“ (bis) and „Ungültig setzen“ (Grund), each with the membership's
 * version as `If-Match`; `MEMBERSHIP_HAS_*` refusals name what holds the membership, with links.
 */
export function RowPanel(props: {
  readonly kind: 'amend' | 'end' | 'void';
  readonly membership: WegMembershipDto;
  readonly weg: WegDto;
  readonly memberships: readonly WegMembershipDto[];
  readonly names: WegNames;
  readonly hrefs: WegHrefs;
  readonly commands: MembershipCommands;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const [refusal, setRefusal] = useState<unknown>(undefined);
  // §47.3 rule 6: while a draft is open, the membership and the If-Match it started from, not a read in between.
  const base = useDraftBase(props.membership, ifMatchForVersion(props.membership.version));
  const { value: membership, ifMatch } = base;
  const unit = unitText(props.names, membership.propertyReferenceId);
  const moved = (after: WegMembershipDto) => versionMoved(membership, after);
  const links = <WegRefusalLinks error={refusal} weg={props.weg} memberships={props.memberships} names={props.names} hrefs={props.hrefs} />;
  const hrefs = { transaction: props.hrefs.transaction };
  return base.provide(
    <div className="flex flex-col gap-4 border-t border-border pt-4">
      <p className="font-semibold">{`Mitgliedschaft ${unit}`}</p>
      {props.kind === 'amend' && (
        <AmendPanel
          membership={membership}
          unit={unit}
          send={(body) => props.commands.amend(membership.membershipId, body, ifMatch).then(moved)}
          onSettled={props.onSettled}
          onClose={props.onClose}
        />
      )}
      {props.kind === 'end' && (
        <EndPanel
          membership={membership}
          hrefs={hrefs}
          links={links}
          send={(body) => props.commands.end(membership.membershipId, body, ifMatch).then(moved)}
          onSettled={props.onSettled}
          onRefused={setRefusal}
          onClose={props.onClose}
        />
      )}
      {props.kind === 'void' && (
        <>
          <VoidAction
            id="mitgliedschaft-ungueltig"
            title={`Mitgliedschaft ${unit} ungültig setzen?`}
            warning={<p>Eine ungültige Mitgliedschaft bleibt lesbar, zählt aber nirgends mehr. Es lässt sich nicht zurücknehmen.</p>}
            send={(reason) => props.commands.void(membership.membershipId, { reason }, ifMatch).then(moved)}
            onSettled={props.onSettled}
            onRefused={setRefusal}
            hrefs={hrefs}
            refusalText={wegRefusalText}
          />
          {links}
          <div>
            <button type="button" className={secondaryButtonClass} onClick={props.onClose}>
              Schließen
            </button>
          </div>
        </>
      )}
    </div>,
  );
}

const AMEND_SERVER: Readonly<Record<string, 'sources' | 'notes'>> = { sourceReferences: 'sources', 'sourceReferences.*': 'sources', notes: 'notes' };

function AmendPanel(props: {
  readonly membership: WegMembershipDto;
  readonly unit: string;
  readonly send: (body: AmendWegMembershipInputDto) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onClose: () => void;
}) {
  const { membership } = props;
  const [form, setForm] = useState<MembershipAmendForm>(() => membershipAmendFormOf(membership));
  const [tried, setTried] = useState(false);
  const [nothing, setNothing] = useState(false);
  const step = useConfirmStep<'amend'>();
  const command = useF4Command<'amend'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const checked = checkAmendMembership(membership, form);
  const server = boundFieldErrors(command.stage.kind === 'refused' ? command.stage.error : undefined, AMEND_SERVER);
  const problems = (control: string) =>
    tried && !checked.ok
      ? checked.problems.filter((p) => (control === 'notes' ? p === 'NOTES_TOO_LONG' : p !== 'NOTES_TOO_LONG')).map((p) => MEMBERSHIP_AMEND_PROBLEM_TEXTS[p])
      : [];
  const set = (key: 'sources' | 'notes', value: string) => {
    setNothing(false);
    step.cancel();
    setForm((current) => ({ ...current, [key]: value }));
  };
  return (
    <form
      noValidate
      aria-labelledby="mitgliedschaft-korrektur-titel"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!checked.ok) return;
        if (checked.changed.length === 0) setNothing(true);
        else step.ask('amend');
      }}
    >
      <h3 id="mitgliedschaft-korrektur-titel" className="font-semibold">
        Korrigieren
      </h3>
      <CommandAnswer stage={command.stage} what="Nicht korrigiert" refusalText={wegRefusalText} onReload={props.onSettled} />
      {nothing && (
        <div role="status">
          <Notice tone="info">Nichts geändert.</Notice>
        </div>
      )}
      <fieldset disabled={command.sending} className="flex min-w-0 flex-col gap-4">
        <SourcesAndNotes prefix="mitgliedschaft-korrektur" form={form} problems={problems} server={server} onChange={set} />
      </fieldset>
      <div>
        <ul aria-label="Nicht änderbar" className="flex flex-col gap-1">
          <li>{`Wohnung: ${props.unit}`}</li>
          <li>{`Miteigentumsanteil: ${meaText(membership.miteigentumsanteil)}`}</li>
          <li>{`von: ${dayText(membership.validFrom)}`}</li>
          <li>{`bis: ${untilText(membership.validUntil)}`}</li>
        </ul>
        <p className="text-muted">{NOT_AMENDABLE_TEXT}</p>
      </div>
      {step.asking === 'amend' && checked.ok ? (
        <ConfirmStep
          id="mitgliedschaft-korrektur-frage"
          title="Mitgliedschaft jetzt korrigieren?"
          confirmLabel="Ja, korrigieren"
          sendingLabel="Wird korrigiert …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('amend', () => props.send(checked.body))}
          onCancel={step.cancel}
        >
          <ul className="mt-2 flex flex-col gap-1">
            {checked.changed.includes('sourceReferences') && (
              <li>
                {'Quellen: '}
                <TextList items={checked.body.sourceReferences} label="Quellen, neu" />
              </li>
            )}
            {checked.changed.includes('notes') && <li>{`Notizen: ${membership.notes ?? 'keine'} → ${checked.body.notes ?? 'keine'}`}</li>}
          </ul>
        </ConfirmStep>
      ) : (
        <PanelButtons trigger={step.trigger('amend')} sending={command.sending} onClose={props.onClose} />
      )}
    </form>
  );
}

function EndPanel(props: {
  readonly membership: WegMembershipDto;
  readonly hrefs: { readonly transaction: (id: string) => string };
  readonly links: ReactNode;
  readonly send: (body: EndWegMembershipInputDto) => Promise<boolean>;
  readonly onSettled: () => void;
  readonly onRefused: (error: unknown) => void;
  readonly onClose: () => void;
}) {
  const [until, setUntil] = useState(props.membership.validUntil ?? '');
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'end'>();
  const command = useF4Command<'end'>({ onSettled: props.onSettled, onAnswer: step.close, onChanged: props.onClose, onRefused: props.onRefused });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(until, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const checked = checkEndMembership(until);
  const server = boundFieldErrors(command.stage.kind === 'refused' ? command.stage.error : undefined, { validUntil: 'until' });
  return (
    <form
      noValidate
      aria-labelledby="mitgliedschaft-ende-titel"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (checked.ok) step.ask('end');
      }}
    >
      <h3 id="mitgliedschaft-ende-titel" className="font-semibold">
        Mitgliedschaft beenden
      </h3>
      <CommandAnswer stage={command.stage} what="Nicht beendet" hrefs={props.hrefs} refusalText={wegRefusalText} onReload={props.onSettled} />
      {command.stage.kind === 'refused' && props.links}
      <fieldset disabled={command.sending} className="flex min-w-0 flex-col gap-4">
        <FormField
          id="mitgliedschaft-ende"
          label="bis"
          hint={`Der letzte Tag der Mitgliedschaft; sie beginnt am ${dayText(props.membership.validFrom)}.`}
          problems={tried && !checked.ok ? checked.problems.map((p) => END_PROBLEM_TEXTS[p]) : []}
          server={server.get('until')}
          render={(aria) => (
            <input
              id="mitgliedschaft-ende"
              type="date"
              className={inputClass}
              value={until}
              onChange={(e) => {
                step.cancel();
                setUntil(e.target.value);
              }}
              {...aria}
            />
          )}
        />
      </fieldset>
      {step.asking === 'end' && checked.ok ? (
        <ConfirmStep
          id="mitgliedschaft-ende-frage"
          title="Mitgliedschaft jetzt beenden?"
          confirmLabel="Ja, beenden"
          sendingLabel="Wird beendet …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('end', () => props.send(checked.body))}
          onCancel={step.cancel}
        >
          <p className="mt-2">{`bis: ${dayText(checked.body.validUntil)}`}</p>
        </ConfirmStep>
      ) : (
        <PanelButtons trigger={step.trigger('end')} sending={command.sending} onClose={props.onClose} />
      )}
    </form>
  );
}
