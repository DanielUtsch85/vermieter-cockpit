/**
 * Synthetic data for the browser run (VC-X-70), written the way compose-smoke seeds (`.github/scripts/compose-auth-smoke.sh`):
 * straight to the loopback ports of docker-compose.yml, MRE's gateway (127.0.0.1:8080) and the DE backend
 * (127.0.0.1:8090). The browser itself only ever talks to Caddy. Accounts are `e2e-*-<run>@example.com`, every name and
 * amount is made up; nothing here is real personal data.
 */

export const MRE = process.env['E2E_MRE_URL'] ?? 'http://127.0.0.1:8080/api/v2';
export const DE = process.env['E2E_DE_URL'] ?? 'http://127.0.0.1:8090/api/v1';

/** The account and IBAN of the walk's bank account (the standard German example IBAN, no real account). */
export const ACCOUNT_IBAN = 'DE89370400440532013000';
export const ACCOUNT_NAME = 'E2E Girokonto';
export const PROPERTY_NAME = 'E2E Testwohnung';
/** A second MRE property of the walk's Realm, not linked by the seed: the browser links it (Issue #365). */
export const SECOND_PROPERTY_NAME = 'E2E Zweitwohnung';
/** The account the browser creates (Issue #365), with a second published example IBAN (no real account). */
export const CREATED_ACCOUNT_NAME = 'E2E Kautionskonto';
export const CREATED_ACCOUNT_IBAN = 'DE02120300000000202051';
/**
 * The Parties of the financing walk (Issue #409): a made-up bank and a made-up borrower, no real person. The seed creates
 * no Party: the walk makes both in the browser with „Person anlegen“ in „Darlehen anlegen“ (Entscheidung 2026-12-06).
 */
export const LENDER_NAME = 'E2E Testbank eG';
export const BORROWER_NAME = 'E2E Darlehensnehmerin';
/**
 * Finanzierung F2 (#409): the Realm F of the figures walk, with a Loan the seed makes through the API (its making in the
 * browser is the F1 walk in Realm W): 10 000,00 from 01.02.2026, one annuity period at 6 % with 1 000,00 monthly from
 * 28.02.2026 and a fixed rate until 30.06.2026, all of it on one object, and the first rate booked and confirmed with a
 * split of 60,00 interest and 940,00 principal where the plan says 50,00 and 950,00. Made-up names and amounts.
 */
export const FIGURES_LENDER_NAME = 'E2E Planbank eG';
/** The contract number of that Loan (Issue #420 point 3: it leads the Loan's name in the Buchungen area). */
export const FIGURES_CONTRACT_NUMBER = 'E2E-PLAN-001';
/**
 * Finanzierung F3 (#409): the second rate of the Loan in Realm F, 1 000,00 on 31.03.2026, made by the seed through the
 * API as an unconfirmed outflow; the browser splits it from the plan's payment proposal and confirms it.
 */
export const RATE_PURPOSE = 'E2E Darlehensrate Maerz (synthetisch)';
export const FIGURES_PROPERTY_NAME = 'E2E Darlehenswohnung';
/** The October 2026 term of the synthetic Tenant (MRE's key `YYYYMMDDHH`). */
export const TERM_OCT = '2026100100';

export const HEADER =
  'Bezeichnung Auftragskonto;IBAN Auftragskonto;Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung';
export const row = (date: string, who: string, iban: string, purpose: string, amount: string, balance: string) =>
  `E2E Giro;${ACCOUNT_IBAN};${date};${date};${who};${iban};${purpose};${amount};EUR;${balance}`;
const utility = (balance: string) => row('05.10.2026', 'Muster Versorgung GmbH', 'DE02120300000000202051', 'Abschlag Testzaehler', '-120,50', balance);
const insurance = (balance: string) =>
  row('15.10.2026', 'Test Versicherung AG', 'DE12500105170648489890', 'Gutschrift Testversicherung Nachtrag', '400,00', balance);
const RENT = row('01.10.2026', 'Erika Beispiel', 'DE75512108001245126199', 'Miete Oktober Testwohnung', '850,00', '1.850,00');

