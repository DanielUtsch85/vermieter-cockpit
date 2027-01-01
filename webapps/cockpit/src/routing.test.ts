import { describe, expect, it } from 'vitest';
import {
  AREAS,
  acquisitionPath,
  depositPath,
  MENU_AREAS,
  newAcquisitionPath,
  ownershipPath,
  newDepositPath,
  newPartyPath,
  newWegPath,
  partyPath,
  wegEntryPath,
  wegPath,
  areaPath,
  createRealmLock,
  forwardedPath,
  importBatchPath,
  loanPath,
  newLoanPath,
  parseRoute,
  propertyListPath,
  propertyPath,
  realmSwitchEffect,
  realmSwitching,
  reconciliationPath,
  rentListPath,
  rentMonthPath,
  rentTermPath,
  setupPath,
  tenantListPath,
  tenantPath,
  transactionPath,
} from './routing';

const REALM = '64b7f0c2a1b2c3d4e5f60718';
const OTHER = '64b7f0c2a1b2c3d4e5f60719';
const TX = '2d0b4e3a-5f6c-4d7e-8f90-91a2b3c4d5e6';

describe('routes: the Realm in the URL (§47.2 point 3)', () => {
  it('the base path is the Realm choice', () => {
    expect(parseRoute('/cockpit')).toEqual({ kind: 'realmChoice' });
    expect(parseRoute('/cockpit/')).toEqual({ kind: 'realmChoice' });
  });

  it('every version-1 area round-trips through its path, with or without a trailing slash', () => {
    for (const area of AREAS) {
      const path = areaPath(REALM, area);
      expect(parseRoute(path)).toEqual({ kind: 'area', realmId: REALM, area });
      expect(parseRoute(path.endsWith('/') ? path.slice(0, -1) : `${path}/`)).toEqual({ kind: 'area', realmId: REALM, area });
    }
  });

  it('the navigation is the overview, the three P0 areas, „Mieter“ and „Objekte“ after „Mieten“ (§37.10), Finanzierung, the first P1 area, done with F1 (ui-guide.md §3.1, #409), „Personen“ directly after it (api-design §19.2, VC-X-167, question 5), „Kautionen“ (VC-X-125 rule 1), „WEG“ (VC-X-127 rule 1, code PR 3) and „Erwerbe“ (VC-X-128 rule 1, code PR 3) and „Steuern“ (VC-X-131 rule 1, code PR 3); „Mietabgleich“ is „Mieten“ (§37.10)', () => {
    expect(MENU_AREAS.map((area) => area.label)).toEqual([
      'Übersicht',
      'Buchungen',
      'Import',
      'Mieten',
      'Mieter',
      'Objekte',
      'Finanzierung',
      'Personen',
      'Kautionen',
      'WEG',
      'Erwerbe',
      'Steuern',
    ]);
    expect(MENU_AREAS.map((area) => area.segment)).toEqual([
      '',
      'buchungen',
      'import',
      'mieten',
      'mieter',
      'objekte',
      'finanzierung',
      'personen',
      'kautionen',
      'weg',
      'erwerbe',
      'steuern',
    ]);
    // VC-X-131 rule 1: no area is hidden since „Steuern“ code PR 3.
    expect(MENU_AREAS).toEqual(AREAS);
  });

  it('„Kautionen“ comes after „Finanzierung“, answers its paths and is in the menu since its second code PR, naming what it offers (VC-X-125 rule 1, decided question 1)', () => {
    expect(AREAS.map((area) => area.segment)).toEqual([
      '',
      'buchungen',
      'import',
      'mieten',
      'mieter',
      'objekte',
      'finanzierung',
      'personen',
      'kautionen',
      'weg',
      'erwerbe',
      'steuern',
    ]);
    const deposits = AREAS.find((area) => area.id === 'kautionen');
    expect(deposits?.menu).toBeUndefined();
    expect(MENU_AREAS.some((area) => area.id === 'kautionen')).toBe(true);
    expect(deposits?.available).toBe(
      'Kautionen anlegen, lesen, korrigieren, abschließen, wiedereröffnen und ungültig setzen, mit MRE vergleichen und in Buchungen zuordnen',
    );
    if (deposits === undefined) throw new Error('kautionen missing');
    expect(parseRoute(`/cockpit/r/${REALM}/kautionen/neu`)).toEqual({ kind: 'area', realmId: REALM, area: deposits, newDeposit: true });
    expect(parseRoute(depositPath(REALM, TX.toUpperCase()))).toEqual({ kind: 'area', realmId: REALM, area: deposits, depositId: TX });
    expect(newDepositPath(REALM, 't 1')).toBe(`/cockpit/r/${REALM}/kautionen/neu?mieter=t%201`);
    for (const path of [`/cockpit/r/${REALM}/kautionen/${TX}/x`, `/cockpit/r/${REALM}/kautionen/abc`, `/cockpit/r/${REALM}/kautionen/neu/x`]) {
      expect(parseRoute(path), path).toEqual({ kind: 'notFound' });
    }
  });

  it('„Personen“ comes directly after „Finanzierung“, answers its paths and names what it offers (api-design §19.2 rule 3, VC-X-167)', () => {
    const parties = AREAS.find((area) => area.id === 'personen');
    const index = AREAS.findIndex((area) => area.id === 'personen');
    expect(AREAS[index - 1]?.id).toBe('finanzierung');
    expect(parties?.label).toBe('Personen');
    expect(parties?.menu).toBeUndefined();
    expect(parties?.available).toBe('Personen und Organisationen mit Verwendung: anlegen, umbenennen, ungültig setzen');
    if (parties === undefined) throw new Error('personen missing');
    expect(parseRoute(`/cockpit/r/${REALM}/personen`)).toEqual({ kind: 'area', realmId: REALM, area: parties });
    expect(parseRoute(newPartyPath(REALM))).toEqual({ kind: 'area', realmId: REALM, area: parties, newParty: true });
    expect(parseRoute(partyPath(REALM, TX.toUpperCase()))).toEqual({ kind: 'area', realmId: REALM, area: parties, partyId: TX });
    for (const path of [`/cockpit/r/${REALM}/personen/${TX}/x`, `/cockpit/r/${REALM}/personen/abc`, `/cockpit/r/${REALM}/personen/neu/x`]) {
      expect(parseRoute(path), path).toEqual({ kind: 'notFound' });
    }
  });

  it('„WEG“ comes after „Kautionen“, answers its paths and is in the menu since code PR 3, naming what it offers (VC-X-127 rules 1 and 11)', () => {
    const weg = AREAS.find((area) => area.id === 'weg');
    expect(AREAS.at(-3)?.id).toBe('weg');
    expect(weg?.label).toBe('WEG');
    expect(weg?.menu).toBeUndefined();
    expect(MENU_AREAS.at(-3)?.id).toBe('weg');
    expect(weg?.available).toBe(
      'WEGs, Mitgliedschaften, Wirtschaftspläne, Jahresabrechnungen mit Abgleich und Sonderumlagen erfassen, lesen, korrigieren, ungültig setzen und in Buchungen zuordnen',
    );
    if (weg === undefined) throw new Error('weg missing');
    expect(parseRoute(`/cockpit/r/${REALM}/weg`)).toEqual({ kind: 'area', realmId: REALM, area: weg });
    expect(parseRoute(newWegPath(REALM))).toEqual({ kind: 'area', realmId: REALM, area: weg, newWeg: true });
    expect(parseRoute(wegPath(REALM, TX.toUpperCase()))).toEqual({ kind: 'area', realmId: REALM, area: weg, wegId: TX, wegTab: 'mitgliedschaften' });
    expect(parseRoute(wegPath(REALM, TX, 'mitgliedschaften'))).toEqual({ kind: 'area', realmId: REALM, area: weg, wegId: TX, wegTab: 'mitgliedschaften' });
    expect(parseRoute(wegPath(REALM, TX, 'wirtschaftsplan'))).toEqual({ kind: 'area', realmId: REALM, area: weg, wegId: TX, wegTab: 'wirtschaftsplan' });
    expect(parseRoute(wegPath(REALM, TX, 'jahresabrechnung'))).toEqual({ kind: 'area', realmId: REALM, area: weg, wegId: TX, wegTab: 'jahresabrechnung' });
    expect(parseRoute(wegPath(REALM, TX, 'sonderumlagen'))).toEqual({ kind: 'area', realmId: REALM, area: weg, wegId: TX, wegTab: 'sonderumlagen' });
    // The entries of code PR 2 have their own page below their tab, the id lower-cased.
    expect(parseRoute(wegEntryPath(REALM, TX, 'jahresabrechnung', TX.toUpperCase()))).toEqual({
      kind: 'area',
      realmId: REALM,
      area: weg,
      wegId: TX,
      wegTab: 'jahresabrechnung',
      wegEntryId: TX,
    });
    expect(parseRoute(wegEntryPath(REALM, TX, 'sonderumlagen', TX))).toEqual({
      kind: 'area',
      realmId: REALM,
      area: weg,
      wegId: TX,
      wegTab: 'sonderumlagen',
      wegEntryId: TX,
    });
    for (const path of [
      `/cockpit/r/${REALM}/weg/${TX}/wirtschaftsplan/${TX}`,
      `/cockpit/r/${REALM}/weg/${TX}/mitgliedschaften/${TX}`,
      `/cockpit/r/${REALM}/weg/${TX}/jahresabrechnung/abc`,
      `/cockpit/r/${REALM}/weg/${TX}/sonderumlagen/${TX}/x`,
      `/cockpit/r/${REALM}/weg/${TX}/abrechnung`,
      `/cockpit/r/${REALM}/weg/${TX}/wirtschaftsplan/x`,
      `/cockpit/r/${REALM}/weg/abc`,
      `/cockpit/r/${REALM}/weg/neu/x`,
    ]) {
      expect(parseRoute(path), path).toEqual({ kind: 'notFound' });
    }
  });

  it('„Erwerbe“ comes after „WEG“, answers its paths and is in the menu since code PR 3, naming what it offers (VC-X-128 rule 1, decided question 2)', () => {
    const erwerbe = AREAS.find((area) => area.id === 'erwerbe');
    expect(AREAS.at(-2)?.id).toBe('erwerbe');
    expect(erwerbe?.label).toBe('Erwerbe');
    expect(erwerbe?.menu).toBeUndefined();
    expect(MENU_AREAS.at(-2)?.id).toBe('erwerbe');
    expect(erwerbe?.available).toBe(
      'Erwerbe anlegen, bestätigen und stornieren, Übergang und Eigentumswechsel erfassen, Kosten und Zahlungen verknüpfen, Boden-/Gebäudeaufteilung erfassen und die Verteilung je Eigentümer lesen',
    );
    if (erwerbe === undefined) throw new Error('erwerbe missing');
    expect(parseRoute(`/cockpit/r/${REALM}/erwerbe`)).toEqual({ kind: 'area', realmId: REALM, area: erwerbe });
    expect(parseRoute(newAcquisitionPath(REALM))).toEqual({ kind: 'area', realmId: REALM, area: erwerbe, newAcquisition: true });
    expect(parseRoute(acquisitionPath(REALM, TX.toUpperCase()))).toEqual({
      kind: 'area',
      realmId: REALM,
      area: erwerbe,
      acquisitionId: TX,
      acquisitionTab: 'ueberblick',
    });
    expect(parseRoute(`/cockpit/r/${REALM}/erwerbe/${TX}/ueberblick`)).toEqual({
      kind: 'area',
      realmId: REALM,
      area: erwerbe,
      acquisitionId: TX,
      acquisitionTab: 'ueberblick',
    });
    expect(parseRoute(acquisitionPath(REALM, TX, 'eigentum'))).toEqual({
      kind: 'area',
      realmId: REALM,
      area: erwerbe,
      acquisitionId: TX,
      acquisitionTab: 'eigentum',
    });
    // `eigentum` right after `/erwerbe` is the ownership page of a property, never an Acquisition id (ids are UUIDs).
    expect(parseRoute(ownershipPath(REALM, TX.toUpperCase()))).toEqual({ kind: 'area', realmId: REALM, area: erwerbe, ownershipPropertyId: TX });
    expect(ownershipPath(REALM, TX, '2026-06-15')).toBe(`/cockpit/r/${REALM}/erwerbe/eigentum/${TX}?stichtag=2026-06-15`);
    expect(acquisitionPath(REALM, TX)).toBe(`/cockpit/r/${REALM}/erwerbe/${TX}`);
    for (const tab of ['kosten', 'aufteilung', 'verteilung'] as const) {
      expect(acquisitionPath(REALM, TX, tab)).toBe(`/cockpit/r/${REALM}/erwerbe/${TX}/${tab}`);
      expect(parseRoute(acquisitionPath(REALM, TX, tab))).toEqual({ kind: 'area', realmId: REALM, area: erwerbe, acquisitionId: TX, acquisitionTab: tab });
    }
    for (const path of [
      `/cockpit/r/${REALM}/erwerbe/${TX}/verteilung/x`,
      `/cockpit/r/${REALM}/erwerbe/${TX}/steuern`,
      `/cockpit/r/${REALM}/erwerbe/${TX}/kosten/x`,
      `/cockpit/r/${REALM}/erwerbe/${TX}/eigentum/x`,
      `/cockpit/r/${REALM}/erwerbe/eigentum`,
      `/cockpit/r/${REALM}/erwerbe/eigentum/abc`,
      `/cockpit/r/${REALM}/erwerbe/abc`,
      `/cockpit/r/${REALM}/erwerbe/neu/x`,
    ]) {
      expect(parseRoute(path), path).toEqual({ kind: 'notFound' });
    }
  });

  it('anything else is not found, never another Realm', () => {
    for (const path of [
      '/',
      '/cockpit/r',
      '/cockpit/r/',
      `/cockpit/x/${REALM}/`,
      `/cockpit/r/${REALM}/buchungen/x`,
      `/cockpit/r/${REALM}/buchungen/${TX}/splits`,
      `/cockpit/r/${REALM}/import/${TX}/review-items`,
      `/cockpit/r/${REALM}/import/x`,
      `/cockpit/r/${REALM}/mieten/x`,
      `/cockpit/r/${REALM}/mieten/abgleich/x`,
      `/cockpit/r/${REALM}/mieten/abgleich/${TX}`,
      `/cockpit/r/${REALM}/buchungen/abgleich`,
      `/cockpit/r/${REALM}/mietabgleich`,
      `/cockpit/r/${REALM}/mietabgleich/${TX}`,
      `/cockpit/r/${REALM}/mieten/${TX}/confirm`,
      `/cockpit/r/${REALM}/mieten/termin/64b7f0c2a1b2c3d4e5f6071`,
      `/cockpit/r/${REALM}/mieten/termin/64B7F0C2A1B2C3D4E5F60720/2026030100`,
      `/cockpit/r/${REALM}/mieten/termin/64b7f0c2a1b2c3d4e5f60720/202603010`,
      `/cockpit/r/${REALM}/mieten/termin/64b7f0c2a1b2c3d4e5f60720/2026030100/x`,
      `/cockpit/r/${REALM}/mieten/monat`,
      `/cockpit/r/${REALM}/mieten/monat/2026-13`,
      `/cockpit/r/${REALM}/mieten/monat/2026-1`,
      `/cockpit/r/${REALM}/mieten/monat/202612`,
      `/cockpit/r/${REALM}/mieten/monat/2026-12/x`,
      `/cockpit/r/${REALM}/buchungen/monat/2026-12`,
      `/cockpit/r/${REALM}/buchungen/termin/64b7f0c2a1b2c3d4e5f60720/2026030100`,
      `/cockpit/r/${REALM}/finanzierung/x`,
      `/cockpit/r/${REALM}/finanzierung/neu/x`,
      `/cockpit/r/${REALM}/finanzierung/${TX}/tilgungsplan`,
      `/cockpit/r/${REALM}/finanzierung/${TX}/plan/x`,
      `/cockpit/r/${REALM}/finanzierung/${TX}/bankbestätigungen`,
      `/cockpit/r/${REALM}/finanzierung/${TX}/ueberblick`,
      `/cockpit/r/${REALM}/finanzierung/${TX}/konditionen/x`,
      `/cockpit/r/${REALM}/finanzierung/termin/64b7f0c2a1b2c3d4e5f60720/2026030100`,
      `/cockpit/r/${REALM}/buchungen/neu`,
      `/cockpit/r/${REALM}/kaution`,
      `/cockpit/r/${REALM}/buchungen/${TX}/konditionen`,
      `/cockpit/r/${REALM}/${TX}`,
      `/cockpit/r/${REALM}//${TX}`,
      `/cockpit/r/${REALM}/buchungen/${TX}x`,
      '/cockpit/r/a%2Fb/',
      '/cockpit/r/../',
    ]) {
      expect(parseRoute(path), path).toEqual({ kind: 'notFound' });
    }
  });
});

