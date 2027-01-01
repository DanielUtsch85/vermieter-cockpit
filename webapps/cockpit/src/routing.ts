/**
 * The cockpit's URLs. The chosen Realm is part of the path (mre-integration.md §47.2 point 3: in the interface's URL,
 * not in `localStorage`), so a link is reproducible and a Realm change is a page load of another URL (ui-guide.md §11:
 * in version 1 a full reload clears the previous Realm's data). No token, IBAN or free text ever goes into a URL (§3.2).
 *
 *   /cockpit/                      Realm choice
 *   /cockpit/r/<realmId>/          Übersicht
 *   /cockpit/r/<realmId>/<area>    one of the version-1 areas (ui-guide.md §3.1)
 *   /cockpit/r/<realmId>/buchungen/<transactionId>   one Transaction (step 2; a stable DE id, ui-guide.md §3.2)
 *   /cockpit/r/<realmId>/import/<importBatchId>      one import's result and review items (step 5)
 *   /cockpit/r/<realmId>/mieten                 „Mieten“: the „Monatsübersicht“ of the current month (api-design.md §37.10)
 *   /cockpit/r/<realmId>/mieten/abgleich        „Abgleich“: suggestions and the list of rent reconciliations (step 6)
 *   /cockpit/r/<realmId>/mieten/<reconciliationId>                   one rent reconciliation (step 6)
 *   /cockpit/r/<realmId>/mieten/termin/<mreTenantId>/<mreRentTerm>   the coverage of one MRE rent term (step 6)
 *   /cockpit/r/<realmId>/mieten/monat/<YYYY-MM>   „Monatsübersicht“, every rent term of a month (Issue #440)
 *   /cockpit/r/<realmId>/mieter                 „Mieter“: the Tenants of MRE, read-only (`?stand=`; api-design.md §37.10)
 *   /cockpit/r/<realmId>/mieter/<mreTenantId>   one Tenant with its lease, contacts and rent history (§37.10)
 *   /cockpit/r/<realmId>/objekte                „Objekte“: the properties of MRE (`?art=offen`; api-design.md §37.10, §37.11)
 *   /cockpit/r/<realmId>/objekte/<mrePropertyId>  one property with its occupancy history and „Bearbeiten“ (§37.10, §37.11)
 *   /cockpit/r/<realmId>/kautionen               „Kautionen“: the security deposits (api-design.md §47 amendment of 2026-12-23, VC-X-125)
 *   /cockpit/r/<realmId>/kautionen/neu           „Kaution anlegen“ (`?mieter=<mreTenantId>` preselects the Tenant)
 *   /cockpit/r/<realmId>/kautionen/<depositId>   one security deposit
 *   /cockpit/r/<realmId>/weg                     „WEG“: the WEGs (weg.md amendment of 2026-12-24, VC-X-127)
 *   /cockpit/r/<realmId>/weg/neu                 „WEG anlegen“
 *   /cockpit/r/<realmId>/weg/<wegId>             one WEG, tab „Mitgliedschaften“ (also `…/mitgliedschaften`; `?mitgliedschaft=` chooses the Wohnung)
 *   /cockpit/r/<realmId>/weg/<wegId>/wirtschaftsplan  its tab „Wirtschaftsplan“ (also `…/jahresabrechnung`, `…/sonderumlagen`)
 *   /cockpit/r/<realmId>/weg/<wegId>/jahresabrechnung/<statementId>  one Jahresabrechnung (code PR 2)
 *   /cockpit/r/<realmId>/weg/<wegId>/sonderumlagen/<assessmentId>    one Sonderumlage (code PR 2)
 *   /cockpit/r/<realmId>/erwerbe                 „Erwerbe“: the Acquisitions (acquisition.md amendment of 2026-12-25, VC-X-128)
 *   /cockpit/r/<realmId>/erwerbe/neu             „Erwerb anlegen“
 *   /cockpit/r/<realmId>/erwerbe/<acquisitionId> one Acquisition, tab „Überblick“ (also `…/ueberblick`; `…/eigentum`, `…/kosten`,
 *                                                `…/aufteilung` and `…/verteilung` its other tabs)
 *   /cockpit/r/<realmId>/erwerbe/eigentum/<propertyReferenceId>  the ownership of a property (`?stichtag=`, rule 6)
 *   /cockpit/r/<realmId>/steuern                 „Steuern“: the choice of a property and a year (taxation.md amendment of 2026-12-25, VC-X-131)
 *   /cockpit/r/<realmId>/steuern/<propertyReferenceId>/<year>  the tax-year view at the property level (`?eigentuemer=<partyId>`
 *                                                the owner level)
 *   /cockpit/r/<realmId>/steuern/erwerbe/<acquisitionId>  the 15 % check of an Acquisition (code PR 3, rule 9)
 *   /cockpit/r/<realmId>/einrichtung/konto     „Konto anlegen“, a sub-page of the overview (Issue #365)
 *   /cockpit/r/<realmId>/einrichtung/objekte   „Objekte verknüpfen“, a sub-page of the overview (Issue #365)
 *   /cockpit/r/<realmId>/finanzierung/neu                    „Darlehen anlegen“ (Issue #409, step F1)
 *   /cockpit/r/<realmId>/finanzierung/<loanId>               one Loan, tab „Überblick“ (ui-guide.md §6.8)
 *   /cockpit/r/<realmId>/finanzierung/<loanId>/konditionen   its tab „Konditionen“
 *   /cockpit/r/<realmId>/finanzierung/<loanId>/zuordnung     its tab „Zuordnung“
 *   /cockpit/r/<realmId>/finanzierung/<loanId>/plan          its tab „Plan“ (step F2)
 *   /cockpit/r/<realmId>/finanzierung/<loanId>/zahlungen     its tab „Zahlungen“ (`?jahr=`, step F2)
 *   /cockpit/r/<realmId>/finanzierung/<loanId>/bankbestaetigungen  its tab „Bankbestätigungen“ (step F2)
 *   /cockpit/r/<realmId>/personen[/neu|/<partyId>]  „Personen“ (`?name=&partyType=&status=`), „Person anlegen“, one Party (§19.2)
 *
 * The list's filters and page are the search part of the area's URL (transactions/list-params.ts).
 * The paths under `…/mietabgleich`, the area's name until §37.10, are forwarded to `…/mieten` (`forwardedPath`).
 * „Alle Zeilen“ of an import's row table is `?zeilen=alle` of the import's URL (imports/row-view.ts).
 */
