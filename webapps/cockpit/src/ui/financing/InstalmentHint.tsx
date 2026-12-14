import type { LoanPaymentsDto } from '../../api/loan-figures';
import { formatBusinessDate } from '../../format/dates';

/**
 * §58Y Part C and ui-guide §6.8 (VC-X-99 P9; Entscheidung des Projektinhabers, 2026-12-14, question 8: „der Text wie
 * vorgeschlagen, neutral, ohne Fehlerfarbe, nichts auf der Übersicht“): one line under „Zahlungen {Jahr}“ when the
 * interest instalments booked do not match the plan. Informative: no figure changes, nothing is refused.
 */
export function instalmentHintText(i: LoanPaymentsDto['instalments']): string | undefined {
  if (i.status === 'AS_PLANNED' || i.status === 'NO_SCHEDULE') return undefined;
  const date = (value: string | undefined) => (value === undefined ? '?' : (formatBusinessDate(value) ?? value));
  const extraCount = i.extra.reduce((sum, e) => sum + e.transactionIds.length, 0);
  const total = i.booked + extraCount + i.ambiguous.length;
  const counted = total <= i.expected && extraCount === 0 && i.ambiguous.length === 0 ? `${i.booked} von ${i.expected}` : `${total} für ${i.expected}`;
  const parts = [
    ...(i.missing.length > 0 ? [`fehlt: ${i.missing.map(date).join(', ')}`] : []),
    ...(i.extra.length > 0 ? [`doppelt: ${i.extra.map((e) => date(e.paymentDate)).join(', ')}`] : []),
    ...i.ambiguous.map((a) => `unklar: ${date(a.bookingDate)} zwischen ${date(a.paymentDates[0])} und ${date(a.paymentDates[1])}`),
  ];
  return `Zinsraten: ${counted} laut Plan gebucht (${parts.join('; ')}). Bitte prüfen.`;
}

export function InstalmentHint({ instalments }: { readonly instalments: LoanPaymentsDto['instalments'] }) {
  const text = instalmentHintText(instalments);
  return text === undefined ? null : <p className="text-label">{text}</p>;
}
