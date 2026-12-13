import { useState, type FormEvent, type ReactNode } from 'react';
import type { PageDto } from '../../api/loans';
import type { PropertyReferenceDto } from '../../api/transactions';
import { IdText } from '../IdText';
import { Link } from '../Link';
import type { Loadable } from '../RealmChoice';
import { secondaryButtonClass } from '../states';
import { inputClass } from '../transactions/SplitRows';
import { flagText, type FlagLike } from './figure-labels';
import { propertyNameIn } from './names';

/**
 * The parts the figures of step F2 share (Issue #409; ui-guide.md §6.8): the flags of the backend in full, a table
 * that becomes one block per row on a narrow screen (390 px without side scroll, §11), the source of a figure, and the
 * day chooser of the remaining debt.
 */

/** Every flag of an entry, translated where known, the code kept where not (§7.4); a named booking is a link. */
export function FlagList(props: { readonly flags: readonly FlagLike[]; readonly label: string; readonly transactionHref: (id: string) => string }) {
  if (props.flags.length === 0) return null;
  return (
    <ul aria-label={props.label} className="flex flex-col gap-1">
      {props.flags.map((flag, i) => {
        const text = flagText(flag);
        return (
          <li key={i} className="rounded-input border border-warning-text bg-warning-bg px-3 py-2 text-label text-text">
            <span className="font-semibold">{text.known ? 'Hinweis: ' : 'Hinweis (unbekannt): '}</span>
            {text.text}
            {text.transactionId !== undefined && (
              <>
                {' '}
                <Link href={props.transactionHref(text.transactionId)}>Buchung öffnen</Link>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Where a figure comes from (#409: „Plan aus Konditionen“, „Aus bestätigten Buchungen“). */
export function SourceNote({ children }: { readonly children: string }) {
  return <span className="block text-label text-muted">{children}</span>;
}

/** One cell: its column name in front below `lg`, a table cell from `lg` (seven money columns need the room). */
export function FigureCell({ label, className = '', children }: { readonly label: string; readonly className?: string; readonly children: ReactNode }) {
  return (
    <td
      data-label={label}
      className={`p-2 max-lg:flex max-lg:justify-between max-lg:gap-4 max-lg:px-0 max-lg:py-1 max-lg:before:shrink-0 max-lg:before:text-label max-lg:before:text-muted max-lg:before:content-[attr(data-label)] ${className}`}
    >
      <div className="min-w-0 break-words max-lg:text-right">{children}</div>
    </td>
  );
}

/** A table of figures: a caption, its column heads (hidden for sighted users below `lg`), and the rows given. */
export function FigureTable(props: { readonly caption: string; readonly heads: readonly string[]; readonly children: ReactNode }) {
  return (
    <table className="w-full text-left max-lg:block">
      <caption className="sr-only">{props.caption}</caption>
      <thead className="border-b border-border text-label text-muted max-lg:sr-only">
        <tr>
          {props.heads.map((head, i) => (
            <th key={head} scope="col" className={`p-2 ${i === 0 ? '' : 'lg:text-right'}`}>
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-border max-lg:block">{props.children}</tbody>
    </table>
  );
}

export const figureRowClass = 'max-lg:block max-lg:py-2';
export const amountCellClass = 'whitespace-nowrap lg:text-right';

/** The object of a per-property row by its name from the linked objects, else its id. */
export function PropertyName(props: { readonly id: string; readonly properties: Loadable<PageDto<PropertyReferenceDto>> }) {
  return <IdText name={propertyNameIn(props.properties, props.id)} id={props.id} />;
}

/**
 * A small form that chooses one value of the URL (the day of the remaining debt, the year of the payments): the value
 * typed is applied with the button, never while typing, so no request is sent per key. What the user typed is kept until
 * it is applied: a value that arrives later (the server's day once its answer is read) does not overwrite it.
 */
export function ChooseForm(props: {
  readonly id: string;
  readonly label: string;
  readonly type: 'date' | 'text';
  readonly value: string;
  readonly hint?: string | undefined;
  readonly invalid?: string | undefined;
  readonly onChoose: (value: string) => void;
  readonly children?: ReactNode;
}) {
  const [typed, setTyped] = useState<string | undefined>(undefined);
  const value = typed ?? props.value;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTyped(undefined);
    props.onChoose(value);
  };
  const described = [props.hint === undefined ? undefined : `${props.id}-info`, props.invalid === undefined ? undefined : `${props.id}-fehler`].filter(
    (id): id is string => id !== undefined,
  );
  return (
    <form aria-label={`${props.label} wählen`} onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <label htmlFor={props.id} className="font-semibold">
          {props.label}
        </label>
        <input
          id={props.id}
          type={props.type}
          inputMode={props.type === 'text' ? 'numeric' : undefined}
          autoComplete="off"
          className={inputClass}
          value={value}
          onChange={(e) => setTyped(e.target.value)}
          aria-invalid={props.invalid !== undefined}
          {...(described.length === 0 ? {} : { 'aria-describedby': described.join(' ') })}
        />
      </div>
      <button type="submit" className={secondaryButtonClass}>
        Anzeigen
      </button>
      {props.children}
      {props.hint !== undefined && (
        <p id={`${props.id}-info`} className="w-full text-label text-muted">
          {props.hint}
        </p>
      )}
      {props.invalid !== undefined && (
        <p id={`${props.id}-fehler`} className="w-full text-label text-danger-text">
          {props.invalid}
        </p>
      )}
    </form>
  );
}

/**
 * The year of „Plan“ and „Zahlungen“, the same on both tabs (Entscheidung des Projektinhabers, 2026-12-06, zu den
 * Ansichten von F2): a field „Jahr“ with „Anzeigen“, and the links „Vorjahr“ and „Folgejahr“ (each keeps the year in the
 * URL). A neighbour beyond the tab's range is not offered.
 */
export function YearChoice(props: {
  readonly id: string;
  readonly navLabel: string;
  readonly year: string;
  readonly previous: string | undefined;
  readonly next: string | undefined;
  readonly yearHref: (year: string) => string;
  readonly onChoose: (year: string) => void;
  readonly hint?: string | undefined;
  readonly invalid?: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-3">
      <ChooseForm id={props.id} label="Jahr" type="text" value={props.year} hint={props.hint} invalid={props.invalid} onChoose={props.onChoose} />
      <nav aria-label={props.navLabel} className="flex flex-wrap gap-4">
        {props.previous !== undefined && <Link href={props.yearHref(props.previous)}>Vorjahr</Link>}
        {props.next !== undefined && <Link href={props.yearHref(props.next)}>Folgejahr</Link>}
      </nav>
    </div>
  );
}