describe('step 2: a Transaction has its own URL (ui-guide.md §3.2: deep links with stable DE ids)', () => {
  it('the detail path round-trips; the id is read in lower case, as the backend stores it', () => {
    const transactions = AREAS[1];
    expect(parseRoute(transactionPath(REALM, TX))).toEqual({ kind: 'area', realmId: REALM, area: transactions, transactionId: TX });
    expect(parseRoute(`${transactionPath(REALM, TX.toUpperCase())}/`)).toEqual({ kind: 'area', realmId: REALM, area: transactions, transactionId: TX });
    expect(transactionPath(REALM, TX)).toBe(`/cockpit/r/${REALM}/buchungen/${TX}`);
  });

  it('the list keeps its search part in its path', () => {
    const transactions = AREAS[1];
    if (transactions === undefined) throw new Error('area missing');
    expect(areaPath(REALM, transactions, '?status=IMPORTED')).toBe(`/cockpit/r/${REALM}/buchungen?status=IMPORTED`);
  });
});

describe('step 5: an import has its own URL (a known batch is read again after a reload, ui-guide.md §6.5)', () => {
  it('the batch path round-trips in the Import area; the id is read in lower case', () => {
    const imports = AREAS[2];
    expect(imports?.id).toBe('import');
    expect(parseRoute(importBatchPath(REALM, TX))).toEqual({ kind: 'area', realmId: REALM, area: imports, importBatchId: TX });
    expect(parseRoute(`${importBatchPath(REALM, TX.toUpperCase())}/`)).toEqual({ kind: 'area', realmId: REALM, area: imports, importBatchId: TX });
    expect(importBatchPath(REALM, TX)).toBe(`/cockpit/r/${REALM}/import/${TX}`);
  });

  it('counter-check: a Transaction id under Buchungen is no import, and an import id is no Transaction', () => {
    expect(parseRoute(transactionPath(REALM, TX))).not.toHaveProperty('importBatchId');
    expect(parseRoute(importBatchPath(REALM, TX))).not.toHaveProperty('transactionId');
  });
});