/** Imported by the seed: two rows of an earlier statement. */
export const EARLIER_CSV = [HEADER, utility('879,50'), insurance('1.279,50')].join('\n');
/**
 * Imported in the browser (VR-Banking layout): the rent, then the two earlier rows in another order with the balances
 * of this file. The backend books the new row and makes each earlier row a review item (the same booking, but not the
 * same statement line), as the reordered file in compose-auth-smoke.sh; identical rows would be plain duplicates.
 */
export const WALK_CSV = [HEADER, RENT, insurance('2.250,00'), utility('2.129,50')].join('\n');
export const WALK_CSV_NAME = 'e2e-umsaetze-oktober.csv';

/** Realm L (VC-X-121): the sold object, its Loan's lender and the end of letting (synthetic). */
export const LETTING_END_PROPERTY_NAME = 'E2E Verkaufte Wohnung';
export const LETTING_END_LENDER_NAME = 'E2E Bank Vermietungsende';
export const LETTING_END_L = '2026-04-01';
// Step F4 (VC-X-124): the Loan corrected, its last period voided, closed and a bank confirmation voided.
export const CORRECTION_LENDER_NAME = 'E2E Korrekturbank eG';
export const CORRECTION_CONTRACT = 'E2E-KORR-001';
// Kautionen code PR 2 (VC-X-125, test 7): the Tenant of Realm D, whose deposit the browser creates, links and closes.
export const DEPOSIT_TENANT_NAME = 'E2E Kautionsmieterin';

// WEG code PR 3 (VC-X-127, test 11): the flat of Realm E and its WEG, made in the browser.
export const WEG_UNIT_NAME = 'E2E WEG-Wohnung';
export const WEG_NAME = 'E2E WEG Teststrasse';
/**
 * Realm E's bank file: the Hausgeld debit of 350,00 (300,00 Hausgeld + 50,00 Rücklage of the plan the browser enters) on
 * 03.03.2026, and the debit of the Abrechnungsspitze 2026 of 30,60 on 15.03.2027. Synthetic payee and amounts.
 */
const wegRow = (date: string, purpose: string, amount: string, balance: string) =>
  row(date, 'E2E Hausverwaltung GmbH', 'DE75512108001245126199', purpose, amount, balance);
export const WEG_CSV = [
  HEADER,
  wegRow('03.03.2026', 'Hausgeld Maerz Testwohnung', '-350,00', '1.650,00'),
  wegRow('15.03.2027', 'Nachzahlung Jahresabrechnung 2026 Testwohnung', '-30,60', '1.619,40'),
].join('\n');

export interface Realm {
  readonly id: string;
  readonly name: string;
}

export interface Seed {
  readonly run: string;
  readonly password: string;
  /** Administrator of A and W, renter in B. */
  readonly admin: string;
  /** Renter in A only: MRE lets it sign in, DE refuses it (403). */
  readonly renter: string;
  readonly realmA: Realm;
  readonly realmB: Realm;
  /** The Realm of the walk (steps 1–8), with its MRE Property and Tenant and the DE account and Property link. */
  readonly realmW: Realm;
  readonly tenantId: string;
  /** The Realm of the Finanzierung F2 walk, with its Loan (administrator: `admin`). */
  readonly realmF: Realm;
  readonly loanF: string;
  /** The unconfirmed second rate of that Loan (F3 walk). */
  readonly rateF: string;
  /** The Realm of the Loan after the end of letting (VC-X-121), whose financed object is sold (administrator: `admin`). */
  readonly realmL: Realm;
  readonly loanL: string;
  /** The Realm of the F4 walk (VC-X-124): a Loan with two periods and one bank confirmation, no booking (administrator: `admin`). */
  readonly realmK: Realm;
  readonly loanK: string;
  /** The Realm of the Kautionen walk (VC-X-125): an MRE Tenant with a deposit in MRE, none in DE, and two open bookings. */
  readonly realmD: Realm;
  readonly tenantD: string;
  readonly receiptD: string;
  readonly repaymentD: string;
  /** The Realm of the WEG walk (VC-X-127): a linked MRE flat and two imported debits, no WEG yet. */
  readonly realmE: Realm;
  readonly hausgeldE: string;
  readonly settlementE: string;
}

