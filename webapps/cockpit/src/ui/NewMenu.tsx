import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { AREAS, MENU_AREAS, areaPath, newAcquisitionPath, newDepositPath, newLoanPath, newWegPath, type Area, type AreaId } from '../routing';
import { Link } from './Link';
import { secondaryButtonClass } from './states';

/** The hint below the entries, verbatim (Entscheidung des Projektinhabers, 2027-01-01, point 1). */
export const NEW_MENU_MRE_HINT = 'Mieter, Objekte und Wohnungen pflegen Sie in MRE.';

export interface NewMenuEntry {
  /** The link's text. */
  readonly text: string;
  /** Who the entry is for, where the decision names it („Person (Bank, Verwalter, Darlehensnehmer)“). */
  readonly note?: string;
  readonly area: Area;
  readonly href: string;
}

const areaOf = (id: AreaId): Area => {
  const area = AREAS.find((candidate) => candidate.id === id);
  if (area === undefined) throw new Error(`area ${id} missing`);
  return area;
};

/**
 * The entries of „Neu“ (ui-guide.md §3.4; Entscheidung des Projektinhabers, 2027-01-01, point 1, VC-X-166), in the
 * decision's order, each linked to the create page that exists. Where a create needs a context, the entry links to
 * the place where it starts: „Person“ to „Darlehen anlegen“ (its „Person anlegen“) until the person page (VC-X-167),
 * „Wirtschaftsplan“ to the WEGs (a plan belongs to a membership of a WEG), „Ausgabe einordnen“ to „Steuern“ (an item is
 * classified in its tax-year view). An entry of an area that is not in the navigation is left out, never greyed out:
 * the same test as the menu (`MENU_AREAS`, ui-guide.md §3.1).
 */
export function newMenuEntries(realmId: string, menuAreas: readonly Area[] = MENU_AREAS): readonly NewMenuEntry[] {
  const entries: readonly NewMenuEntry[] = [
    { text: 'Darlehen anlegen', area: areaOf('finanzierung'), href: newLoanPath(realmId) },
    { text: 'Person anlegen (über Darlehen)', note: 'Bank, Verwalter, Darlehensnehmer', area: areaOf('finanzierung'), href: newLoanPath(realmId) },
    { text: 'Kaution anlegen', area: areaOf('kautionen'), href: newDepositPath(realmId) },
    { text: 'WEG anlegen', area: areaOf('weg'), href: newWegPath(realmId) },
    { text: 'Wirtschaftsplan anlegen (über WEG)', area: areaOf('weg'), href: areaPath(realmId, areaOf('weg')) },
    { text: 'Erwerb anlegen', area: areaOf('erwerbe'), href: newAcquisitionPath(realmId) },
    { text: 'Ausgabe einordnen (über Steuerjahr)', area: areaOf('steuern'), href: areaPath(realmId, areaOf('steuern')) },
  ];
  const shown = new Set(menuAreas.map((area) => area.id));
  return entries.filter((entry) => shown.has(entry.area.id));
}

/**
 * „Neu“ in the shell's head (VC-X-166): a disclosure button that shows the list of things to create, with their area,
 * and the MRE hint below. Only links, no form. It closes with Escape (the focus returns to the button), with the
 * choice of an entry, with a click outside and when the focus moves on past it. From `sm` the list opens under the
 * button; below it spans the head (which is `relative`), so nothing scrolls sideways at 390 px (ui-guide.md §4.2).
 */
export function NewMenu(props: { readonly realmId: string; readonly menuAreas?: readonly Area[] }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const entries = newMenuEntries(props.realmId, props.menuAreas);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && box.current?.contains(event.target) !== true) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const closeOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || !open) return;
    setOpen(false);
    button.current?.focus();
  };
  const closeOnChoice = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest('a') !== null) setOpen(false);
  };

  return (
    <div
      ref={box}
      className="sm:relative"
      onKeyDown={closeOnEscape}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={secondaryButtonClass}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((shown) => !shown)}
      >
        Neu
      </button>
      {/* A click on a link closes the list (Enter on a link is a click too). */}
      <div
        id={panelId}
        hidden={!open}
        onClick={closeOnChoice}
        className="absolute left-4 right-4 z-10 mt-2 rounded-card border border-border bg-surface p-4 shadow-md sm:left-auto sm:right-0 sm:w-80"
      >
        <ul className="flex flex-col gap-1">
          {entries.map((entry) => (
            <li key={entry.text} className="flex min-h-touch flex-col justify-center">
              <Link href={entry.href}>{entry.text}</Link>
              <span className="text-label text-muted">{entry.note === undefined ? entry.area.label : `${entry.area.label} · ${entry.note}`}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 border-t border-border pt-3 text-label text-muted">{NEW_MENU_MRE_HINT}</p>
      </div>
    </div>
  );
}
