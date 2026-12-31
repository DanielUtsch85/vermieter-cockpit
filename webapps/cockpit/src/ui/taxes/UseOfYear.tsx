import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { TaxYearDto } from '../../api/tax-years';
import { listUseStatements, voidUseStatement, type UseStatementDto } from '../../api/use-statements';
import { ifMatchForVersion } from '../../api/client';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import { realmKey } from '../../query';
import { checkReason } from '../../rent/reconciliation-rules';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { ReasonField, useF4Command } from '../forms/command-parts';
import { useDraftBase } from '../forms/draft-base';
import { useDraftOf } from '../forms/draft-guard';
import { DateText, MoneyText } from '../format';
import { buttonClass, LoadingState, ReadProblem, secondaryButtonClass } from '../states';
import { percentText } from './Hinweise';
import { is412, TaxCommandAnswer, useTaxCommands, type TaxCommands } from './tax-commands';
import { FlagDetails, type TaxFlagDto } from './TaxItems';
import { draftOfStatement, draftOfUncovered, REDUCED_RENT, type UseDraft } from './use-draft';
import { UseStatementForm } from './UseStatementForm';
import {
  bandText,
  basisText,
  FINAL_WITHOUT_PERIODS,
  finalUseText,
  FORECAST_DECIDES,
  FORECAST_DECIDES_ADDITION,
  forecastText,
  INPUT_LABELS,
  L,
  MISSING_WITHOUT_RUNS,
  missingText,
  NO_RULE_TEXT,
  NO_TIER_TEXT,
  noStatementText,
  NOT_APPLIED_HINT,
  NOT_APPLIED_NO_RULE_REDUCED_RENT,
  NOT_APPLIED_NO_RULE_T23A,
  notAppliedFlagText,
  notAppliedText,
  NOT_CHANGEABLE,
  OWNER_LEVEL_TEXT,
  reducedRentFlagText,
  STATEMENT_CHANGED,
  tierText,
  UNCOVERED_HINT,
  uncoveredText,
  USE_FLAG_TEXTS,
  USE_INTRO,
  USE_REDUCED_RENT,
  USE_REDUCTION_NOT_APPLIED,
  USE_SECTION_TITLE,
  USE_STATUS_MISSING,
  USE_VACANT,
  useText,
  vacantFlagText,
  VOID_LABELS,
  VOID_REASON_LABEL,
  VOID_TEXT,
  VOID_TITLE,
  voidedText,
} from './use-labels';

/**
 * „Nutzung im Jahr“ (taxation.md §58ZA, VC-X-134 code PR 2; ui-guide.md §6.13 T1–T84, T23a): the block `use` of the
 * view as sent, at both levels; the use flags with their sentences; the line of a final year (T30, T31, in place of
 * `NOT_CHECKED_21_2`); „Angaben anzeigen“ (the year's list, read on request); at the property level „Nutzung angeben“
 * and „Ungültig setzen“. The browser never computes a tax value: the ratio, `ratioPercent`, the band, the tier, the
 * share, the days, the uncovered runs, which periods are not applied (`USE_REDUCTION_NOT_APPLIED`'s periods, matched by
 * `from` and `until`), the flags and `final` are fields of the answer. After every command the view and the list are read
 * again (`settle`); nothing is patched.
 */

type UseDto = TaxYearDto['use'];
type UsePeriodDto = UseDto['periods'][number];
interface DatedPeriod {
  readonly from: string;
  readonly until: string;
}

export const useStatementKeys = {
  list: (realmId: string, epoch: number, propertyReferenceId: string, year: number) =>
    realmKey(realmId, epoch, 'steuern', 'use-statements', propertyReferenceId, year),
};

/** A business date as `DD.MM.YYYY`, or as sent when it is not one. */
const day = (value: string): string => formatBusinessDate(value) ?? value;
const keyOf = (p: DatedPeriod) => `${p.from}|${p.until}`;
const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

/** The dated entries of a flag's `details[key]` as sent (`uncovered`, `periods`); the rest of an entry is kept. */
function datedOf(details: unknown, key: string): readonly (DatedPeriod & Record<string, unknown>)[] {
  const list = record(details)?.[key];
  if (!Array.isArray(list)) return [];
  return list.filter((entry): entry is DatedPeriod & Record<string, unknown> => {
    const r = record(entry);
    return r !== undefined && typeof r['from'] === 'string' && typeof r['until'] === 'string';
  });
}