import { pageLoad } from './navigation';
import { guardedPageLoad } from './ui/forms/draft-guard';

export const BASE_PATH = '/cockpit/';

export type AreaId =
  'uebersicht' | 'buchungen' | 'import' | 'mieten' | 'mieter' | 'objekte' | 'finanzierung' | 'personen' | 'kautionen' | 'weg' | 'erwerbe' | 'steuern';

export interface Area {
  readonly id: AreaId;
  readonly label: string;
  /** The path segment after the Realm; empty for the overview. */
  readonly segment: string;
  /**
   * What the area offers, as the overview says it; undefined for the overview itself. Every area of version 1 is built,
   * so no area names a step of the Durchstich any more (Issue #352 des Projektinhabers, 2026-11-12, point 2).
   */
  readonly available?: string;
  /**
   * `false`: the area answers its URLs but has no menu entry and is not listed on the overview yet (ui-guide.md §3:
   * „Menüpunkte für P1 erscheinen erst, wenn ihr Bereich fertig ist“). No area is hidden today: „Steuern“ was until its
   * code PR 3 (VC-X-131 rule 1, decided question 2), „Erwerbe“ until its code PR 3 (VC-X-128 rule 1, decided question 2),
   * „Kautionen“ until its second code PR (VC-X-125, decided question 1).
   */
  readonly menu?: false;
}

/**
 * Version 1: the P0 areas and the overview as working navigation (ui-guide.md §3.1, decision of 30.10.2026). The P1
 * areas follow in the order of §3.1, each when it is done: „Finanzierung“ with step F1 of Issue #409.
 */
export const AREAS: readonly Area[] = [
  { id: 'uebersicht', label: 'Übersicht', segment: '' },
  {
    id: 'buchungen',
    label: 'Buchungen',
    segment: 'buchungen',
    available: 'Liste mit Filtern, Detail, Aufteilung, Bestätigen, Korrigieren und Stornieren',
  },
  { id: 'import', label: 'Import', segment: 'import', available: 'Datei und Konto wählen, Import ausführen, Ergebnis und Klärfälle' },
  {
    id: 'mieten',
    label: 'Mieten',
    segment: 'mieten',
    available:
      'Monatsübersicht; Abgleich: Vorschläge ermitteln und prüfen, Zuordnung bestätigen, an MRE übertragen, aufheben und aus MRE entfernen; Abdeckung je Termin',
  },
  // api-design.md §37.10 rule 1 (Entscheidung des Projektinhabers, 2026-12-12, decision 2): after „Mieten“, as in MRE.
  { id: 'mieter', label: 'Mieter', segment: 'mieter', available: 'Liste und Detail aus MRE, lesend, mit Vertrag, Kontakt und Mietgeschichte' },
  { id: 'objekte', label: 'Objekte', segment: 'objekte', available: 'Liste und Detail aus MRE mit Belegung und Verknüpfung, bearbeiten über das DE-Backend' },
  {
    id: 'finanzierung',
    label: 'Finanzierung',
    segment: 'finanzierung',
    available: 'Darlehen anlegen und lesen, Konditionen erfassen, Zuordnung zu Objekten',
  },
  // api-design §19.2 rule 3 (VC-X-167; Entscheidung des Projektinhabers, 2027-01-01, question 5): directly after „Finanzierung“.
  { id: 'personen', label: 'Personen', segment: 'personen', available: 'Personen und Organisationen mit Verwendung: anlegen, umbenennen, ungültig setzen' },
  // VC-X-125 rule 1: after „Finanzierung“; in the menu since its second code PR, with the split editor (decided question 1).
  {
    id: 'kautionen',
    label: 'Kautionen',
    segment: 'kautionen',
    available: 'Kautionen anlegen, lesen, korrigieren, abschließen, wiedereröffnen und ungültig setzen, mit MRE vergleichen und in Buchungen zuordnen',
  },
  // VC-X-127 rule 1: after „Kautionen“; in the menu since code PR 3, which completes the area (rule 11).
  {
    id: 'weg',
    label: 'WEG',
    segment: 'weg',
    available:
      'WEGs, Mitgliedschaften, Wirtschaftspläne, Jahresabrechnungen mit Abgleich und Sonderumlagen erfassen, lesen, korrigieren, ungültig setzen und in Buchungen zuordnen',
  },
  // VC-X-128 rule 1: after „WEG“; in the menu since code PR 3, which completes the area (decided question 2).
  {
    id: 'erwerbe',
    label: 'Erwerbe',
    segment: 'erwerbe',
    available:
      'Erwerbe anlegen, bestätigen und stornieren, Übergang und Eigentumswechsel erfassen, Kosten und Zahlungen verknüpfen, Boden-/Gebäudeaufteilung erfassen und die Verteilung je Eigentümer lesen',
  },
  // VC-X-131 rule 1: after „Erwerbe“; in the menu since code PR 3, which completes the area (decided question 2).
  {
    id: 'steuern',
    label: 'Steuern',
    segment: 'steuern',
    available: 'Steuerjahressicht je Objekt und Eigentümer lesen, Posten einordnen, Änderungen zur Kenntnis nehmen und die 15 %-Prüfung je Erwerb, ohne AfA',
  },
];

