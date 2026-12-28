import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import {
  createTaxClassification,
  getTaxClassification,
  listClassificationHistory,
  type CreateTaxClassificationInputDto,
  type ReadClassification,
  type TaxClassificationDto,
  type TaxSource,
} from '../../api/tax-classifications';
import { realmKey } from '../../query';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { WithDraftBase } from '../forms/draft-base';
import { useDraftOf } from '../forms/draft-guard';
import { CommandRefusal, useIntentCommand } from '../forms/form-parts';
import { buttonClass, LoadingState, ReadProblem, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { AdvisorConfirmClassification, ConfirmClassification, MarkNeedsReview } from './ReviewSteps';
import {
  ANSCHAFFUNGSNAHE_TREATMENT_CODES,
  anschaffungsnaheTreatmentText,
  exclusionReasonText,
  reviewStateText,
  TAX_CATEGORY_CODES,
  taxCategoryText,
  TREATMENT_CODES,
  treatmentText,
} from './tax-labels';
import { taxRefusalText, useTaxCommands, type TaxCommands } from './tax-commands';
import type { TaxYearItemDto } from './TaxItems';

/** What classifying reads of an item: a view's item or, since code PR 3, an entry of the 15 % check (rule 9). */
export type ClassifiableItem = Pick<TaxYearItemDto, 'sourceType' | 'sourceId' | 'sourcePosition' | 'classificationId' | 'taxCategory' | 'treatment'>;

/**
 * Classifying an item (taxation.md amendment of 2026-12-25, VC-X-131 rule 7, decided question 5): the current
 * classification read by `GET /tax-classifications/{id}` (its `ETag` is the `If-Match` of the review steps), the
 * history of the source, the three review steps, and „Neu einordnen“ with `taxCategory`, `treatment`, `taxYear`,
 * `refundOfYear`, `notes` and the § 82b election; since VC-X-138 Teil 2 also `anschaffungsnaheTreatment` with its reason
 * and, for „Zählt nicht“ on a deductible expense, its evidence (`sourceReferences`; api/taxation.md §58B Amendment of
 * 2026-12-27, rules 1, 2 and 4). The other fields of §56 stay with the API: a classification that uses one is not offered
 * „Neu einordnen“. Opened from the item; nothing is read before.
 */

export const classificationKeys = {
  one: (realmId: string, epoch: number, classificationId: string) => realmKey(realmId, epoch, 'steuern', 'classification', classificationId),
  history: (realmId: string, epoch: number, source: TaxSource) =>
    realmKey(realmId, epoch, 'steuern', 'history', source.sourceType, source.sourceId, source.sourcePosition ?? ''),
};

export const API_ONLY_TEXT = 'Einordnung mit Feldern, die das Cockpit nicht anbietet; Änderung über die API';

/**
 * VC-X-138 Teil 2: the field as stored (present only when stored, rule 8). The DTO type is the pinned backend's; read
 * through this so a classification without the field stays „not stated“.
 */
function treatmentOf(c: TaxClassificationDto): { readonly value: string | null; readonly reason: string | null } {
  const stored = c as { readonly anschaffungsnaheTreatment?: string | null; readonly anschaffungsnaheExclusionReason?: string | null };
  return { value: stored.anschaffungsnaheTreatment ?? null, reason: stored.anschaffungsnaheExclusionReason ?? null };
}

/** „Zählt nicht“ on a deductible expense: the one place the cockpit offers `sourceReferences` (rule 2, its evidence). */
const isDeductibleExclusion = (c: TaxClassificationDto) => c.treatment === 'DEDUCTIBLE' && treatmentOf(c).value === 'EXCLUDED';

/** The stored field in words: „Zählt“, „Offen“, or „Zählt nicht: {reason}“; undefined when not stored. */
export function anschaffungsnaheText(c: TaxClassificationDto): string | undefined {
  const { value, reason } = treatmentOf(c);
  if (value === null) return undefined;
  const state = anschaffungsnaheTreatmentText(value);
  return reason === null ? state : `${state}: ${exclusionReasonText(reason)}`;
}

/** Question 5: a field of §56 the cockpit does not offer, set on this classification. */
export function usesApiOnlyFields(c: TaxClassificationDto): boolean {
  const extra = c as { readonly treatmentParts?: unknown; readonly interestPeriod?: unknown; readonly costLine?: unknown };
  return (
    c.netAmount !== null ||
    c.annuallyRecurring === true ||
    c.anschaffungsnaheAcquisitionId !== null ||
    c.constructionPeriodInterestId !== null ||
    c.performance !== null ||
    (c.sourceReferences.length > 0 && !isDeductibleExclusion(c)) ||
    extra.treatmentParts !== undefined ||
    extra.interestPeriod !== undefined ||
    extra.costLine !== undefined
  );
}

const berlinDay = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });
const dayOf = (moment: string | null) => {
  const time = moment === null ? Number.NaN : Date.parse(moment);
  return Number.isNaN(time) ? 'unbekannt' : berlinDay.format(time);
};

