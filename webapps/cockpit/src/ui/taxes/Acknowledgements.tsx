import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import {
  acknowledgeChange,
  listAcknowledgements,
  withdrawAcknowledgement,
  type CreateAcknowledgementInputDto,
  type TaxYearAcknowledgementDto,
} from '../../api/tax-classifications';
import { formatMoney } from '../../format/money';
import { realmKey } from '../../query';
import { checkReason } from '../../rent/reconciliation-rules';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { ReasonField } from '../forms/command-parts';
import { useDraftBase } from '../forms/draft-base';
import { useDraftOf } from '../forms/draft-guard';
import { CommandRefusal, useIntentCommand } from '../forms/form-parts';
import { DateText, MoneyText } from '../format';
import { IdText } from '../IdText';
import { buttonClass, LoadingState, ReadProblem, secondaryButtonClass } from '../states';
import {
  ACKNOWLEDGEMENT_CHANGED,
  CHANGE_DIFFERS,
  is412,
  StaleAnswer,
  TaxCommandAnswer,
  taxRefusalText,
  useTaxCommand,
  useTaxCommands,
  type TaxCommands,
} from './tax-commands';
import { changeKindText } from './tax-labels';
import type { TaxFlagDto } from './TaxItems';

/**
 * Acknowledging an attribution change (taxation.md amendment of 2026-12-25, VC-X-131 rule 8; §58E Part 2): each entry of
 * the year flag `ATTRIBUTION_INPUT_CHANGED` with its kind and the items it moves; „Zur Kenntnis nehmen“ sends
 * `auditRecordId`, `kind` and `expectedFingerprint` exactly as the entry gives them (`changeFingerprint`; never computed
 * here), with a required reason and an `Idempotency-Key` per intent. The year's acknowledgements are listed on request
 * with „Zurücknehmen“ (`If-Match`, required reason).
 */

export const ATTRIBUTION_INPUT_CHANGED = 'ATTRIBUTION_INPUT_CHANGED';
export const PARTIAL_SALE_FLAG = 'DISTRIBUTION_82B_PARTIAL_SALE';
/**
 * The year flags whose entries §58E Part 2 acknowledges (§58G, §58N, §58Q; Entscheidung des Projektinhabers, 2026-12-26,
 * #614: „Ja, alle vier Hinweise bekommen „Zur Kenntnis nehmen“.“). Each entry is sent as it comes, never reshaped.
 */
export const ACKNOWLEDGEABLE_FLAGS: ReadonlySet<string> = new Set([
  ATTRIBUTION_INPUT_CHANGED,
  'PROPERTY_PART_CHANGED',
  'OWNERSHIP_START_BEFORE_ECONOMIC_TRANSFER',
  'OWNERSHIP_EXTENDED_TO_ECONOMIC_TRANSFER',
  // VC-X-157 (§58C Amendment; Entscheidung des Projektinhabers, 2026-12-29, question 4): acknowledged with the note on the
  // Kanzlei's confirmation in „Grund“.
  PARTIAL_SALE_FLAG,
]);

export const acknowledgementKeys = {
  list: (realmId: string, epoch: number, propertyReferenceId: string, year: number) =>
    realmKey(realmId, epoch, 'steuern', 'acknowledgements', propertyReferenceId, year),
};

/** A moved item: the year shape (§58E Part 1) or the part shape (§58G); only what is read here. */
interface MovedItem {
  readonly sourceId?: string;
  readonly yearBefore?: number | null;
  readonly yearAfter?: number | null;
  readonly partBefore?: { readonly amount: string; readonly currency: string } | null;
  readonly partAfter?: { readonly amount: string; readonly currency: string } | null;
}

/**
 * One entry of the flag's `details` as §58E, §58G, §58N or §58Q sends it; only what is read here. §58N's and §58Q's
 * entries carry no `kind` and no items, and name their moment `recordedAt` or `alignedAt`.
 */
interface ChangeEntry {
  readonly auditRecordId: string;
  readonly kind?: string;
  readonly amendedAt?: string;
  readonly recordedAt?: string;
  readonly alignedAt?: string;
  readonly changeFingerprint: string;
  readonly acknowledgement: { readonly acknowledgedAt?: string } | null;
  readonly items?: readonly MovedItem[];
  /** VC-X-157's entry: the source, the seller, the shares, the day of the smaller share and the folded amount. */
  readonly sourceId?: string;
  readonly ownerPartyId?: string;
  readonly shareBefore?: Fraction;
  readonly shareAfter?: Fraction;
  readonly reductionDate?: string;
  readonly foldedAmount?: { readonly amount: string; readonly currency: string };
}