/** {Zeiträume}: „{von} bis {bis}“ per entry, joined by „, “ (T21). */
const periodsText = (periods: readonly DatedPeriod[]) => periods.map((p) => `${day(p.from)} bis ${day(p.until)}`).join(', ');

/** The periods `USE_REDUCTION_NOT_APPLIED` lists, by `from` and `until` (never by comparing a share with 1). */
function notAppliedKeys(flags: readonly TaxFlagDto[]): ReadonlySet<string> {
  const flag = flags.find((f) => f.code === USE_REDUCTION_NOT_APPLIED);
  return new Set(flag === undefined ? [] : datedOf(flag.details, 'periods').map(keyOf));
}

/** A use flag's sentence (T21, T23 with its variant and T23a, T25, T26) with its values from `details`; undefined without them. */
function useFlagSentence(flag: TaxFlagDto, use: UseDto): string | undefined {
  if (flag.code === USE_STATUS_MISSING) {
    const runs = datedOf(flag.details, 'uncovered');
    return runs.length === 0 ? MISSING_WITHOUT_RUNS : missingText(periodsText(runs));
  }
  const periods = datedOf(flag.details, 'periods');
  if (flag.code === USE_REDUCTION_NOT_APPLIED) {
    // Question 11: without a rule version, T23's variant only when every listed period is REDUCED_RENT, else T23a.
    if (use.ruleVersion === null) return periods.every((p) => p['use'] === REDUCED_RENT) ? NOT_APPLIED_NO_RULE_REDUCED_RENT : NOT_APPLIED_NO_RULE_T23A;
    return periods.length === 0 ? undefined : notAppliedFlagText(periodsText(periods));
  }
  if (periods.length === 0) return undefined;
  if (flag.code === USE_VACANT) return vacantFlagText(periodsText(periods));
  if (flag.code !== USE_REDUCED_RENT) return undefined;
  const bands = new Map(use.periods.map((p) => [keyOf(p), p.band]));
  const decides = periods.some((p) => p['forecast'] === null && bands.get(keyOf(p)) === FORECAST_DECIDES);
  return `${reducedRentFlagText(periodsText(periods))}${decides ? ` ${FORECAST_DECIDES_ADDITION}` : ''}`;
}

/** One use flag under „Hinweise zum Jahr“: label, code, level (as `review` names it), sentence, then its `details` as given. */
export function UseFlagEntry({ flag, view }: { readonly flag: TaxFlagDto; readonly view: TaxYearDto }) {
  const label = USE_FLAG_TEXTS[flag.code];
  const sentence = useFlagSentence(flag, view.use);
  const open = view.review.open.some((entry) => entry.code === flag.code);
  const info = view.review.info.some((entry) => entry.code === flag.code);
  return (
    <li className="flex flex-col gap-1">
      <p>
        <span className="font-semibold">{label ?? flag.code}</span> <code className="font-mono text-label text-muted">{flag.code}</code>
        {open && <span className="text-label"> (offen)</span>}
        {!open && info && <span className="text-label"> (Information)</span>}
      </p>
      {sentence !== undefined && <p>{sentence}</p>}
      <FlagDetails code={flag.code} details={flag.details} />
    </li>
  );
}

