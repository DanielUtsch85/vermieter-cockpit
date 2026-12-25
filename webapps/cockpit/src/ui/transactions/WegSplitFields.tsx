import type { DraftRow } from '../../transactions/split-draft';
import { assessmentChoices, choosableAssessments, choosableStatements, findChoice, statementChoices, type UnitWeg } from '../../weg/unit-weg';
import type { Loadable } from '../RealmChoice';

type WegReference = Extract<DraftRow['reference'], { kind: 'wegAnnualStatement' } | { kind: 'wegSpecialAssessment' }>;

/**
 * The Jahresabrechnung or Sonderumlage of a split (weg.md amendment of 2026-12-24, VC-X-127 rule 11): the `CONFIRMED`
 * statements of the Wohnung's memberships as „Jahresabrechnung {Jahr} ({WEG})“, or its assessments that are not `VOID`.
 * A stored one that is no longer offered (a `SUPERSEDED` statement, a `VOID` assessment) stays as the current choice with
 * its status, so it can be changed or removed; it is never offered to another row (mutation 6).
 */
export function WegEntrySelect(props: {
  readonly id: string;
  readonly reference: WegReference;
  readonly unit: Loadable<UnitWeg> | undefined;
  readonly aria: Record<string, string | boolean | undefined>;
  readonly className: string;
  readonly onChange: (id: string) => void;
}) {
  const statement = props.reference.kind === 'wegAnnualStatement';
  const current = props.reference.kind === 'wegAnnualStatement' ? props.reference.wegAnnualStatementId : props.reference.wegSpecialAssessmentId;
  const unit = props.unit?.status === 'success' ? props.unit.data : undefined;
  const offered = unit === undefined ? [] : statement ? choosableStatements(unit) : choosableAssessments(unit);
  const all = unit === undefined ? [] : statement ? statementChoices(unit) : assessmentChoices(unit);
  const word = statement ? 'Jahresabrechnung' : 'Sonderumlage';
  const stored =
    current !== '' && findChoice(offered, current) === undefined ? (findChoice(all, current)?.text ?? `${word} ${current.slice(0, 8)}`) : undefined;
  return (
    <select id={props.id} value={current} className={props.className} onChange={(event) => props.onChange(event.target.value)} {...props.aria}>
      <option value="">{`${word} wählen`}</option>
      {offered.map((choice) => (
        <option key={choice.id} value={choice.id}>
          {choice.text}
        </option>
      ))}
      {stored !== undefined && <option value={current}>{stored}</option>}
    </select>
  );
}

/** What the list of a Wohnung's entries cannot offer: still loading, not readable, or empty. */
export function WegEntryNote(props: { readonly reference: WegReference; readonly unit: Loadable<UnitWeg> | undefined }) {
  const statement = props.reference.kind === 'wegAnnualStatement';
  if (props.reference.propertyReferenceId === '') return <p className="text-label text-muted md:col-span-2">Zuerst die Wohnung wählen.</p>;
  if (props.unit?.status === 'pending') return <p className="text-label text-muted md:col-span-2">WEG der Wohnung wird geladen …</p>;
  if (props.unit?.status === 'error') {
    return (
      <p className="text-label text-muted md:col-span-2">Die WEG der Wohnung konnte nicht geladen werden; die Auswahl zeigt nur den gespeicherten Wert.</p>
    );
  }
  if (props.unit?.status !== 'success') return null;
  const offered = statement ? choosableStatements(props.unit.data) : choosableAssessments(props.unit.data);
  if (offered.length > 0) return null;
  return (
    <p className="text-label text-muted md:col-span-2">
      {statement
        ? 'Für diese Wohnung gibt es keine bestätigte Jahresabrechnung; Jahresabrechnungen entstehen im Bereich „WEG“.'
        : 'Für diese Wohnung gibt es keine gültige Sonderumlage; Sonderumlagen entstehen im Bereich „WEG“.'}
    </p>
  );
}