interface Fraction {
  readonly numerator: number;
  readonly denominator: number;
}
const fractionText = (f: Fraction | undefined) => (f === undefined ? undefined : `${f.numerator}/${f.denominator}`);

/**
 * The text of `DISTRIBUTION_82B_PARTIAL_SALE` (ui-guide.md §6.11; Entscheidung des Projektinhabers, 2026-12-29, question
 * 6: „ui-guide-Go für den Flag-Text wie vorgeschlagen“), with the values as sent; `undefined` when one is missing (the
 * entry then shows as any change).
 */
export function partialSaleText(entry: ChangeEntry, name: string | undefined): ReactNode | undefined {
  const before = fractionText(entry.shareBefore);
  const after = fractionText(entry.shareAfter);
  if (
    entry.ownerPartyId === undefined ||
    entry.reductionDate === undefined ||
    entry.foldedAmount === undefined ||
    before === undefined ||
    after === undefined
  ) {
    return undefined;
  }
  return (
    <p>
      {name ?? `Person ${entry.ownerPartyId.slice(0, 8)}`} hat am <DateText value={entry.reductionDate} /> einen Teil seines Anteils verkauft ({before} →{' '}
      {after}). DE zieht den verkauften Bruchteil des offenen Rests der Verteilung nach § 82b EStDV (<MoneyText money={entry.foldedAmount} />) in diesem Jahr
      ab; die Auslegung ist nicht höchstrichterlich belegt. Nehmen Sie den Hinweis zur Kenntnis, wenn Ihre Kanzlei sie bestätigt hat.
    </p>
  );
}

const isEntry = (value: unknown): value is ChangeEntry =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as ChangeEntry).auditRecordId === 'string' &&
  typeof (value as ChangeEntry).changeFingerprint === 'string' &&
  ((value as ChangeEntry).items === undefined || Array.isArray((value as ChangeEntry).items));

/** The flag's entries, or undefined when its `details` are not §58E's array (then it is shown as any flag). */
export function changeEntriesOf(flag: TaxFlagDto): readonly ChangeEntry[] | undefined {
  const details: unknown = flag.details;
  return Array.isArray(details) && details.every(isEntry) ? details : undefined;
}

const berlinDay = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });
const dayOf = (moment: string | null | undefined) => {
  const time = moment === null || moment === undefined ? Number.NaN : Date.parse(moment);
  return Number.isNaN(time) ? 'unbekannt' : berlinDay.format(time);
};
const yearText = (year: number | null | undefined) => (year === null || year === undefined ? 'keinem Jahr' : String(year));
const partText = (part: MovedItem['partBefore']) =>
  part === null || part === undefined ? 'keinem Anteil' : (formatMoney({ amount: part.amount, currency: part.currency }) ?? part.amount);
const movedText = (moved: MovedItem) =>
  'partBefore' in moved || 'partAfter' in moved
    ? `Anteil von ${partText(moved.partBefore)} auf ${partText(moved.partAfter)}`
    : `von ${yearText(moved.yearBefore)} nach ${yearText(moved.yearAfter)}`;

/** A change's kind in German words with its code (code PR 3), else its code alone. */
function KindText({ kind }: { readonly kind: string }) {
  const words = changeKindText(kind);
  return words === undefined ? (
    <code className="font-mono">{kind}</code>
  ) : (
    <>
      {words} <code className="font-mono text-label text-muted">({kind})</code>
    </>
  );
}

/** An acknowledgeable year flag: its code with „Hinweis von DE“ (rule 6), then each change. */
export function ChangeFlag({
  flag,
  entries,
  party,
}: {
  readonly flag: TaxFlagDto;
  readonly entries: readonly ChangeEntry[];
  /** The name of a Party (VC-X-157's text names the seller). */
  readonly party?: (partyId: string) => string | undefined;
}) {
  const commands = useTaxCommands();
  return (
    <li className="flex flex-col gap-2">
      <p>
        <IdText id={flag.code} /> <span>Hinweis von DE</span>
      </p>
      <ul aria-label="Änderungen der Zuordnung" className="flex flex-col gap-3">
        {entries.map((entry) => (
          <li key={`${entry.auditRecordId}-${entry.kind ?? ''}-${entry.sourceId ?? ''}`} className="rounded-card border border-border bg-surface p-3">
            {flag.code === PARTIAL_SALE_FLAG && partialSaleText(entry, entry.ownerPartyId === undefined ? undefined : party?.(entry.ownerPartyId))}
            <p>
              Art <KindText kind={entry.kind ?? flag.code} />, aufgezeichnet am {dayOf(entry.amendedAt ?? entry.recordedAt ?? entry.alignedAt)}
            </p>
            {(entry.items ?? []).length === 0 ? (
              <p className="text-label text-muted">verschiebt keinen Posten</p>
            ) : (
              <ul aria-label="Verschobene Posten" className="text-label">
                {(entry.items ?? []).map((moved, i) => (
                  <li key={`${moved.sourceId ?? ''}-${i}`}>
                    Posten <IdText id={moved.sourceId ?? ''} />: {movedText(moved)}
                  </li>
                ))}
              </ul>
            )}
            {entry.acknowledgement === null ? (
              <>
                <p className="font-semibold">Noch nicht zur Kenntnis genommen</p>
                {commands !== undefined && <AcknowledgeForm entry={entry} commands={commands} />}
              </>
            ) : (
              <p>{`Zur Kenntnis genommen am ${dayOf(entry.acknowledgement.acknowledgedAt)}`}</p>
            )}
          </li>
        ))}
      </ul>
    </li>
  );
}