/** T30 with {Nutzungen} („{T3} vom {von} bis {bis}“, joined by „; “) as sent, or T31 without periods. */
export function finalUseLine(use: UseDto): string {
  if (use.periods.length === 0) return FINAL_WITHOUT_PERIODS;
  return finalUseText(use.periods.map((p) => `${useText(p.use)} vom ${day(p.from)} bis ${day(p.until)}`).join('; '));
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col sm:flex-row sm:gap-3">
      <dt className="text-label text-muted sm:w-72 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** A period of the block: dates, days, use; on REDUCED_RENT the rents, basis, ratio, band, tier and forecast as sent. */
function PeriodCard({ period, notApplied }: { readonly period: UsePeriodDto; readonly notApplied: boolean }) {
  const reduced = period.use === REDUCED_RENT;
  return (
    <li className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3">
      <p>
        <DateText value={period.from} /> bis <DateText value={period.until} /> · {period.days} Tage · {useText(period.use)}
      </p>
      {reduced && (
        <>
          <dl className="flex flex-col gap-1">
            <Row label={INPUT_LABELS.agreedRent}>
              <MoneyText money={period.agreedRent} />
            </Row>
            <Row label={INPUT_LABELS.localRent}>
              <MoneyText money={period.localRent} />
            </Row>
            {period.localRentBasis !== null && <Row label={INPUT_LABELS.localRentBasis}>{basisText(period.localRentBasis)}</Row>}
          </dl>
          {period.ratio !== null && (
            <p>
              {`Verhältnis ${period.ratio.numerator}/${period.ratio.denominator}`}
              {period.ratioPercent !== null && ` (${percentText(period.ratioPercent)} %)`}
            </p>
          )}
          {period.band !== null && <p>{bandText(period.band)}</p>}
          <p>{period.tier === null ? NO_TIER_TEXT : tierText(period.tier)}</p>
          <p>{forecastText(period.forecast)}</p>
        </>
      )}
      {notApplied && <p className="font-semibold">{notAppliedText(`${period.share.numerator}/${period.share.denominator}`)}</p>}
    </li>
  );
}

/** The block of the view (items 1–3): introduction, the periods as sent, the uncovered runs with „zu prüfen“, the rule. */
export function UseOfYear({ view }: { readonly view: TaxYearDto }) {
  const commands = useTaxCommands();
  const use = view.use;
  const ownerLevel = view.level === 'OWNER';
  const notApplied = notAppliedKeys(view.flags);
  return (
    <section aria-labelledby="nutzung" className="flex flex-col gap-3">
      <h2 id="nutzung" className="text-section font-semibold">
        {USE_SECTION_TITLE}
      </h2>
      <p>{USE_INTRO}</p>
      {ownerLevel && <p>{OWNER_LEVEL_TEXT}</p>}
      {use.statementId === null && <p>{noStatementText(view.year)}</p>}
      {use.periods.length > 0 && (
        <ul aria-label="Zeiträume der Nutzung" className="flex flex-col gap-2">
          {use.periods.map((period) => (
            <PeriodCard key={keyOf(period)} period={period} notApplied={notApplied.has(keyOf(period))} />
          ))}
        </ul>
      )}
      {view.flags.some((flag) => flag.code === USE_REDUCTION_NOT_APPLIED) && <p>{NOT_APPLIED_HINT}</p>}
      <p className="text-label text-muted">{use.ruleVersion === null ? NO_RULE_TEXT : `Regel ${use.ruleVersion}`}</p>
      {use.uncovered.length > 0 && (
        <div className="flex flex-col gap-1">
          <ul aria-label="Tage ohne Angabe" className="flex flex-col gap-1">
            {use.uncovered.map((run) => (
              <li key={keyOf(run)} className="font-semibold">
                {uncoveredText(day(run.from), day(run.until), run.days)}
              </li>
            ))}
          </ul>
          <p>{UNCOVERED_HINT}</p>
        </div>
      )}
      {commands !== undefined && <UseActions view={view} commands={commands} ownerLevel={ownerLevel} />}
    </section>
  );
}

/** Items 4, form item 1 and the void: „Angaben anzeigen“ at both levels; the form and the void at the property level only. */
function UseActions({ view, commands, ownerLevel }: { readonly view: TaxYearDto; readonly commands: TaxCommands; readonly ownerLevel: boolean }) {
  const use = view.use;
  // The form stays open while it is (a `409 USE_STATEMENT_EXISTS` reads the view again and keeps the draft).
  const [form, setForm] = useState<{ readonly initial: UseDraft; readonly n: number } | undefined>(undefined);
  const [voided, setVoided] = useState<UseStatementDto | undefined>(undefined);
  const [voidTarget, setVoidTarget] = useState<string | undefined>(undefined);
  const target = use.statementId ?? voidTarget;
  const openForm = (initial: UseDraft) => setForm((current) => ({ initial, n: (current?.n ?? 0) + 1 }));
  return (
    <div className="flex flex-col gap-3">
      {!ownerLevel && form !== undefined && (
        <UseStatementForm key={form.n} year={view.year} commands={commands} initial={form.initial} onClose={() => setForm(undefined)} />
      )}
      {!ownerLevel && form === undefined && use.statementId === null && (
        <div className="flex flex-wrap gap-4">
          <button type="button" className={buttonClass} onClick={() => openForm(draftOfUncovered(use.uncovered))}>
            {L.enter}
          </button>
          {voided !== undefined && (
            <button type="button" className={secondaryButtonClass} onClick={() => openForm(draftOfStatement(voided))}>
              {L.again}
            </button>
          )}
        </div>
      )}
      {!ownerLevel && use.statementId !== null && <p>{NOT_CHANGEABLE}</p>}
      {!ownerLevel && target !== undefined && (
        <VoidUse
          statementId={target}
          canOpen={use.statementId !== null}
          commands={commands}
          onOpen={() => setVoidTarget(use.statementId ?? undefined)}
          onVoided={setVoided}
        />
      )}
      <StatementInputs commands={commands} />
    </div>
  );
}

const berlinDay = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });
const dayOfMoment = (moment: string | null) => {
  const time = moment === null ? Number.NaN : Date.parse(moment);
  return Number.isNaN(time) ? 'unbekannt' : berlinDay.format(time);
};

