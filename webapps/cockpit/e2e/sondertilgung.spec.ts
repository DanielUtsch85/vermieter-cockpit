import { expect, test } from '@playwright/test';
import { expectNoSideScroll, realmPath, signIn } from './session';
import { seedSpecialRepaymentRealm } from './sondertilgung-seed';
import { seed } from './stack';

// A file of its own (durchstich.spec.ts is at its size limit). Its Realm S is its own and seeded here, so the order of
// the files does not matter for it.

const NBSP = '\u00a0';
const euro = (amount: string) => `${amount}${NBSP}€`;
const HINT = 'Zinswirkung nach Wertstellung; mit dem ersten echten Kontoauszug nach einer Sondertilgung prüfen.';

/**
 * Special repayments (VC-X-164; `api/financing.md` §41, Amendment of 2026-12-31; ui-guide.md §6.8) against the real
 * backend: the outflow of 5.000,00 on 15.02.2026 is booked from its detail with „Als Sondertilgung buchen“, the
 * Rückfrage as decided (question 9, adapted to question 1), into the draft only, saved and confirmed as their own steps;
 * then the plan names it between the entries and computes entry 2 day-exact from the value date (15 days on 119.700,00
 * and 15 on 114.700,00: 293,00 / 307,00 / 114.393,00), the payments of 2026 show it by kind, and the remaining debt
 * „davon Sondertilgungen“. The jsdom tests hold the refusals, the edge cases and the mutations.
 */
test('Sondertilgung: booked from the booking, then named in the plan, the payments and the remaining debt', async ({ page }) => {
  const s = seed();
  const { realmS, loanS, specialS } = await seedSpecialRepaymentRealm(s);
  await page.goto(realmPath(realmS.id, `buchungen/${specialS}`));
  await signIn(page, s.admin);
  await expect(page.getByRole('heading', { level: 1, name: 'Buchung vom 15.02.2026', exact: true })).toBeVisible();

  const rate = page.getByRole('region', { name: 'Darlehensrate', exact: true });
  await expect(rate.getByLabel('Darlehen', { exact: true })).toHaveValue(loanS);
  await rate.getByRole('button', { name: 'Als Sondertilgung buchen', exact: true }).click();
  const ask = rate.getByRole('group', { name: 'Als Sondertilgung buchen?', exact: true });
  await expect(
    ask.getByText(`Die Restschuld sinkt um ${euro('5.000,00')} ab dem 15.02.2026; der Tilgungsplan wird ab diesem Tag neu gerechnet.`, { exact: true }),
  ).toBeVisible();
  await expectNoSideScroll(page, 'special repayment Rückfrage');
  await ask.getByRole('button', { name: 'Ja, in den Entwurf übernehmen', exact: true }).click();
  const editor = page.getByRole('region', { name: 'Aufteilung bearbeiten', exact: true });
  await expect(editor.getByLabel('Betrag in EUR', { exact: true })).toHaveValue('5000,00');
  // Into the draft only: nothing is saved, so the booking offers no „Buchung bestätigen“ yet.
  await expect(page.getByRole('button', { name: 'Buchung bestätigen', exact: true })).toHaveCount(0);

  const split = page.waitForResponse((r) => /\/api\/v1\/transactions\/[^/]+\/splits$/.test(r.url()) && r.request().method() === 'PUT');
  await editor.getByRole('button', { name: 'Aufteilung speichern', exact: true }).click();
  expect((await split).status()).toBe(200);
  expect((await split).request().postDataJSON()).toEqual({
    splits: [{ amount: { amount: '5000.00', currency: 'EUR' }, financialCategoryCode: 'LOAN_PRINCIPAL', loanId: loanS }],
  });
  await page.getByRole('button', { name: 'Buchung bestätigen', exact: true }).click();
  const confirmed = page.waitForResponse((r) => r.url().endsWith(`/transactions/${specialS}/confirm`) && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Jetzt bestätigen', exact: true }).click();
  expect((await confirmed).status()).toBe(200);

  // Plan 2026: the special repayment between entries 1 and 2, not numbered; entry 2 day-exact from the value date.
  const loan = `/cockpit/r/${realmS.id}/finanzierung/${loanS}`;
  await page.goto(`${loan}/plan?jahr=2026`);
  const plan = page.getByRole('table', { name: /^Planeinträge 2026, \d+ Zahlungen, 1 Sondertilgung$/ });
  await expect(plan.getByRole('row').nth(1)).toHaveText(
    `Nr. 1 · 31.01.2026${euro('120.000,00')}${euro('300,00')}${euro('300,00')}${euro('600,00')}${euro('119.700,00')}`,
  );
  await expect(plan.getByRole('row').nth(2)).toHaveText(`Sondertilgung · 15.02.2026––${euro('5.000,00')}–${euro('114.700,00')}`);
  await expect(page.getByRole('list', { name: 'Hinweise zur Sondertilgung vom 15.02.2026', exact: true })).toHaveText(`Hinweis: ${HINT}`);
  await expect(plan.getByRole('row').nth(4)).toContainText(`Nr. 2 · 28.02.2026`);
  await expect(plan.getByRole('row').nth(4)).toContainText(`${euro('293,00')}${euro('307,00')}${euro('600,00')}${euro('114.393,00')}`);
  await expectNoSideScroll(page, 'plan with a special repayment');

  // Zahlungen 2026 by kind: one rate, one special repayment (DE's sums).
  await page.goto(`${loan}/zahlungen?jahr=2026`);
  await expect(page.getByLabel('Zahlungen 2026 nach Art', { exact: true })).toHaveText(
    `RatenZinsen ${euro('300,00')}, Tilgung ${euro('300,00')}1 BuchungSondertilgungen${euro('5.000,00')}1 Buchung`,
  );
  await expect(page.getByRole('table', { name: 'Gezählte Buchungen 2026', exact: true }).getByRole('row').nth(2)).toHaveText(
    `15.02.2026Sondertilgung${euro('0,00')}${euro('5.000,00')}`,
  );
  await expectNoSideScroll(page, 'payments by kind');

  // Restschuld on 20.02.2026: „davon Sondertilgungen bis 20.02.2026“.
  await page.goto(`${loan}?stichtag=2026-02-20`);
  await expect(page.getByLabel('Restschuld am 20.02.2026', { exact: true })).toContainText(`davon Sondertilgungen bis 20.02.2026: ${euro('5.000,00')}`);
  await expectNoSideScroll(page, 'remaining debt with special repayments');
});
