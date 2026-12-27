import { useQuery, type QueryKey } from '@tanstack/react-query';
import { WithDraftBase } from '../forms/draft-base';
import { useState } from 'react';
import { ifMatchForVersion, newIdempotencyKey } from '../../api/client';
import type { WegAnnualStatementDto, WegAnnualStatementInputDto, WegStatementComparisonDto } from '../../api/weg-statements';
import type { Read, VoidWegInputDto, WegDto } from '../../api/wegs';
import { berlinToday } from '../../financing/figure-params';
import { replaceBodyOf, statementFormOf } from '../../weg/statement-draft';
import { versionMoved } from '../../weg/weg-draft';
import { Badge } from '../Badge';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { CommandAnswer, useF4Command, VoidAction } from '../forms/command-parts';
import { DataRow, OptionalText, TextList } from '../forms/form-parts';
import { DateText, MoneyText } from '../format';
import { Link } from '../Link';
import { LoadingState, ReadProblem, secondaryButtonClass } from '../states';
import { conflictReason, dayText, groupText, wegRefusalText, yearPeriodText } from './weg-labels';
import {
  classificationSourceText,
  classificationText,
  CONFIRM_FLAGS_NOTE,
  reserveKindText,
  reserveSourceText,
  statementFlagText,
  statementStatusLabel,
} from './weg-statement-labels';
import { ComparisonView } from './WegComparison';
import { WegFlags } from './WegFlags';
import type { WegHrefs } from './WegLinks';
import { AMOUNT_LABELS, StatementFormPanel } from './WegStatementForm';
import { periodText, PeakText, type StatementReads } from './WegStatements';
import { useDraftOf } from '../forms/draft-guard';