const moneyText = (money: { readonly amount: string; readonly currency: string } | null) =>
  money === null ? undefined : (formatMoney(money) ?? `${money.amount} ${money.currency}`);

function Lines({ label, texts }: { readonly label: string; readonly texts: readonly string[] | null }) {
  if (texts === null || texts.length === 0) return null;
  return (
    <Row label={label}>
      <ul className="flex flex-col">
        {texts.map((text, i) => (
          <li key={i}>{text}</li>
        ))}
      </ul>
    </Row>
  );
}

/** A statement's periods with every input as entered (the list, item 4): nothing of it is merged into the view's figures. */
function StatementPeriods({ statement }: { readonly statement: UseStatementDto }) {
  return (
    <ol className="flex flex-col gap-2">
      {statement.periods.map((p, i) => (
        <li key={`${p.from}-${i}`} className="flex flex-col gap-1">
          <p className="font-semibold">{`${L.period(i + 1)}: ${day(p.from)} bis ${day(p.until)} · ${useText(p.use)}`}</p>
          <dl className="flex flex-col gap-1">
            {p.agreedRent !== null && <Row label={INPUT_LABELS.agreedRent}>{moneyText(p.agreedRent)}</Row>}
            <Lines label={INPUT_LABELS.agreedRentEvidence} texts={p.agreedRentEvidence} />
            {p.localRent !== null && <Row label={INPUT_LABELS.localRent}>{moneyText(p.localRent)}</Row>}
            {p.localRentBasis !== null && <Row label={INPUT_LABELS.localRentBasis}>{basisText(p.localRentBasis)}</Row>}
            <Lines label={INPUT_LABELS.localRentEvidence} texts={p.localRentEvidence} />
            {p.use === REDUCED_RENT && <p>{forecastText(p.forecast)}</p>}
            <Lines label={INPUT_LABELS.forecastEvidence} texts={p.forecastEvidence} />
          </dl>
        </li>
      ))}
    </ol>
  );
}

function useStatementList(commands: TaxCommands, enabled: boolean) {
  return useQuery({
    queryKey: useStatementKeys.list(commands.realmId, commands.epoch, commands.propertyReferenceId, commands.year),
    queryFn: ({ signal }) => listUseStatements(commands.client, commands.propertyReferenceId, commands.year, signal),
    enabled,
  });
}