const sourceOf = (item: ClassifiableItem): TaxSource => ({ sourceType: item.sourceType, sourceId: item.sourceId, sourcePosition: item.sourcePosition });
const idOf = (source: TaxSource) => `einordnen-${source.sourceId}-${source.sourcePosition ?? 0}`;

/** „Einordnen“ below an item: opens the panel in place; without the view's commands nothing is shown. */
export function ClassifyItem({ item }: { readonly item: ClassifiableItem }) {
  const commands = useTaxCommands();
  const [open, setOpen] = useState(false);
  if (commands === undefined) return null;
  if (!open) {
    return (
      <div className="mt-2">
        <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
          Einordnen
        </button>
      </div>
    );
  }
  return <Panel item={item} commands={commands} onClose={() => setOpen(false)} />;
}

function Panel({ item, commands, onClose }: { readonly item: ClassifiableItem; readonly commands: TaxCommands; readonly onClose: () => void }) {
  const source = sourceOf(item);
  const id = idOf(source);
  const classificationId = item.classificationId;
  const current = useQuery({
    queryKey: classificationKeys.one(commands.realmId, commands.epoch, classificationId ?? ''),
    queryFn: ({ signal }) => getTaxClassification(commands.client, classificationId ?? '', signal),
    enabled: classificationId !== null,
  });
  const history = useQuery({
    queryKey: classificationKeys.history(commands.realmId, commands.epoch, source),
    queryFn: ({ signal }) => listClassificationHistory(commands.client, source, signal),
  });
  const read = current.data;
  return (
    <section aria-labelledby={`${id}-titel`} className="mt-3 flex flex-col gap-3 border-t border-border pt-3">
      <h3 id={`${id}-titel`} className="font-semibold">
        Einordnung
      </h3>
      {classificationId === null ? (
        <p className="text-muted">Nach der Standardregel; noch keine eigene Einordnung.</p>
      ) : current.status === 'pending' ? (
        <LoadingState label="Einordnung wird geladen …" />
      ) : current.status === 'error' ? (
        <ReadProblem error={current.error} onRetry={() => void current.refetch()} />
      ) : read === undefined ? null : (
        // §47.3 rule 6: while a draft below is open, its steps and „Neu einordnen“ keep the classification they began on.
        <WithDraftBase value={read} ifMatch={read.ifMatch}>
          {(base) => <ReadPart item={item} commands={commands} read={base} id={id} />}
        </WithDraftBase>
      )}
      {classificationId === null && <CreateForm item={item} commands={commands} previous={null} id={id} />}
      <History history={history} />
      <div>
        <button type="button" className={secondaryButtonClass} onClick={onClose}>
          Schließen
        </button>
      </div>
    </section>
  );
}

function ReadPart(props: { readonly item: ClassifiableItem; readonly commands: TaxCommands; readonly read: ReadClassification; readonly id: string }) {
  const { item, commands, read, id } = props;
  return (
    <>
      <p>
        {`${taxCategoryText(read.classification.taxCategory)} · ${treatmentText(read.classification.treatment)} · ${reviewStateText(read.classification.reviewState)}`}
      </p>
      {anschaffungsnaheText(read.classification) !== undefined && <p>{`15 %-Prüfung: ${anschaffungsnaheText(read.classification)}`}</p>}
      {isDeductibleExclusion(read.classification) && <p>{`Beleg: ${read.classification.sourceReferences.join('; ')}`}</p>}
      {read.classification.supersededBy === null && (
        <div className="flex flex-col gap-3">
          {read.classification.reviewState === 'NEEDS_REVIEW' && <ConfirmClassification commands={commands} read={read} id={id} />}
          <AdvisorConfirmClassification commands={commands} read={read} id={id} />
          {read.classification.reviewState !== 'NEEDS_REVIEW' && <MarkNeedsReview commands={commands} read={read} id={id} />}
        </div>
      )}
      {usesApiOnlyFields(read.classification) ? (
        <p className="text-muted">{API_ONLY_TEXT}</p>
      ) : (
        <CreateForm item={item} commands={commands} previous={read.classification} id={id} />
      )}
    </>
  );
}

