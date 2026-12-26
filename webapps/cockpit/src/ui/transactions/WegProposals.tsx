import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { HausgeldProposalDto, SettlementProposalDto } from '../../api/weg-proposals';
import type { WegEconomicPlanDto } from '../../api/wegs';
import { splitsEditable, type DraftRow } from '../../transactions/split-draft';
import {
  ambiguousText,
  caseText,
  draftFromHausgeld,
  draftFromSettlement,
  hausgeldFlagText,
  hausgeldOrigin,
  hausgeldRefusal,
  settlementFlagText,
  settlementOrigin,
  settlementRefusal,
} from '../../weg/proposal-texts';
import { choosableStatements, findChoice, findMembership, wegName } from '../../weg/unit-weg';
import { MoneyText } from '../format';
import { IdText } from '../IdText';
import { Link } from '../Link';
import { buttonClass, ErrorState, LoadingState, Notice, secondaryButtonClass } from '../states';
import { statusLabel } from './labels';
import { categoryName, type References } from './references';
import type { DraftSlot } from './SplitEditor';
import { inputClass } from '../forms/input-class';
import { useUnitWeg, useWegUnits } from './weg-units';

/**
 * „Hausgeld-Vorschlag“ and „Abrechnung ausgleichen“ in a booking's split editor (weg.md amendment of 2026-12-24,
 * VC-X-127 rule 11, with the owner's addition to question 4). Each reads its proposal (§49.6, §51), shows the backend's
 * figures with their origin in a Rückfrage, and fills the editor's draft only after „Ja“; the user still saves with
 * „Aufteilung speichern“. A refusal or „Nein“ leaves the draft as it is (mutation 12); `AMBIGUOUS` fills nothing
 * (mutation 11). Nothing of a proposal goes into the URL. Neither is offered on a booking whose splits are frozen
 * (ui-guide.md §6.10: a confirmed booking is never re-split; mutation 8).
 */

type Stage<P> =
  | { readonly status: 'reading' }
  | { readonly status: 'error'; readonly error: unknown }
  | { readonly status: 'asked' | 'applied' | 'declined'; readonly proposal: P; readonly origin: string };

const statusText = (code: string) => statusLabel(code).text;

/** The read of one proposal: one at a time, aborted when the card goes. */
function useProposalRead<P>() {
  const [stage, setStage] = useState<Stage<P> | undefined>(undefined);
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  const read = (load: (signal: AbortSignal) => Promise<{ readonly proposal: P; readonly origin: string }>) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStage({ status: 'reading' });
    load(controller.signal).then(
      (answer) => {
        if (!controller.signal.aborted) setStage({ status: 'asked', ...answer });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setStage({ status: 'error', error });
      },
    );
  };
  return { stage, setStage, read };
}

