import type { ReactNode } from 'react';
import type { AmendMreTenantLeaseInputDto, MreTenantLeaseDto } from '../../api/mre-tenant-lease';
import type { TenantHistoryDto } from '../../api/rent-reconciliations';
import { formatBusinessDate } from '../../format/dates';
import { formatMoney } from '../../format/money';
import { expensesFor, lineFor, previewOf, type LeaseChangeKind, type LeaseFormValues, type LeaseLine } from '../../rent/lease-change';
import { monthName } from '../../rent/month-overview';
import { DateText, MoneyText } from '../format';
import { secondaryButtonClass } from '../states';

/**
 * The parts of the lease editor (api-design.md §37.13 rule 8): the values „laut MRE“, the inputs of „Miete oder
 * Nebenkosten ändern ab …“, the preview before confirming and the difference a `412` shows. Amounts are MRE's lease
 * amounts, labelled „laut MRE“; no DE sum, no name.
 */

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const inputClass = 'rounded-input border border-border bg-surface px-2 py-1';
const money = (amount: string | null) => (amount === null ? null : { amount, currency: 'EUR' });
const moneyText = (amount: string | null) => (amount === null ? '–' : (formatMoney({ amount, currency: 'EUR' }) ?? amount));
const dateText = (date: string | null) => (date === null ? '–' : (formatBusinessDate(date) ?? date));
const propertyName = (names: ReadonlyMap<string, string>, id: string) => names.get(id) ?? `Objekt ${id}`;

/** The values „laut MRE“ each dialog starts from (rule 8). */
export function LaufMre({
  kind,
  lease,
  propertyNames,
}: {
  readonly kind: LeaseChangeKind;
  readonly lease: MreTenantLeaseDto;
  readonly propertyNames: ReadonlyMap<string, string>;
}) {
  return (
    <dl aria-label="Laut MRE" className="grid gap-x-4 gap-y-1 sm:grid-cols-[14rem_1fr]">
      <Field label="Mietbeginn laut MRE">
        <DateText value={lease.beginDate} missing="–" />
      </Field>
      <Field label="Mietende laut MRE">
        <DateText value={lease.endDate} missing="–" />
      </Field>
      {kind === 'TERMINATE' && (
        <Field label="Gekündigt zum laut MRE">
          <DateText value={lease.terminationDate} missing="–" />
        </Field>
      )}
      {kind === 'AMOUNTS_FROM' &&
        lease.lines.map((line, n) => (
          <Field key={n} label={propertyName(propertyNames, line.mrePropertyId)}>
            {`${dateText(line.entryDate)} bis ${dateText(line.exitDate)}: Miete laut MRE `}
            <MoneyText money={money(line.rent)} missing="–" />
            {line.expenses.length > 0 && `, Nebenkosten laut MRE ${line.expenses.map((e) => `${e.title} ${moneyText(e.amount)}`).join(', ')}`}
          </Field>
        ))}
    </dl>
  );
}

