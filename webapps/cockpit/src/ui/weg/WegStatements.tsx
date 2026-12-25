import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { newIdempotencyKey } from '../../api/client';
import type { PageDto } from '../../api/transactions';
import type { WegAnnualStatementDto, WegAnnualStatementInputDto, WegAnnualStatementListItemDto } from '../../api/weg-statements';
import type { WegDto, WegMembershipDto } from '../../api/wegs';
import { EMPTY_STATEMENT_FORM } from '../../weg/statement-draft';
import { Badge } from '../Badge';
import { MoneyText } from '../format';
import { Link } from '../Link';
import { LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { dayText, yearPeriodText } from './weg-labels';
import { peakText, statementStatusLabel } from './weg-statement-labels';
import type { WegHrefs } from './WegLinks';
import { StatementFormPanel } from './WegStatementForm';

/** A statement's period written out (edge case 3: never only the year). */
export const periodText = (from: string, until: string) => `${dayText(from)}–${dayText(until)}`;

/** The Abrechnungsspitze signed, with „Nachzahlung“ or „Guthaben“ (rule 7, edge case 4: nothing is turned positive). */
export function PeakText({ money }: { readonly money: { readonly amount: string; readonly currency: string } }) {
  return (
    <span>
      <MoneyText money={money} />
      <span className="ml-2 text-label text-muted">{peakText(money)}</span>
    </span>
  );
}

export interface StatementReads {
  readonly listKey: QueryKey;
  readonly list: (signal: AbortSignal) => Promise<PageDto<WegAnnualStatementListItemDto>>;
  readonly one: (statementId: string) => Promise<WegAnnualStatementDto>;
}

/**
 * The tab „Jahresabrechnung“ (weg.md amendment of 2026-12-24, VC-X-127 rule 7) for the chosen membership: its statements
 * by financial year with Wirtschaftsjahr, Zeitraum, Status, Abrechnungsspitze (signed) and the number of flags, each
 * linked to its page; „Jahresabrechnung erfassen“ for an `ACTIVE` WEG and membership. Never a booking.
 */
export function StatementsTab(props: {
  readonly weg: WegDto;
  readonly membership: WegMembershipDto;
  readonly hrefs: WegHrefs;
  readonly reads: StatementReads;
  readonly create: (body: WegAnnualStatementInputDto, key: string) => Promise<WegAnnualStatementDto>;
  readonly onCreated: (statement: WegAnnualStatementDto) => void;
  readonly onSettled: () => void;
  readonly newKey?: () => string;
}) {
  const [adding, setAdding] = useState(false);
  const list = useQuery({ queryKey: props.reads.listKey, queryFn: ({ signal }) => props.reads.list(signal) });
  const canAdd = props.weg.status === 'ACTIVE' && props.membership.status === 'ACTIVE';
  const items = list.status === 'success' ? list.data.items : [];
  return (
    <section aria-labelledby="weg-abrechnungen" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="weg-abrechnungen" className="text-section font-semibold">
        Jahresabrechnung
      </h2>
      {list.status === 'pending' ? (
        <LoadingState label="Jahresabrechnungen werden geladen …" />
      ) : list.status === 'error' ? (
        <ReadProblem error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <Notice tone="info">Für diese Mitgliedschaft ist noch keine Jahresabrechnung erfasst.</Notice>
      ) : (
        <StatementTable items={items} weg={props.weg} href={(id) => props.hrefs.statement(props.weg.wegId, props.membership.membershipId, id)} />
      )}
      {canAdd &&
        list.status === 'success' &&
        (adding ? (
          <StatementFormPanel
            mode={{ kind: 'create' }}
            weg={props.weg}
            initial={EMPTY_STATEMENT_FORM}
            statements={items}
            readStatement={props.reads.one}
            create={props.create}
            newKey={props.newKey ?? newIdempotencyKey}
            onCreated={(statement) => {
              props.onSettled();
              setAdding(false);
              props.onCreated(statement);
            }}
            onSettled={props.onSettled}
            onClose={() => setAdding(false)}
          />
        ) : (
          <div>
            <button type="button" className={secondaryButtonClass} onClick={() => setAdding(true)}>
              Jahresabrechnung erfassen
            </button>
          </div>
        ))}
    </section>
  );
}

function Cell({ label, children, align }: { readonly label: string; readonly children: ReactNode; readonly align?: 'right' }) {
  return (
    <td className={`p-3 max-sm:flex max-sm:justify-between max-sm:gap-4 max-sm:p-1 ${align === 'right' ? 'text-right' : ''}`}>
      <span className="text-label text-muted sm:hidden">{label}</span>
      <span>{children}</span>
    </td>
  );
}

/** Rule 7's columns; cards below `sm` (edge case 9). */
function StatementTable(props: { readonly items: readonly WegAnnualStatementListItemDto[]; readonly weg: WegDto; readonly href: (id: string) => string }) {
  const head = (text: string, align?: 'right') => (
    <th scope="col" className={`p-3 ${align === 'right' ? 'text-right' : ''}`}>
      {text}
    </th>
  );
  return (
    <table className="w-full text-left max-sm:block">
      <caption className="sr-only">Jahresabrechnungen der Mitgliedschaft</caption>
      <thead className="border-b border-border text-label text-muted max-sm:sr-only">
        <tr>
          {head('Wirtschaftsjahr')}
          {head('Zeitraum')}
          {head('Status')}
          {head('Abrechnungsspitze', 'right')}
          {head('Hinweise', 'right')}
        </tr>
      </thead>
      <tbody className="divide-y divide-border max-sm:block">
        {props.items.map((s) => (
          <tr key={s.statementId} className="max-sm:block max-sm:py-2">
            <Cell label="Wirtschaftsjahr">
              <Link href={props.href(s.statementId)}>{`${s.financialYear} (${yearPeriodText(s.financialYear, props.weg.financialYearStartMonth)})`}</Link>
            </Cell>
            <Cell label="Zeitraum">{periodText(s.periodFrom, s.periodUntil)}</Cell>
            <Cell label="Status">
              <Badge label={statementStatusLabel(s.status)} />
            </Cell>
            <Cell label="Abrechnungsspitze" align="right">
              <PeakText money={s.settlementPeak} />
            </Cell>
            <Cell label="Hinweise" align="right">
              <span className="tabular-nums">{s.flags.length}</span>
            </Cell>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