/** „Angaben anzeigen“ (item 4, decided question 4): the year's list, read on request; the `VALID` statement, then „Frühere Angaben“. */
function StatementInputs({ commands }: { readonly commands: TaxCommands }) {
  const [open, setOpen] = useState(false);
  const list = useStatementList(commands, open);
  if (!open) {
    return (
      <div>
        <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
          {L.show}
        </button>
      </div>
    );
  }
  if (list.status === 'pending') return <LoadingState label="Angaben werden geladen …" />;
  if (list.status === 'error') return <ReadProblem error={list.error} onRetry={() => void list.refetch()} />;
  const valid = list.data.filter((s) => s.status === 'VALID');
  const earlier = list.data.filter((s) => s.status !== 'VALID');
  return (
    <div className="flex flex-col gap-3">
      {valid.map((statement) => (
        <div key={statement.statementId} aria-label="Angaben" role="group" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
          <StatementPeriods statement={statement} />
          {statement.notes !== null && statement.notes !== '' && (
            <dl>
              <Row label={L.notes}>{statement.notes}</Row>
            </dl>
          )}
        </div>
      ))}
      {earlier.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">{L.earlier}</h3>
          <ul aria-label={L.earlier} className="flex flex-col gap-2">
            {earlier.map((statement) => (
              <li key={statement.statementId} className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
                <p>{voidedText(dayOfMoment(statement.voidedAt), statement.voidReason ?? '')}</p>
                <StatementPeriods statement={statement} />
                {statement.notes !== null && statement.notes !== '' && (
                  <dl>
                    <Row label={L.notes}>{statement.notes}</Row>
                  </dl>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * „Ungültig setzen“ (the void, items 1 and 2): the year's list read for the statement's `version`, a required reason
 * (T80), the Rückfrage (T81, T82), `If-Match: "{version}"` and never an `Idempotency-Key`. `200` reads the view and the
 * list again; a statement already `VOID` shows „Bereits so erfasst.“; `412` T84, reads again and keeps the reason.
 */
function VoidUse(props: {
  readonly statementId: string;
  readonly canOpen: boolean;
  readonly commands: TaxCommands;
  readonly onOpen: () => void;
  readonly onVoided: (statement: UseStatementDto) => void;
}) {
  const { commands } = props;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const list = useStatementList(commands, open);
  const read = list.data?.find((s) => s.statementId.toLowerCase() === props.statementId.toLowerCase() && s.status === 'VALID');
  // §47.3 rule 6: while the reason is a draft, the statement and the version it began on; after a `412` the next read.
  const base = useDraftBase(read, read === undefined ? '' : ifMatchForVersion(read.version));
  const step = useConfirmStep<'void'>();
  const command = useF4Command<'void'>({
    onSettled: commands.settle,
    onAnswer: step.close,
    onChanged: () => {
      if (base.value !== undefined) props.onVoided(base.value);
      setOpen(false);
      setReason('');
      setTried(false);
    },
    onRefused: (error) => {
      if (is412(error)) {
        base.follow();
        commands.settle();
      }
    },
  });
  useDraftOf(reason, { answered: command.stage.kind === 'done' ? command.stage : undefined, active: open });
  const answer = <TaxCommandAnswer stage={command.stage} what={VOID_LABELS.what} staleText={STATEMENT_CHANGED} />;
  if (!open || !props.canOpen) {
    return (
      <div className="flex flex-col gap-3">
        {answer}
        {props.canOpen && (
          <div>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                props.onOpen();
                setOpen(true);
              }}
            >
              {VOID_LABELS.open}
            </button>
          </div>
        )}
      </div>
    );
  }
  const statement = base.value;
  const trimmed = reason.trim();
  return base.provide(
    <div className="flex flex-col gap-3">
      {answer}
      {list.status === 'pending' && <LoadingState label="Angaben werden geladen …" />}
      {list.status === 'error' && <ReadProblem error={list.error} onRetry={() => void list.refetch()} />}
      <fieldset disabled={step.asking !== undefined || command.sending} className="flex min-w-0 flex-col gap-2">
        <ReasonField id="nutzung-ungueltig-grund" label={VOID_REASON_LABEL} value={reason} tried={tried} onChange={setReason} />
      </fieldset>
      {step.asking === 'void' && statement !== undefined ? (
        <ConfirmStep
          id="nutzung-ungueltig-frage"
          level={3}
          title={VOID_TITLE}
          confirmLabel={VOID_LABELS.confirm}
          sendingLabel={VOID_LABELS.sending}
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('void', () => voidUseStatement(commands.client, statement, { reason: trimmed }))}
          onCancel={step.cancel}
        >
          <p>{VOID_TEXT}</p>
          <p className="mt-1">{`Grund: „${trimmed}“`}</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('void')}
            type="button"
            className={buttonClass}
            disabled={statement === undefined}
            onClick={() => {
              setTried(true);
              if (checkReason(reason) === undefined && statement !== undefined) step.ask('void');
            }}
          >
            {L.next}
          </button>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(false)}>
            {L.cancel}
          </button>
        </div>
      )}
    </div>,
  );
}