export async function call(base: string, method: string, path: string, init: { token?: string; realm?: string; json?: unknown; form?: FormData } = {}) {
  const headers: Record<string, string> = {};
  if (init.token !== undefined) headers['authorization'] = `Bearer ${init.token}`;
  if (init.realm !== undefined) headers['organizationid'] = init.realm;
  if (init.json !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: init.form ?? (init.json === undefined ? null : JSON.stringify(init.json)),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`seed: ${method} ${path} answered ${response.status}: ${text.slice(0, 300)}`);
  // Sign-up answers `201 Created` as plain text; everything read here is JSON.
  return response.headers.get('content-type')?.includes('application/json') === true ? (JSON.parse(text) as Record<string, unknown>) : undefined;
}

export const idOf = (body: Record<string, unknown> | undefined, key: string): string => {
  const value = body?.[key];
  if (typeof value !== 'string' || value === '') throw new Error(`seed: no ${key} in the answer`);
  return value;
};

/** Accounts, Realms and the walk's data; sign-up must be open (MRE_SIGNUP=true, as in the cockpit gate). */
export async function seedStack(): Promise<Seed> {
  const run = `${Date.now()}`;
  const password = `E2e-${run}-password`;
  const email = (who: string) => `e2e-${who}-${run}@example.com`;
  const [admin, renter, other] = [email('admin'), email('renter'), email('other')];
  for (const [address, last] of [
    [admin, 'Admin'],
    [renter, 'Renter'],
    [other, 'Other'],
  ] as const) {
    await call(MRE, 'POST', '/authenticator/landlord/signup', { json: { firstname: 'E2E', lastname: last, email: address, password } });
  }
  // MRE's access tokens live 30 s: sign in again right before each use.
  const token = async (address: string) =>
    idOf(await call(MRE, 'POST', '/authenticator/landlord/signin', { json: { email: address, password } }), 'accessToken');
  const member = (name: string, address: string, role: 'administrator' | 'renter') => ({ name, email: address, role, registered: true });
  const realm = async (owner: string, name: string, members: unknown[]): Promise<Realm> => {
    const body = await call(MRE, 'POST', '/realms', { token: await token(owner), json: { name, currency: 'EUR', locale: 'de-DE', members } });
    return { id: idOf(body, '_id'), name };
  };
  const realmA = await realm(admin, `E2E Bestand A ${run}`, [member('Admin', admin, 'administrator'), member('Renter', renter, 'renter')]);
  const realmB = await realm(other, `E2E Bestand B ${run}`, [member('Other', other, 'administrator'), member('Admin als Mieter', admin, 'renter')]);
  const realmW = await realm(admin, `E2E Durchstich ${run}`, [member('Admin', admin, 'administrator')]);

  const inW = async (base: string, method: string, path: string, init: { json?: unknown; form?: FormData } = {}) =>
    call(base, method, path, { ...init, token: await token(admin), realm: realmW.id });
  const property = idOf(await inW(MRE, 'POST', '/properties', { json: { type: 'apartment', name: PROPERTY_NAME, surface: 60, price: 700 } }), '_id');
  await inW(MRE, 'POST', '/properties', { json: { type: 'apartment', name: SECOND_PROPERTY_NAME, surface: 45, price: 500 } });
  // A monthly lease type: MRE's PDFs read the term's length from it (§37.12), and answer 404 for a Tenant without one.
  const lease = idOf(await inW(MRE, 'POST', '/leases', { json: { name: 'E2E Vertrag', numberOfTerms: 12, timeRange: 'months', active: true } }), '_id');
  // A lease from October 2026: MRE generates its monthly terms, each due 700,00 rent plus 150,00 charges.
  const tenant = await inW(MRE, 'POST', '/tenants', {
    json: {
      name: 'E2E Mieterin',
      leaseId: lease,
      frequency: 'months',
      beginDate: '01/10/2026',
      endDate: '30/09/2027',
      properties: [{ propertyId: property, rent: 700, expenses: [{ title: 'Nebenkosten', amount: 150, beginDate: '01/10/2026', endDate: '30/09/2027' }] }],
    },
  });
  await inW(DE, 'POST', '/property-references/link', { json: { mreRealmId: realmW.id, mrePropertyId: property } });
  const account = idOf(
    await inW(DE, 'POST', '/financial-accounts', { json: { accountType: 'BANK', displayName: ACCOUNT_NAME, currency: 'EUR', iban: ACCOUNT_IBAN } }),
    'financialAccountId',
  );
  const form = new FormData();
  form.set('metadata', JSON.stringify({ financialAccountId: account, adapterId: 'generic-csv', adapterVersion: '2', preset: 'vr-banking' }));
  form.set('file', new Blob([EARLIER_CSV], { type: 'text/csv' }), 'e2e-umsaetze-frueher.csv');
  await inW(DE, 'POST', '/imports/bank-transactions', { form });

  const { realmF, loanF, rateF } = await seedFigures(token, admin, realm);
  const { realmL, loanL } = await seedLettingEnded(token, admin, realm);
  const { realmK, loanK } = await seedCorrections(token, admin, realm);
  const deposits = await seedDeposits(token, admin, realm);
  const wegs = await seedWeg(token, admin, realm);
  return {
    run,
    password,
    admin,
    renter,
    realmA,
    realmB,
    realmW,
    tenantId: idOf(tenant, '_id'),
    realmF,
    loanF,
    rateF,
    realmL,
    loanL,
    realmK,
    loanK,
    ...deposits,
    ...wegs,
  };
}