function History({ history }: { readonly history: UseQueryResult<readonly TaxClassificationDto[]> }) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="font-semibold">Verlauf der Einordnung</h4>
      {history.status === 'pending' ? (
        <LoadingState label="Verlauf wird geladen …" />
      ) : history.status === 'error' ? (
        <ReadProblem error={history.error} onRetry={() => void history.refetch()} />
      ) : history.data.length === 0 ? (
        <p className="text-muted">keine</p>
      ) : (
        <ul aria-label="Verlauf der Einordnung" className="flex flex-col gap-1">
          {history.data.map((c) => (
            <li key={c.classificationId}>
              {`${dayOf(c.createdAt)}: ${taxCategoryText(c.taxCategory)} · ${treatmentText(c.treatment)} · ${reviewStateText(c.reviewState)}`}
              {anschaffungsnaheText(c) !== undefined && ` · 15 %-Prüfung: ${anschaffungsnaheText(c)}`}
              {c.supersededAt === null ? ' · aktuell' : ` · ersetzt am ${dayOf(c.supersededAt)}`}
              {c.notes !== null && c.notes !== '' && ` · „${c.notes}“`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** §56's refinements by source: a deposit takes no year, a WEG source no refund year, a Sonderumlage use no tax year. */
const takesTaxYear = (sourceType: string) => sourceType !== 'DEPOSIT_CLOSING' && sourceType !== 'WEG_ASSESSMENT_USE';
const takesRefundYear = (sourceType: string) => sourceType !== 'DEPOSIT_CLOSING' && !sourceType.startsWith('WEG_');
const NO_TREATMENT = '';

/** A year field: empty, or four digits from 2000 to 2100 (§56); else a problem. */
function readYear(text: string): { readonly year: number | null } | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return { year: null };
  if (!/^\d{4}$/.test(trimmed)) return undefined;
  const year = Number(trimmed);
  return year < 2000 || year > 2100 ? undefined : { year };
}

interface Draft {
  readonly taxCategory: string;
  readonly treatment: string;
  readonly taxYear: string;
  readonly refundOfYear: string;
  readonly notes: string;
  readonly distributionYears: string;
  readonly mostlyResidential: boolean;
  /** VC-X-138 Teil 2: `anschaffungsnaheTreatment` (`''` not stated), its reason, and the evidence one per line. */
  readonly anschaffungsnahe: string;
  readonly exclusionReason: string;
  readonly evidence: string;
}

const NOT_STATED = '';

/**
 * VC-X-138 Teil 2, rules 2 and 4: where the field is offered and with which values and reasons. On an Erhaltung line
 * (`MAINTENANCE`, `WEG_SPENDING`) other than a WEG statement cost line: `CAPITALIZED` takes all three values, `DEDUCTIBLE`
 * only „Zählt nicht“ with `LATER_DAMAGE` or `NOT_BUILDING_WORK`. `ANNUAL_MAINTENANCE` needs `annuallyRecurring: true`,
 * which the cockpit does not offer, so it is never offered here (a classification with it is the API's, question 5).
 * Elsewhere nothing; the API checks the same rules (400).
 */
function anschaffungsnaheOffer(item: ClassifiableItem, draft: Pick<Draft, 'taxCategory' | 'treatment'>) {
  const erhaltung = (draft.taxCategory === 'MAINTENANCE' || draft.taxCategory === 'WEG_SPENDING') && item.sourceType !== 'WEG_STATEMENT_COST_LINE';
  if (erhaltung && draft.treatment === 'CAPITALIZED') {
    return { values: ANSCHAFFUNGSNAHE_TREATMENT_CODES, reasons: ['EXTENSION', 'LATER_DAMAGE', 'NOT_BUILDING_WORK'], evidence: false };
  }
  if (erhaltung && draft.treatment === 'DEDUCTIBLE') return { values: ['EXCLUDED'], reasons: ['LATER_DAMAGE', 'NOT_BUILDING_WORK'], evidence: true };
  return undefined;
}

/** The evidence field's lines: trimmed, the empty ones left out. */
const evidenceLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/** The body of „Neu einordnen“ from the draft, or the problems that keep „Weiter“ from opening the Rückfrage. */
function bodyOf(item: ClassifiableItem, draft: Draft, supersedes: string | null): { body?: CreateTaxClassificationInputDto; problems: string[] } {
  const problems: string[] = [];
  const taxYear = takesTaxYear(item.sourceType) ? readYear(draft.taxYear) : { year: null };
  const refundOfYear = takesRefundYear(item.sourceType) ? readYear(draft.refundOfYear) : { year: null };
  if (taxYear === undefined) problems.push('Steuerjahr: leer lassen oder ein Jahr von 2000 bis 2100.');
  if (refundOfYear === undefined) problems.push('Erstattung für das Jahr: leer lassen oder ein Jahr von 2000 bis 2100.');
  const election = draft.treatment === 'DISTRIBUTED_82B';
  if (election && draft.distributionYears === '') problems.push('Verteilung: die Zahl der Jahre ist Pflicht.');
  // VC-X-138 Teil 2: a value only where it is offered; a value or reason the form no longer offers is never sent.
  const offer = anschaffungsnaheOffer(item, draft);
  const anschaffungsnahe = offer !== undefined && offer.values.includes(draft.anschaffungsnahe) ? draft.anschaffungsnahe : NOT_STATED;
  const excluded = anschaffungsnahe === 'EXCLUDED';
  const exclusionReason = excluded && offer?.reasons.includes(draft.exclusionReason) === true ? draft.exclusionReason : NOT_STATED;
  const evidence = excluded && offer?.evidence === true ? evidenceLines(draft.evidence) : [];
  if (excluded && exclusionReason === NOT_STATED) problems.push('Grund für „Zählt nicht“: bitte wählen.');
  if (excluded && offer?.evidence === true && evidence.length === 0) problems.push('Beleg: bei einer sofort abziehbaren Ausgabe mindestens eine Angabe.');
  if (evidence.length > 20 || evidence.some((line) => line.length > 500)) problems.push('Beleg: höchstens 20 Angaben mit je höchstens 500 Zeichen.');
  if (problems.length > 0 || taxYear === undefined || refundOfYear === undefined) return { problems };
  const notes = draft.notes.trim();
  const body = {
    sourceType: item.sourceType,
    sourceId: item.sourceId,
    ...(item.sourcePosition === null ? {} : { sourcePosition: item.sourcePosition }),
    taxCategory: draft.taxCategory,
    treatment: draft.treatment === NO_TREATMENT ? null : draft.treatment,
    ...(supersedes === null ? {} : { supersedes }),
    ...(taxYear.year === null ? {} : { taxYear: taxYear.year }),
    ...(refundOfYear.year === null ? {} : { refundOfYear: refundOfYear.year }),
    ...(notes === '' ? {} : { notes }),
    ...(election ? { distributionYears: Number(draft.distributionYears), mostlyResidentialConfirmed: draft.mostlyResidential } : {}),
    ...(anschaffungsnahe === NOT_STATED ? {} : { anschaffungsnaheTreatment: anschaffungsnahe }),
    ...(exclusionReason === NOT_STATED ? {} : { anschaffungsnaheExclusionReason: exclusionReason }),
    ...(evidence.length === 0 ? {} : { sourceReferences: evidence }),
  } as CreateTaxClassificationInputDto;
  return { body, problems };
}

function summaryOf(body: CreateTaxClassificationInputDto): string {
  const parts = [`${taxCategoryText(body.taxCategory)} · ${treatmentText(body.treatment)}`];
  if (body.taxYear !== undefined && body.taxYear !== null) parts.push(`Steuerjahr ${body.taxYear}`);
  if (body.refundOfYear !== undefined && body.refundOfYear !== null) parts.push(`Erstattung für ${body.refundOfYear}`);
  if (body.distributionYears !== undefined && body.distributionYears !== null) parts.push(`verteilt auf ${body.distributionYears} Jahre`);
  const sent = body as { readonly anschaffungsnaheTreatment?: string; readonly anschaffungsnaheExclusionReason?: string };
  if (sent.anschaffungsnaheTreatment !== undefined) {
    const state = anschaffungsnaheTreatmentText(sent.anschaffungsnaheTreatment);
    parts.push(
      `15 %-Prüfung: ${sent.anschaffungsnaheExclusionReason === undefined ? state : `${state}: ${exclusionReasonText(sent.anschaffungsnaheExclusionReason)}`}`,
    );
  }
  if (body.sourceReferences !== undefined && body.sourceReferences.length > 0) parts.push(`Beleg ${body.sourceReferences.map((r) => `„${r}“`).join(', ')}`);
  if (body.notes !== undefined && body.notes !== null) parts.push(`Notiz „${body.notes}“`);
  return parts.join(', ');
}

const yearDraft = (year: number | null | undefined) => (year === null || year === undefined ? '' : String(year));

/**
 * The draft of „Neu einordnen“: with a current classification its values (§56 replaces it whole, so a field left out
 * would be lost silently; review of #614, K1), else the item's line and treatment.
 */
function draftOf(item: ClassifiableItem, previous: TaxClassificationDto | null): Draft {
  if (previous === null) {
    return {
      taxCategory: item.taxCategory,
      treatment: item.treatment ?? NO_TREATMENT,
      taxYear: '',
      refundOfYear: '',
      notes: '',
      distributionYears: '',
      mostlyResidential: false,
      anschaffungsnahe: NOT_STATED,
      exclusionReason: NOT_STATED,
      evidence: '',
    };
  }
  const stored = treatmentOf(previous);
  return {
    taxCategory: previous.taxCategory,
    treatment: previous.treatment ?? NO_TREATMENT,
    taxYear: yearDraft(previous.taxYear),
    refundOfYear: yearDraft(previous.refundOfYear),
    notes: previous.notes ?? '',
    distributionYears: yearDraft(previous.distributionYears),
    mostlyResidential: previous.mostlyResidentialConfirmed === true,
    anschaffungsnahe: stored.value ?? NOT_STATED,
    exclusionReason: stored.reason ?? NOT_STATED,
    evidence: previous.sourceReferences.join('\n'),
  };
}

/** „Neu einordnen“: a new classification replacing the current one whole (§56), one `Idempotency-Key` per intent. */
function CreateForm(props: {
  readonly item: ClassifiableItem;
  readonly commands: TaxCommands;
  readonly previous: TaxClassificationDto | null;
  readonly id: string;
}) {
  const { item, commands, id, previous } = props;
  const supersedes = previous === null ? null : previous.classificationId;
  const initial = draftOf(item, previous);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(initial);
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({
    run: (body: CreateTaxClassificationInputDto, key: string) => createTaxClassification(commands.client, body, key),
    newKey: commands.newKey,
    onDone: () => {
      step.close();
      setOpen(false);
      setDraft(initial);
      setTried(false);
      commands.settle();
    },
    onRefused: () => {
      step.close();
      commands.settle();
    },
  });
  // §47.3 rule 1: the changed inputs of the open form are the page's draft.
  useDraftOf(draft, { answered: command.answered, active: open });
  const change = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    command.changed();
  };
  const { body, problems } = bodyOf(item, draft, supersedes);
  const offer = anschaffungsnaheOffer(item, draft);
  const refusal = command.refusal !== undefined && (
    <CommandRefusal
      refusal={command.refusal}
      what="Nicht neu eingeordnet"
      retryText="Ob die Einordnung angekommen ist, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; sie entsteht nie doppelt."
      sending={command.sending}
      onRetry={command.retry}
      refusalText={taxRefusalText}
    />
  );
  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        {refusal}
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
            Neu einordnen
          </button>
        </div>
      </div>
    );
  }
  const field = (name: string, label: string, control: ReactNode) => (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={`${id}-${name}`} className="font-semibold">
        {label}
      </label>
      {control}
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      {refusal}
      <fieldset disabled={step.asking !== undefined || command.sending} className="flex min-w-0 flex-col gap-2">
        {field(
          'kategorie',
          'Zeile',
          <select id={`${id}-kategorie`} className={inputClass} value={draft.taxCategory} onChange={(e) => change({ taxCategory: e.target.value })}>
            {TAX_CATEGORY_CODES.map((code) => (
              <option key={code} value={code}>
                {taxCategoryText(code)}
              </option>
            ))}
          </select>,
        )}
        {field(
          'behandlung',
          'Behandlung',
          <select id={`${id}-behandlung`} className={inputClass} value={draft.treatment} onChange={(e) => change({ treatment: e.target.value })}>
            <option value={NO_TREATMENT}>{treatmentText(null)}</option>
            {TREATMENT_CODES.map((code) => (
              <option key={code} value={code}>
                {treatmentText(code)}
              </option>
            ))}
          </select>,
        )}
        {draft.treatment === 'DISTRIBUTED_82B' && (
          <>
            {field(
              'jahre',
              'Verteilung auf Jahre (§ 82b EStDV)',
              <select id={`${id}-jahre`} className={inputClass} value={draft.distributionYears} onChange={(e) => change({ distributionYears: e.target.value })}>
                <option value="">Bitte wählen</option>
                {['2', '3', '4', '5'].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>,
            )}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={draft.mostlyResidential} onChange={(e) => change({ mostlyResidential: e.target.checked })} />
              <span>Das Gebäude dient überwiegend Wohnzwecken (Ihre Angabe)</span>
            </label>
          </>
        )}
        {offer !== undefined && (
          <>
            {field(
              'anschaffungsnahe',
              'Einordnung zur 15 %-Prüfung',
              <select
                id={`${id}-anschaffungsnahe`}
                className={inputClass}
                value={offer.values.includes(draft.anschaffungsnahe) ? draft.anschaffungsnahe : NOT_STATED}
                onChange={(e) => change({ anschaffungsnahe: e.target.value })}
              >
                <option value={NOT_STATED}>Keine Angabe</option>
                {offer.values.map((code) => (
                  <option key={code} value={code}>
                    {anschaffungsnaheTreatmentText(code)}
                  </option>
                ))}
              </select>,
            )}
            {draft.anschaffungsnahe === 'EXCLUDED' &&
              field(
                'grund',
                'Grund für „Zählt nicht“',
                <select
                  id={`${id}-grund`}
                  className={inputClass}
                  value={offer.reasons.includes(draft.exclusionReason) ? draft.exclusionReason : NOT_STATED}
                  onChange={(e) => change({ exclusionReason: e.target.value })}
                >
                  <option value={NOT_STATED}>Bitte wählen</option>
                  {offer.reasons.map((code) => (
                    <option key={code} value={code}>
                      {exclusionReasonText(code)}
                    </option>
                  ))}
                </select>,
              )}
            {draft.anschaffungsnahe === 'EXCLUDED' &&
              offer.evidence &&
              field(
                'beleg',
                'Beleg (eine Angabe je Zeile)',
                <textarea id={`${id}-beleg`} className={inputClass} rows={2} value={draft.evidence} onChange={(e) => change({ evidence: e.target.value })} />,
              )}
          </>
        )}
        {takesTaxYear(item.sourceType) &&
          field(
            'steuerjahr',
            'Steuerjahr (optional)',
            <input
              id={`${id}-steuerjahr`}
              inputMode="numeric"
              className={inputClass}
              value={draft.taxYear}
              onChange={(e) => change({ taxYear: e.target.value })}
            />,
          )}
        {takesRefundYear(item.sourceType) &&
          field(
            'erstattung',
            'Erstattung für das Jahr (optional)',
            <input
              id={`${id}-erstattung`}
              inputMode="numeric"
              className={inputClass}
              value={draft.refundOfYear}
              onChange={(e) => change({ refundOfYear: e.target.value })}
            />,
          )}
        {field(
          'notiz',
          'Notiz (optional)',
          <textarea
            id={`${id}-notiz`}
            className={inputClass}
            rows={2}
            maxLength={2000}
            value={draft.notes}
            onChange={(e) => change({ notes: e.target.value })}
          />,
        )}
      </fieldset>
      {tried && problems.length > 0 && (
        <ul role="alert" className="text-label text-danger-text">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      {step.asking === 'create' && body !== undefined ? (
        <ConfirmStep
          id={`${id}-neu-frage`}
          level={4}
          title="Posten neu einordnen?"
          confirmLabel="Ja, neu einordnen"
          sendingLabel="Wird eingeordnet …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <p>{`Neue Einordnung: ${summaryOf(body)}.`}</p>
          <p className="mt-1">
            {supersedes === null
              ? 'Sie gilt danach als von Ihnen bestätigt.'
              : 'Sie ersetzt die bisherige Einordnung ganz und gilt als von Ihnen bestätigt; die bisherige bleibt im Verlauf sichtbar.'}
          </p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('create')}
            type="button"
            className={buttonClass}
            onClick={() => {
              setTried(true);
              if (body !== undefined) step.ask('create');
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
