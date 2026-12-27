import { useState, type FormEvent } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { AcquisitionDto, CreateAcquisitionInputDto } from '../../api/acquisitions';
import { ApiError, type FieldError } from '../../api/errors';
import type { CreatePartyInputDto, PartyDto } from '../../api/parties';
import { checkAcquisition, EMPTY_ACQUISITION_FORM, type AcquisitionForm, type AcquisitionProblem } from '../../erwerbe/acquisition-draft';
import { formatMoney } from '../../format/money';
import { ConfirmStep, useConfirmStep } from '../ConfirmStep';
import { describeFieldError } from '../error-text';
import { boundFieldErrors, CommandRefusal, FormField, useIntentCommand } from '../forms/form-parts';
import { PartyCreatePanel } from '../financing/PartyCreate';
import { Link } from '../Link';
import { PageTitle } from '../PageTitle';
import { buttonClass, Notice, secondaryButtonClass } from '../states';
import { inputClass } from '../forms/input-class';
import { acquisitionRefusalText, dayText, problemText } from './acquisition-labels';
import { activeParties, allParties, partiesText, propertyText, type AcquisitionNames } from './names';
import { useDraftOf } from '../forms/draft-guard';

type Control = 'property' | 'price' | 'share' | 'contract' | 'transfer' | 'registry' | 'buyers' | 'sellers' | 'sources' | 'notes';

const PROBLEM_CONTROL: Readonly<Record<AcquisitionProblem, Control>> = {
  PROPERTY_MISSING: 'property',
  PRICE_INVALID: 'price',
  SHARE_INVALID: 'share',
  CONTRACT_DATE_INVALID: 'contract',
  TRANSFER_DATE_INVALID: 'transfer',
  TRANSFER_BEFORE_CONTRACT: 'transfer',
  REGISTRY_DATE_INVALID: 'registry',
  REGISTRY_BEFORE_CONTRACT: 'registry',
  BUYERS_MISSING: 'buyers',
  TOO_MANY_BUYERS: 'buyers',
  TOO_MANY_SELLERS: 'sellers',
  BUYER_IS_SELLER: 'sellers',
  TOO_MANY_SOURCES: 'sources',
  SOURCE_TOO_LONG: 'sources',
  NOTES_TOO_LONG: 'notes',
};

/** `details.fields` of §27.1 at their inputs (rule 3: `BUYER_IS_SELLER`, `DUPLICATE`, `BEFORE_CONTRACT_DATE` at the field). */
const SERVER_FIELDS: Readonly<Record<string, Control>> = {
  propertyReferenceId: 'property',
  purchasePrice: 'price',
  'purchasePrice.amount': 'price',
  'purchasePrice.currency': 'price',
  acquiredShare: 'share',
  contractDate: 'contract',
  economicTransferDate: 'transfer',
  landRegistryTransferDate: 'registry',
  buyerPartyIds: 'buyers',
  'buyerPartyIds.*': 'buyers',
  sellerPartyIds: 'sellers',
  'sellerPartyIds.*': 'sellers',
  sourceReferences: 'sources',
  'sourceReferences.*': 'sources',
  notes: 'notes',
};

const PARTY_INACTIVE_TEXT = 'Ein gewählter Käufer ist nicht aktiv; nur aktive Personen sind als Käufer wählbar.';

/**
 * „Erwerb anlegen“ (acquisition.md amendment of 2026-12-25, VC-X-128 rule 3): Objekt, Kaufpreis, Erworbener Anteil
 * („1/1“ by default, sent as typed), Vertrag vom, Übergang (optional, with its hint), Eintragung, Käufer (1–20, only
 * `ACTIVE` Parties, „Person anlegen“ beside the picker as in „Darlehen anlegen“), Verkäufer (0–20, any status), Quellen
 * and Notizen. The Rückfrage names what will be stored; one `Idempotency-Key` per intent.
 */
