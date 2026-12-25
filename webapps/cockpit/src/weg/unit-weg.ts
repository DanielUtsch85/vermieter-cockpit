import type { DeClient } from '../api/client';
import { listUnitMemberships } from '../api/weg-proposals';
import { listAssessments, listStatements, type WegAnnualStatementListItemDto, type WegSpecialAssessmentListItemDto } from '../api/weg-statements';
import { getWeg, listPlans, type WegDto, type WegEconomicPlanDto, type WegMembershipDto } from '../api/wegs';

/**
 * What a booking's split editor knows of one Wohnung's WEG (weg.md amendment of 2026-12-24, VC-X-127 rule 11): its
 * memberships (`GET /property-references/{id}/weg-memberships`), each with its WEG (the name), its Jahresabrechnungen and
 * its Sonderumlagen as the backend lists them. Nothing is computed: the choices filter by the status the backend sent.
 */
export interface UnitWegEntry {
  readonly membership: WegMembershipDto;
  /** Undefined where the WEG could not be read: the choice then names it by its id. */
  readonly weg: WegDto | undefined;
  readonly statements: readonly WegAnnualStatementListItemDto[];
  readonly assessments: readonly WegSpecialAssessmentListItemDto[];
}

export interface UnitWeg {
  readonly propertyReferenceId: string;
  readonly entries: readonly UnitWegEntry[];
}

/** Reads a Wohnung's memberships, then each membership's WEG, statements and assessments (one read per WEG). */
export async function loadUnitWeg(client: DeClient, propertyReferenceId: string, signal?: AbortSignal): Promise<UnitWeg> {
  const memberships = (await listUnitMemberships(client, propertyReferenceId, signal)).items;
  const wegIds = [...new Set(memberships.map((m) => m.wegId.toLowerCase()))];
  const wegs = new Map(
    await Promise.all(
      wegIds.map(
        async (id) =>
          [
            id,
            await getWeg(client, id, signal).then(
              (read) => read.data,
              () => undefined,
            ),
          ] as const,
      ),
    ),
  );
  const entries = await Promise.all(
    memberships.map(async (membership) => {
      const [statements, assessments] = await Promise.all([
        listStatements(client, membership.membershipId, signal),
        listAssessments(client, membership.membershipId, signal),
      ]);
      return { membership, weg: wegs.get(membership.wegId.toLowerCase()), statements: statements.items, assessments: assessments.items };
    }),
  );
  return { propertyReferenceId, entries };
}

/** The plans of the membership a Hausgeld proposal names: its origin („aus dem Wirtschaftsplan vom …“) comes from them. */
export const loadPlans = async (client: DeClient, membershipId: string, signal?: AbortSignal): Promise<readonly WegEconomicPlanDto[]> =>
  (await listPlans(client, membershipId, signal)).items;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The WEG's name, „WEG {id}“ where it is not known. */
export const wegName = (entry: UnitWegEntry): string => entry.weg?.displayName ?? `WEG ${entry.membership.wegId.slice(0, 8)}`;

/** A choice of the split editor: the id, its text, and where it lives in the area „WEG“ (for the link). */
export interface WegChoice {
  readonly id: string;
  readonly text: string;
  readonly status: string;
  readonly wegId: string;
  readonly membershipId: string;
}

const STATEMENT_STATUS: Readonly<Record<string, string>> = { DRAFT: 'Entwurf', SUPERSEDED: 'ersetzt', VOID: 'ungültig' };
const ASSESSMENT_STATUS: Readonly<Record<string, string>> = { SETTLED: 'beglichen', VOID: 'ungültig' };
const suffix = (table: Readonly<Record<string, string>>, status: string) => (Object.hasOwn(table, status) ? ` · ${table[status] ?? status}` : '');

/** „Jahresabrechnung {Jahr} ({WEG})“ (rule 11); a statement no longer offered names its status. */
export function statementChoices(unit: UnitWeg): readonly WegChoice[] {
  return unit.entries.flatMap((entry) =>
    entry.statements.map((s) => ({
      id: s.statementId,
      text: `Jahresabrechnung ${s.financialYear} (${wegName(entry)})${suffix(STATEMENT_STATUS, s.status)}`,
      status: s.status,
      wegId: entry.membership.wegId,
      membershipId: entry.membership.membershipId,
    })),
  );
}

/** „Sonderumlage {Beschreibung} ({WEG})“; a `SETTLED` one stays choosable (rule 11: every one that is not `VOID`). */
export function assessmentChoices(unit: UnitWeg): readonly WegChoice[] {
  return unit.entries.flatMap((entry) =>
    entry.assessments.map((a) => ({
      id: a.assessmentId,
      text: `Sonderumlage ${a.description} (${wegName(entry)})${suffix(ASSESSMENT_STATUS, a.status)}`,
      status: a.status,
      wegId: entry.membership.wegId,
      membershipId: entry.membership.membershipId,
    })),
  );
}

/** The statements a split may name: `CONFIRMED` only (§51: a `SUPERSEDED` one is `STATEMENT_NOT_CURRENT`; mutation 6). */
export const choosableStatements = (unit: UnitWeg): readonly WegChoice[] => statementChoices(unit).filter((s) => s.status === 'CONFIRMED');

/** The assessments a split may name: every one that is not `VOID` (§51A: `ASSESSMENT_NOT_ACTIVE`). */
export const choosableAssessments = (unit: UnitWeg): readonly WegChoice[] => assessmentChoices(unit).filter((a) => a.status !== 'VOID');

export const findChoice = (choices: readonly WegChoice[], id: string): WegChoice | undefined => choices.find((c) => same(c.id, id));

/** The membership of the Wohnung by its id (the link of `NO_ECONOMIC_PLAN`). */
export const findMembership = (unit: UnitWeg, membershipId: string): UnitWegEntry | undefined =>
  unit.entries.find((entry) => same(entry.membership.membershipId, membershipId));