/**
 * Realm E of the WEG walk (VC-X-127; weg.md amendment of 2026-12-24, test 11): an MRE flat linked in DE, a bank account
 * and `WEG_CSV` imported on it (two unconfirmed debits, no Wohnung set: the Hausgeld card names it). The WEG, the
 * membership, the plan and the statement are made in the browser.
 */
async function seedWeg(
  token: (address: string) => Promise<string>,
  admin: string,
  realm: (owner: string, name: string, members: unknown[]) => Promise<Realm>,
): Promise<{ realmE: Realm; hausgeldE: string; settlementE: string }> {
  const realmE = await realm(admin, `E2E WEG ${Date.now()}`, [{ name: 'Admin', email: admin, role: 'administrator', registered: true }]);
  const inE = async (base: string, method: string, path: string, init: { json?: unknown; form?: FormData } = {}) =>
    call(base, method, path, { ...init, token: await token(admin), realm: realmE.id });
  const property = idOf(await inE(MRE, 'POST', '/properties', { json: { type: 'apartment', name: WEG_UNIT_NAME, surface: 55, price: 600 } }), '_id');
  await inE(DE, 'POST', '/property-references/link', { json: { mreRealmId: realmE.id, mrePropertyId: property } });
  const account = idOf(
    await inE(DE, 'POST', '/financial-accounts', { json: { accountType: 'BANK', displayName: 'E2E Girokonto WEG', currency: 'EUR', iban: ACCOUNT_IBAN } }),
    'financialAccountId',
  );
  const form = new FormData();
  form.set('metadata', JSON.stringify({ financialAccountId: account, adapterId: 'generic-csv', adapterVersion: '2', preset: 'vr-banking' }));
  form.set('file', new Blob([WEG_CSV], { type: 'text/csv' }), 'e2e-umsaetze-weg.csv');
  await inE(DE, 'POST', '/imports/bank-transactions', { form });
  const list = await inE(DE, 'GET', `/transactions?financialAccountId=${account}&page=1&pageSize=50`);
  const items = (list?.['items'] ?? []) as { transactionId: string; amount: { amount: string } }[];
  const byAmount = (amount: string) =>
    idOf(
      items.find((item) => item.amount.amount === amount),
      'transactionId',
    );
  return { realmE, hausgeldE: byAmount('350.00'), settlementE: byAmount('30.60') };
}

/**
 * Realm D of the Kautionen walk (VC-X-125; api-design.md §47 amendment of 2026-12-23, test 7): an MRE Tenant with 900,00
 * „Kaution laut MRE“ and no deposit in DE, a Kautionskonto, and two unconfirmed bookings on it: the receipt of 900,00 on
 * 01.03.2026 and the repayment of 900,00 on 30.09.2026. Made-up name and amounts, a published example IBAN.
 */
