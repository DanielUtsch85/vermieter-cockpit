import { expect, test } from '@playwright/test';
import { expectNoSideScroll, realmPath, signIn } from './session';
import { CORRECTION_CONTRACT, CORRECTION_LENDER_NAME, seed } from './stack';

// A file of its own (coding-guidelines §3: durchstich.spec.ts is at its size limit). Its Realm K is its own, so the order
// of the files does not matter for it.

/**
 * Step F4, code PR 1 (VC-X-124; api-design.md financing amendment of 2026-12-23, "Tests the implementation needs" 8)
 * against the real backend: correct the seed's Loan in Realm K, void its last period, close it („Zurückgezahlt“ refused
 * with the remaining debt, then „Sonstiges“ with a note), and void its bank confirmation on the closed Loan. Each command
 * goes through its Rückfrage; each view without side scroll at 390 px. The jsdom tests hold If-Match, the 412 and the
 * refusal texts.
 */
test('Finanzierung F4: correct, void the last period, close and void a bank confirmation', async ({ page }) => {
  const s = seed();
  const K = s.realmK.id;
  const base = `finanzierung/${s.loanK}`;
  await page.goto(realmPath(K, base));
  await signIn(page, s.admin);
  await expect(page.getByRole('heading', { level: 1, name: `Darlehen bei ${CORRECTION_LENDER_NAME}` })).toBeVisible();
  const actions = page.getByRole('region', { name: 'Darlehen ändern' });

  // Korrigieren: only the contract number, „vorher → nachher“ in the Rückfrage.
  await actions.getByRole('button', { name: 'Korrigieren' }).click();
  await actions.getByLabel('Vertragsnummer (optional)').fill('E2E-KORR-002');
  await actions.getByRole('button', { name: 'Angaben prüfen' }).click();
  const amend = page.getByRole('dialog', { name: 'Darlehen jetzt korrigieren?' });
  await expect(amend).toContainText(`Vertragsnummer: ${CORRECTION_CONTRACT} → E2E-KORR-002`);
  await expectNoSideScroll(page, 'the correction with its Rückfrage');
  await amend.getByRole('button', { name: 'Ja, korrigieren' }).click();
  await expect(page.getByRole('region', { name: 'Angaben zum Darlehen' })).toContainText('E2E-KORR-002');

  // The last period, from 01.02.2027, is the only one with „Ungültig setzen“.
  await page.goto(realmPath(K, `${base}/konditionen`));
  const later = page.getByRole('listitem', { name: 'Ab 01.02.2027' });
  await expect(page.getByRole('listitem', { name: 'Ab 01.02.2026' }).getByRole('button', { name: 'Ungültig setzen' })).toHaveCount(0);
  await later.getByRole('button', { name: 'Ungültig setzen' }).click();
  await later.getByLabel('Grund').fill('Folgeperiode falsch erfasst (synthetisch)');
  await later.getByRole('button', { name: 'Weiter' }).click();
  await expect(later.getByRole('dialog')).toContainText('Grund: „Folgeperiode falsch erfasst (synthetisch)“');
  await expectNoSideScroll(page, 'voiding the last period');
  await later.getByRole('button', { name: 'Ja, ungültig setzen' }).click();
  await expect(later).toContainText('Grund: Folgeperiode falsch erfasst (synthetisch)');

  // Close: „Zurückgezahlt“ is refused (nothing booked), „Sonstiges“ with a note closes the Loan.
  await page.goto(realmPath(K, base));
  await actions.getByRole('button', { name: 'Darlehen abschließen' }).click();
  await actions.getByLabel('Abschlusstag').fill('2027-06-30');
  await actions.getByRole('radio', { name: 'Zurückgezahlt' }).check();
  await actions.getByRole('button', { name: 'Angaben prüfen' }).click();
  await page.getByRole('dialog', { name: 'Darlehen jetzt abschließen?' }).getByRole('button', { name: 'Ja, abschließen' }).click();
  await expect(actions).toContainText('Restschuld am Abschlusstag laut Buchungen:');
  await expect(actions).toContainText('Zurückgezahlt geht erst bei 0,00 €.');
  await actions.getByRole('radio', { name: 'Sonstiges' }).check();
  await actions.getByLabel('Bemerkung').fill('Verkauf des Objekts (synthetisch)');
  await actions.getByRole('button', { name: 'Angaben prüfen' }).click();
  await expectNoSideScroll(page, 'the close with its Rückfrage');
  await page.getByRole('dialog', { name: 'Darlehen jetzt abschließen?' }).getByRole('button', { name: 'Ja, abschließen' }).click();
  const data = page.getByRole('region', { name: 'Angaben zum Darlehen' });
  await expect(data).toContainText('Abgeschlossen');
  await expect(data).toContainText('Verkauf des Objekts (synthetisch)');
  await expect(page.getByRole('region', { name: 'Darlehen ändern' })).toHaveCount(0);

  // A bank confirmation is voided on the closed Loan too (§41.7).
  await page.goto(realmPath(K, `${base}/bankbestaetigungen`));
  const confirmation = page.getByRole('listitem', { name: 'Bestätigung vom 31.12.2026' });
  await confirmation.getByRole('button', { name: 'Ungültig setzen' }).click();
  await confirmation.getByLabel('Grund').fill('Doppelt erfasst (synthetisch)');
  await confirmation.getByRole('button', { name: 'Weiter' }).click();
  await confirmation.getByRole('button', { name: 'Ja, ungültig setzen' }).click();
  await expect(confirmation).toContainText('Grund: Doppelt erfasst (synthetisch)');
  await expect(confirmation.getByRole('button', { name: 'Ungültig setzen' })).toHaveCount(0);
  await expectNoSideScroll(page, 'the voided bank confirmation');
});
