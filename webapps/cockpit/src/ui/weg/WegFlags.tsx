import { Link } from '../Link';
import { idsIn } from './weg-labels';
import type { WegHrefs } from './WegLinks';

type Flag = { readonly code: string; readonly details: Readonly<Record<string, unknown>> };

/**
 * Every flag of a statement, a comparison or an assessment with its details and links (rules 7–9; ui-guide.md §6.10
 * „Gedruckte Werte und Prüfhinweise nebeneinander. Flags sind nicht immer Schreibverbote.“): the bookings of
 * `transactionIds` and the successor of `supersededBy`. None is hidden (mutation 10).
 */
export function WegFlags(props: {
  readonly label: string;
  readonly flags: readonly Flag[];
  readonly text: (code: string, details: Flag['details']) => string;
  readonly hrefs: WegHrefs;
  readonly wegId: string;
  readonly membershipId: string;
}) {
  if (props.flags.length === 0) return null;
  return (
    <div>
      <p className="font-semibold">Hinweise</p>
      <ul aria-label={props.label} className="flex flex-col gap-2">
        {props.flags.map((flag, index) => {
          const successor = typeof flag.details['supersededBy'] === 'string' ? flag.details['supersededBy'] : undefined;
          const transactions = idsIn(flag.details, 'transactionIds');
          return (
            <li key={`${flag.code}-${index}`}>
              {props.text(flag.code, flag.details)}
              {successor !== undefined && (
                <>
                  {' '}
                  <Link href={props.hrefs.statement(props.wegId, props.membershipId, successor)}>{`Nachfolger ${successor.slice(0, 8)}`}</Link>
                </>
              )}
              {transactions.length > 0 && (
                <ul aria-label="Buchungen zum Hinweis" className="ml-4 flex flex-wrap gap-x-4">
                  {transactions.map((id) => (
                    <li key={id}>
                      <Link href={props.hrefs.transaction(id)}>{`Buchung ${id.slice(0, 8)}`}</Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