/** The Wohnung of a proposal: the booking's own where it has one; never guessed. */
function UnitSelect(props: {
  readonly id: string;
  readonly value: string;
  readonly references: References;
  readonly disabled: boolean;
  readonly onChange: (v: string) => void;
}) {
  const properties = props.references.properties.status === 'success' ? props.references.properties.data.items : [];
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={props.id} className="text-label text-muted">
        Wohnung
      </label>
      <select id={props.id} className={inputClass} value={props.value} disabled={props.disabled} onChange={(event) => props.onChange(event.target.value)}>
        <option value="">Wohnung der Buchung</option>
        {properties.map((p) => (
          <option key={p.propertyReferenceId} value={p.propertyReferenceId}>
            {p.displayName ?? `Objekt ohne Namen (${p.propertyReferenceId})`}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The Rückfrage: origin, figures and flags as sent; „Ja“ only where the proposal can fill the draft. */
function Ask(props: {
  readonly title: string;
  readonly origin: string;
  readonly facts: ReactNode;
  readonly splits: readonly { readonly financialCategoryCode: string; readonly amount: { readonly amount: string; readonly currency: string } }[];
  readonly flags: readonly ReactNode[];
  readonly blocked: string | undefined;
  readonly references: References;
  readonly disabled: boolean;
  readonly onYes: () => void;
  readonly onNo: () => void;
}) {
  return (
    <div role="group" aria-label={props.title} className="flex flex-col gap-3 rounded-card border border-border p-4">
      <p className="font-semibold">{props.title}</p>
      <p>{`Vorschlag ${props.origin}.`}</p>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[14rem_1fr]">{props.facts}</dl>
      {props.splits.length > 0 && (
        <ul aria-label="Vorgeschlagene Teilbeträge" className="flex flex-col gap-1">
          {props.splits.map((split) => (
            <li key={split.financialCategoryCode} className="flex flex-wrap justify-between gap-x-4">
              <IdText name={categoryName(props.references, split.financialCategoryCode)} id={split.financialCategoryCode} missing="Unbekannte Kategorie" />
              <MoneyText money={split.amount} />
            </li>
          ))}
        </ul>
      )}
      {props.flags.length > 0 && (
        <ul aria-label="Hinweise zum Vorschlag" className="flex flex-col gap-2">
          {props.flags.map((flag, i) => (
            <li key={i}>
              <Notice tone="warning">{flag}</Notice>
            </li>
          ))}
        </ul>
      )}
      {props.blocked !== undefined && <Notice tone="warning">{props.blocked}</Notice>}
      <div className="flex flex-wrap gap-4">
        {props.blocked === undefined && (
          <button type="button" className={buttonClass} disabled={props.disabled} onClick={props.onYes}>
            Ja, in den Entwurf übernehmen
          </button>
        )}
        <button type="button" className={secondaryButtonClass} onClick={props.onNo}>
          {props.blocked === undefined ? 'Nein' : 'Schließen'}
        </button>
      </div>
    </div>
  );
}

function Outcome({ status }: { readonly status: 'applied' | 'declined' }) {
  return (
    <div role="status">
      {status === 'applied' ? (
        <Notice tone="info">Vorschlag in den Entwurf übernommen. Noch ist nichts gespeichert: „Aufteilung speichern“ sendet die Aufteilung.</Notice>
      ) : (
        <Notice tone="info">Vorschlag nicht übernommen; der Entwurf ist unverändert.</Notice>
      )}
    </div>
  );
}

const PROPOSAL_NOTE =
  'Übernommen wird nur nach Rückfrage und nur in den Entwurf; gespeichert wird erst mit „Aufteilung speichern“, bestätigt erst mit „Buchung bestätigen“.';

/** „Hausgeld-Vorschlag“ on an unconfirmed outflow (§49.6): the plan's split of the payment for the Wohnung. */
export function HausgeldProposal(props: {
  readonly slot: DraftSlot;
  readonly references: References;
  readonly load: (propertyReferenceId: string | undefined, signal: AbortSignal) => Promise<HausgeldProposalDto>;
  readonly loadPlans: (membershipId: string, signal: AbortSignal) => Promise<readonly WegEconomicPlanDto[]>;
}) {
  const t = props.slot.transaction;
  const [unit, setUnit] = useState(t.propertyReferenceId ?? '');
  const { stage, setStage, read } = useProposalRead<HausgeldProposalDto>();
  const source = useWegUnits();
  const refusal = stage?.status === 'error' ? hausgeldRefusal(stage.error, statusText) : undefined;
  const refusedUnit = refusal?.link?.to === 'plans' ? (unit === '' ? (t.propertyReferenceId ?? undefined) : unit) : undefined;
  const unitWeg = useUnitWeg(refusedUnit);
  if (t.direction !== 'OUTFLOW' || !splitsEditable(t.status)) return null;

  const propose = () => {
    if (props.slot.disabled || stage?.status === 'reading') return;
    read(async (signal) => {
      const proposal = await props.load(unit === '' ? undefined : unit, signal);
      const plans = proposal.case === 'AMBIGUOUS' ? [] : await props.loadPlans(proposal.membershipId, signal);
      return { proposal, origin: hausgeldOrigin(plans.find((p) => p.economicPlanId.toLowerCase() === proposal.economicPlanId.toLowerCase())) };
    });
  };
  const link = (): ReactNode => {
    if (refusal?.link === undefined || source === undefined) return null;
    if (refusal.link.to === 'weg') return <Link href={source.hrefs.area}>WEG</Link>;
    const entry = unitWeg?.status === 'success' ? findMembership(unitWeg.data, refusal.link.membershipId) : undefined;
    return entry === undefined ? (
      <Link href={source.hrefs.area}>WEG</Link>
    ) : (
      <Link href={source.hrefs.plans(entry.membership.wegId, entry.membership.membershipId)}>Wirtschaftsplan</Link>
    );
  };

  return (
    <section aria-labelledby="hausgeld-vorschlag" className="flex flex-col gap-3 rounded-card border border-border p-4">
      <h3 id="hausgeld-vorschlag" className="font-semibold">
        Hausgeld
      </h3>
      <p className="text-muted">{`Für das Hausgeld einer Wohnung: DE schlägt die Aufteilung nach dem Wirtschaftsplan vor. ${PROPOSAL_NOTE}`}</p>
      <div className="flex flex-wrap items-end gap-4">
        <UnitSelect
          id="hausgeld-wohnung"
          value={unit}
          references={props.references}
          disabled={props.slot.disabled}
          onChange={(value) => {
            setUnit(value);
            setStage(undefined);
          }}
        />
        <button type="button" className={secondaryButtonClass} disabled={props.slot.disabled || stage?.status === 'reading'} onClick={propose}>
          Hausgeld-Vorschlag
        </button>
      </div>
      {stage?.status === 'reading' && <LoadingState label="Hausgeld-Vorschlag wird gelesen …" />}
      {stage?.status === 'error' && (
        <ErrorState error={stage.error}>
          {refusal !== undefined && (
            <p className="mt-2">
              {refusal.text} {link()}
            </p>
          )}
        </ErrorState>
      )}
      {stage?.status === 'asked' && (
        <Ask
          title="Hausgeld-Vorschlag übernehmen?"
          origin={stage.origin}
          facts={
            <>
              <dt className="text-muted">Fall</dt>
              <dd>{caseText(stage.proposal.case)}</dd>
              <dt className="text-muted">Betrag der Buchung</dt>
              <dd>
                <MoneyText money={stage.proposal.amount} />
              </dd>
            </>
          }
          splits={stage.proposal.splits}
          flags={stage.proposal.flags.filter((f) => f.code !== 'AMBIGUOUS_AMOUNT').map(hausgeldFlagText)}
          blocked={
            stage.proposal.case === 'AMBIGUOUS'
              ? ambiguousText(stage.proposal)
              : draftFromHausgeld(stage.proposal, t.amount, () => '') === undefined
                ? 'Der Vorschlag passt nicht zum Betrag dieser Buchung; er wird nicht übernommen.'
                : undefined
          }
          references={props.references}
          disabled={props.slot.disabled}
          onYes={() => {
            const proposal = stage.proposal;
            props.slot.apply((newKey): readonly DraftRow[] | undefined => draftFromHausgeld(proposal, t.amount, newKey));
            setStage({ ...stage, status: 'applied' });
          }}
          onNo={() => setStage({ ...stage, status: 'declined' })}
        />
      )}
      {(stage?.status === 'applied' || stage?.status === 'declined') && <Outcome status={stage.status} />}
    </section>
  );
}

/** „Abrechnung ausgleichen“ on an unconfirmed booking (§51): the split of a `CONFIRMED` statement's Abrechnungsspitze. */
export function SettlementProposal(props: {
  readonly slot: DraftSlot;
  readonly references: References;
  readonly load: (statementId: string, signal: AbortSignal) => Promise<SettlementProposalDto>;
}) {
  const t = props.slot.transaction;
  const [open, setOpen] = useState(false);
  const [unit, setUnit] = useState(t.propertyReferenceId ?? '');
  const [statementId, setStatementId] = useState('');
  const { stage, setStage, read } = useProposalRead<SettlementProposalDto>();
  const source = useWegUnits();
  const unitWeg = useUnitWeg(open && unit !== '' ? unit : undefined);
  if (!splitsEditable(t.status) || source === undefined) return null;

  const statements = unitWeg?.status === 'success' ? choosableStatements(unitWeg.data) : [];
  const chosen = statementId !== '' ? findChoice(statements, statementId) : statements.length === 1 ? statements[0] : undefined;
  const propose = () => {
    if (chosen === undefined || unitWeg?.status !== 'success' || props.slot.disabled || stage?.status === 'reading') return;
    const entry = findMembership(unitWeg.data, chosen.membershipId);
    const statement = entry?.statements.find((s) => s.statementId === chosen.id);
    const origin = settlementOrigin(statement?.financialYear ?? 0, entry === undefined ? 'WEG' : wegName(entry));
    read(async (signal) => ({ proposal: await props.load(chosen.id, signal), origin }));
  };
  const settled = (proposal: SettlementProposalDto): readonly string[] => {
    const flag = proposal.flags.find((f) => f.code === 'ALREADY_SETTLED');
    const ids = flag?.details['transactionIds'];
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  };
  const refusal = stage?.status === 'error' ? settlementRefusal(stage.error, statusText) : undefined;

  return (
    <section aria-labelledby="abrechnung-ausgleichen" className="flex flex-col gap-3 rounded-card border border-border p-4">
      <h3 id="abrechnung-ausgleichen" className="font-semibold">
        Abrechnungsspitze
      </h3>
      <p className="text-muted">{`Für die Nachzahlung oder das Guthaben einer bestätigten Jahresabrechnung: DE schlägt die Aufteilung nach dem Abgleich vor. ${PROPOSAL_NOTE}`}</p>
      {!open ? (
        <div>
          <button type="button" className={secondaryButtonClass} disabled={props.slot.disabled} onClick={() => setOpen(true)}>
            Jahresabrechnung wählen
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-4">
          <UnitSelect
            id="ausgleich-wohnung"
            value={unit}
            references={props.references}
            disabled={props.slot.disabled}
            onChange={(value) => {
              setUnit(value);
              setStatementId('');
              setStage(undefined);
            }}
          />
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="ausgleich-abrechnung" className="text-label text-muted">
              Jahresabrechnung
            </label>
            <select
              id="ausgleich-abrechnung"
              className={inputClass}
              value={chosen?.id ?? ''}
              disabled={props.slot.disabled || statements.length === 0}
              onChange={(event) => {
                setStatementId(event.target.value);
                setStage(undefined);
              }}
            >
              <option value="">Jahresabrechnung wählen</option>
              {statements.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.text}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={chosen === undefined || props.slot.disabled || stage?.status === 'reading'}
            onClick={propose}
          >
            Abrechnung ausgleichen
          </button>
        </div>
      )}
      {open && unit === '' && <p className="text-muted">Zuerst die Wohnung angeben.</p>}
      {open && unitWeg?.status === 'pending' && <LoadingState label="Jahresabrechnungen der Wohnung werden geladen …" />}
      {open && unitWeg?.status === 'error' && <ErrorState error={unitWeg.error} />}
      {open && unitWeg?.status === 'success' && statements.length === 0 && (
        <p className="text-muted">Für diese Wohnung gibt es keine bestätigte Jahresabrechnung; Jahresabrechnungen entstehen im Bereich „WEG“.</p>
      )}
      {stage?.status === 'reading' && <LoadingState label="Abrechnungsausgleich wird gelesen …" />}
      {stage?.status === 'error' && <ErrorState error={stage.error}>{refusal !== undefined && <p className="mt-2">{refusal}</p>}</ErrorState>}
      {stage?.status === 'asked' && (
        <Ask
          title="Abrechnungsausgleich übernehmen?"
          origin={stage.origin}
          facts={
            <>
              <dt className="text-muted">Abrechnungsspitze</dt>
              <dd>
                <MoneyText money={stage.proposal.settlementPeak} />
                {stage.proposal.settlementPeak.amount.startsWith('-') ? ' (Guthaben)' : ' (Nachzahlung)'}
              </dd>
              <dt className="text-muted">Betrag der Buchung</dt>
              <dd>
                <MoneyText money={stage.proposal.amount} />
              </dd>
            </>
          }
          splits={stage.proposal.splits}
          flags={stage.proposal.flags.map((flag) =>
            flag.code === 'ALREADY_SETTLED' ? (
              <>
                {settlementFlagText(flag)}
                <ul aria-label="Ausgleichende Buchungen" className="mt-1 flex flex-col gap-1">
                  {settled(stage.proposal).map((id) => (
                    <li key={id}>
                      <Link href={source.hrefs.transaction(id)}>{`Buchung ${id.slice(0, 8)}`}</Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              settlementFlagText(flag)
            ),
          )}
          blocked={
            draftFromSettlement(stage.proposal, t.amount, () => '') === undefined
              ? 'Der Vorschlag passt nicht zum Betrag dieser Buchung; er wird nicht übernommen.'
              : undefined
          }
          references={props.references}
          disabled={props.slot.disabled}
          onYes={() => {
            const proposal = stage.proposal;
            props.slot.apply((newKey) => draftFromSettlement(proposal, t.amount, newKey));
            setStage({ ...stage, status: 'applied' });
          }}
          onNo={() => setStage({ ...stage, status: 'declined' })}
        />
      )}
      {(stage?.status === 'applied' || stage?.status === 'declined') && <Outcome status={stage.status} />}
    </section>
  );
}