/** The areas of the navigation and of the overview's list: every area but those not yet in the menu. */
export const MENU_AREAS: readonly Area[] = AREAS.filter((area) => area.menu !== false);

/** MRE Realm ids are MongoDB ObjectIds; any other id is accepted as long as it is a plain path segment. */
const REALM_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** A DE resource id (validation.ts `RESOURCE_ID`): a malformed one is not found, never sent. */
const RESOURCE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An MRE Tenant id (api-design.md §20.1: 24 hex digits) and MRE's rent term key `YYYYMMDDHH` (§37.1: its form only). */
const MRE_TENANT_ID = /^[0-9a-f]{24}$/;
const MRE_RENT_TERM = /^[0-9]{10}$/;
/** An MRE property id, the same ObjectId form (mre-integration.md §21.1). */
const MRE_PROPERTY_ID = /^[0-9a-f]{24}$/;
/** A month as api-design.md §37.8 takes it: `YYYY-MM` of a real month. */
const RENT_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** One MRE rent term of a Tenant: the key of the coverage read (api-design.md §37.2). */
export interface RentTermKey {
  readonly mreTenantId: string;
  readonly mreRentTerm: string;
}

/**
 * The setup of a Realm (Issue #365; Entscheidung des Projektinhabers, 2026-11-16): what a fresh Realm needs before the
 * first import and the first split with an object. Sub-pages of the overview, not an area of their own: the navigation
 * keeps exactly the version-1 areas (ui-guide.md §3.1).
 */
export type SetupPage = 'konto' | 'objekte';
const SETUP_SEGMENT = 'einrichtung';
const SETUP_PAGES: readonly SetupPage[] = ['konto', 'objekte'];

/**
 * The tabs of one Loan (ui-guide.md §6.8; Issue #409, steps F1 and F2): „Überblick“ is the Loan's own path, the others a
 * segment after it.
 */
export type LoanTab = 'ueberblick' | 'konditionen' | 'plan' | 'zahlungen' | 'zuordnung' | 'bankbestaetigungen';
const LOAN_TAB_SEGMENTS: Readonly<Record<Exclude<LoanTab, 'ueberblick'>, string>> = {
  konditionen: 'konditionen',
  plan: 'plan',
  zahlungen: 'zahlungen',
  zuordnung: 'zuordnung',
  bankbestaetigungen: 'bankbestaetigungen',
};
/**
 * „Abgleich“, the list of rent reconciliations under „Mieten“ (api-design.md §37.10 rule 1): a literal segment, never a
 * reconciliation id (ids are UUIDs), like `termin` and `monat`.
 */
const RENT_LIST_SEGMENT = 'abgleich';
/** The area's segment until §37.10 (Entscheidung des Projektinhabers, 2026-12-12): its paths are forwarded. */
const OLD_RENT_SEGMENT = 'mietabgleich';

/** „Darlehen anlegen“: a literal segment, never a Loan id (ids are UUIDs). */
const NEW_LOAN_SEGMENT = 'neu';
/** „Kaution anlegen“ and „Person anlegen“: the same literal segment under „Kautionen“ and „Personen“. */
const NEW_ENTRY_SEGMENT = 'neu';