/** The inputs of `AMOUNTS_FROM`: the line (by property), the month, the rent and the full set of expenses from it. */
export function AmountsFields(props: {
  readonly lease: MreTenantLeaseDto;
  readonly values: LeaseFormValues;
  readonly propertyNames: ReadonlyMap<string, string>;
  readonly onChange: (next: Partial<LeaseFormValues>) => void;
}) {
  const { lease, values, onChange } = props;
  const properties = [...new Set(lease.lines.map((l) => l.mrePropertyId))];
  const setExpense = (n: number, next: Partial<LeaseFormValues['expenses'][number]>) =>
    onChange({ expenses: values.expenses.map((e, k) => (k === n ? { ...e, ...next } : e)) });
  return (
    <>
      <div className="flex flex-col gap-1">
        <label htmlFor="vertrag-objekt" className="font-semibold">
          Objekt
        </label>
        <select
          id="vertrag-objekt"
          className={`${inputClass} max-w-md`}
          value={values.mrePropertyId}
          onChange={(event) => onChange({ mrePropertyId: event.target.value })}
        >
          {values.mrePropertyId === '' && <option value="">Objekt wählen</option>}
          {properties.map((id) => (
            <option key={id} value={id}>
              {propertyName(props.propertyNames, id)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="vertrag-monat" className="font-semibold">
          Ab Monat
        </label>
        <input
          id="vertrag-monat"
          type="month"
          className={`${inputClass} max-w-xs`}
          value={values.effectiveMonth}
          onChange={(event) => onChange({ effectiveMonth: event.target.value })}
        />
        <p className="text-label text-muted">Ab dem Ersten dieses Monats; frühere Monate bleiben unverändert.</p>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="vertrag-miete" className="font-semibold">
          Miete (Kaltmiete) ab dem Monat
        </label>
        <input
          id="vertrag-miete"
          inputMode="decimal"
          autoComplete="off"
          className={`${inputClass} max-w-xs`}
          value={values.rent}
          onChange={(event) => onChange({ rent: event.target.value })}
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">Nebenkosten ab dem Monat (alle Positionen)</legend>
        {values.expenses.length === 0 && <p className="text-muted">Keine Nebenkosten.</p>}
        {values.expenses.map((e, n) => (
          <div key={n} className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              <span>{`Bezeichnung ${n + 1}`}</span>
              <input className={inputClass} value={e.title} maxLength={100} onChange={(event) => setExpense(n, { title: event.target.value })} />
            </label>
            <label className="flex flex-col gap-1">
              <span>{`Betrag ${n + 1}`}</span>
              <input
                className={`${inputClass} max-w-[10rem]`}
                inputMode="decimal"
                value={e.amount}
                onChange={(event) => setExpense(n, { amount: event.target.value })}
              />
            </label>
            <button type="button" className={secondaryButtonClass} onClick={() => onChange({ expenses: values.expenses.filter((_, k) => k !== n) })}>
              {`Position ${n + 1} entfernen`}
            </button>
          </div>
        ))}
        <button
          type="button"
          className={`${secondaryButtonClass} self-start`}
          onClick={() => onChange({ expenses: [...values.expenses, { title: '', amount: '' }] })}
        >
          Position hinzufügen
        </button>
      </fieldset>
    </>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The rent and expenses lines of rule 8: „Ab <Monat>: Miete laut MRE <alt> → <neu>“. */
function AmountLines({ change, line }: { readonly change: AmendMreTenantLeaseInputDto; readonly line: LeaseLine | undefined }) {
  const month = monthName(change.effectiveMonth ?? '');
  const before = line === undefined ? [] : expensesFor(line, change.effectiveMonth ?? '');
  return (
    <>
      {change.rent !== undefined && <p>{`Ab ${month}: Miete laut MRE ${moneyText(line?.rent ?? null)} → ${moneyText(change.rent)}`}</p>}
      {change.expenses !== undefined && (
        <p>
          {`Ab ${month}: Nebenkosten laut MRE ${before.length === 0 ? 'keine' : before.map((e) => `${e.title} ${moneyText(e.amount)}`).join(', ')} → ${
            change.expenses.length === 0 ? 'keine' : change.expenses.map((e) => `${e.title} ${moneyText(e.amount)}`).join(', ')
          }`}
        </p>
      )}
    </>
  );
}

/** What the change will do (rule 8), from the lease and the history already loaded; counts and months, no DE sum. */
export function LeasePreviewText(props: {
  readonly change: AmendMreTenantLeaseInputDto;
  readonly lease: MreTenantLeaseDto;
  readonly history: TenantHistoryDto | undefined;
  readonly historyFailed: boolean;
  /** Reads the history again after it failed: without it, nothing can be sent (rule 8). */
  readonly onRetry: () => void;
}) {
  const { change, lease, history } = props;
  const line = change.change === 'AMOUNTS_FROM' ? lineFor(lease, change.mrePropertyId ?? '', change.effectiveMonth ?? '') : undefined;
  const preview = history === undefined ? undefined : previewOf(change, lease, history);
  return (
    <div className="flex flex-col gap-2">
      {change.change === 'AMOUNTS_FROM' && <AmountLines change={change} line={line} />}
      {change.change === 'TERMINATE' && <p>{`Gekündigt zum ${dateText(change.terminationDate ?? null)}.`}</p>}
      {change.change === 'EXTEND' && <p>{`Mietende laut MRE ${dateText(lease.endDate)} → ${dateText(change.endDate ?? null)}.`}</p>}
      {preview === undefined ? (
        <div id="vertrag-ohne-vorschau" className="flex flex-col gap-2">
          <p className="text-muted">
            {props.historyFailed
              ? 'Die Mietgeschichte ist nicht lesbar; die betroffenen Monate können nicht gezählt werden. Ohne diese Vorschau wird nichts gesendet.'
              : 'Die Mietgeschichte wird geladen …; gesendet werden kann erst mit der Vorschau.'}
          </p>
          {props.historyFailed && (
            <button type="button" className={`${secondaryButtonClass} self-start`} onClick={props.onRetry}>
              Erneut laden
            </button>
          )}
        </div>
      ) : (
        <>
          {preview.mreUnknown && <p className="text-muted">MRE war beim Lesen der Mietgeschichte nicht erreichbar: Gezählt sind nur die Zuordnungen von DE.</p>}
          <p data-field="vorschau-zahlen">
            {change.change === 'TERMINATE'
              ? `${count(preview.recomputed, 'Monat endet', 'Monate enden')}, davon ${preview.withPayment} mit Zahlungen und ${preview.withMatch} mit Zuordnungen aus dem Bankabgleich.`
              : `${count(preview.recomputed, 'Monat wird', 'Monate werden')} neu berechnet, davon ${preview.withPayment} mit Zahlungen und ${preview.withMatch} mit Zuordnungen aus dem Bankabgleich.`}
          </p>
          {preview.ending.length > 0 && <p data-field="vorschau-enden">{`Es enden: ${preview.ending.map(monthName).join(', ')}.`}</p>}
          {preview.added.length > 0 && (
            <p data-field="vorschau-neu">{`Neu hinzu: ${monthName(preview.added[0] ?? '')}${preview.added.length > 1 ? ` bis ${monthName(preview.added.at(-1) ?? '')}` : ''}.`}</p>
          )}
          {preview.touched.length > 0 && (
            <>
              <p>{`Termine ab ${monthName(preview.from)}, deren Deckung sich danach ändert:`}</p>
              <ul aria-label="Betroffene Termine" className="list-disc pl-6">
                {preview.touched.map((t) => (
                  <li key={t.mreRentTerm}>
                    {`${monthName(t.month)}: ${[t.match ? 'bestätigte Zuordnung aus dem Bankabgleich' : '', t.payment ? 'Zahlung laut MRE' : ''].filter((s) => s !== '').join(' und ')}`}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <p className="text-label text-muted">
        {change.change === 'TERMINATE' ? 'Eine Kündigung lässt sich in dieser Installation nicht zurücknehmen.' : 'Frühere Monate bleiben unverändert.'}
      </p>
    </div>
  );
}

/** A line as the `412` compares it: its property (id shown, so a swapped property is visible), dates, rent and expenses. */
function lineText(line: LeaseLine, names: ReadonlyMap<string, string>): string {
  const expenses = line.expenses.map((e) => `${e.title} ${moneyText(e.amount)} (${dateText(e.beginDate)} bis ${dateText(e.endDate)})`).join(', ');
  const property = `${names.get(line.mrePropertyId) ?? 'Objekt'} (${line.mrePropertyId})`;
  return `${property}, ${dateText(line.entryDate)} bis ${dateText(line.exitDate)}, Miete ${moneyText(line.rent)}${expenses === '' ? '' : `, Nebenkosten ${expenses}`}`;
}

/**
 * A `412`: every value that differs between the state shown and MRE's state now (rule 8), nothing else. It compares every
 * field `mreLeaseETag` covers (backend `mre-tenant-lease.ts`): the dates, `leaseTypeId`, and per line the property, its
 * dates, rent and expenses (`mreTenantId` is the same by `leaseConflictOf`). Only when all of them look equal did an
 * amount below the cent change, which the answer rounds (review of #505).
 */
export function LeaseDifference({
  shown,
  now,
  propertyNames,
}: {
  readonly shown: MreTenantLeaseDto;
  readonly now: MreTenantLeaseDto;
  readonly propertyNames: ReadonlyMap<string, string>;
}) {
  const rows: [string, string, string][] = [
    ['Mietbeginn', dateText(shown.beginDate), dateText(now.beginDate)],
    ['Mietende', dateText(shown.endDate), dateText(now.endDate)],
    ['Gekündigt zum', dateText(shown.terminationDate), dateText(now.terminationDate)],
    ['Vertragsart laut MRE', shown.leaseTypeId ?? '–', now.leaseTypeId ?? '–'],
  ];
  for (let n = 0; n < Math.max(shown.lines.length, now.lines.length); n++) {
    const a = shown.lines[n];
    const b = now.lines[n];
    rows.push([`Zeile ${n + 1}`, a === undefined ? '–' : lineText(a, propertyNames), b === undefined ? '–' : lineText(b, propertyNames)]);
  }
  const differing = rows.filter(([, a, b]) => a !== b);
  if (differing.length === 0)
    return <p>Die angezeigten Werte sind gleich; in MRE hat sich ein Betrag unterhalb eines Cents geändert, den die Anzeige rundet.</p>;
  return (
    <ul aria-label="Unterschiede zu MRE" className="mt-2 list-disc pl-6">
      {differing.map(([label, a, b]) => (
        <li key={label}>{`${label}: angezeigt ${a}, in MRE jetzt ${b}`}</li>
      ))}
    </ul>
  );
}