export function AcquisitionCreatePage(props: {
  readonly names: AcquisitionNames;
  readonly create: (body: CreateAcquisitionInputDto, key: string) => Promise<AcquisitionDto>;
  readonly onCreated: (acquisition: AcquisitionDto) => void;
  readonly createParty: (body: CreatePartyInputDto, key: string) => Promise<PartyDto>;
  readonly onPartyCreated: () => void;
  readonly listHref: string;
  readonly newKey?: () => string;
}) {
  const newKey = props.newKey ?? newIdempotencyKey;
  const [form, setForm] = useState<AcquisitionForm>(EMPTY_ACQUISITION_FORM);
  const [tried, setTried] = useState(false);
  const [added, setAdded] = useState<readonly PartyDto[]>([]);
  const [opening, setOpening] = useState(false);
  const step = useConfirmStep<'create'>();
  const command = useIntentCommand({ run: props.create, newKey, onDone: props.onCreated, onRefused: step.close });
  // mre-integration.md §47.3 rule 1: the form's changed inputs are the page's draft.
  useDraftOf(form, { answered: command.answered });
  const checked = checkAcquisition(form);
  const refused = command.refusal?.error;
  const server = boundFieldErrors(refused, SERVER_FIELDS);
  const known = new Set(allParties(props.names).map((p) => p.partyId));
  const buyers = [...activeParties(props.names), ...added.filter((p) => !known.has(p.partyId))];
  const sellers = [...allParties(props.names), ...added.filter((p) => !known.has(p.partyId))];
  const nameOf = (id: string) => [...sellers].find((p) => p.partyId === id)?.displayName ?? partiesText(props.names, [id]);
  const problems = (control: Control): readonly string[] => [
    ...(tried && !checked.ok ? checked.problems.filter((p) => PROBLEM_CONTROL[p] === control).map(problemText) : []),
    ...(control === 'buyers' && refused instanceof ApiError && refused.status === 422 && refused.code === 'PARTY_INACTIVE' ? [PARTY_INACTIVE_TEXT] : []),
  ];
  const set = <K extends keyof AcquisitionForm>(key: K, value: AcquisitionForm[K]) => {
    command.changed();
    step.cancel();
    setForm((current) => ({ ...current, [key]: value }));
  };
  const toggle = (key: 'buyerPartyIds' | 'sellerPartyIds', id: string, on: boolean) =>
    set(key, on ? [...form[key].filter((other) => other !== id), id] : form[key].filter((other) => other !== id));
  const ask = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (checked.ok && !command.sending) step.ask('create');
  };
  const body = checked.ok ? checked.body : undefined;
  const text = (control: Control, label: string, value: string, key: keyof AcquisitionForm, type = 'text', hint?: string) => (
    <FormField
      id={`erwerb-${control}`}
      label={label}
      {...(hint === undefined ? {} : { hint })}
      problems={problems(control)}
      server={server.get(control)}
      render={(aria) => (
        <input
          id={`erwerb-${control}`}
          type={type}
          autoComplete="off"
          className={inputClass}
          value={value}
          onChange={(e) => set(key, e.target.value as never)}
          {...aria}
        />
      )}
    />
  );
  return (
    <>
      <PageTitle title="Erwerb anlegen" />
      <section aria-labelledby="erwerb-neu" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="erwerb-neu" className="text-section font-semibold">
          Neuer Erwerb
        </h2>
        <Notice tone="info">
          <p>Kaufpreis, Anteil, Daten und Beteiligte sind nach dem Anlegen fest. Ein falscher Entwurf wird storniert und neu angelegt.</p>
        </Notice>
        <form aria-label="Erwerb anlegen" noValidate onSubmit={ask} className="flex flex-col gap-4">
          {command.refusal !== undefined && (
            <CommandRefusal
              refusal={command.refusal}
              what="Kein Erwerb angelegt"
              retryText="Ob der Erwerb angelegt wurde, ist unklar. „Erneut senden“ schickt dieselben Angaben mit demselben Schlüssel; der Erwerb entsteht nie doppelt."
              sending={command.sending}
              onRetry={command.retry}
              refusalText={acquisitionRefusalText}
            />
          )}
          <FormField
            id="erwerb-property"
            label="Objekt"
            problems={problems('property')}
            server={server.get('property')}
            render={(aria) => (
              <select
                id="erwerb-property"
                className={inputClass}
                value={form.propertyReferenceId}
                onChange={(e) => set('propertyReferenceId', e.target.value)}
                {...aria}
              >
                <option value="">Bitte wählen</option>
                {(props.names.references.status === 'success' ? props.names.references.data.items : []).map((r) => (
                  <option key={r.propertyReferenceId} value={r.propertyReferenceId}>
                    {propertyText(props.names, r.propertyReferenceId)}
                  </option>
                ))}
              </select>
            )}
          />
          {text('price', 'Kaufpreis (EUR)', form.purchasePrice, 'purchasePrice')}
          {text('share', 'Erworbener Anteil', form.acquiredShare, 'acquiredShare', 'text', 'Als Bruch, z. B. 1/1 oder 1/2; so gesendet, wie eingegeben.')}
          {text('contract', 'Vertrag vom', form.contractDate, 'contractDate', 'date')}
          {text(
            'transfer',
            'Übergang von Besitz, Nutzen und Lasten (optional)',
            form.economicTransferDate,
            'economicTransferDate',
            'date',
            'Ohne dieses Datum lässt sich der Erwerb nicht bestätigen.',
          )}
          {text('registry', 'Eintragung im Grundbuch (optional)', form.landRegistryTransferDate, 'landRegistryTransferDate', 'date')}
          <PartyChecks
            id="erwerb-buyers"
            legend="Käufer"
            hint="Nur aktive Personen sind als Käufer wählbar."
            parties={buyers}
            chosen={form.buyerPartyIds}
            problems={problems('buyers')}
            server={server.get('buyers')}
            onToggle={(id, on) => toggle('buyerPartyIds', id, on)}
          />
          {opening ? (
            <PartyCreatePanel
              id="erwerb-person"
              role="Käufer"
              create={props.createParty}
              newKey={newKey}
              onCancel={() => setOpening(false)}
              onCreated={(party) => {
                setAdded((current) => [...current, party]);
                toggle('buyerPartyIds', party.partyId, true);
                setOpening(false);
                props.onPartyCreated();
              }}
            />
          ) : (
            <div>
              <button type="button" className={secondaryButtonClass} aria-label="Person anlegen (Käufer)" onClick={() => setOpening(true)}>
                Person anlegen
              </button>
            </div>
          )}
          <PartyChecks
            id="erwerb-sellers"
            legend="Verkäufer (optional)"
            parties={sellers}
            chosen={form.sellerPartyIds}
            problems={problems('sellers')}
            server={server.get('sellers')}
            onToggle={(id, on) => toggle('sellerPartyIds', id, on)}
          />
          <FormField
            id="erwerb-sources"
            label="Quellen (optional, eine je Zeile)"
            problems={problems('sources')}
            server={server.get('sources')}
            render={(aria) => (
              <textarea
                id="erwerb-sources"
                rows={2}
                className={inputClass}
                value={form.sourceReferences}
                onChange={(e) => set('sourceReferences', e.target.value)}
                {...aria}
              />
            )}
          />
          <FormField
            id="erwerb-notes"
            label="Notizen (optional)"
            problems={problems('notes')}
            server={server.get('notes')}
            render={(aria) => (
              <textarea id="erwerb-notes" rows={3} className={inputClass} value={form.notes} onChange={(e) => set('notes', e.target.value)} {...aria} />
            )}
          />
          {step.asking === 'create' && body !== undefined ? (
            <ConfirmStep
              id="erwerb-frage"
              title="Erwerb jetzt anlegen?"
              confirmLabel="Ja, Erwerb anlegen"
              sendingLabel="Erwerb wird angelegt …"
              sending={command.sending}
              disabled={false}
              onConfirm={() => command.send(body)}
              onCancel={step.cancel}
            >
              <ul className="mt-2 flex flex-col gap-1">
                <li>{`Objekt: ${propertyText(props.names, body.propertyReferenceId)}`}</li>
                <li>{`Kaufpreis: ${formatMoney(body.purchasePrice) ?? body.purchasePrice.amount}`}</li>
                <li>{`Erworbener Anteil: ${body.acquiredShare ?? '1/1'}`}</li>
                <li>{`Vertrag vom: ${dayText(body.contractDate)}`}</li>
                <li>{`Übergang: ${dayText(body.economicTransferDate)}`}</li>
                <li>{`Eintragung im Grundbuch: ${dayText(body.landRegistryTransferDate)}`}</li>
                <li>{`Käufer: ${body.buyerPartyIds.map(nameOf).join(', ')}`}</li>
                <li>{`Verkäufer: ${(body.sellerPartyIds ?? []).length === 0 ? 'keine' : (body.sellerPartyIds ?? []).map(nameOf).join(', ')}`}</li>
              </ul>
              <p className="mt-2">Diese Angaben sind danach fest.</p>
            </ConfirmStep>
          ) : (
            <div>
              <button ref={step.trigger('create')} type="submit" className={buttonClass} disabled={command.sending}>
                Angaben prüfen
              </button>
            </div>
          )}
        </form>
        <div>
          <Link href={props.listHref}>Zurück zu den Erwerben</Link>
        </div>
      </section>
    </>
  );
}