/**
 * The tabs of a WEG (VC-X-127 rule 1): „Mitgliedschaften“ (the WEG's own URL), „Wirtschaftsplan“ (code PR 1),
 * „Jahresabrechnung“ and „Sonderumlagen“ (code PR 2), the last two with a detail page per entry.
 */
export const WEG_TABS = ['mitgliedschaften', 'wirtschaftsplan', 'jahresabrechnung', 'sonderumlagen'] as const;
export type WegTab = (typeof WEG_TABS)[number];
/** The tabs whose entries have their own page (`…/jahresabrechnung/{statementId}`, `…/sonderumlagen/{assessmentId}`). */
export type WegEntryTab = 'jahresabrechnung' | 'sonderumlagen';
const hasEntries = (tab: WegTab): tab is WegEntryTab => tab === 'jahresabrechnung' || tab === 'sonderumlagen';

function wegRoute(realmId: string, area: Area, rest: readonly string[]): Route {
  const [id, tab, entry, ...extra] = rest;
  if (id === undefined || extra.length > 0) return { kind: 'notFound' };
  if (id === NEW_ENTRY_SEGMENT) return tab === undefined ? { kind: 'area', realmId, area, newWeg: true } : { kind: 'notFound' };
  if (!RESOURCE_ID.test(id)) return { kind: 'notFound' };
  // `/weg/{wegId}` shows the default tab „Mitgliedschaften“ (rule 1).
  if (tab === undefined) return { kind: 'area', realmId, area, wegId: id.toLowerCase(), wegTab: 'mitgliedschaften' };
  const wegTab = WEG_TABS.find((candidate) => candidate === tab);
  if (wegTab === undefined) return { kind: 'notFound' };
  if (entry === undefined) return { kind: 'area', realmId, area, wegId: id.toLowerCase(), wegTab };
  // Edge case: a malformed entry id is not found without a request.
  if (!hasEntries(wegTab) || !RESOURCE_ID.test(entry)) return { kind: 'notFound' };
  return { kind: 'area', realmId, area, wegId: id.toLowerCase(), wegTab, wegEntryId: entry.toLowerCase() };
}

/**
 * The tabs of an Acquisition (VC-X-128 rule 1): „Überblick“ (the Acquisition's own URL) and „Eigentum“ (code PR 1),
 * „Kosten und Zahlungen“ (`kosten`) and „Aufteilung“ (code PR 2), „Verteilung je Eigentümer“ (`verteilung`, code PR 3).
 */
export const ACQUISITION_TABS = ['ueberblick', 'eigentum', 'kosten', 'aufteilung', 'verteilung'] as const;
export type AcquisitionTab = (typeof ACQUISITION_TABS)[number];
/** „Erwerb anlegen“ and the ownership page: literal segments, never an Acquisition id (ids are UUIDs). */
const NEW_ACQUISITION_SEGMENT = 'neu';
const OWNERSHIP_SEGMENT = 'eigentum';

/** The years the tax-year view takes (§58C: `OUT_OF_RANGE` outside 2000–2100); any other is not found without a request. */
const TAX_YEAR = /^(20\d\d|2100)$/;

/** The segment of the 15 % check under „Steuern“ (`…/steuern/erwerbe/{acquisitionId}`, VC-X-131 rule 1, code PR 3). */
const TAX_CHECK_SEGMENT = 'erwerbe';

/** „Steuern“ (VC-X-131 rule 1): `/steuern`, `/steuern/{propertyReferenceId}/{year}` and `/steuern/erwerbe/{acquisitionId}`. */
function taxRoute(realmId: string, area: Area, rest: readonly string[]): Route {
  const [id, year, ...extra] = rest;
  if (id === TAX_CHECK_SEGMENT) {
    return year !== undefined && extra.length === 0 && RESOURCE_ID.test(year)
      ? { kind: 'area', realmId, area, taxAcquisitionId: year.toLowerCase() }
      : { kind: 'notFound' };
  }
  if (id === undefined || year === undefined || extra.length > 0 || !RESOURCE_ID.test(id) || !TAX_YEAR.test(year)) return { kind: 'notFound' };
  return { kind: 'area', realmId, area, taxPropertyId: id.toLowerCase(), taxYear: Number(year) };
}

function acquisitionRoute(realmId: string, area: Area, rest: readonly string[]): Route {
  const [id, tab, ...extra] = rest;
  if (id === undefined || extra.length > 0) return { kind: 'notFound' };
  if (id === NEW_ACQUISITION_SEGMENT) return tab === undefined ? { kind: 'area', realmId, area, newAcquisition: true } : { kind: 'notFound' };
  if (id === OWNERSHIP_SEGMENT) {
    return tab !== undefined && RESOURCE_ID.test(tab) ? { kind: 'area', realmId, area, ownershipPropertyId: tab.toLowerCase() } : { kind: 'notFound' };
  }
  if (!RESOURCE_ID.test(id)) return { kind: 'notFound' };
  const acquisitionTab = tab === undefined ? 'ueberblick' : ACQUISITION_TABS.find((candidate) => candidate === tab);
  return acquisitionTab === undefined ? { kind: 'notFound' } : { kind: 'area', realmId, area, acquisitionId: id.toLowerCase(), acquisitionTab };
}

