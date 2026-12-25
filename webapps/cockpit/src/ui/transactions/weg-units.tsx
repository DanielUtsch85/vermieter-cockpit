import { useQuery, type QueryKey } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import type { UnitWeg } from '../../weg/unit-weg';
import type { Loadable } from '../RealmChoice';

/**
 * The WEG of the Wohnungen a booking names (weg.md amendment of 2026-12-24, VC-X-127 rule 11): read where it is needed,
 * once per Wohnung and page (TanStack Query by its key), by the split editor's rows, the two proposals and the detail.
 * Without the provider (outside the Buchungen area) a stored Jahresabrechnung or Sonderumlage is kept, never chosen.
 */
export interface WegUnitSource {
  readonly key: (propertyReferenceId: string) => QueryKey;
  readonly load: (propertyReferenceId: string, signal: AbortSignal) => Promise<UnitWeg>;
  /** The pages of the area „WEG“ a choice, a proposal or a refusal links to. */
  readonly hrefs: {
    readonly area: string;
    readonly statement: (wegId: string, membershipId: string, statementId: string) => string;
    readonly assessment: (wegId: string, membershipId: string, assessmentId: string) => string;
    readonly plans: (wegId: string, membershipId: string) => string;
    readonly transaction: (transactionId: string) => string;
  };
}

export const WegUnitsContext = createContext<WegUnitSource | undefined>(undefined);

export const useWegUnits = (): WegUnitSource | undefined => useContext(WegUnitsContext);

/** The read behind `useUnitWeg`, used only inside the provider (which sits inside the page's QueryClientProvider). */
function useUnitQuery(source: WegUnitSource, id: string): Loadable<UnitWeg> | undefined {
  const query = useQuery({ queryKey: source.key(id), queryFn: ({ signal }) => source.load(id, signal), enabled: id !== '' });
  return id === '' ? undefined : query;
}

/**
 * The WEG of one Wohnung; undefined without a Wohnung (nothing is read then) and without the provider. Whether there is
 * a provider never changes for a mounted component, so the read is either always or never part of its hooks.
 */
export function useUnitWeg(propertyReferenceId: string | undefined): Loadable<UnitWeg> | undefined {
  const source = useWegUnits();
  return source === undefined ? undefined : useUnitQuery(source, propertyReferenceId ?? '');
}