export interface StatementCommands {
  readonly create: (membershipId: string, body: WegAnnualStatementInputDto, key: string) => Promise<WegAnnualStatementDto>;
  readonly replace: (body: WegAnnualStatementInputDto, ifMatch: string) => Promise<WegAnnualStatementDto>;
  readonly confirm: (ifMatch: string) => Promise<WegAnnualStatementDto>;
  readonly void: (body: VoidWegInputDto, ifMatch: string) => Promise<WegAnnualStatementDto>;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const confirmedDay = (timestamp: string | null) => (timestamp === null ? 'unbekannt' : dayText(berlinToday(new Date(timestamp))));

/**
 * One Jahresabrechnung (weg.md amendment of 2026-12-24, VC-X-127 rules 7 and 8): the header, the cost lines grouped as
 * printed with their classification and its source, the totals as printed beside the flags, the reserve section, and for
 * a `CONFIRMED` or `SUPERSEDED` statement the comparison. A `DRAFT` offers „Entwurf bearbeiten“, „Bestätigen“ and
 * „Ungültig setzen“; a `CONFIRMED` one „Korrektur erfassen“; a `SUPERSEDED` one names its successor.
 */
export function StatementPage(props: {
  readonly weg: WegDto;
  readonly statementId: string;
  readonly hrefs: WegHrefs;
  readonly statementKey: QueryKey;
  readonly comparisonKey: QueryKey;
  readonly readStatement: (signal: AbortSignal) => Promise<Read<WegAnnualStatementDto>>;
  readonly readComparison: (signal: AbortSignal) => Promise<WegStatementComparisonDto>;
  /** The statements of its membership (the confirmed one of the same year, the Vorjahr's lines). */
  readonly reads: (membershipId: string) => StatementReads;
  readonly commands: StatementCommands;
  readonly onCreated: (statement: WegAnnualStatementDto) => void;
  readonly onSettled: () => void;
  readonly newKey?: () => string;
}) {
  const read = useQuery({ queryKey: props.statementKey, queryFn: ({ signal }) => props.readStatement(signal) });
  const status = read.status === 'success' ? read.data.data.status : undefined;
  // Rule 8, mutation 5: the comparison only for a CONFIRMED or SUPERSEDED statement.
  const compared = status === 'CONFIRMED' || status === 'SUPERSEDED';
  const comparison = useQuery({ queryKey: props.comparisonKey, queryFn: ({ signal }) => props.readComparison(signal), enabled: compared });
  if (read.status === 'pending') return <LoadingState label="Jahresabrechnung wird geladen …" />;
  if (read.status === 'error') return <ReadProblem error={read.error} onRetry={() => void read.refetch()} />;
  const statement = read.data.data;
  const membershipId = statement.membershipId;
  return (
    <>
      <p>
        <Link href={props.hrefs.statements(props.weg.wegId, membershipId)}>Zur Jahresabrechnung der Wohnung</Link>
      </p>
      {/* §47.3 rule 6: while a draft is open, the statement and the If-Match it started from, not a read in between. */}
      <WithDraftBase value={statement} ifMatch={read.data.etag}>
        {(base, etag) => <Body {...props} statement={base} etag={etag} membershipId={membershipId} />}
      </WithDraftBase>
      {compared && (
        <ComparisonView read={comparison} hrefs={props.hrefs} wegId={props.weg.wegId} membershipId={membershipId} onRetry={() => void comparison.refetch()} />
      )}
    </>
  );
}

function Body(
  props: Parameters<typeof StatementPage>[0] & { readonly statement: WegAnnualStatementDto; readonly etag: string; readonly membershipId: string },
) {
  const { statement, weg, hrefs } = props;
  const href = (id: string) => hrefs.statement(weg.wegId, props.membershipId, id);
  const title = `Jahresabrechnung ${statement.financialYear} (${yearPeriodText(statement.financialYear, weg.financialYearStartMonth)})`;
  return (
    <section aria-label={title} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 className="text-section font-semibold">{title}</h2>
      <dl className="divide-y divide-border">
        <DataRow label="Zeitraum">{periodText(statement.periodFrom, statement.periodUntil)}</DataRow>
        <DataRow label="Datum der Abrechnung">
          <DateText value={statement.documentDate} missing="Keine Angabe" />
        </DataRow>
        <DataRow label="Beschluss vom">
          <DateText value={statement.resolutionDate} missing="Keine Angabe" />
        </DataRow>
        <DataRow label="fällig am">
          <DateText value={statement.dueDate} missing="Keine Angabe" />
        </DataRow>
        <DataRow label="Status">
          <Badge label={statementStatusLabel(statement.status)} />
          {statement.status === 'VOID' && statement.voidReason !== null && <span className="ml-2">{`Grund: „${statement.voidReason}“`}</span>}
          {statement.confirmedAt !== null && <span className="ml-2">{`bestätigt am ${confirmedDay(statement.confirmedAt)}`}</span>}
        </DataRow>
        {statement.supersededBy !== null && (
          <DataRow label="Ersetzt durch">
            <Link href={href(statement.supersededBy)}>{`Jahresabrechnung ${statement.supersededBy.slice(0, 8)}`}</Link>
          </DataRow>
        )}
        {statement.supersedes !== null && (
          <DataRow label="Ersetzt">
            <Link href={href(statement.supersedes)}>{`Jahresabrechnung ${statement.supersedes.slice(0, 8)}`}</Link>
          </DataRow>
        )}
        <DataRow label="Quellen">
          <TextList items={statement.sourceReferences} label="Quellen" />
        </DataRow>
        <DataRow label="Notizen">
          <OptionalText value={statement.notes} />
        </DataRow>
      </dl>
      <CostLines statement={statement} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <p className="font-semibold">Summen wie gedruckt</p>
          <dl aria-label="Summen wie gedruckt" className="divide-y divide-border">
            {(Object.keys(AMOUNT_LABELS) as (keyof typeof AMOUNT_LABELS)[]).map((name) => (
              <DataRow key={name} label={AMOUNT_LABELS[name].replace(' (optional)', '')}>
                {name === 'settlementPeak' ? <PeakText money={statement.settlementPeak} /> : <MoneyText money={statement[name]} missing="Keine Angabe" />}
              </DataRow>
            ))}
          </dl>
          <p className="mt-3 font-semibold">Summe der Zeilen je Einordnung (von DE)</p>
          <dl aria-label="Summe je Einordnung" className="divide-y divide-border">
            {(['RECOVERABLE', 'NON_RECOVERABLE', 'RESERVE'] as const).map((code) => (
              <DataRow key={code} label={classificationText(code)}>
                <MoneyText money={statement.byClassification[code]} />
              </DataRow>
            ))}
          </dl>
        </div>
        <WegFlags
          label="Hinweise zur Abrechnung"
          flags={statement.flags}
          text={statementFlagText}
          hrefs={hrefs}
          wegId={weg.wegId}
          membershipId={props.membershipId}
        />
      </div>
      {statement.reserve !== null && <Reserve reserve={statement.reserve} />}
      <Actions {...props} />
    </section>
  );
}

/** The cost lines grouped as printed (rule 7); the table scrolls inside its own box at 390 px (edge case 9). */
function CostLines({ statement }: { readonly statement: WegAnnualStatementDto }) {
  const head = (text: string, right = false) => (
    <th scope="col" className={`p-2 ${right ? 'text-right' : ''}`}>
      {text}
    </th>
  );
  return (
    <div className="flex flex-col gap-3">
      {(['RECOVERABLE', 'NON_RECOVERABLE'] as const).map((group) => {
        const lines = statement.costLines.filter((line) => line.group === group);
        if (lines.length === 0) return null;
        return (
          <div key={group} className="overflow-x-auto">
            <table className="w-full min-w-[48rem] text-left">
              <caption className="text-left font-semibold">{`Kostenzeilen: ${groupText(group)} (gedruckt)`}</caption>
              <thead className="border-b border-border text-label text-muted">
                <tr>
                  {head('Position')}
                  {head('Konto / Bezeichnung')}
                  {head('Verteilerschlüssel')}
                  {head('Menge (Anteil/Gesamt)')}
                  {head('Gesamtbetrag', true)}
                  {head('Anteil der Wohnung', true)}
                  {head('Einordnung')}
                  {head('Quelle')}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lines.map((line) => (
                  <tr key={line.position}>
                    <td className="p-2 tabular-nums">{line.position}</td>
                    <td className="p-2">{line.account}</td>
                    <td className="p-2">{line.allocationKey}</td>
                    <td className="p-2 tabular-nums">
                      {line.allocationShare === null || line.allocationTotal === null
                        ? '–'
                        : `${line.allocationShare.replace('.', ',')}/${line.allocationTotal.replace('.', ',')}`}
                    </td>
                    <td className="p-2 text-right">
                      <MoneyText money={line.totalAmount} />
                    </td>
                    <td className="p-2 text-right">
                      <MoneyText money={line.unitShare} />
                    </td>
                    <td className="p-2">{classificationText(line.classification)}</td>
                    <td className="p-2">{classificationSourceText(line.classificationSource)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

function Reserve({ reserve }: { readonly reserve: NonNullable<WegAnnualStatementDto['reserve']> }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="font-semibold">{`Rücklage (Quelle: ${reserveSourceText(reserve.source)})`}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left">
          <caption className="sr-only">Rücklagenzeilen</caption>
          <thead className="border-b border-border text-label text-muted">
            <tr>
              {['Position', 'Bezeichnung', 'Art', 'Anfang', 'Zuführung', 'Entnahme', 'Ende'].map((text) => (
                <th key={text} scope="col" className="p-2">
                  {text}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {reserve.lines.map((line) => (
              <tr key={line.position}>
                <td className="p-2 tabular-nums">{line.position}</td>
                <td className="p-2">{line.description}</td>
                <td className="p-2">
                  {reserveKindText(line.kind)}
                  {line.date !== undefined && line.date !== null && ` (${dayText(line.date)})`}
                </td>
                {([line.opening, line.addition, line.withdrawal, line.closing] as const).map((value, i) => (
                  <td key={i} className="p-2">
                    <MoneyText money={value} missing="–" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="divide-y divide-border">
        <DataRow label="Anteil der Wohnung am Anfangsbestand">
          <MoneyText money={reserve.unitShareOpening} missing="Keine Angabe" />
        </DataRow>
        <DataRow label="Anteil der Wohnung am Endbestand">
          <MoneyText money={reserve.unitShareClosing} missing="Keine Angabe" />
        </DataRow>
      </dl>
    </div>
  );
}

type Panel = 'edit' | 'correct' | undefined;

function Actions(props: Parameters<typeof Body>[0]) {
  const { statement, weg } = props;
  const [panel, setPanel] = useState<Panel>(undefined);
  const reads = props.reads(props.membershipId);
  const list = useQuery({ queryKey: reads.listKey, queryFn: ({ signal }) => reads.list(signal) });
  const statements = list.status === 'success' ? list.data.items : [];
  if (weg.status !== 'ACTIVE') return null;
  const close = () => setPanel(undefined);
  const formProps = {
    weg,
    statements,
    readStatement: reads.one,
    create: (body: WegAnnualStatementInputDto, key: string) => props.commands.create(props.membershipId, body, key),
    newKey: props.newKey ?? newIdempotencyKey,
    onCreated: (created: WegAnnualStatementDto) => {
      props.onSettled();
      close();
      props.onCreated(created);
    },
    onSettled: props.onSettled,
    onClose: close,
  };
  if (panel === 'edit') {
    return (
      <StatementFormPanel
        {...formProps}
        mode={{
          kind: 'edit',
          statement,
          replace: (body) => props.commands.replace(body, props.etag).then((after) => versionMoved(statement, after)),
        }}
        initial={statementFormOf(statement)}
      />
    );
  }
  if (panel === 'correct') {
    return <StatementFormPanel {...formProps} mode={{ kind: 'correct', of: statement }} initial={statementFormOf(statement, statement.statementId)} />;
  }
  if (statement.status === 'CONFIRMED') {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-muted">Eine bestätigte Jahresabrechnung wird nicht geändert und nicht ungültig gesetzt; eine Korrektur ersetzt sie.</p>
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setPanel('correct')}>
            Korrektur erfassen
          </button>
        </div>
      </div>
    );
  }
  if (statement.status !== 'DRAFT') return null;
  const other = statements.find((s) => s.status === 'CONFIRMED' && s.financialYear === statement.financialYear && !same(s.statementId, statement.statementId));
  return (
    <div className="flex flex-col gap-4">
      <div>
        <button type="button" className={secondaryButtonClass} onClick={() => setPanel('edit')}>
          Entwurf bearbeiten
        </button>
      </div>
      <ConfirmAction {...props} other={other === undefined ? undefined : { id: other.statementId, confirmedAt: other.confirmedAt }} />
      <VoidAction
        id="abr-ungueltig"
        title={`Entwurf ${statement.financialYear} ungültig setzen?`}
        warning={<p>Nur ein Entwurf wird ungültig gesetzt. Er bleibt lesbar; es lässt sich nicht zurücknehmen.</p>}
        send={(reason) => props.commands.void({ reason }, props.etag).then((after) => versionMoved(statement, after))}
        onSettled={props.onSettled}
        hrefs={{ transaction: props.hrefs.transaction }}
        refusalText={wegRefusalText}
      />
    </div>
  );
}

/**
 * „Bestätigen“ (rule 7): the Rückfrage names the flags („Die Hinweise verhindern das Bestätigen nicht.“); with a
 * confirmed statement of the same year the choice „ersetzt die bestätigte Abrechnung vom {Datum}“. The confirm takes an
 * empty body, so the choice first writes `supersedes` with the whole content (`PUT`, If-Match), then confirms with the
 * new version. `STATEMENT_EXISTS` links the other statement and offers the choice.
 */
function ConfirmAction(props: Parameters<typeof Body>[0] & { readonly other: { readonly id: string; readonly confirmedAt: string | null } | undefined }) {
  const { statement } = props;
  const [supersede, setSupersede] = useState(false);
  const [existing, setExisting] = useState<string | undefined>(undefined);
  const step = useConfirmStep<'confirm'>();
  const command = useF4Command<'confirm'>({
    onSettled: props.onSettled,
    onAnswer: step.close,
    onRefused: (error) => {
      if (conflictReason(error) !== 'STATEMENT_EXISTS') return;
      const id = (error as { details?: Record<string, unknown> }).details?.['statementId'];
      if (typeof id === 'string') setExisting(id);
    },
  });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(supersede, { answered: command.stage.kind === 'done' ? command.stage : undefined });
  const candidate = props.other?.id ?? existing;
  const candidateText =
    props.other === undefined
      ? `ersetzt die bestätigte Abrechnung ${(candidate ?? '').slice(0, 8)}`
      : `ersetzt die bestätigte Abrechnung vom ${confirmedDay(props.other.confirmedAt)}`;
  const target = statement.supersedes ?? (supersede ? candidate : undefined);
  const send = async () => {
    if (target !== undefined && target !== statement.supersedes) {
      const written = await props.commands.replace(replaceBodyOf(statement, target), props.etag);
      return versionMoved(statement, await props.commands.confirm(ifMatchForVersion(written.version)));
    }
    return versionMoved(statement, await props.commands.confirm(props.etag));
  };
  const href = (id: string) => props.hrefs.statement(props.weg.wegId, props.membershipId, id);
  return (
    <div className="flex flex-col gap-3">
      <CommandAnswer
        stage={command.stage}
        what="Nicht bestätigt"
        refusalText={wegRefusalText}
        onReload={props.onSettled}
        hrefs={{ transaction: props.hrefs.transaction }}
      />
      {existing !== undefined && (
        <p>
          <Link href={href(existing)}>{`Bestätigte Jahresabrechnung ${statement.financialYear} ansehen`}</Link>
        </p>
      )}
      {step.asking === 'confirm' ? (
        <ConfirmStep
          id="abr-bestaetigen-frage"
          level={4}
          title={`Jahresabrechnung ${statement.financialYear} bestätigen?`}
          confirmLabel="Ja, bestätigen"
          sendingLabel="Wird bestätigt …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('confirm', send)}
          onCancel={step.cancel}
        >
          {statement.flags.length === 0 ? (
            <p>Keine Hinweise.</p>
          ) : (
            <ul aria-label="Hinweise vor dem Bestätigen" className="mt-1 flex flex-col gap-1">
              {statement.flags.map((flag, i) => (
                <li key={`${flag.code}-${i}`}>{statementFlagText(flag.code, flag.details)}</li>
              ))}
            </ul>
          )}
          {statement.flags.length > 0 && <p className="mt-1">{CONFIRM_FLAGS_NOTE}</p>}
          {statement.supersedes !== null && <p className="mt-1">{`Diese Abrechnung ersetzt die bestätigte Abrechnung ${statement.supersedes.slice(0, 8)}.`}</p>}
          {statement.supersedes === null && candidate !== undefined && (
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={supersede} onChange={(e) => setSupersede(e.target.checked)} />
              {candidateText}
            </label>
          )}
          <p className="mt-1">Eine bestätigte Abrechnung wird nicht mehr geändert. Es wird keine Buchung erzeugt.</p>
        </ConfirmStep>
      ) : (
        <div>
          <button ref={step.trigger('confirm')} type="button" className={secondaryButtonClass} onClick={() => step.ask('confirm')}>
            Bestätigen
          </button>
        </div>
      )}
    </div>
  );
}