export type Route =
  | { readonly kind: 'realmChoice' }
  | {
      readonly kind: 'area';
      readonly realmId: string;
      readonly area: Area;
      readonly transactionId?: string;
      readonly importBatchId?: string;
      readonly reconciliationId?: string;
      readonly rentTerm?: RentTermKey;
      /** The month of the „Monatsübersicht“ under „Mieten“ (`YYYY-MM`, Issue #440). */
      readonly rentMonth?: string;
      /** „Abgleich“ under „Mieten“: the list of rent reconciliations (`…/mieten/abgleich`, §37.10). */
      readonly rentList?: true;
      /** One Tenant of the area „Mieter“ (`…/mieter/<mreTenantId>`, §37.10 rule 3). */
      readonly mreTenantId?: string;
      /** One property of the area „Objekte“ (`…/objekte/<mrePropertyId>`, §37.10 rule 6). */
      readonly mrePropertyId?: string;
      readonly setup?: SetupPage;
      /** A Loan of the Finanzierung area and the tab shown. */
      readonly loanId?: string;
      readonly loanTab?: LoanTab;
      /** „Darlehen anlegen“ of the Finanzierung area. */
      readonly newLoan?: true;
      /** One Party of the area „Personen“ (`…/personen/<partyId>`, §19.2 rule 3). */
      readonly partyId?: string;
      /** „Person anlegen“ of the area „Personen“. */
      readonly newParty?: true;
      /** A security deposit of the area „Kautionen“. */
      readonly depositId?: string;
      /** „Kaution anlegen“ of the area „Kautionen“. */
      readonly newDeposit?: true;
      /** A WEG of the area „WEG“ and the tab shown (VC-X-127 rule 1). */
      readonly wegId?: string;
      readonly wegTab?: WegTab;
      /** One Jahresabrechnung or Sonderumlage of the tab (code PR 2). */
      readonly wegEntryId?: string;
      /** „WEG anlegen“ of the area „WEG“. */
      readonly newWeg?: true;
      /** An Acquisition of the area „Erwerbe“ and the tab shown (VC-X-128 rule 1). */
      readonly acquisitionId?: string;
      readonly acquisitionTab?: AcquisitionTab;
      /** „Erwerb anlegen“ of the area „Erwerbe“. */
      readonly newAcquisition?: true;
      /** The ownership page of a property (`…/erwerbe/eigentum/<propertyReferenceId>`, rule 6). */
      readonly ownershipPropertyId?: string;
      /** The property and the year of the tax-year view of „Steuern“ (`…/steuern/<propertyReferenceId>/<year>`, VC-X-131 rule 1). */
      readonly taxPropertyId?: string;
      readonly taxYear?: number;
      /** The Acquisition of the 15 % check of „Steuern“ (`…/steuern/erwerbe/<acquisitionId>`, VC-X-131 rule 9, code PR 3). */
      readonly taxAcquisitionId?: string;
    }
  | { readonly kind: 'notFound' };

