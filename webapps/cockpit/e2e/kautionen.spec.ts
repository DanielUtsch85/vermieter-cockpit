import { expect, test, type Page } from '@playwright/test';
import { expectNoSideScroll, realmPath, signIn } from './session';
import { DEPOSIT_TENANT_NAME, seed } from './stack';

// A file of its own (api-design.md §47 amendment of 2026-12-23, test 7: "a new file"). Its Realm D is its own, so the
// order of the files does not matter for it.

/** Splits one open booking of Realm D onto the deposit, saves and confirms it; then follows the link to the deposit. */
async function linkAndConfirm(page: Page, realm: string, transactionId: string): Promise<void> {
  await page.goto(realmPath(realm, `buchungen/${transactionId}`));
  const editor = page.getByRole('region', { name: 'Aufteilung bearbeiten' });
  await editor.getByLabel('Kategorie', { exact: true }).selectOption('SECURITY_DEPOSIT');
  await editor.getByLabel('Bezug', { exact: true }).selectOption({ label: 'Kaution' });
  await editor.getByLabel('Kaution', { exact: true }).selectOption({ label: DEPOSIT_TENANT_NAME });
  await expect(editor).not.toContainText('bestehender Bezug');
  await expectNoSideScroll(page, 'the deposit chosen in the split editor');
  const split = page.waitForResponse((r) => r.url().endsWith(`/transactions/${transactionId}/splits`) && r.request().method() === 'PUT');
  await editor.getByRole('button', { name: 'Aufteilung speichern' }).click();
  expect((await split).status()).toBe(200);
  await expect(editor.getByText('Aufteilung gespeichert (Status „Aufgeteilt“).', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Buchung bestätigen' }).click();
  await page.getByRole('button', { name: 'Jetzt bestätigen' }).click();
  await expect(page.getByText('Buchung bestätigt (Status „Bestätigt“). Die Aufteilung ist jetzt unveränderlich.', { exact: true })).toBeVisible();
  // The detail names the deposit by its Tenant, linked to it (rule 6).
  const stored = page.getByRole('region', { name: 'Aufteilung', exact: true });
  await expect(stored).toContainText(`Kaution: ${DEPOSIT_TENANT_NAME}`);
  await stored.getByRole('link', { name: DEPOSIT_TENANT_NAME }).click();
  await expect(page.getByRole('region', { name: 'Beträge' })).toBeVisible();
}

async function closeAsReturned(page: Page): Promise<void> {
  const actions = page.getByRole('region', { name: 'Kaution ändern' });
  await actions.getByRole('button', { name: 'Kaution abschließen' }).click();
  await actions.getByLabel('Abschlusstag').fill('2026-10-31');
  await actions.getByLabel('Zurückgezahlt').check();
  await actions.getByRole('button', { name: 'Angaben prüfen' }).click();
  await page.getByRole('dialog', { name: 'Kaution jetzt abschließen?' }).getByRole('button', { name: 'Ja, abschließen' }).click();
}

/**
 * Kautionen code PR 2 (VC-X-125, test 7) against the real backend and MRE: „Kautionen“ is in the menu; from the Tenant in
 * „Mieter“ „Kaution in DE anlegen“ creates the deposit (Erwartet from MRE); a receipt is linked in a booking's split
 * editor and confirmed, the deposit reads Erhalten; „Zurückgezahlt“ is refused while money is held
 * (`DEPOSIT_STILL_HELD`); the repayment is linked and confirmed, and the close goes through. The jsdom tests hold the
 * choice rules, the refusal texts and If-Match.
 */
test('Kautionen: create from „Mieter“, link the receipt, close refused while held, link the repayment and close', async ({ page }) => {
  const s = seed();
  const D = s.realmD.id;
  await page.goto(realmPath(D, `mieter/${s.tenantD}`));
  await signIn(page, s.admin);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Kautionen' })).toBeVisible();
  const lease = page.getByRole('region', { name: 'Mietvertrag' });
  await lease.getByRole('link', { name: 'Kaution in DE anlegen' }).click();

  // „Kaution anlegen“ with the Tenant preselected; Erwartet left empty takes MRE's 900,00.
  const form = page.getByRole('form', { name: 'Kaution anlegen' });
  await expect(form.getByLabel('Mieter', { exact: true }).locator('option:checked')).toHaveText(DEPOSIT_TENANT_NAME);
  await form.getByRole('button', { name: 'Angaben prüfen' }).click();
  const create = page.getByRole('dialog', { name: 'Kaution jetzt anlegen?' });
  await expect(create).toContainText('Erwartet: laut MRE');
  await create.getByRole('button', { name: 'Kaution jetzt anlegen' }).click();
  const amounts = page.getByRole('region', { name: 'Beträge' });
  await expect(amounts).toContainText('Erwartet');
  await expect(amounts).toContainText('900,00');
  await expectNoSideScroll(page, 'the new deposit');

  // „Mieter“ now links the deposit instead of offering a second one (rule 3).
  await page.goto(realmPath(D, `mieter/${s.tenantD}`));
  await expect(lease.getByRole('link', { name: 'Kaution in DE' })).toBeVisible();
  await expect(lease.getByRole('link', { name: 'Kaution in DE anlegen' })).toHaveCount(0);

  // The receipt: linked, confirmed, Erhalten 900,00.
  await linkAndConfirm(page, D, s.receiptD);
  await expect(amounts.getByText('Erhalten', { exact: true }).locator('..')).toContainText('900,00');

  // „Zurückgezahlt“ is refused while the deposit is held.
  await closeAsReturned(page);
  await expect(page.getByRole('alert')).toContainText('Zurückgezahlt geht erst, wenn nichts mehr gehalten wird.');
  await expectNoSideScroll(page, 'the refused close');

  // The repayment: linked and confirmed; then the close goes through.
  await linkAndConfirm(page, D, s.repaymentD);
  await closeAsReturned(page);
  const closing = page.getByRole('region', { name: 'Abschluss' });
  await expect(closing).toContainText('Zurückgezahlt');
  await expect(closing).toContainText('31.10.2026');
  await expect(page.getByRole('region', { name: 'Kaution ändern' }).getByRole('button', { name: 'Wiedereröffnen' })).toBeVisible();
  await expectNoSideScroll(page, 'the closed deposit');
});