/** „Zur Kenntnis nehmen“: the entry's own `auditRecordId`, `kind` and `changeFingerprint`, a reason, one key per intent. */
function AcknowledgeForm(props: { readonly entry: ChangeEntry; readonly commands: TaxCommands }) {
  const { commands } = props;
  // §47.3 rule 6: while the reason is a draft, the entry and its fingerprint stay those the draft began on.
  const base = useDraftBase(props.entry, props.entry.changeFingerprint);
  const entry = base.value;
  const id = `kenntnis-${entry.auditRecordId}-${entry.kind ?? ''}`;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'ack'>();
  const command = useIntentCommand({
    run: (body: CreateAcknowledgementInputDto, key: string) => acknowledgeChange(commands.client, commands.propertyReferenceId, commands.year, body, key),
    newKey: commands.newKey,
    onDone: () => {
      step.close();
      setOpen(false);
      setReason('');
      setTried(false);
      commands.settle();
    },
    // Every refusal reads the view again; a `412 ATTRIBUTION_CHANGE_DIFFERS` keeps the reason (the draft).
    onRefused: () => {
      step.close();
      base.follow();
      commands.settle();
    },
  });
  // §47.3 rule 1: the reason, changed while the form is open, is the page's draft.
  useDraftOf(reason, { answered: command.answered, active: open });
  const trimmed = reason.trim();
  const body: CreateAcknowledgementInputDto = {
    auditRecordId: entry.auditRecordId,
    ...(entry.kind === undefined ? {} : { kind: entry.kind as NonNullable<CreateAcknowledgementInputDto['kind']> }),
    expectedFingerprint: entry.changeFingerprint,
    reason: trimmed,
  };
  const refusal =
    command.refusal === undefined ? null : is412(command.refusal.error) ? (
      <StaleAnswer error={command.refusal.error} text={CHANGE_DIFFERS} />
    ) : (
      <CommandRefusal
        refusal={command.refusal}
        what="Nicht zur Kenntnis genommen"
        retryText="Ob die Kenntnisnahme angekommen ist, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; sie entsteht nie doppelt."
        sending={command.sending}
        onRetry={command.retry}
        refusalText={taxRefusalText}
      />
    );
  if (!open) {
    return base.provide(
      <div className="mt-2 flex flex-col gap-2">
        {refusal}
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
            Zur Kenntnis nehmen
          </button>
        </div>
      </div>,
    );
  }
  return base.provide(
    <div className="mt-2 flex flex-col gap-2">
      {refusal}
      <fieldset disabled={step.asking !== undefined || command.sending} className="flex min-w-0 flex-col gap-2">
        <ReasonField
          id={`${id}-grund`}
          value={reason}
          tried={tried}
          onChange={(value) => {
            setReason(value);
            command.changed();
          }}
        />
      </fieldset>
      {step.asking === 'ack' ? (
        <ConfirmStep
          id={`${id}-frage`}
          level={4}
          title="Änderung zur Kenntnis nehmen?"
          confirmLabel="Ja, zur Kenntnis nehmen"
          sendingLabel="Wird gesendet …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.send(body)}
          onCancel={step.cancel}
        >
          <p>{`Grund: „${trimmed}“`}</p>
          <p className="mt-1">Die Kenntnisnahme gilt für diese Änderung, wie sie hier angezeigt ist. Sie ändert keinen Betrag; DE prüft sie nicht.</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('ack')}
            type="button"
            className={buttonClass}
            onClick={() => {
              setTried(true);
              if (checkReason(reason) === undefined) step.ask('ack');
            }}
          >
            Weiter
          </button>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(false)}>
            Abbrechen
          </button>
        </div>
      )}
    </div>,
  );
}