export function parseRoute(pathname: string): Route {
  if (pathname === BASE_PATH.slice(0, -1) || pathname === BASE_PATH) return { kind: 'realmChoice' };
  if (!pathname.startsWith(BASE_PATH)) return { kind: 'notFound' };
  const segments = pathname.slice(BASE_PATH.length).split('/');
  if (segments.at(-1) === '') segments.pop();
  const [r, realmId, segment = '', ...rest] = segments;
  if (r !== 'r' || realmId === undefined || !REALM_ID.test(realmId)) return { kind: 'notFound' };
  if (segment === SETUP_SEGMENT) {
    const overview = AREAS[0];
    const setup = SETUP_PAGES.find((candidate) => rest.length === 1 && rest[0] === candidate);
    return setup === undefined || overview === undefined ? { kind: 'notFound' } : { kind: 'area', realmId, area: overview, setup };
  }
  const area = AREAS.find((candidate) => candidate.segment === segment);
  if (area === undefined) return { kind: 'notFound' };
  if (rest.length === 0) return { kind: 'area', realmId, area };
  if (area.id === 'mieten' && rest[0] === RENT_LIST_SEGMENT) {
    return rest.length === 1 ? { kind: 'area', realmId, area, rentList: true } : { kind: 'notFound' };
  }
  if (area.id === 'mieten' && rest[0] === 'termin') {
    const [, mreTenantId, mreRentTerm, ...extra] = rest;
    if (extra.length > 0 || mreTenantId === undefined || mreRentTerm === undefined) return { kind: 'notFound' };
    if (!MRE_TENANT_ID.test(mreTenantId) || !MRE_RENT_TERM.test(mreRentTerm)) return { kind: 'notFound' };
    return { kind: 'area', realmId, area, rentTerm: { mreTenantId, mreRentTerm } };
  }
  if (area.id === 'mieten' && rest[0] === 'monat') {
    const [, rentMonth, ...extra] = rest;
    if (extra.length > 0 || rentMonth === undefined || !RENT_MONTH.test(rentMonth)) return { kind: 'notFound' };
    return { kind: 'area', realmId, area, rentMonth };
  }
  if (area.id === 'finanzierung') return loanRoute(realmId, area, rest);
  if (area.id === 'personen' || area.id === 'kautionen') {
    // `…/neu` or one entry (a UUID), nothing deeper: „Person anlegen“ or a Party (§19.2), „Kaution anlegen“ or a deposit.
    const [id, ...extra] = rest;
    if (id === undefined || extra.length > 0 || (id !== NEW_ENTRY_SEGMENT && !RESOURCE_ID.test(id))) return { kind: 'notFound' };
    const personen = area.id === 'personen';
    if (id === NEW_ENTRY_SEGMENT) return { kind: 'area', realmId, area, ...(personen ? { newParty: true } : { newDeposit: true }) };
    return { kind: 'area', realmId, area, ...(personen ? { partyId: id.toLowerCase() } : { depositId: id.toLowerCase() }) };
  }
  if (area.id === 'weg') return wegRoute(realmId, area, rest);
  if (area.id === 'erwerbe') return acquisitionRoute(realmId, area, rest);
  if (area.id === 'steuern') return taxRoute(realmId, area, rest);
  if (area.id === 'mieter') {
    // §37.10 edge case 4: a malformed id is not found without a request.
    const [mreTenantId, ...extra] = rest;
    return extra.length > 0 || mreTenantId === undefined || !MRE_TENANT_ID.test(mreTenantId)
      ? { kind: 'notFound' }
      : { kind: 'area', realmId, area, mreTenantId };
  }
  if (area.id === 'objekte') {
    // §37.10 edge case 4: a malformed id is not found without a request.
    const [mrePropertyId, ...extra] = rest;
    return extra.length > 0 || mrePropertyId === undefined || !MRE_PROPERTY_ID.test(mrePropertyId)
      ? { kind: 'notFound' }
      : { kind: 'area', realmId, area, mrePropertyId };
  }
  const [id, ...more] = rest;
  if (more.length > 0 || id === undefined || !RESOURCE_ID.test(id)) return { kind: 'notFound' };
  if (area.id === 'buchungen') return { kind: 'area', realmId, area, transactionId: id.toLowerCase() };
  if (area.id === 'import') return { kind: 'area', realmId, area, importBatchId: id.toLowerCase() };
  if (area.id === 'mieten') return { kind: 'area', realmId, area, reconciliationId: id.toLowerCase() };
  return { kind: 'notFound' };
}

/**
 * The new path of an old `…/mietabgleich` path, the query unchanged, or undefined (api-design.md §37.10 rule 1, the
 * forward table; Entscheidung des Projektinhabers, 2026-12-12). In the cockpit, no server redirect:
 *
 *   …/mietabgleich (with or without a query)          → …/mieten/abgleich (not …/mieten, the month overview)
 *   …/mietabgleich/<reconciliationId>                 → …/mieten/<reconciliationId>
 *   …/mietabgleich/termin/<mreTenantId>/<mreRentTerm> → …/mieten/termin/<mreTenantId>/<mreRentTerm>
 *   …/mietabgleich/monat/<YYYY-MM>                    → …/mieten/monat/<YYYY-MM>
 *
 * Any other path under `…/mietabgleich/…` is not forwarded and stays „nicht gefunden“.
 */
export function forwardedPath(pathname: string, search: string): string | undefined {
  if (!pathname.startsWith(BASE_PATH)) return undefined;
  const segments = pathname.slice(BASE_PATH.length).split('/');
  if (segments.at(-1) === '') segments.pop();
  const [r, realmId, segment, ...rest] = segments;
  if (r !== 'r' || realmId === undefined || !REALM_ID.test(realmId) || segment !== OLD_RENT_SEGMENT) return undefined;
  const base = `${BASE_PATH}r/${realmId}/mieten`;
  if (rest.length === 0) return `${base}/${RENT_LIST_SEGMENT}${search}`;
  const target = `${base}/${rest.join('/')}`;
  const route = parseRoute(target);
  const known = route.kind === 'area' && (route.reconciliationId !== undefined || route.rentTerm !== undefined || route.rentMonth !== undefined);
  return known ? `${target}${search}` : undefined;
}