describe('step 6: a rent reconciliation and an MRE rent term have their own URL (ui-guide.md §3.2, §6.6)', () => {
  const TENANT = '64b7f0c2a1b2c3d4e5f60720';
  it('the reconciliation path round-trips in the area „Mieten“; the id is read in lower case', () => {
    const rent = AREAS[3];
    expect(rent?.id).toBe('mieten');
    expect(parseRoute(reconciliationPath(REALM, TX))).toEqual({ kind: 'area', realmId: REALM, area: rent, reconciliationId: TX });
    expect(parseRoute(`${reconciliationPath(REALM, TX.toUpperCase())}/`)).toEqual({ kind: 'area', realmId: REALM, area: rent, reconciliationId: TX });
    expect(reconciliationPath(REALM, TX)).toBe(`/cockpit/r/${REALM}/mieten/${TX}`);
  });

  it('the term path holds the MRE Tenant id and the term key, exactly as MRE names them', () => {
    const rent = AREAS[3];
    const term = { mreTenantId: TENANT, mreRentTerm: '2026030100' };
    expect(rentTermPath(REALM, term)).toBe(`/cockpit/r/${REALM}/mieten/termin/${TENANT}/2026030100`);
    expect(parseRoute(rentTermPath(REALM, term))).toEqual({ kind: 'area', realmId: REALM, area: rent, rentTerm: term });
  });

  it('the month overview path holds YYYY-MM of a real month (Issue #440)', () => {
    const rent = AREAS[3];
    expect(rentMonthPath(REALM, '2026-12')).toBe(`/cockpit/r/${REALM}/mieten/monat/2026-12`);
    expect(parseRoute(rentMonthPath(REALM, '2026-12'))).toEqual({ kind: 'area', realmId: REALM, area: rent, rentMonth: '2026-12' });
    expect(parseRoute(`${rentMonthPath(REALM, '2027-01')}/`)).toEqual({ kind: 'area', realmId: REALM, area: rent, rentMonth: '2027-01' });
    expect(parseRoute(rentMonthPath(REALM, '2026-12'))).not.toHaveProperty('reconciliationId');
  });

  it('counter-check: a reconciliation id is no Transaction or import, and a term is no reconciliation', () => {
    expect(parseRoute(reconciliationPath(REALM, TX))).not.toHaveProperty('transactionId');
    expect(parseRoute(reconciliationPath(REALM, TX))).not.toHaveProperty('importBatchId');
    expect(parseRoute(rentTermPath(REALM, { mreTenantId: TENANT, mreRentTerm: '2026030100' }))).not.toHaveProperty('reconciliationId');
    expect(parseRoute(`/cockpit/r/${REALM}/import/termin/${TENANT}/2026030100`)).toEqual({ kind: 'notFound' });
  });
});

