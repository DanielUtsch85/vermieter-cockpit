import { useQuery, type QueryKey } from '@tanstack/react-query';
import { WithDraftBase } from '../forms/draft-base';
import { useState } from 'react';
import { ifMatchForVersion, newIdempotencyKey } from '../../api/client';
import type { PageDto } from '../../api/transactions';
import type { CreateWegEconomicPlanInputDto, VoidWegInputDto, WegDto, WegEconomicPlanDto, WegMembershipDto } from '../../api/wegs';
import { versionMoved } from '../../weg/weg-draft';
import { Badge } from '../Badge';
import { VoidAction } from '../forms/command-parts';
import { DataRow, OptionalText, TextList } from '../forms/form-parts';
import { DateText, MoneyText } from '../format';
import { LoadingState, Notice, ReadProblem, secondaryButtonClass } from '../states';
import { groupText, planFlagText, wegRefusalText, wegStatusLabel, yearPeriodText } from './weg-labels';
import { PlanCreateForm } from './WegPlanCreate';
import type { WegHrefs } from './WegLinks';

export interface PlanCommands {
  readonly create: (body: CreateWegEconomicPlanInputDto, key: string) => Promise<WegEconomicPlanDto>;
  readonly void: (economicPlanId: string, body: VoidWegInputDto, ifMatch: string) => Promise<WegEconomicPlanDto>;
}

/** The source of the derived components (rule 6), verbatim. */
export const DERIVED_SOURCE = 'aus dem Wirtschaftsplan abgeleitet';

/**
 * The tab „Wirtschaftsplan“ (weg.md amendment of 2026-12-24, VC-X-127 rule 6) for the chosen membership: its plans by
 * `effectiveFrom` with the printed figures, the derived components as the backend sends them (never computed here,
 * ui-guide.md §12) and every flag with its details; „Wirtschaftsplan erfassen“ and per plan „Ungültig setzen“. No plan is
 * corrected, and nothing here creates a booking (ui-guide.md §6.10).
 */
export function PlansTab(props: {
  readonly weg: WegDto;
  readonly membership: WegMembershipDto;
  readonly hrefs: WegHrefs;
  readonly plansKey: QueryKey;
  readonly readPlans: (signal: AbortSignal) => Promise<PageDto<WegEconomicPlanDto>>;
  readonly commands: PlanCommands;
  readonly onSettled: () => void;
  readonly newKey?: () => string;
}) {
  const [adding, setAdding] = useState(false);
  const plans = useQuery({ queryKey: props.plansKey, queryFn: ({ signal }) => props.readPlans(signal) });
  const canAdd = props.weg.status === 'ACTIVE' && props.membership.status === 'ACTIVE';
  return (
    <section aria-labelledby="weg-plaene" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <h2 id="weg-plaene" className="text-section font-semibold">
        Wirtschaftsplan
      </h2>
      {plans.status === 'pending' ? (
        <LoadingState label="Wirtschaftspläne werden geladen …" />
      ) : plans.status === 'error' ? (
        <ReadProblem error={plans.error} onRetry={() => void plans.refetch()} />
      ) : plans.data.items.length === 0 ? (
        // ui-guide.md §7.5 (VC-X-168): the empty list names what is missing; its create is the button below.
        <Notice tone="info">Noch kein Wirtschaftsplan für diese Mitgliedschaft.</Notice>
      ) : (
        <ol aria-label="Wirtschaftspläne" className="flex flex-col gap-6">
          {[...plans.data.items]
            .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : a.effectiveFrom > b.effectiveFrom ? 1 : 0))
            .map((plan) => (
              <li key={plan.economicPlanId}>
                <PlanView plan={plan} weg={props.weg} hrefs={props.hrefs} commands={props.commands} onSettled={props.onSettled} />
              </li>
            ))}
        </ol>
      )}
      {canAdd &&
        (adding ? (
          <PlanCreateForm
            weg={props.weg}
            membership={props.membership}
            hrefs={props.hrefs}
            create={props.commands.create}
            newKey={props.newKey ?? newIdempotencyKey}
            onDone={() => {
              props.onSettled();
              setAdding(false);
            }}
            onClose={() => setAdding(false)}
          />
        ) : (
          <div>
            <button type="button" className={secondaryButtonClass} onClick={() => setAdding(true)}>
              Wirtschaftsplan erfassen
            </button>
          </div>
        ))}
    </section>
  );
}