function loanRoute(realmId: string, area: Area, rest: readonly string[]): Route {
  const [id, tabSegment, ...extra] = rest;
  if (id === undefined || extra.length > 0) return { kind: 'notFound' };
  if (id === NEW_LOAN_SEGMENT) return tabSegment === undefined ? { kind: 'area', realmId, area, newLoan: true } : { kind: 'notFound' };
  if (!RESOURCE_ID.test(id)) return { kind: 'notFound' };
  const loanId = id.toLowerCase();
  if (tabSegment === undefined) return { kind: 'area', realmId, area, loanId, loanTab: 'ueberblick' };
  const tab = (Object.keys(LOAN_TAB_SEGMENTS) as (keyof typeof LOAN_TAB_SEGMENTS)[]).find((candidate) => LOAN_TAB_SEGMENTS[candidate] === tabSegment);
  return tab === undefined ? { kind: 'notFound' } : { kind: 'area', realmId, area, loanId, loanTab: tab };
}

export function areaPath(realmId: string, area: Area, search = ''): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/${area.segment}${search}`;
}

export function transactionPath(realmId: string, transactionId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/buchungen/${encodeURIComponent(transactionId)}`;
}

/** One Loan of the Realm (Issue #409, step F1), on one of its tabs; „Überblick“ is the Loan's own path. */
export function loanPath(realmId: string, loanId: string, tab: LoanTab = 'ueberblick', search = ''): string {
  const base = `${BASE_PATH}r/${encodeURIComponent(realmId)}/finanzierung/${encodeURIComponent(loanId)}`;
  return `${tab === 'ueberblick' ? base : `${base}/${LOAN_TAB_SEGMENTS[tab]}`}${search}`;
}

/** „Darlehen anlegen“ (Issue #409, step F1). */
export function newLoanPath(realmId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/finanzierung/${NEW_LOAN_SEGMENT}`;
}

/** One Party of the area „Personen“ (api-design §19.2 rule 3, VC-X-167), and its „Person anlegen“. */
export const partyPath = (realmId: string, partyId: string): string => `${BASE_PATH}r/${encodeURIComponent(realmId)}/personen/${encodeURIComponent(partyId)}`;
export const newPartyPath = (realmId: string): string => `${BASE_PATH}r/${encodeURIComponent(realmId)}/personen/${NEW_ENTRY_SEGMENT}`;

/** One security deposit of the Realm (VC-X-125). */
export function depositPath(realmId: string, depositId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/kautionen/${encodeURIComponent(depositId)}`;
}

/** „Kaution anlegen“ (VC-X-125 rule 4), with the Tenant preselected where given (edge case 5). */
export function newDepositPath(realmId: string, mreTenantId?: string): string {
  const base = `${BASE_PATH}r/${encodeURIComponent(realmId)}/kautionen/${NEW_ENTRY_SEGMENT}`;
  return mreTenantId === undefined ? base : `${base}?mieter=${encodeURIComponent(mreTenantId)}`;
}

/** One WEG of the Realm (VC-X-127 rule 1), at a tab where given. */
export function wegPath(realmId: string, wegId: string, tab?: WegTab): string {
  const base = `${BASE_PATH}r/${encodeURIComponent(realmId)}/weg/${encodeURIComponent(wegId)}`;
  return tab === undefined ? base : `${base}/${tab}`;
}

/** One Jahresabrechnung or Sonderumlage of a WEG (VC-X-127 rule 1, code PR 2). */
export function wegEntryPath(realmId: string, wegId: string, tab: WegEntryTab, entryId: string): string {
  return `${wegPath(realmId, wegId, tab)}/${encodeURIComponent(entryId)}`;
}

/** „WEG anlegen“ (VC-X-127 rule 2). */
export function newWegPath(realmId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/weg/${NEW_ENTRY_SEGMENT}`;
}

/** One Acquisition of the Realm (VC-X-128 rule 1); „Überblick“ is its own path. */
export function acquisitionPath(realmId: string, acquisitionId: string, tab: AcquisitionTab = 'ueberblick'): string {
  const base = `${BASE_PATH}r/${encodeURIComponent(realmId)}/erwerbe/${encodeURIComponent(acquisitionId)}`;
  return tab === 'ueberblick' ? base : `${base}/${tab}`;
}

/** „Erwerb anlegen“ (VC-X-128 rule 3). */
export function newAcquisitionPath(realmId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/erwerbe/${NEW_ACQUISITION_SEGMENT}`;
}

/** The ownership of a property (rule 6), on a Stichtag where given (`?stichtag=YYYY-MM-DD`). */
export function ownershipPath(realmId: string, propertyReferenceId: string, stichtag?: string): string {
  const base = `${BASE_PATH}r/${encodeURIComponent(realmId)}/erwerbe/${OWNERSHIP_SEGMENT}/${encodeURIComponent(propertyReferenceId)}`;
  return stichtag === undefined ? base : `${base}?stichtag=${encodeURIComponent(stichtag)}`;
}

/** The tax-year view of a property (VC-X-131 rule 1), at the owner level with `ownerPartyId` (`?eigentuemer=`). */
export function taxYearPath(realmId: string, propertyReferenceId: string, year: number, ownerPartyId?: string): string {
  const base = `${BASE_PATH}r/${encodeURIComponent(realmId)}/steuern/${encodeURIComponent(propertyReferenceId)}/${year}`;
  return ownerPartyId === undefined ? base : `${base}?${new URLSearchParams({ [OWNER_PARAM]: ownerPartyId }).toString()}`;
}