describe('Finanzierung F1: a Loan, its tabs and „Darlehen anlegen“ have their own URL (ui-guide.md §3.2, §6.8; #409)', () => {
  const financing = AREAS.find((area) => area.id === 'finanzierung');

  it('the Loan path round-trips on each tab; the id is read in lower case; „Überblick“ is the Loan path itself', () => {
    expect(financing?.id).toBe('finanzierung');
    expect(loanPath(REALM, TX)).toBe(`/cockpit/r/${REALM}/finanzierung/${TX}`);
    expect(loanPath(REALM, TX, 'konditionen')).toBe(`/cockpit/r/${REALM}/finanzierung/${TX}/konditionen`);
    expect(loanPath(REALM, TX, 'zuordnung')).toBe(`/cockpit/r/${REALM}/finanzierung/${TX}/zuordnung`);
    expect(loanPath(REALM, TX, 'plan')).toBe(`/cockpit/r/${REALM}/finanzierung/${TX}/plan`);
    expect(loanPath(REALM, TX, 'zahlungen', '?jahr=2027')).toBe(`/cockpit/r/${REALM}/finanzierung/${TX}/zahlungen?jahr=2027`);
    expect(loanPath(REALM, TX, 'bankbestaetigungen')).toBe(`/cockpit/r/${REALM}/finanzierung/${TX}/bankbestaetigungen`);
    for (const tab of ['ueberblick', 'konditionen', 'plan', 'zahlungen', 'zuordnung', 'bankbestaetigungen'] as const) {
      expect(parseRoute(loanPath(REALM, TX, tab))).toEqual({ kind: 'area', realmId: REALM, area: financing, loanId: TX, loanTab: tab });
      expect(parseRoute(`${loanPath(REALM, TX.toUpperCase(), tab)}/`)).toEqual({ kind: 'area', realmId: REALM, area: financing, loanId: TX, loanTab: tab });
    }
  });

  it('„Darlehen anlegen“ is the literal segment neu, never a Loan id', () => {
    expect(newLoanPath(REALM)).toBe(`/cockpit/r/${REALM}/finanzierung/neu`);
    expect(parseRoute(newLoanPath(REALM))).toEqual({ kind: 'area', realmId: REALM, area: financing, newLoan: true });
    expect(parseRoute(newLoanPath(REALM))).not.toHaveProperty('loanId');
  });

  it('counter-check: a Loan id is no Transaction, import or reconciliation, and their ids are no Loan', () => {
    for (const key of ['transactionId', 'importBatchId', 'reconciliationId', 'rentTerm', 'setup'])
      expect(parseRoute(loanPath(REALM, TX))).not.toHaveProperty(key);
    for (const path of [transactionPath(REALM, TX), importBatchPath(REALM, TX), reconciliationPath(REALM, TX)])
      expect(parseRoute(path)).not.toHaveProperty('loanId');
  });
});