/** „Kenntnisnahmen des Jahres“: read on request (the view stays one read, rule 2), each with „Zurücknehmen“ while active. */
export function AcknowledgementList() {
  const commands = useTaxCommands();
  const [shown, setShown] = useState(false);
  if (commands === undefined) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">Kenntnisnahmen des Jahres</h3>
      {shown ? (
        <ListPart commands={commands} />
      ) : (
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setShown(true)}>
            Kenntnisnahmen anzeigen
          </button>
        </div>
      )}
    </div>
  );
}

function ListPart({ commands }: { readonly commands: TaxCommands }) {
  const list = useQuery({
    queryKey: acknowledgementKeys.list(commands.realmId, commands.epoch, commands.propertyReferenceId, commands.year),
    queryFn: ({ signal }) => listAcknowledgements(commands.client, commands.propertyReferenceId, commands.year, signal),
  });
  if (list.status === 'pending') return <LoadingState label="Kenntnisnahmen werden geladen …" />;
  if (list.status === 'error') return <ReadProblem error={list.error} onRetry={() => void list.refetch()} />;
  if (list.data.length === 0) return <p className="text-muted">keine</p>;
  return (
    <ul aria-label="Kenntnisnahmen" className="flex flex-col gap-2">
      {list.data.map((a) => (
        <li key={a.acknowledgementId} className="rounded-card border border-border bg-surface p-3">
          <p>
            Art <KindText kind={a.change.kind} />
            {`, zur Kenntnis genommen am ${dayOf(a.acknowledgedAt)}: ${a.reason}`}
          </p>
          {a.status === 'ACTIVE' ? (
            <Withdraw acknowledgement={a} commands={commands} />
          ) : (
            <p className="text-label text-muted">{`Zurückgenommen am ${dayOf(a.withdrawnAt)}: ${a.withdrawReason ?? ''}`}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** „Zurücknehmen“: the acknowledgement's `version` as `If-Match`, a required reason; the change is open again after. */
function Withdraw(props: { readonly acknowledgement: TaxYearAcknowledgementDto; readonly commands: TaxCommands }) {
  const { commands } = props;
  // §47.3 rule 6: while the reason is a draft, the acknowledgement and its version stay those the draft began on.
  const base = useDraftBase(props.acknowledgement, String(props.acknowledgement.version));
  const acknowledgement = base.value;
  const id = `kenntnis-${acknowledgement.acknowledgementId}-zurueck`;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const step = useConfirmStep<'withdraw'>();
  const command = useTaxCommand<'withdraw'>({
    settle: commands.settle,
    onAnswer: step.close,
    onChanged: () => {
      setOpen(false);
      setReason('');
      setTried(false);
    },
  });
  useDraftOf(reason, { answered: command.stage.kind === 'done' ? command.stage : undefined, active: open });
  const trimmed = reason.trim();
  const answer = <TaxCommandAnswer stage={command.stage} what="Nicht zurückgenommen" staleText={ACKNOWLEDGEMENT_CHANGED} />;
  if (!open) {
    return base.provide(
      <div className="mt-2 flex flex-col gap-2">
        {answer}
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
            Zurücknehmen
          </button>
        </div>
      </div>,
    );
  }
  return base.provide(
    <div className="mt-2 flex flex-col gap-2">
      {answer}
      <ReasonField id={`${id}-grund`} value={reason} tried={tried} onChange={setReason} />
      {step.asking === 'withdraw' ? (
        <ConfirmStep
          id={`${id}-frage`}
          level={4}
          title="Kenntnisnahme zurücknehmen?"
          confirmLabel="Ja, zurücknehmen"
          sendingLabel="Wird zurückgenommen …"
          sending={command.sending}
          disabled={false}
          onConfirm={() => command.run('withdraw', () => withdrawAcknowledgement(commands.client, acknowledgement, { reason: trimmed }))}
          onCancel={step.cancel}
        >
          <p>{`Grund: „${trimmed}“`}</p>
          <p className="mt-1">Die Änderung gilt danach wieder als offen. Die Kenntnisnahme bleibt in dieser Liste sichtbar.</p>
        </ConfirmStep>
      ) : (
        <div className="flex flex-wrap gap-4">
          <button
            ref={step.trigger('withdraw')}
            type="button"
            className={buttonClass}
            onClick={() => {
              setTried(true);
              if (checkReason(reason) === undefined) step.ask('withdraw');
            }}
          >
            Weiter
          </button>
          <button type="button" className={secondaryButtonClass} onClick={() => setOpen(false)}>
            Abbrechen
          </button>
        </div>
      )}
    </div>,
  );
}