/** A group of Parties to tick (Käufer, Verkäufer), with the form's problems and the server's field errors. */
function PartyChecks(props: {
  readonly id: string;
  readonly legend: string;
  readonly hint?: string;
  readonly parties: readonly PartyDto[];
  readonly chosen: readonly string[];
  readonly problems: readonly string[];
  readonly server: readonly FieldError[] | undefined;
  readonly onToggle: (partyId: string, on: boolean) => void;
}) {
  const messages = [...props.problems, ...(props.server ?? []).map((entry) => `Vom Server abgelehnt: ${describeFieldError(entry).text}.`)];
  return (
    <fieldset className="flex min-w-0 flex-col gap-1" aria-describedby={messages.length === 0 ? undefined : `${props.id}-fehler`}>
      <legend className="font-semibold">{props.legend}</legend>
      {props.hint !== undefined && <p className="text-label text-muted">{props.hint}</p>}
      {props.parties.length === 0 && <p className="text-muted">Keine Person vorhanden.</p>}
      {props.parties.map((p) => (
        <label key={p.partyId} className="flex min-h-touch items-center gap-2">
          <input
            id={`${props.id}-${p.partyId}`}
            type="checkbox"
            checked={props.chosen.includes(p.partyId)}
            onChange={(e) => props.onToggle(p.partyId, e.target.checked)}
          />
          {p.status === 'ACTIVE' ? p.displayName : `${p.displayName} (nicht aktiv)`}
        </label>
      ))}
      {messages.length > 0 && (
        <p id={`${props.id}-fehler`} className="text-label text-danger-text">
          {messages.join(' ')}
        </p>
      )}
    </fieldset>
  );
}