describe('the Realm lock reloads the page (review of #322, hint 1)', () => {
  it('a route of another Realm than the document is switching; its effect reloads exactly once', () => {
    const lock = createRealmLock();
    const route = (realmId: string) => parseRoute(`/cockpit/r/${realmId}/`);
    expect(realmSwitching(route(REALM), lock)).toBe(false);
    expect(realmSwitching(route(OTHER), lock)).toBe(true);
    let reloads = 0;
    realmSwitchEffect(realmSwitching(route(OTHER), lock), () => (reloads += 1))();
    expect(reloads).toBe(1);
  });

  it('counter-check: the document Realm, the choice and a page not found never reload', () => {
    const lock = createRealmLock();
    let reloads = 0;
    for (const path of [`/cockpit/r/${REALM}/`, '/cockpit/', `/cockpit/r/${OTHER}/kaution`, `/cockpit/r/${REALM}/buchungen/${TX}`]) {
      realmSwitchEffect(realmSwitching(parseRoute(path), lock), () => (reloads += 1))();
    }
    realmSwitchEffect(realmSwitching(undefined, lock), () => (reloads += 1))();
    expect(reloads).toBe(0);
  });
});

describe('the setup pages of a Realm (Issue #365): sub-pages of the overview, no area of their own', () => {
  it('both setup paths round-trip to the overview with their page, with or without a trailing slash', () => {
    const overview = AREAS[0];
    for (const setup of ['konto', 'objekte'] as const) {
      const path = setupPath(REALM, setup);
      expect(path).toBe(`/cockpit/r/${REALM}/einrichtung/${setup}`);
      expect(parseRoute(path)).toEqual({ kind: 'area', realmId: REALM, area: overview, setup });
      expect(parseRoute(`${path}/`)).toEqual({ kind: 'area', realmId: REALM, area: overview, setup });
    }
  });

  it('any other setup path is not found', () => {
    for (const path of [
      `/cockpit/r/${REALM}/einrichtung`,
      `/cockpit/r/${REALM}/einrichtung/`,
      `/cockpit/r/${REALM}/einrichtung/iban`,
      `/cockpit/r/${REALM}/einrichtung/konto/x`,
      `/cockpit/r/${REALM}/einrichtung/Konto`,
      `/cockpit/r/${REALM}/buchungen/einrichtung/konto`,
    ]) {
      expect(parseRoute(path), path).toEqual({ kind: 'notFound' });
    }
  });
});