async function seedDeposits(
  token: (address: string) => Promise<string>,
  admin: string,
  realm: (owner: string, name: string, members: unknown[]) => Promise<Realm>,
): Promise<{ realmD: Realm; tenantD: string; receiptD: string; repaymentD: string }> {
  const realmD = await realm(admin, `E2E Kautionen ${Date.now()}`, [{ name: 'Admin', email: admin, role: 'administrator', registered: true }]);
  const inD = async (base: string, method: string, path: string, json?: unknown) =>
    call(base, method, path, { json, token: await token(admin), realm: realmD.id });
  const property = idOf(await inD(MRE, 'POST', '/properties', { type: 'apartment', name: 'E2E Kautionswohnung', surface: 40, price: 450 }), '_id');
  const tenant = await inD(MRE, 'POST', '/tenants', {
    name: DEPOSIT_TENANT_NAME,
    beginDate: '01/03/2026',
    endDate: '30/09/2026',
    guaranty: 900,
    properties: [{ propertyId: property, rent: 450, expenses: [] }],
  });
  const account = idOf(
    await inD(DE, 'POST', '/financial-accounts', {
      accountType: 'SECURITY_DEPOSIT',
      displayName: 'E2E Kautionskonto D',
      currency: 'EUR',
      iban: 'DE12500105170648489890',
    }),
    'financialAccountId',
  );
  const booking = async (direction: 'INFLOW' | 'OUTFLOW', bookingDate: string, description: string) =>
    idOf(
      await inD(DE, 'POST', '/transactions', {
        financialAccountId: account,
        amount: { amount: '900.00', currency: 'EUR' },
        direction,
        bookingDate,
        description,
      }),
      'transactionId',
    );
  const receiptD = await booking('INFLOW', '2026-03-01', 'E2E Kaution Eingang (synthetisch)');
  const repaymentD = await booking('OUTFLOW', '2026-09-30', 'E2E Kaution Rueckzahlung (synthetisch)');
  return { realmD, tenantD: idOf(tenant, '_id'), receiptD, repaymentD };
}

/**
 * Realm L (VC-X-121; api-design §58V amendment of 2026-12-22, rules 5–7, with synthetic figures): the borrower owns the
 * object from 2026-01-01; a Loan of 180.000,00 from 2026-01-15, allocated to it alone, no payment; the borrower sells all
 * of it (a `CONFIRMED` Acquisition, transfer 2026-04-01, recorded by §26.2's change), so the letting ends on
 * `LETTING_END_L` and the Loan carries an open review.
 */
async function seedLettingEnded(
  token: (address: string) => Promise<string>,
  admin: string,
  realm: (owner: string, name: string, members: unknown[]) => Promise<Realm>,
): Promise<{ realmL: Realm; loanL: string }> {
  const realmL = await realm(admin, `E2E Vermietungsende ${Date.now()}`, [{ name: 'Admin', email: admin, role: 'administrator', registered: true }]);
  const inL = async (base: string, method: string, path: string, json?: unknown) =>
    call(base, method, path, { json, token: await token(admin), realm: realmL.id });
  const property = idOf(await inL(MRE, 'POST', '/properties', { type: 'apartment', name: LETTING_END_PROPERTY_NAME, surface: 55, price: 650 }), '_id');
  const reference = idOf(await inL(DE, 'POST', '/property-references/link', { mreRealmId: realmL.id, mrePropertyId: property }), 'propertyReferenceId');
  const party = async (partyType: 'PERSON' | 'ORGANIZATION', displayName: string) =>
    idOf(
      await inL(
        DE,
        'POST',
        '/parties',
        partyType === 'PERSON' ? { partyType, displayName, firstName: 'E2E', lastName: displayName } : { partyType, displayName, legalName: displayName },
      ),
      'partyId',
    );
  const lender = await party('ORGANIZATION', LETTING_END_LENDER_NAME);
  const owner = await party('PERSON', 'Verkaeuferin');
  const buyer = await party('PERSON', 'Kaeuferin');
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const ownership = idOf(
    await inL(DE, 'POST', '/ownerships', { propertyReferenceId: reference, ownerPartyId: owner, share: '1/1', validFrom: '2026-01-01' }),
    'ownershipId',
  );
  const loanL = idOf(
    await inL(DE, 'POST', '/loans', { lenderPartyId: lender, borrowerPartyIds: [owner], principalOriginal: eur('180000.00'), startDate: '2026-01-15' }),
    'loanId',
  );
  await inL(DE, 'POST', `/loans/${loanL}/allocations`, {
    validFrom: '2026-01-15',
    basis: 'MANUAL',
    allocations: [{ propertyReferenceId: reference, share: '1/1' }],
  });
  const acquisition = idOf(
    await inL(DE, 'POST', '/acquisitions', {
      propertyReferenceId: reference,
      purchasePrice: eur('250000.00'),
      acquiredShare: '1/1',
      contractDate: '2026-03-01',
      economicTransferDate: LETTING_END_L,
      buyerPartyIds: [buyer],
      sellerPartyIds: [owner],
    }),
    'acquisitionId',
  );
  await inL(DE, 'POST', `/property-references/${reference}/ownership-changes`, {
    effectiveDate: LETTING_END_L,
    reason: 'Verkauf (synthetisch)',
    close: [ownership],
    create: [{ ownerPartyId: buyer, share: '1/1' }],
    acquisitionId: acquisition,
  });
  await inL(DE, 'POST', `/acquisitions/${acquisition}/confirm`, {});
  return { realmL, loanL };
}

