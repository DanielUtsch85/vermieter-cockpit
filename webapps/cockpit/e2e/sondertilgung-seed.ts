import { call, DE, idOf, MRE, type Realm, type Seed } from './stack';

/**
 * Realm S of the Sondertilgung walk (VC-X-164; `api/financing.md` §41, Amendment of 2026-12-31, the example of §58O's
 * Loan M a year earlier), seeded by the spec itself through the loopback ports, like stack.ts: a Loan of 120.000,00 at
 * 3 % with 600,00 monthly from 31.01.2026, its first rate booked and confirmed as planned (300,00 / 300,00), and an
 * unconfirmed outflow of 5.000,00 booked and valued on 15.02.2026, which the browser books as a special repayment.
 * Made-up names and amounts; no allocation set (the walk reads no amounts per property).
 */

export const SPECIAL_LENDER_NAME = 'E2E Sondertilgungsbank eG';
export const SPECIAL_CONTRACT_NUMBER = 'E2E-SOND-001';

export interface SpecialRepaymentSeed {
  readonly realmS: Realm;
  readonly loanS: string;
  readonly specialS: string;
}

export async function seedSpecialRepaymentRealm(s: Seed): Promise<SpecialRepaymentSeed> {
  const token = async () => idOf(await call(MRE, 'POST', '/authenticator/landlord/signin', { json: { email: s.admin, password: s.password } }), 'accessToken');
  const members = [{ name: 'Admin', email: s.admin, role: 'administrator', registered: true }];
  const name = `E2E Sondertilgung ${Date.now()}`;
  const realmS: Realm = {
    id: idOf(await call(MRE, 'POST', '/realms', { token: await token(), json: { name, currency: 'EUR', locale: 'de-DE', members } }), '_id'),
    name,
  };
  const inS = async (method: string, path: string, json?: unknown) => call(DE, method, path, { json, token: await token(), realm: realmS.id });
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const account = idOf(
    await inS('POST', '/financial-accounts', { accountType: 'CASH', displayName: 'E2E Sondertilgungskasse', currency: 'EUR' }),
    'financialAccountId',
  );
  const lender = idOf(
    await inS('POST', '/parties', { partyType: 'ORGANIZATION', displayName: SPECIAL_LENDER_NAME, legalName: SPECIAL_LENDER_NAME }),
    'partyId',
  );
  const borrower = idOf(await inS('POST', '/parties', { partyType: 'PERSON', displayName: 'E2E Tilgerin', firstName: 'E2E', lastName: 'Tilgerin' }), 'partyId');
  const loanS = idOf(
    await inS('POST', '/loans', {
      lenderPartyId: lender,
      borrowerPartyIds: [borrower],
      principalOriginal: eur('120000.00'),
      startDate: '2025-12-15',
      disbursementDate: '2026-01-01',
      contractNumber: SPECIAL_CONTRACT_NUMBER,
    }),
    'loanId',
  );
  await inS('POST', `/loans/${loanS}/terms`, {
    validFrom: '2026-01-01',
    interestRate: '3',
    repaymentModel: 'ANNUITY',
    scheduledPayment: eur('600.00'),
    firstPaymentDate: '2026-01-31',
    paymentIntervalMonths: 1,
  });
  const rate = idOf(
    await inS('POST', '/transactions', { financialAccountId: account, amount: eur('600.00'), direction: 'OUTFLOW', bookingDate: '2026-01-31' }),
    'transactionId',
  );
  await inS('PUT', `/transactions/${rate}/splits`, {
    splits: [
      { amount: eur('300.00'), financialCategoryCode: 'LOAN_INTEREST', loanId: loanS },
      { amount: eur('300.00'), financialCategoryCode: 'LOAN_PRINCIPAL', loanId: loanS },
    ],
  });
  await inS('POST', `/transactions/${rate}/confirm`);
  const specialS = idOf(
    await inS('POST', '/transactions', {
      financialAccountId: account,
      amount: eur('5000.00'),
      direction: 'OUTFLOW',
      bookingDate: '2026-02-15',
      valueDate: '2026-02-15',
      description: 'E2E Sondertilgung (synthetisch)',
    }),
    'transactionId',
  );
  return { realmS, loanS, specialS };
}