describe('„Mieten“ and its old paths (api-design.md §37.10 rule 1; Entscheidung des Projektinhabers, 2026-12-12)', () => {
  const rent = AREAS[3];
  const TENANT = '64b7f0c2a1b2c3d4e5f60720';
  const TASK_FILTER = '?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED&page=1';

  it('the area path is the month overview; „Abgleich“ is the list, a sub-page with its query', () => {
    expect(parseRoute(`/cockpit/r/${REALM}/mieten`)).toEqual({ kind: 'area', realmId: REALM, area: rent });
    expect(rentListPath(REALM)).toBe(`/cockpit/r/${REALM}/mieten/abgleich`);
    expect(rentListPath(REALM, TASK_FILTER)).toBe(`/cockpit/r/${REALM}/mieten/abgleich${TASK_FILTER}`);
    expect(parseRoute(rentListPath(REALM))).toEqual({ kind: 'area', realmId: REALM, area: rent, rentList: true });
    expect(parseRoute(`${rentListPath(REALM)}/`)).toEqual({ kind: 'area', realmId: REALM, area: rent, rentList: true });
  });

  it('each row of the forward table, the query unchanged', () => {
    const rows: readonly (readonly [string, string, string])[] = [
      [`/cockpit/r/${REALM}/mietabgleich`, '', `/cockpit/r/${REALM}/mieten/abgleich`],
      [`/cockpit/r/${REALM}/mietabgleich`, TASK_FILTER, `/cockpit/r/${REALM}/mieten/abgleich${TASK_FILTER}`],
      [`/cockpit/r/${REALM}/mietabgleich/`, '?page=2', `/cockpit/r/${REALM}/mieten/abgleich?page=2`],
      [`/cockpit/r/${REALM}/mietabgleich/${TX}`, '', `/cockpit/r/${REALM}/mieten/${TX}`],
      [`/cockpit/r/${REALM}/mietabgleich/${TX}`, '?x=1', `/cockpit/r/${REALM}/mieten/${TX}?x=1`],
      [`/cockpit/r/${REALM}/mietabgleich/termin/${TENANT}/2026030100`, '', `/cockpit/r/${REALM}/mieten/termin/${TENANT}/2026030100`],
      [`/cockpit/r/${REALM}/mietabgleich/monat/2026-12`, '?deckung=OPEN', `/cockpit/r/${REALM}/mieten/monat/2026-12?deckung=OPEN`],
    ];
    for (const [path, search, target] of rows) expect(forwardedPath(path, search)).toBe(target);
  });

  it('the bare old path goes to „Abgleich“, never to the month overview', () => {
    const target = forwardedPath(`/cockpit/r/${REALM}/mietabgleich`, TASK_FILTER) ?? '';
    expect(parseRoute(target.slice(0, target.indexOf('?')))).toEqual({ kind: 'area', realmId: REALM, area: rent, rentList: true });
  });

  it('any other path under …/mietabgleich/… is not forwarded and stays not found; other paths are not forwarded', () => {
    for (const path of [
      `/cockpit/r/${REALM}/mietabgleich/x`,
      `/cockpit/r/${REALM}/mietabgleich/abgleich`,
      `/cockpit/r/${REALM}/mietabgleich/${TX}/confirm`,
      `/cockpit/r/${REALM}/mietabgleich/termin/${TENANT}`,
      `/cockpit/r/${REALM}/mietabgleich/monat/2026-13`,
      '/cockpit/r/a%2Fb/mietabgleich',
      `/cockpit/x/${REALM}/mietabgleich`,
      `/cockpit/r/${REALM}/mieten`,
      `/cockpit/r/${REALM}/mieten/abgleich`,
      `/cockpit/r/${REALM}/buchungen`,
      `/mietabgleich`,
    ]) {
      expect(forwardedPath(path, '?status=CONFIRMED')).toBeUndefined();
    }
    expect(parseRoute(`/cockpit/r/${REALM}/mietabgleich/x`)).toEqual({ kind: 'notFound' });
  });
});