/** The 15 % check of an Acquisition under „Steuern“ (VC-X-131 rule 1 and rule 9, decided question 8). */
export function taxCheckPath(realmId: string, acquisitionId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/steuern/${TAX_CHECK_SEGMENT}/${encodeURIComponent(acquisitionId)}`;
}

/** The owner level of „Steuern“ is the query `eigentuemer` (VC-X-131 rule 1, decided question 1). */
export const OWNER_PARAM = 'eigentuemer';

/** A setup page of the Realm: „Konto anlegen“ or „Objekte verknüpfen“ (Issue #365). */
export function setupPath(realmId: string, setup: SetupPage): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/${SETUP_SEGMENT}/${setup}`;
}

/** One import of the Realm: its result and the review items it owns (step 5). */
export function importBatchPath(realmId: string, importBatchId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/import/${encodeURIComponent(importBatchId)}`;
}

/** „Abgleich“ under „Mieten“: suggestions and the list of rent reconciliations (step 6; §37.10), with the list's query. */
export function rentListPath(realmId: string, search = ''): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/mieten/${RENT_LIST_SEGMENT}${search}`;
}

/** One rent reconciliation of the Realm: its states and its actions (step 6). */
export function reconciliationPath(realmId: string, reconciliationId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/mieten/${encodeURIComponent(reconciliationId)}`;
}

/** The coverage of one MRE rent term (step 6, api-design.md §37.2). */
export function rentTermPath(realmId: string, term: RentTermKey): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/mieten/termin/${encodeURIComponent(term.mreTenantId)}/${encodeURIComponent(term.mreRentTerm)}`;
}

/** The „Monatsübersicht“ of one month (`YYYY-MM`; Issue #440, api-design.md §37.8). */
export function rentMonthPath(realmId: string, month: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/mieten/monat/${encodeURIComponent(month)}`;
}

/** „Mieter“, the Tenant list (api-design.md §37.10 rule 2), with its filter `?stand=`. */
export function tenantListPath(realmId: string, search = ''): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/mieter${search}`;
}

/** One Tenant of the Realm (§37.10 rule 3): its lease, contacts and rent history. Only the MRE id, never a name. */
export function tenantPath(realmId: string, mreTenantId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/mieter/${encodeURIComponent(mreTenantId)}`;
}

/** „Objekte“, the property list (api-design.md §37.10 rule 5). */
export function propertyListPath(realmId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/objekte`;
}

/** One property of the Realm (§37.10 rule 6): its fields and occupancy history. Only the MRE id, never a name. */
export function propertyPath(realmId: string, mrePropertyId: string): string {
  return `${BASE_PATH}r/${encodeURIComponent(realmId)}/objekte/${encodeURIComponent(mrePropertyId)}`;
}

/**
 * The Realm a document shows. A Realm change is a page load (ui-guide.md §11, version 1: a full reload clears the
 * previous Realm's data, its selections and its running requests); the links of the cockpit do that. The lock holds the
 * rule for every other way into another Realm within the same document as well (back and forward through the
 * history, a link added later): the first Realm a document shows is its Realm, and any other one asks for a reload.
 */
export type RealmLock = (realmId: string) => 'show' | 'reload';

export function createRealmLock(): RealmLock {
  let documentRealm: string | undefined;
  return (realmId) => {
    documentRealm ??= realmId;
    return realmId === documentRealm ? 'show' : 'reload';
  };
}

/** Whether a route shows another Realm than the document's (the lock is asked once per render of a Realm route). */
export function realmSwitching(route: Route | undefined, lock: RealmLock): boolean {
  return route?.kind === 'area' && lock(route.realmId) === 'reload';
}

/**
 * The effect of the lock: a switching route reloads the page, any other does nothing. A function of its own, so the
 * reload is tested without a browser (review of #322, hint 1); `App` runs it as its effect.
 */
export function realmSwitchEffect(switching: boolean, reload: () => void): () => void {
  return () => {
    if (switching) reload();
  };
}

/** Loads the current URL afresh: the new Realm starts with an empty memory. */
export function reloadPage(): void {
  window.location.reload();
}

/**
 * Leaves the Realm: a page load of the choice, so the previous Realm's data and requests are gone (ui-guide.md §11).
 * With an open draft only after the Rückfrage (mre-integration.md §47.3 rule 2).
 */
export function leaveRealm(): void {
  guardedPageLoad(() => pageLoad.assign(BASE_PATH));
}

/**
 * Signs out in MRE and loads the start page, so nothing of the session stays in memory. With an open draft only after
 * the Rückfrage (mre-integration.md §47.3 rule 2); nothing is signed out before it.
 */
export function signOutAndReload(session: { signOut(): Promise<void> }): void {
  guardedPageLoad(() => {
    void session.signOut().finally(() => pageLoad.assign(BASE_PATH));
  });
}