/**
 * Realm K of the F4 walk (VC-X-124; financing amendment of 2026-12-23, test 8): a Loan of 20.000,00 from 2026-02-01 with
 * two periods (the second from 2027-02-01, the one to void) and one bank confirmation, and no booking, so „Zurückgezahlt“
 * is refused with the whole principal as remaining debt.
 */
async function seedCorrections(
  token: (address: string) => Promise<string>,
  admin: string,
  realm: (owner: string, name: string, members: unknown[]) => Promise<Realm>,
): Promise<{ realmK: Realm; loanK: string }> {
  const realmK = await realm(admin, `E2E Korrektur ${Date.now()}`, [{ name: 'Admin', email: admin, role: 'administrator', registered: true }]);
  const inK = async (method: string, path: string, json?: unknown) => call(DE, method, path, { json, token: await token(admin), realm: realmK.id });
  const lender = idOf(
    await inK('POST', '/parties', { partyType: 'ORGANIZATION', displayName: CORRECTION_LENDER_NAME, legalName: CORRECTION_LENDER_NAME }),
    'partyId',
  );
  const borrower = idOf(
    await inK('POST', '/parties', { partyType: 'PERSON', displayName: 'E2E Korrektur', firstName: 'E2E', lastName: 'Korrektur' }),
    'partyId',
  );
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const loanK = idOf(
    await inK('POST', '/loans', {
      lenderPartyId: lender,
      borrowerPartyIds: [borrower],
      principalOriginal: eur('20000.00'),
      startDate: '2026-01-15',
      disbursementDate: '2026-02-01',
      contractNumber: CORRECTION_CONTRACT,
    }),
    'loanId',
  );
  const period = (validFrom: string, firstPaymentDate: string) => ({
    validFrom,
    interestRate: '4',
    repaymentModel: 'ANNUITY',
    scheduledPayment: eur('500.00'),
    firstPaymentDate,
    paymentIntervalMonths: 1,
  });
  await inK('POST', `/loans/${loanK}/terms`, period('2026-02-01', '2026-02-28'));
  await inK('POST', `/loans/${loanK}/terms`, period('2027-02-01', '2027-02-28'));
  await inK('POST', `/loans/${loanK}/balance-statements`, { statementDate: '2026-12-31', balance: eur('20000.00'), source: 'E2E Jahresauszug (synthetisch)' });
  return { realmK, loanK };
}

