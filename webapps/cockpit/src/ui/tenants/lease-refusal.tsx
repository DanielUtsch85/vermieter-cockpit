import type { ReactNode } from 'react';
import { ApiError } from '../../api/errors';
import { Link } from '../Link';
import { TermDate } from '../rent/RentParts';
import { ErrorState } from '../states';

/**
 * The refusals of `POST …/lease/amend` in German (api-design.md §37.13 rules 5 and 7, ui-guide.md §7.4): by
 * `details.reason`, never by the backend's English message; MRE's own refusal says it came from MRE, never MRE's text.
 * Undefined for an error without a text of its own here (the general `ErrorState` then speaks).
 */
export function leaseRefusalText(error: unknown): { readonly title: string; readonly text: string; readonly terms: readonly string[] } | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const details = error.details ?? {};
  const reason = details['reason'];
  const fromMre = details['source'] === 'MRE';
  const terms = Array.isArray(details['terms']) ? details['terms'].filter((t): t is string => typeof t === 'string') : [];
  if (error.status === 409 && fromMre) {
    const status = typeof details['mreStatus'] === 'number' ? ` (MRE: HTTP ${details['mreStatus']})` : '';
    return reason === 'TERMS_AFTER_END'
      ? {
          title: 'Von MRE abgelehnt',
          text: `MRE lehnt die Kündigung ab: Nach dem Datum liegen Termine mit Zahlungen${status}. Es wurde nichts geändert.`,
          terms,
        }
      : { title: 'Von MRE abgelehnt', text: `MRE hat die Änderung abgelehnt${status}. Es wurde nichts geändert.`, terms };
  }
  if (error.status === 409) {
    switch (reason) {
      case 'LEASE_INCOMPLETE':
        return {
          title: 'Vertrag in MRE unvollständig',
          text: 'Der Vertrag hat in MRE kein Vertragsende oder eine Zeile ohne Miete; MRE würde den Mietplan leeren. Bitte zuerst in MRE ergänzen. Es wurde nichts geändert.',
          terms,
        };
      case 'AMBIGUOUS_LINE':
        return {
          title: 'Zeile nicht eindeutig',
          text: 'Den Monat decken in MRE zwei Zeilen desselben Objekts ab; welche gemeint ist, ist nicht eindeutig. Es wurde nichts geändert.',
          terms,
        };
      case 'LEASE_CHANGE_NOT_POSSIBLE':
        return { title: 'Änderung nicht möglich', text: `${conditionText(details['condition'])} Es wurde nichts geändert.`, terms };
      case 'TERMS_AFTER_END':
        return {
          title: 'Termine nach dem Kündigungsdatum',
          text: 'Nach dem Kündigungsdatum liegen Termine mit Zuordnungen aus dem Bankabgleich oder an MRE übertragenen Zahlungen. Bitte diese zuerst aufheben oder ein späteres Datum wählen. Es wurde nichts geändert.',
          terms,
        };
      case 'WRITE_BACK_IN_PROGRESS':
        return {
          title: 'Übertragung läuft',
          text: 'Gerade wird eine Zahlung dieses Mieters an MRE übertragen. Bitte kurz warten und dann erneut senden. Es wurde nichts geändert.',
          terms,
        };
      default:
        return undefined;
    }
  }
  if (error.status === 503) {
    return reason === 'MRE_WRITE_REFUSED'
      ? {
          title: 'In MRE nicht angekommen',
          text: 'MRE hat die Änderung nicht übernommen: Beim Nachlesen fehlt sie. Festgehalten wurde nichts; „Erneut senden“ versucht es mit demselben Schlüssel noch einmal.',
          terms,
        }
      : {
          title: 'MRE nicht erreichbar',
          text: 'MRE oder das DE-Backend ist gerade nicht erreichbar. Ob die Änderung in MRE angekommen ist, ist unklar; „Erneut senden“ schickt sie mit demselben Schlüssel, eine schon angekommene wird nicht doppelt geschrieben.',
          terms,
        };
  }
  return undefined;
}

function conditionText(condition: unknown): string {
  switch (condition) {
    case 'TERMINATION_OUTSIDE_LEASE':
      return 'Das Kündigungsdatum liegt außerhalb der Vertragslaufzeit.';
    case 'END_NOT_LATER':
      return 'Das neue Vertragsende liegt nicht nach dem bisherigen.';
    case 'NO_LINE_FOR_MONTH':
      return 'Für diesen Monat hat das Objekt keine Zeile im Vertrag.';
    case 'MONTH_NOT_AFTER_ENTRY':
      return 'Eine neue Miete kann frühestens im Monat nach dem Einzug in dieses Objekt beginnen.';
    case 'MONTH_AFTER_LEASE_END':
      return 'Der Monat liegt nach dem Vertragsende.';
    default:
      return 'Die Änderung passt nicht zum Vertrag in MRE.';
  }
}

/** The refusal with its terms listed one by one (by date, no amount), and for an incomplete lease the way to MRE. */
export function LeaseRefusal({ error, mreHref, children }: { readonly error: unknown; readonly mreHref: string; readonly children?: ReactNode }) {
  const own = leaseRefusalText(error);
  if (own === undefined) return <ErrorState error={error}>{children}</ErrorState>;
  const incomplete = error instanceof ApiError && error.details?.['reason'] === 'LEASE_INCOMPLETE';
  return (
    <div role="alert" className="rounded-card border border-danger-text bg-danger-bg p-4 text-danger-text">
      <p className="font-semibold">{own.title}</p>
      <p>{own.text}</p>
      {own.terms.length > 0 && (
        <ul aria-label="Termine der Ablehnung" className="mt-2 list-disc pl-6">
          {own.terms.map((t) => (
            <li key={t}>
              <TermDate term={t} />
            </li>
          ))}
        </ul>
      )}
      {incomplete && (
        <p className="mt-2">
          <Link href={mreHref} title="Öffnet in einem neuen Tab" newTab>
            In MRE öffnen
          </Link>
        </p>
      )}
      {children}
    </div>
  );
}
