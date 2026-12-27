import { useQuery, type QueryKey } from '@tanstack/react-query';
import { WithDraftBase } from '../forms/draft-base';
import { useState, type ReactNode } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { PageDto } from '../../api/transactions';
import type {
  AmendWegSpecialAssessmentInputDto,
  CreateWegSpecialAssessmentInputDto,
  WegAssessmentUsesInputDto,
  WegSpecialAssessmentDto,
  WegSpecialAssessmentListItemDto,
} from '../../api/weg-statements';
import type { Read, VoidWegInputDto, WegDto, WegMembershipDto } from '../../api/wegs';
import { assessmentFormOf, EMPTY_ASSESSMENT_FORM, usesFormOf } from '../../weg/assessment-draft';
import { versionMoved } from '../../weg/weg-draft';
import { Badge } from '../Badge';
import { VoidAction } from '../forms/command-parts';
import { DataRow, OptionalText, TextList } from '../forms/form-parts';
import { DateText, MoneyText } from '../format';
import { Link } from '../Link';
import { LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { wegRefusalText } from './weg-labels';
import { assessmentFlagText, assessmentStatusLabel, PURPOSE_NOTE, purposeText, USES_NOTE } from './weg-statement-labels';
import { AssessmentFormPanel, UsesFormPanel } from './WegAssessmentForm';
import { WegFlags } from './WegFlags';
import type { WegHrefs } from './WegLinks';

export interface AssessmentCommands {
  readonly create: (body: CreateWegSpecialAssessmentInputDto, key: string) => Promise<WegSpecialAssessmentDto>;
  readonly amend: (body: AmendWegSpecialAssessmentInputDto, ifMatch: string) => Promise<WegSpecialAssessmentDto>;
  readonly uses: (body: WegAssessmentUsesInputDto, ifMatch: string) => Promise<WegSpecialAssessmentDto>;
  readonly void: (body: VoidWegInputDto, ifMatch: string) => Promise<WegSpecialAssessmentDto>;
}

function Cell({ label, children, align }: { readonly label: string; readonly children: ReactNode; readonly align?: 'right' }) {
  return (
    <td className={`p-3 max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:p-1 ${align === 'right' ? 'text-right' : ''}`}>
      <span className="text-label text-muted sm:hidden">{label}</span>
      <span>{children}</span>
    </td>
  );
}

/**
 * The tab „Sonderumlagen“ (weg.md amendment of 2026-12-24, VC-X-127 rule 9) for the chosen membership: Beschluss vom,
 * Bezeichnung (linked), Zweck as resolved, Anteil der Wohnung, bezahlt, offen (signed), Status and the number of flags,
 * every figure as the backend derives it at today in Europe/Berlin; „Sonderumlage erfassen“.
 */
export function AssessmentsTab(props: {
  readonly weg: WegDto;
  readonly membership: WegMembershipDto;
  readonly unit: string;
  readonly hrefs: WegHrefs;
  readonly listKey: QueryKey;
  readonly readList: (signal: AbortSignal) => Promise<PageDto<WegSpecialAssessmentListItemDto>>;
  readonly create: AssessmentCommands['create'];
  readonly onCreated: (assessment: WegSpecialAssessmentDto) => void;
  readonly onSettled: () => void;
  readonly newKey?: () => string;
}) {
  const [adding, setAdding] = useState(false);
  const list = useQuery({ queryKey: props.listKey, queryFn: ({ signal }) => props.readList(signal) });
  const canAdd = props.weg.status === 'ACTIVE' && props.membership.status === 'ACTIVE';
  const head = (text: string, align?: 'right') => (
    <th scope="col" className={`p-3 ${align === 'right' ? 'text-right' : ''}`}>
      {text}
    </th>
  );
  return (
    <section aria-labelledby="weg-sonderumlagen" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="weg-sonderumlagen" className="text-section font-semibold">
        Sonderumlagen
      </h2>
      <p className="text-label text-muted">{PURPOSE_NOTE}</p>
      {list.status === 'pending' ? (
        <LoadingState label="Sonderumlagen werden geladen …" />
      ) : list.status === 'error' ? (
        <ReadProblem error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.items.length === 0 ? (
        <Notice tone="info">Für diese Mitgliedschaft ist noch keine Sonderumlage erfasst.</Notice>
      ) : (
        <table className="w-full text-left max-sm:block">
          <caption className="sr-only">Sonderumlagen der Mitgliedschaft</caption>
          <thead className="border-b border-border text-label text-muted max-sm:sr-only">
            <tr>
              {head('Beschluss vom')}
              {head('Bezeichnung')}
              {head('Zweck')}
              {head('Anteil der Wohnung', 'right')}
              {head('bezahlt', 'right')}
              {head('offen', 'right')}
              {head('Status')}
              {head('Hinweise', 'right')}
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-sm:block">
            {list.data.items.map((a) => (
              <tr key={a.assessmentId} className="max-sm:block max-sm:py-2">
                <Cell label="Beschluss vom">
                  <DateText value={a.resolutionDate} />
                </Cell>
                <Cell label="Bezeichnung">
                  <Link href={props.hrefs.assessment(props.weg.wegId, props.membership.membershipId, a.assessmentId)}>{a.description}</Link>
                </Cell>
                <Cell label="Zweck">{purposeText(a.purpose)}</Cell>
                <Cell label="Anteil der Wohnung" align="right">
                  <MoneyText money={a.unitShare} />
                </Cell>
                <Cell label="bezahlt" align="right">
                  <MoneyText money={a.paid} />
                </Cell>
                <Cell label="offen" align="right">
                  <MoneyText money={a.outstanding} />
                </Cell>
                <Cell label="Status">
                  <Badge label={assessmentStatusLabel(a.status)} />
                </Cell>
                <Cell label="Hinweise" align="right">
                  <span className="tabular-nums">{a.flags.length}</span>
                </Cell>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {canAdd &&
        (adding ? (
          <AssessmentFormPanel
            mode={{ kind: 'create', create: props.create, newKey: props.newKey ?? newIdempotencyKey }}
            initial={EMPTY_ASSESSMENT_FORM}
            unit={props.unit}
            membership={props.membership}
            onCreated={(created) => {
              props.onSettled();
              setAdding(false);
              props.onCreated(created);
            }}
            onSettled={props.onSettled}
            onClose={() => setAdding(false)}
          />
        ) : (
          <div>
            <button type="button" className={secondaryButtonClass} onClick={() => setAdding(true)}>
              Sonderumlage erfassen
            </button>
          </div>
        ))}
    </section>
  );
}

type Panel = 'amend' | 'uses' | undefined;

/**
 * One Sonderumlage (rule 9): its figures, the instalments with Fälligkeit, Betrag, „gedeckt“ and „überfällig“ as the
 * backend derives them, the payments with links, the uses and every flag; „Korrigieren“, „Verwendungen erfassen“ and
 * „Ungültig setzen“ (`ASSESSMENT_HAS_SPLITS` links the bookings), each with the ETag as If-Match.
 */
export function AssessmentPage(props: {
  readonly weg: WegDto;
  readonly memberships: readonly WegMembershipDto[];
  readonly unit: (membershipId: string) => string;
  readonly hrefs: WegHrefs;
  readonly assessmentKey: QueryKey;
  readonly read: (signal: AbortSignal) => Promise<Read<WegSpecialAssessmentDto>>;
  readonly commands: AssessmentCommands;
  readonly onSettled: () => void;
}) {
  const read = useQuery({ queryKey: props.assessmentKey, queryFn: ({ signal }) => props.read(signal) });
  if (read.status === 'pending') return <LoadingState label="Sonderumlage wird geladen …" />;
  if (read.status === 'error') return <ReadProblem error={read.error} onRetry={() => void read.refetch()} />;
  // §47.3 rule 6: while a draft is open, the Sonderumlage and the If-Match it started from, not a read in between.
  return (
    <WithDraftBase value={read.data.data} ifMatch={read.data.etag}>
      {(a, etag) => <AssessmentBody {...props} a={a} etag={etag} />}
    </WithDraftBase>
  );
}

function AssessmentBody(props: Parameters<typeof AssessmentPage>[0] & { readonly a: WegSpecialAssessmentDto; readonly etag: string }) {
  const [panel, setPanel] = useState<Panel>(undefined);
  const { weg, hrefs, a, etag } = props;
  const active = weg.status === 'ACTIVE' && a.status !== 'VOID';
  const close = () => setPanel(undefined);
  const membership = props.memberships.find((m) => m.membershipId.toLowerCase() === a.membershipId.toLowerCase());
  return (
    <>
      <p>
        <Link href={hrefs.assessments(weg.wegId, a.membershipId)}>Zu den Sonderumlagen der Wohnung</Link>
      </p>
      <section aria-label={`Sonderumlage ${a.description}`} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 className="text-section font-semibold">{`Sonderumlage ${a.description}`}</h2>
        <dl className="divide-y divide-border">
          <DataRow label="Wohnung">{props.unit(a.membershipId)}</DataRow>
          <DataRow label="Beschluss vom">
            <DateText value={a.resolutionDate} />
          </DataRow>
          <DataRow label="Zweck">
            {purposeText(a.purpose)}
            <span className="ml-2 text-label text-muted">{PURPOSE_NOTE}</span>
          </DataRow>
          <DataRow label="Gesamtbetrag der WEG">
            <MoneyText money={a.totalAmount} missing="Keine Angabe" />
          </DataRow>
          <DataRow label="Anteil der Wohnung">
            <MoneyText money={a.unitShare} />
          </DataRow>
          <DataRow label="bezahlt">
            <MoneyText money={a.paid} />
          </DataRow>
          <DataRow label="offen">
            <MoneyText money={a.outstanding} />
          </DataRow>
          <DataRow label="Status">
            <Badge label={assessmentStatusLabel(a.status)} />
            {a.status === 'VOID' && a.voidReason !== null && <span className="ml-2">{`Grund: „${a.voidReason}“`}</span>}
          </DataRow>
          <DataRow label="Quellen">
            <TextList items={a.sourceReferences} label="Quellen" />
          </DataRow>
          <DataRow label="Notizen">
            <OptionalText value={a.notes} />
          </DataRow>
        </dl>
        <Instalments assessment={a} />
        <div className="flex flex-col gap-1">
          <p className="font-semibold">Zahlungen</p>
          {a.payments.length === 0 ? (
            <p className="text-muted">Noch keine gezählte Zahlung.</p>
          ) : (
            <ul aria-label="Zahlungen" className="flex flex-col gap-1">
              {a.payments.map((p) => (
                <li key={p.transactionId}>
                  <Link href={hrefs.transaction(p.transactionId)}>{`Buchung ${p.transactionId.slice(0, 8)}`}</Link>
                  {' vom '}
                  <DateText value={p.bookingDate} />
                  {': '}
                  <MoneyText money={p.amount} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <p className="font-semibold">Verwendungen</p>
          <p className="text-label text-muted">{USES_NOTE}</p>
          {a.uses.length === 0 ? (
            <p className="text-muted">Keine Verwendung erfasst.</p>
          ) : (
            <ul aria-label="Verwendungen" className="flex flex-col gap-1">
              {a.uses.map((u) => (
                <li key={u.position}>
                  {`${u.position}. `}
                  <DateText value={u.date} />
                  {`: ${u.description}, Anteil der Wohnung `}
                  <MoneyText money={u.unitShare} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <WegFlags label="Hinweise zur Sonderumlage" flags={a.flags} text={assessmentFlagText} hrefs={hrefs} wegId={weg.wegId} membershipId={a.membershipId} />
        {active && membership !== undefined && panel === 'amend' && (
          <AssessmentFormPanel
            mode={{ kind: 'amend', assessment: a, amend: (body) => props.commands.amend(body, etag).then((after) => versionMoved(a, after)) }}
            initial={assessmentFormOf(a)}
            unit={props.unit(a.membershipId)}
            membership={membership}
            onCreated={() => undefined}
            onSettled={props.onSettled}
            onClose={close}
          />
        )}
        {active && panel === 'uses' && (
          <UsesFormPanel
            initial={usesFormOf(a)}
            replace={(body) => props.commands.uses(body, etag).then((after) => versionMoved(a, after))}
            onSettled={props.onSettled}
            onClose={close}
          />
        )}
        {active && panel === undefined && (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondaryButtonClass} onClick={() => setPanel('amend')}>
                Korrigieren
              </button>
              <button type="button" className={secondaryButtonClass} onClick={() => setPanel('uses')}>
                Verwendungen erfassen
              </button>
            </div>
            <VoidAction
              id="su-ungueltig"
              title={`Sonderumlage „${a.description}“ ungültig setzen?`}
              warning={<p>Eine ungültige Sonderumlage bleibt lesbar, nimmt aber nichts Neues mehr auf. Es lässt sich nicht zurücknehmen.</p>}
              send={(reason) => props.commands.void({ reason }, etag).then((after) => versionMoved(a, after))}
              onSettled={props.onSettled}
              hrefs={{ transaction: hrefs.transaction }}
              refusalText={wegRefusalText}
            />
          </>
        )}
      </section>
    </>
  );
}

/** The instalments with `covered` and `overdue` exactly as sent (rule 9, test 8); scrolls in its own box at 390 px. */
function Instalments({ assessment }: { readonly assessment: WegSpecialAssessmentDto }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-left">
        <caption className="text-left font-semibold">Raten</caption>
        <thead className="border-b border-border text-label text-muted">
          <tr>
            {['Position', 'Fälligkeit', 'Betrag', 'gedeckt', 'überfällig'].map((text) => (
              <th key={text} scope="col" className="p-2">
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {assessment.instalments.map((i) => (
            <tr key={i.position}>
              <td className="p-2 tabular-nums">{i.position}</td>
              <td className="p-2">
                <DateText value={i.dueDate} />
              </td>
              <td className="p-2">
                <MoneyText money={i.amount} />
              </td>
              <td className="p-2">
                <MoneyText money={i.covered} />
              </td>
              <td className="p-2">{i.overdue ? 'überfällig' : 'nein'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