/** Realm F with its Loan, terms, allocation set, one confirmed payment and one unconfirmed rate (the constants above). */
async function seedFigures(
  token: (address: string) => Promise<string>,
  admin: string,
  realm: (owner: string, name: string, members: unknown[]) => Promise<Realm>,
): Promise<{ realmF: Realm; loanF: string; rateF: string }> {
  const realmF = await realm(admin, `E2E Finanzierung ${Date.now()}`, [{ name: 'Admin', email: admin, role: 'administrator', registered: true }]);
  const inF = async (base: string, method: string, path: string, json?: unknown) =>
    call(base, method, path, { json, token: await token(admin), realm: realmF.id });
  const property = idOf(await inF(MRE, 'POST', '/properties', { type: 'apartment', name: FIGURES_PROPERTY_NAME, surface: 50, price: 600 }), '_id');
  const reference = idOf(await inF(DE, 'POST', '/property-references/link', { mreRealmId: realmF.id, mrePropertyId: property }), 'propertyReferenceId');
  const account = idOf(
    await inF(DE, 'POST', '/financial-accounts', { accountType: 'CASH', displayName: 'E2E Darlehenskasse', currency: 'EUR' }),
    'financialAccountId',
  );
  const lender = idOf(
    await inF(DE, 'POST', '/parties', { partyType: 'ORGANIZATION', displayName: FIGURES_LENDER_NAME, legalName: FIGURES_LENDER_NAME }),
    'partyId',
  );
  const borrower = idOf(
    await inF(DE, 'POST', '/parties', { partyType: 'PERSON', displayName: 'E2E Planerin', firstName: 'E2E', lastName: 'Planerin' }),
    'partyId',
  );
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const loanF = idOf(
    await inF(DE, 'POST', '/loans', {
      lenderPartyId: lender,
      borrowerPartyIds: [borrower],
      principalOriginal: eur('10000.00'),
      startDate: '2026-01-15',
      disbursementDate: '2026-02-01',
      contractNumber: FIGURES_CONTRACT_NUMBER,
    }),
    'loanId',
  );
  await inF(DE, 'POST', `/loans/${loanF}/terms`, {
    validFrom: '2026-02-01',
    interestRate: '6',
    repaymentModel: 'ANNUITY',
    scheduledPayment: eur('1000.00'),
    firstPaymentDate: '2026-02-28',
    paymentIntervalMonths: 1,
    fixedRateUntil: '2026-06-30',
  });
  await inF(DE, 'POST', `/loans/${loanF}/allocations`, {
    validFrom: '2026-02-01',
    basis: 'MANUAL',
    allocations: [{ propertyReferenceId: reference, share: '1/1' }],
  });
  const payment = idOf(
    await inF(DE, 'POST', '/transactions', { financialAccountId: account, amount: eur('1000.00'), direction: 'OUTFLOW', bookingDate: '2026-02-28' }),
    'transactionId',
  );
  await inF(DE, 'PUT', `/transactions/${payment}/splits`, {
    splits: [
      { amount: eur('60.00'), financialCategoryCode: 'LOAN_INTEREST', loanId: loanF },
      { amount: eur('940.00'), financialCategoryCode: 'LOAN_PRINCIPAL', loanId: loanF },
    ],
  });
  await inF(DE, 'POST', `/transactions/${payment}/confirm`);
  const rateF = idOf(
    await inF(DE, 'POST', '/transactions', {
      financialAccountId: account,
      amount: eur('1000.00'),
      direction: 'OUTFLOW',
      bookingDate: '2026-03-31',
      description: RATE_PURPOSE,
    }),
    'transactionId',
  );
  return { realmF, loanF, rateF };
}

/** The seed of this run, handed from the global setup to the workers through the environment. */
export function seed(): Seed {
  const raw = process.env['E2E_SEED'];
  if (raw === undefined) throw new Error('E2E_SEED is not set: the global setup (global-setup.ts) did not run');
  return JSON.parse(raw) as Seed;
}

/** The payments of one MRE rent term as MRE stores them (read back after the write-back, never shown in the cockpit). */
export async function mrePayments(s: Seed, term: string): Promise<{ amount: unknown; reference: unknown }[]> {
  const token = idOf(await call(MRE, 'POST', '/authenticator/landlord/signin', { json: { email: s.admin, password: s.password } }), 'accessToken');
  const body = await call(MRE, 'GET', `/rents/tenant/${s.tenantId}/${term}`, { token, realm: s.realmW.id });
  const payments = body?.['payments'];
  return Array.isArray(payments) ? payments.map((p: { amount?: unknown; reference?: unknown }) => ({ amount: p.amount, reference: p.reference })) : [];
}

/** The second Tenant of Realm W (§37.9's browser case, VC-X-94): a synthetic name, created only for the month view. */
export const SECOND_TENANT_NAME = 'E2E Zweiter Mieter';

/**
 * A second Tenant in Realm W on the second property, leased from October 2026 at 500,00 with no charges, created through
 * MRE's API right before the month view, so the steps before it see the seed's one Tenant only.
 */