describe('„Mieter“: the list and one Tenant have their own URL (api-design.md §37.10 rules 2 and 3, VC-X-97)', () => {
  const tenants = AREAS.find((area) => area.id === 'mieter');
  const TENANT = '64b7f0c2a1b2c3d4e5f60720';

  it('the list with its filter and one Tenant by its MRE id round-trip; the area comes after „Mieten“', () => {
    expect(AREAS.findIndex((area) => area.id === 'mieter')).toBe(AREAS.findIndex((area) => area.id === 'mieten') + 1);
    expect(tenantListPath(REALM)).toBe(`/cockpit/r/${REALM}/mieter`);
    expect(tenantListPath(REALM, '?stand=alle')).toBe(`/cockpit/r/${REALM}/mieter?stand=alle`);
    expect(parseRoute(tenantListPath(REALM))).toEqual({ kind: 'area', realmId: REALM, area: tenants });
    expect(tenantPath(REALM, TENANT)).toBe(`/cockpit/r/${REALM}/mieter/${TENANT}`);
    expect(parseRoute(tenantPath(REALM, TENANT))).toEqual({ kind: 'area', realmId: REALM, area: tenants, mreTenantId: TENANT });
  });

  it('a malformed id or a further segment is not found, without a request (edge case 4)', () => {
    for (const path of [`${TENANT}x`, TENANT.slice(1), 'neu', TX, `${TENANT}/historie`, TENANT.toUpperCase()]) {
      expect(parseRoute(`/cockpit/r/${REALM}/mieter/${path}`)).toEqual({ kind: 'notFound' });
    }
  });
});

