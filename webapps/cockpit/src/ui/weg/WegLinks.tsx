import { useQuery, type QueryKey } from '@tanstack/react-query';
import { ApiError } from '../../api/errors';
import type { WegDto, WegMembershipDto } from '../../api/wegs';
import { Link } from '../Link';
import { dayText, idsIn } from './weg-labels';
import { unitText, type WegNames } from './names';

/** The pages a refusal of the area „WEG“ links to (rules 3, 4 and 6). */
export interface WegHrefs {
  readonly weg: (wegId: string) => string;
  /** The tab „Mitgliedschaften“ with the membership chosen. */
  readonly membership: (wegId: string, membershipId: string) => string;
  /** The tab „Wirtschaftsplan“ of a membership. */
  readonly plans: (wegId: string, membershipId: string) => string;
  /** One Jahresabrechnung and one Sonderumlage, with their membership chosen (code PR 2). */
  readonly statement: (wegId: string, membershipId: string, statementId: string) => string;
  readonly assessment: (wegId: string, membershipId: string, assessmentId: string) => string;
  /** The tabs „Jahresabrechnung“ and „Sonderumlagen“ of a membership. */
  readonly statements: (wegId: string, membershipId: string) => string;
  readonly assessments: (wegId: string, membershipId: string) => string;
  readonly transaction: (transactionId: string) => string;
  /** One property of „Objekte“ (the Wohnung's MRE property). */
  readonly property: (mrePropertyId: string) => string;
}

/** A read of another WEG or membership a refusal names (`OVERLAPPING_WEG_MEMBERSHIP`). */
export interface OtherReader<T> {
  readonly key: (id: string) => QueryKey;
  readonly read: (id: string, signal: AbortSignal) => Promise<T>;
}

export interface OtherReaders {
  readonly membership: OtherReader<WegMembershipDto>;
  readonly weg: OtherReader<WegDto>;
}

const conflict = (error: unknown): { reason: string; details: Readonly<Record<string, unknown>> } | undefined =>
  error instanceof ApiError && error.status === 409 && error.details !== undefined && typeof error.details['reason'] === 'string'
    ? { reason: error.details['reason'], details: error.details }
    : undefined;

/**
 * What holds a WEG or a membership, as links (rules 3 and 4): the memberships of `WEG_HAS_MEMBERSHIPS` (each by its
 * Wohnung), the plans of `MEMBERSHIP_HAS_PLANS` (the tab „Wirtschaftsplan“ of the membership). The bookings of
 * `MEMBERSHIP_HAS_SPLITS` are linked by CommandAnswer itself; the statements of `MEMBERSHIP_HAS_STATEMENTS` and the
 * assessments of `MEMBERSHIP_HAS_ASSESSMENTS` link their pages (code PR 2).
 */
export function WegRefusalLinks(props: {
  readonly error: unknown;
  readonly weg: WegDto;
  readonly memberships: readonly WegMembershipDto[];
  readonly names: WegNames;
  readonly hrefs: WegHrefs;
}) {
  const found = conflict(props.error);
  if (found === undefined) return null;
  if (found.reason === 'WEG_HAS_MEMBERSHIPS') {
    const ids = idsIn(found.details, 'membershipIds');
    return (
      <ul aria-label="Mitgliedschaften der WEG" className="mt-2 flex flex-col gap-1">
        {ids.map((id) => {
          const membership = props.memberships.find((m) => m.membershipId.toLowerCase() === id.toLowerCase());
          return (
            <li key={id}>
              <Link href={props.hrefs.membership(props.weg.wegId, id)}>
                {membership === undefined ? `Mitgliedschaft ${id.slice(0, 8)}` : `Mitgliedschaft ${unitText(props.names, membership.propertyReferenceId)}`}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  if (found.reason === 'MEMBERSHIP_HAS_PLANS') {
    const membershipId = typeof found.details['membershipId'] === 'string' ? found.details['membershipId'] : '';
    return (
      <ul aria-label="Wirtschaftspläne der Mitgliedschaft" className="mt-2 flex flex-col gap-1">
        {idsIn(found.details, 'economicPlanIds').map((id) => (
          <li key={id}>
            <Link href={props.hrefs.plans(props.weg.wegId, membershipId)}>{`Wirtschaftsplan ${id.slice(0, 8)}`}</Link>
          </li>
        ))}
      </ul>
    );
  }
  if (found.reason === 'MEMBERSHIP_HAS_STATEMENTS' || found.reason === 'MEMBERSHIP_HAS_ASSESSMENTS') {
    const membershipId = typeof found.details['membershipId'] === 'string' ? found.details['membershipId'] : '';
    const statements = found.reason === 'MEMBERSHIP_HAS_STATEMENTS';
    return (
      <ul aria-label={statements ? 'Jahresabrechnungen der Mitgliedschaft' : 'Sonderumlagen der Mitgliedschaft'} className="mt-2 flex flex-col gap-1">
        {idsIn(found.details, statements ? 'statementIds' : 'assessmentIds').map((id) => (
          <li key={id}>
            <Link href={statements ? props.hrefs.statement(props.weg.wegId, membershipId, id) : props.hrefs.assessment(props.weg.wegId, membershipId, id)}>
              {`${statements ? 'Jahresabrechnung' : 'Sonderumlage'} ${id.slice(0, 8)}`}
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  return null;
}

/**
 * `OVERLAPPING_WEG_MEMBERSHIP` (rule 4; ui-guide.md §6.10 „Überschneidungs-/Mitgliedschaftsfehler mit Datum und
 * referenziertem Objekt zeigen“): the other membership with its dates and its WEG, read and linked.
 */
export function OverlapDetails(props: { readonly error: unknown; readonly readers: OtherReaders; readonly hrefs: WegHrefs }) {
  const found = conflict(props.error);
  const membershipId = found?.reason === 'OVERLAPPING_WEG_MEMBERSHIP' && typeof found.details['membershipId'] === 'string' ? found.details['membershipId'] : '';
  const wegId = found?.reason === 'OVERLAPPING_WEG_MEMBERSHIP' && typeof found.details['wegId'] === 'string' ? found.details['wegId'] : '';
  const membership = useQuery({
    queryKey: props.readers.membership.key(membershipId),
    queryFn: ({ signal }) => props.readers.membership.read(membershipId, signal),
    enabled: membershipId !== '',
  });
  const weg = useQuery({ queryKey: props.readers.weg.key(wegId), queryFn: ({ signal }) => props.readers.weg.read(wegId, signal), enabled: wegId !== '' });
  if (membershipId === '' || wegId === '') return null;
  const name = weg.status === 'success' ? weg.data.displayName : `WEG ${wegId.slice(0, 8)}`;
  const period =
    membership.status === 'success'
      ? `vom ${dayText(membership.data.validFrom)} bis ${membership.data.validUntil === null ? 'offen' : dayText(membership.data.validUntil)}`
      : membership.status === 'error'
        ? '(Zeitraum nicht lesbar)'
        : '(Zeitraum wird geladen …)';
  return (
    <p className="mt-2">
      {'Bestehende Mitgliedschaft: '}
      <Link href={props.hrefs.membership(wegId, membershipId)}>{`in „${name}“ ${period}`}</Link>
    </p>
  );
}