export async function addSecondTenant(s: Seed): Promise<string> {
  const token = idOf(await call(MRE, 'POST', '/authenticator/landlord/signin', { json: { email: s.admin, password: s.password } }), 'accessToken');
  const properties = await fetch(`${MRE}/properties`, { headers: { authorization: `Bearer ${token}`, organizationid: s.realmW.id } }).then(
    (r) => r.json() as Promise<unknown>,
  );
  const second = (properties as { _id: string; name: string }[]).find((p) => p.name === SECOND_PROPERTY_NAME);
  if (second === undefined) throw new Error('second property missing');
  const tenant = await call(MRE, 'POST', '/tenants', {
    token,
    realm: s.realmW.id,
    json: { name: SECOND_TENANT_NAME, beginDate: '01/10/2026', endDate: '30/09/2027', properties: [{ propertyId: second._id, rent: 500, expenses: [] }] },
  });
  return idOf(tenant, '_id');
}

/** The property the editor walk changes (§37.11, VC-X-98): created in Realm W through MRE's API right before that walk. */
export const EDITED_PROPERTY_NAME = 'E2E Haus zum Bearbeiten';

async function adminToken(s: Seed): Promise<string> {
  return idOf(await call(MRE, 'POST', '/authenticator/landlord/signin', { json: { email: s.admin, password: s.password } }), 'accessToken');
}

/** A third property in Realm W, of type „apartment“, created only for the editor walk; its id. */
export async function addPropertyToEdit(s: Seed): Promise<string> {
  const body = await call(MRE, 'POST', '/properties', {
    token: await adminToken(s),
    realm: s.realmW.id,
    json: { type: 'apartment', name: EDITED_PROPERTY_NAME, surface: 120, price: 1200 },
  });
  return idOf(body, '_id');
}

/** The type MRE's own list holds for a property of Realm W (read back after the editor's save, never shown). */
export async function mrePropertyType(s: Seed, propertyId: string): Promise<unknown> {
  const properties = await fetch(`${MRE}/properties`, { headers: { authorization: `Bearer ${await adminToken(s)}`, organizationid: s.realmW.id } }).then(
    (r) => r.json() as Promise<unknown>,
  );
  return (properties as { _id: string; type?: unknown }[]).find((p) => p._id === propertyId)?.type;
}

/**
 * The lease editor walk (api-design.md §37.13, VC-X-105): a Tenant of its own in Realm W, so no other walk sees its
 * rent change. Made-up name and amounts; the lease runs from the first of the month before the run's month for two
 * years, at 600,00 rent plus 100,00 charges, so the run's month is due and next month lies inside the lease whatever
 * the day of the run.
 */
export const LEASE_TENANT_NAME = 'E2E Vertragsmieterin Quendel';
export const LEASE_PROPERTY_NAME = 'E2E Vertragswohnung';

/** `YYYY-MM-DD` of today in Europe/Berlin, the browser's time zone in the run (playwright.config.ts). */
export function berlinToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** The month `YYYY-MM` `n` months after `month`. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** MRE's date form `DD/MM/YYYY` of the first of a month `YYYY-MM`, or of its last day with `last`. */
function mreDay(month: string, last = false): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const day = last ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 1;
  return `${String(day).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

/** The property, lease type and Tenant of the lease editor walk, created through MRE's API; the Tenant's id. */
export async function addLeaseTenant(s: Seed): Promise<string> {
  const inW = async (path: string, json: unknown) => call(MRE, 'POST', path, { token: await adminToken(s), realm: s.realmW.id, json });
  const start = addMonths(berlinToday().slice(0, 7), -1);
  const [begin, end] = [mreDay(start), mreDay(addMonths(start, 23), true)];
  const property = idOf(await inW('/properties', { type: 'apartment', name: LEASE_PROPERTY_NAME, surface: 55, price: 600 }), '_id');
  const lease = idOf(await inW('/leases', { name: 'E2E Vertrag Editor', numberOfTerms: 24, timeRange: 'months', active: true }), '_id');
  const tenant = await inW('/tenants', {
    name: LEASE_TENANT_NAME,
    leaseId: lease,
    frequency: 'months',
    beginDate: begin,
    endDate: end,
    properties: [
      { propertyId: property, rent: 600, entryDate: begin, exitDate: end, expenses: [{ title: 'Nebenkosten', amount: 100, beginDate: begin, endDate: end }] },
    ],
  });
  return idOf(tenant, '_id');
}