describe('„Objekte“: the list and one property have their own URL (api-design.md §37.10 rules 5 and 6, VC-X-97)', () => {
  const properties = AREAS.find((area) => area.id === 'objekte');
  const PROPERTY = '64b7f0c2a1b2c3d4e5f60721';

  it('the list and one property by its MRE id round-trip; the area comes after „Mieter“', () => {
    expect(AREAS.findIndex((area) => area.id === 'objekte')).toBe(AREAS.findIndex((area) => area.id === 'mieter') + 1);
    expect(propertyListPath(REALM)).toBe(`/cockpit/r/${REALM}/objekte`);
    expect(parseRoute(propertyListPath(REALM))).toEqual({ kind: 'area', realmId: REALM, area: properties });
    expect(propertyPath(REALM, PROPERTY)).toBe(`/cockpit/r/${REALM}/objekte/${PROPERTY}`);
    expect(parseRoute(propertyPath(REALM, PROPERTY))).toEqual({ kind: 'area', realmId: REALM, area: properties, mrePropertyId: PROPERTY });
  });

  it('a malformed id or a further segment is not found, without a request (edge case 4)', () => {
    for (const path of [`${PROPERTY}x`, PROPERTY.slice(1), 'neu', TX, `${PROPERTY}/belegung`, PROPERTY.toUpperCase()]) {
      expect(parseRoute(`/cockpit/r/${REALM}/objekte/${path}`)).toEqual({ kind: 'notFound' });
    }
  });
});