function PlanView(props: {
  readonly plan: WegEconomicPlanDto;
  readonly weg: WegDto;
  readonly hrefs: WegHrefs;
  readonly commands: PlanCommands;
  readonly onSettled: () => void;
}) {
  const { plan } = props;
  const period = yearPeriodText(plan.financialYear, props.weg.financialYearStartMonth);
  const title = `Wirtschaftsjahr ${plan.financialYear} (${period})`;
  return (
    <article aria-label={title} className="flex flex-col gap-3 rounded-card border border-border p-4">
      <h3 className="font-semibold">{title}</h3>
      <dl className="divide-y divide-border">
        <DataRow label="Wirtschaftsjahr">{`${plan.financialYear}: ${period}`}</DataRow>
        <DataRow label="gilt ab">
          <DateText value={plan.effectiveFrom} />
        </DataRow>
        <DataRow label="Beschluss vom">
          <DateText value={plan.resolutionDate} missing="Keine Angabe" />
        </DataRow>
        <DataRow label="Vorschuss fällig am">
          {plan.advanceDueDay === null ? <span className="text-muted">Keine Angabe</span> : `${plan.advanceDueDay}. des Monats`}
        </DataRow>
        <DataRow label="Hausgeld monatlich">
          <MoneyText money={plan.monthlyHausgeld} />
        </DataRow>
        <DataRow label="davon umlagefähig">
          <MoneyText money={plan.components.recoverable} />
          <span className="ml-2 text-label text-muted">{DERIVED_SOURCE}</span>
        </DataRow>
        <DataRow label="davon nicht umlagefähig">
          <MoneyText money={plan.components.nonRecoverable} />
          <span className="ml-2 text-label text-muted">{DERIVED_SOURCE}</span>
        </DataRow>
        <DataRow label="Rücklage monatlich">
          <MoneyText money={plan.monthlyReserveContribution} />
        </DataRow>
        <DataRow label="Umlagefähige Kosten (Jahr, gedruckt)">
          <MoneyText money={plan.recoverableCosts} />
        </DataRow>
        <DataRow label="Nicht umlagefähige Kosten (Jahr, gedruckt)">
          <MoneyText money={plan.nonRecoverableCosts} />
        </DataRow>
        <DataRow label="Einnahmen (Jahr)">
          <MoneyText money={plan.income} missing="Keine Angabe" />
        </DataRow>
        <DataRow label="Zuführung zur Rücklage (Jahr)">
          <MoneyText money={plan.annualReserveContribution} missing="Keine Angabe" />
        </DataRow>
        <DataRow label="Quellen">
          <TextList items={plan.sourceReferences} label="Quellen" />
        </DataRow>
        <DataRow label="Notizen">
          <OptionalText value={plan.notes} />
        </DataRow>
        <DataRow label="Status">
          <Badge label={wegStatusLabel(plan.status)} />
          {plan.status === 'VOID' && plan.voidReason !== null && <span className="ml-2">{`Grund: „${plan.voidReason}“`}</span>}
        </DataRow>
      </dl>
      {plan.costLines.length > 0 && <CostLines plan={plan} />}
      {plan.flags.length > 0 && (
        <div>
          <p className="font-semibold">Hinweise</p>
          <ul aria-label="Hinweise zum Plan" className="flex flex-col gap-1">
            {plan.flags.map((flag, index) => (
              <li key={`${flag.code}-${index}`}>{planFlagText(flag.code, flag.details)}</li>
            ))}
          </ul>
        </div>
      )}
      {plan.status === 'ACTIVE' && (
        // §47.3 rule 6: while the reason is a draft, the plan and the If-Match it started from, not a read in between.
        <WithDraftBase value={plan} ifMatch={ifMatchForVersion(plan.version)}>
          {(base, ifMatch) => (
            <VoidAction
              id={`plan-ungueltig-${base.economicPlanId}`}
              title={`Wirtschaftsplan ${base.financialYear} ungültig setzen?`}
              warning={<p>Ein Wirtschaftsplan wird nicht geändert: ungültig setzen und neu erfassen. Der ungültige Plan bleibt lesbar.</p>}
              send={(reason) => props.commands.void(base.economicPlanId, { reason }, ifMatch).then((after) => versionMoved(base, after))}
              onSettled={props.onSettled}
              hrefs={{ transaction: props.hrefs.transaction }}
              refusalText={wegRefusalText}
            />
          )}
        </WithDraftBase>
      )}
    </article>
  );
}

/** The cost lines as printed (rule 6); scrolls in its own box at 390 px (edge case 9). */
function CostLines({ plan }: { readonly plan: WegEconomicPlanDto }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left">
        <caption className="text-left font-semibold">Kostenzeilen</caption>
        <thead className="border-b border-border text-label text-muted">
          <tr>
            <th scope="col" className="p-2">
              Position
            </th>
            <th scope="col" className="p-2">
              Bezeichnung
            </th>
            <th scope="col" className="p-2">
              Verteilerschlüssel
            </th>
            <th scope="col" className="p-2 text-right">
              Gesamtbetrag
            </th>
            <th scope="col" className="p-2 text-right">
              Anteil der Wohnung
            </th>
            <th scope="col" className="p-2">
              Gruppe
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {plan.costLines.map((line) => (
            <tr key={line.position}>
              <td className="p-2 tabular-nums">{line.position}</td>
              <td className="p-2">{line.description}</td>
              <td className="p-2">{line.allocationKey}</td>
              <td className="p-2 text-right">
                <MoneyText money={line.totalAmount} />
              </td>
              <td className="p-2 text-right">
                <MoneyText money={line.unitShare} />
              </td>
              <td className="p-2">{groupText(line.group)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
