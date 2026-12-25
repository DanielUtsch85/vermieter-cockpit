import { useState } from 'react';
import type { AcquisitionDto } from '../../api/acquisitions';
import type { OwnershipChangeDto, OwnershipChangeInputDto, OwnershipDto, OwnershipsOnDayDto } from '../../api/ownerships';
import { dayBefore } from '../../erwerbe/acquisition-draft';
import type { Loadable } from '../RealmChoice';
import { LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { completenessText, dayText, type RefusalNames } from './acquisition-labels';
import { type AcquisitionNames } from './names';
import { ChangePanel, OwnershipTable, RowActions, type OwnershipHrefs, type RowCommands } from './OwnershipParts';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The rows of this Acquisition among the whole history (rule 5: filtered by `acquisitionId` after every page is read). */
export const rowsOf = (rows: readonly OwnershipDto[], acquisitionId: string): readonly OwnershipDto[] =>
  rows.filter((row) => row.acquisitionId !== null && same(row.acquisitionId, acquisitionId));

function DayBox(props: {
  readonly title: string;
  readonly day: Loadable<OwnershipsOnDayDto>;
  readonly names: AcquisitionNames;
  readonly hrefs: OwnershipHrefs;
  readonly onRetry: () => void;
}) {
  const { day } = props;
  return (
    <section className="flex flex-col gap-2" aria-label={props.title}>
      <h3 className="font-semibold">{props.title}</h3>
      {day.status === 'pending' && <LoadingState label="Eigentum wird geladen …" />}
      {day.status === 'error' && <ReadProblem error={day.error} onRetry={props.onRetry} />}
      {day.status === 'success' && (
        <>
          <p>{`Stichtag ${dayText(day.data.asOf)}: ${completenessText(day.data.completeness)}, Summe der Anteile ${day.data.shareSum}`}</p>
          <OwnershipTable caption={props.title} rows={day.data.items} names={props.names} hrefs={props.hrefs} withAcquisition />
        </>
      )}
    </section>
  );
}

/**
 * The tab „Eigentum“ (acquisition.md amendment of 2026-12-25, VC-X-128 rule 5): this Acquisition's rows (every page of
 * the property's history read, then filtered), the ownership on the day before the transfer and on the transfer day, and
 * on a `DRAFT` „Eigentumswechsel erfassen“ on the transfer date with this `acquisitionId` (mutation 6). Per row „Beenden“
 * and „Ungültig setzen“, the latter never on a `CONFIRMED` Acquisition (mutation 7); a cancelled one is read-only.
 */
export function OwnershipTab(props: {
  readonly acquisition: AcquisitionDto;
  readonly history: Loadable<readonly OwnershipDto[]>;
  readonly eve: Loadable<OwnershipsOnDayDto> | undefined;
  readonly transferDay: Loadable<OwnershipsOnDayDto> | undefined;
  readonly names: AcquisitionNames;
  readonly refusal: RefusalNames;
  readonly hrefs: OwnershipHrefs;
  readonly rowCommands: RowCommands;
  readonly change: (body: OwnershipChangeInputDto, key: string) => Promise<{ readonly changed: boolean; readonly data: OwnershipChangeDto }>;
  readonly onRetry: () => void;
  readonly onSettled: () => void;
  readonly newKey?: (() => string) | undefined;
}) {
  const a = props.acquisition;
  const [changing, setChanging] = useState(false);
  const transfer = a.economicTransferDate;
  const readOnly = a.status === 'CANCELLED';
  return (
    <>
      <section aria-labelledby="erwerb-eigentum" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="erwerb-eigentum" className="text-section font-semibold">
          Eigentumszeilen dieses Erwerbs
        </h2>
        {props.history.status === 'pending' && <LoadingState label="Eigentumszeilen werden geladen …" />}
        {props.history.status === 'error' && <ReadProblem error={props.history.error} onRetry={props.onRetry} />}
        {props.history.status === 'success' && (
          <OwnershipTable
            caption="Eigentumszeilen dieses Erwerbs"
            rows={rowsOf(props.history.data, a.acquisitionId)}
            names={props.names}
            hrefs={props.hrefs}
            withAcquisition={false}
            {...(readOnly
              ? {}
              : {
                  actions: (row: OwnershipDto) => (
                    <RowActions row={row} names={props.names} canVoid={a.status !== 'CONFIRMED'} commands={props.rowCommands} onSettled={props.onSettled} />
                  ),
                })}
          />
        )}
        <p>
          <a href={props.hrefs.ownership()}>Alle Eigentumszeilen des Objekts</a>
        </p>
      </section>
      <section aria-labelledby="erwerb-eigentum-tage" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
        <h2 id="erwerb-eigentum-tage" className="text-section font-semibold">
          Eigentum am Übergang
        </h2>
        {transfer === null || props.eve === undefined || props.transferDay === undefined ? (
          <Notice tone="info">Der Übergang von Besitz, Nutzen und Lasten ist nicht erfasst; zuerst „Übergang erfassen“ im Überblick.</Notice>
        ) : (
          <>
            <DayBox
              title={`Am Tag vor dem Übergang (${dayText(dayBefore(transfer))})`}
              day={props.eve}
              names={props.names}
              hrefs={props.hrefs}
              onRetry={props.onRetry}
            />
            <DayBox title={`Am Übergang (${dayText(transfer)})`} day={props.transferDay} names={props.names} hrefs={props.hrefs} onRetry={props.onRetry} />
            {a.status === 'DRAFT' &&
              props.eve.status === 'success' &&
              (changing ? (
                <ChangePanel
                  id="erwerb-wechsel"
                  effectiveDate={transfer}
                  acquisitionId={a.acquisitionId}
                  closable={props.eve.data.items}
                  preTicked={props.eve.data.items.filter((row) => a.sellerPartyIds.some((id) => same(id, row.ownerPartyId))).map((row) => row.ownershipId)}
                  owners={a.buyerPartyIds}
                  names={props.names}
                  refusal={props.refusal}
                  hrefs={props.hrefs}
                  send={props.change}
                  onDone={() => {
                    setChanging(false);
                    props.onSettled();
                  }}
                  onCancel={() => setChanging(false)}
                  {...(props.newKey === undefined ? {} : { newKey: props.newKey })}
                />
              ) : (
                <div>
                  <button type="button" className={secondaryButtonClass} onClick={() => setChanging(true)}>
                    Eigentumswechsel erfassen
                  </button>
                </div>
              ))}
          </>
        )}
      </section>
    </>
  );
}
