import type { LoanPaymentProposalDto } from '../api/loan-figures';
import { formatBusinessDate } from '../format/dates';
import { formatMoney } from '../format/money';
import { compareCents, decimalToCents, decimalToInput } from '../transactions/split-amount';
import { MAX_SPLITS, type DraftRow } from '../transactions/split-draft';

/**
 * The payment proposal of the plan (Finanzierung F3, Issue #409; api-design.md §41.5, ui-guide.md §6.8): what it puts
 * into the split editor's draft and how its source and flags read in German. Pure functions; the proposal is the
 * backend's, the browser adds nothing up (§5.2) and never saves or confirms by itself (§6.8: „keine unbeaufsichtigte
 * Split-/Confirm-Kette“).
 */

/**
 * The draft rows of a proposal: each proposed split (`LOAN_INTEREST`, `LOAN_PRINCIPAL`) with its Loan, and `unallocated`
 * as its own row without a category and without a reference, so the rest stays visible and is assigned by the user (as
 * the rent proposal does). Undefined when the proposal is for another amount than the Transaction's (then it would not
 * cover it), or when it has nothing to take over.
 */
export function draftFromLoanProposal(
  proposal: LoanPaymentProposalDto,
  transactionAmount: { readonly amount: string; readonly currency: string },
  newKey: () => string,
): DraftRow[] | undefined {
  const paid = decimalToCents(proposal.amount.amount);
  const total = decimalToCents(transactionAmount.amount);
  if (paid === undefined || total === undefined || compareCents(paid, total) !== 0 || proposal.amount.currency !== transactionAmount.currency) return undefined;
  const rows: DraftRow[] = proposal.splits.map((split) => ({
    key: newKey(),
    amount: decimalToInput(split.amount.amount) ?? split.amount.amount,
    financialCategoryCode: split.financialCategoryCode,
    reference: { kind: 'loan', loanId: split.loanId },
    kept: undefined,
    description: '',
  }));
  const rest = decimalToCents(proposal.unallocated.amount);
  if (rest === undefined) return undefined;
  if (compareCents(rest, '0') !== 0) {
    rows.push({
      key: newKey(),
      amount: decimalToInput(proposal.unallocated.amount) ?? proposal.unallocated.amount,
      financialCategoryCode: '',
      reference: { kind: 'none' },
      kept: undefined,
      description: '',
    });
  }
  return rows.length === 0 || rows.length > MAX_SPLITS ? undefined : rows;
}

const has = <T>(table: Readonly<Record<string, T>>, code: string): T | undefined => (Object.hasOwn(table, code) ? table[code] : undefined);

/** The bank formats of the purpose text (§58O question 12 (a), `LOAN_PURPOSE_FORMATS`); an unknown one by its name. */
const PURPOSE_FORMATS: Readonly<Record<string, string>> = {
  BBBANK_LOAN_DEBIT: 'Darlehenslastschrift der BBBank',
};

export const purposeFormatText = (format: string): string => has(PURPOSE_FORMATS, format) ?? `Format ${format}`;

/** Where the proposed split comes from (§41.5 `source`); an unknown source keeps its code (§7.4). */
export function sourceText(source: string, purposeFormat: string | null): string {
  if (source === 'PURPOSE_TEXT') {
    return `Aus dem Verwendungszweck der Buchung${purposeFormat === null ? '' : ` (${purposeFormatText(purposeFormat)})`}: die Bank nennt Zinsen und Tilgung.`;
  }
  if (source === 'SCHEDULE') return 'Aus dem Tilgungsplan (Plan aus Konditionen): der Verwendungszweck nennt keine lesbare Aufteilung.';
  return `Unbekannte Herkunft des Vorschlags (${source}).`;
}

const money = (value: unknown): string => {
  if (typeof value !== 'object' || value === null) return 'unbekannt';
  const { amount, currency } = value as { amount?: unknown; currency?: unknown };
  if (typeof amount !== 'string' || typeof currency !== 'string') return 'unbekannt';
  return formatMoney({ amount, currency }) ?? `${amount} ${currency}`;
};

const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null && Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined;

const split = (value: unknown): string => `Zinsen ${money(field(value, 'interest'))}, Tilgung ${money(field(value, 'principal'))}`;

/** A flag of the proposal as the API sends it; its code may be one this cockpit does not know yet. */
export interface ProposalFlagLike {
  readonly code: string;
  readonly details?: unknown;
}

/**
 * Every flag of §41.5 in German, with the amounts it names; an unknown code with its code, never dropped (§7.4).
 * `entryPayment` is the rate of the matched plan entry, named beside a difference.
 */
export function proposalFlagText(
  flag: ProposalFlagLike,
  entryPayment: { readonly amount: string; readonly currency: string },
): { text: string; known: boolean } {
  switch (flag.code) {
    case 'AMOUNT_DIFFERS_FROM_SCHEDULE': {
      const difference = field(flag.details, 'difference');
      const amount = field(difference, 'amount');
      const under = typeof amount === 'string' && amount.startsWith('-');
      const size = under ? money({ ...(difference as object), amount: amount.slice(1) }) : money(difference);
      return {
        text: `Die Zahlung liegt ${size} ${under ? 'unter' : 'über'} der Rate laut Plan (${money(entryPayment)}); die Tilgung nimmt die Differenz auf. Das kann eine geänderte Rate oder eine zusätzliche Tilgung sein.`,
        known: true,
      };
    }
    case 'AMOUNT_BELOW_INTEREST':
      return { text: 'Die Zahlung deckt die Zinsen des Planeintrags nicht; vorgeschlagen sind Zinsen in Höhe der Zahlung, keine Tilgung.', known: true };
    case 'REST_NOT_PLANNED':
      return {
        text: 'Der Planeintrag sieht nur Zinsen vor (tilgungsfrei); der Rest der Zahlung ist nicht verplant und bleibt als nicht zugeordneter Rest stehen.',
        known: true,
      };
    case 'ALREADY_SPLIT':
      return { text: 'Die Buchung ist schon aufgeteilt; der Vorschlag beachtet die gespeicherte Aufteilung nicht.', known: true };
    case 'PURPOSE_SPLIT_NOT_MATCHING': {
      const format = field(flag.details, 'format');
      const stated = field(flag.details, 'stated');
      const named = typeof format === 'string' ? purposeFormatText(format) : 'ein bekanntes Format';
      const what =
        stated === null || stated === undefined ? 'nennt aber keine lesbare Aufteilung' : `nennt ${split(stated)}, das ergibt nicht den Betrag der Zahlung`;
      return { text: `Der Verwendungszweck passt zu ${named}, ${what}. Vorgeschlagen ist die Aufteilung laut Plan.`, known: true };
    }
    case 'SPLIT_DIFFERS_FROM_SCHEDULE':
      return {
        text: `Die Aufteilung laut Verwendungszweck (${split(field(flag.details, 'purposeText'))}) weicht vom Plan ab (${split(field(flag.details, 'schedule'))}). Vorgeschlagen ist die Aufteilung laut Verwendungszweck.`,
        known: true,
      };
    default:
      return { text: `Hinweis des Servers ohne deutsche Beschreibung (${flag.code}).`, known: false };
  }
}

/** The matched plan entry (§41.5 `scheduleEntry`): „Nr. 2 · 28.02.2027“, as the tab „Plan“ names its entries. */
export const entryText = (entry: { readonly number: number; readonly paymentDate: string }): string =>
  `Nr. ${entry.number} · ${formatBusinessDate(entry.paymentDate) ?? entry.paymentDate}`;
