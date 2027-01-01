import { expect, test, type Locator, type Page } from '@playwright/test';
import { ACQUISITION_PROPERTY_NAME, BUYER_NAME, seedAcquisitionRealm, SELLER_NAME } from './erwerbe-seed';
import { expectNoSideScroll, realmPath, signIn } from './session';
import { seed } from './stack';

// A file of its own (acquisition.md amendment of 2026-12-25, test 11: "a new file"). Its Realm G is its own and seeded
// here, so the order of the files does not matter for it.

/** Clicks „Angaben prüfen“ in `scope`, then the Rückfrage's yes, and waits for the write's answer. */
async function askAndSend(page: Page, scope: Locator, dialog: string, yes: string, path: RegExp): Promise<void> {
  await scope.getByRole('button', { name: 'Angaben prüfen', exact: true }).click();
  const written = page.waitForResponse((r) => path.test(new URL(r.url()).pathname) && r.request().method() === 'POST');
  await page.getByRole('dialog', { name: dialog, exact: true }).getByRole('button', { name: yes, exact: true }).click();
  expect((await written).status()).toBeLessThan(300);
}

const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Teile des Erwerbs', exact: true }).getByRole('link', { name, exact: true });

/** „Neue Aufteilung erfassen“ with the purchase contract as method. */
async function enterAllocation(page: Page, land: string, building: string): Promise<void> {
  await page.getByRole('button', { name: 'Neue Aufteilung erfassen', exact: true }).click();
  const form = page.getByRole('form', { name: 'Neue Aufteilung erfassen', exact: true });
  await form.getByLabel('Gesamtbetrag', { exact: true }).fill('200000,00');
  await form.getByLabel('Boden', { exact: true }).fill(land);
  await form.getByLabel('Gebäude', { exact: true }).fill(building);
  await form.getByLabel('Methode', { exact: true }).selectOption('PURCHASE_CONTRACT');
  await askAndSend(page, form, 'Neue Aufteilung jetzt erfassen?', 'Ja, Aufteilung erfassen', /\/land-building-allocation$/);
}

/**
 * Erwerbe code PR 3 (VC-X-128, test 11) against the real backend and MRE: „Erwerbe“ is in the menu; an Acquisition with a
 * buyer and a seller is created, the ownership change recorded on the transfer date and the Acquisition confirmed; a cost
 * is entered and the imported debit linked as the price's payment; an allocation is entered and superseded; the split per
 * owner is read, at 390 px too. The jsdom tests hold the refusal texts, If-Match, the keys and every figure as sent.
 */
test('Erwerbe: create, ownership change, confirm; cost and price payment; allocation superseded; split per owner', async ({ page }) => {
  test.setTimeout(180_000);
  const s = seed();
  const { realmG } = await seedAcquisitionRealm(s);
  const G = realmG.id;
  await page.goto(realmPath(G, 'erwerbe'));
  await signIn(page, s.admin);
  const menu = page.getByRole('navigation', { name: 'Hauptnavigation', exact: true });
  await expect(menu.getByRole('link', { name: 'Erwerbe', exact: true })).toBeVisible();

  // „Erwerb anlegen“: 200.000,00 for 1/1, contract 01.03.2026, transfer 01.04.2026, the buyer and the seller.
  await page.getByRole('link', { name: 'Erwerb anlegen', exact: true }).first().click();
  const create = page.getByRole('form', { name: 'Erwerb anlegen', exact: true });
  await create.getByLabel('Objekt', { exact: true }).selectOption({ label: ACQUISITION_PROPERTY_NAME });
  await create.getByLabel('Kaufpreis (EUR)', { exact: true }).fill('200000,00');
  await create.getByLabel('Vertrag vom', { exact: true }).fill('2026-03-01');
  await create.getByLabel('Übergang von Besitz, Nutzen und Lasten (optional)', { exact: true }).fill('2026-04-01');
  await create.getByRole('group', { name: 'Käufer', exact: true }).getByLabel(BUYER_NAME, { exact: true }).check();
  await create.getByRole('group', { name: 'Verkäufer (optional)', exact: true }).getByLabel(SELLER_NAME, { exact: true }).check();
  await create.getByLabel('Quellen (optional, eine je Zeile)', { exact: true }).fill('Kaufvertrag (synthetisch)');
  await askAndSend(page, create, 'Erwerb jetzt anlegen?', 'Ja, Erwerb anlegen', /\/api\/v1\/acquisitions$/);
  await expect(tab(page, 'Überblick')).toHaveAttribute('aria-current', 'page');

  // „Eigentumswechsel erfassen“ on the tab „Eigentum“: the seller's row pre-ticked, the buyer 1/1 from the transfer.
  await tab(page, 'Eigentum').click();
  await page.getByRole('button', { name: 'Eigentumswechsel erfassen', exact: true }).click();
  await expect(page.getByLabel(`${SELLER_NAME}, Anteil 1/1, ab 01.01.2025`)).toBeChecked();
  await page.getByLabel(`Anteil von ${BUYER_NAME}`, { exact: true }).fill('1/1');
  await page.getByLabel('Grund', { exact: true }).fill('Kauf (synthetisch)');
  await askAndSend(page, page.locator('main'), 'Eigentumswechsel jetzt erfassen?', 'Ja, Eigentumswechsel erfassen', /\/ownership-changes$/);
  await expectNoSideScroll(page, 'the tab „Eigentum“ after the ownership change');

  // „Bestätigen“ on the Überblick.
  await tab(page, 'Überblick').click();
  const confirmed = page.waitForResponse((r) => r.url().endsWith('/confirm') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Bestätigen', exact: true }).click();
  await page.getByRole('dialog', { name: 'Erwerb jetzt bestätigen?', exact: true }).getByRole('button', { name: 'Ja, bestätigen', exact: true }).click();
  expect((await confirmed).status()).toBe(200);
  await expect(page.getByText('Bestätigt am', { exact: true })).toBeVisible();

  // „Kosten erfassen“ and „Zahlung verknüpfen“ for the price with the imported debit.
  await tab(page, 'Kosten und Zahlungen').click();
  await page.getByRole('button', { name: 'Kosten erfassen', exact: true }).click();
  const cost = page.getByRole('form', { name: 'Kosten erfassen', exact: true });
  await cost.getByLabel('Art', { exact: true }).selectOption('NOTARY');
  await cost.getByLabel('Betrag', { exact: true }).fill('1500,00');
  await askAndSend(page, cost, 'Kosten jetzt erfassen?', 'Ja, Kosten erfassen', /\/costs$/);
  await page.getByRole('button', { name: 'Zahlung verknüpfen', exact: true }).click();
  const link = page.getByRole('form', { name: 'Zahlung verknüpfen', exact: true });
  await link.getByRole('button', { name: 'Buchungen suchen', exact: true }).click();
  await link.getByRole('list', { name: 'Buchungen', exact: true }).getByRole('radio').first().check();
  await link.getByLabel('für', { exact: true }).selectOption('kaufpreis');
  await askAndSend(page, link, 'Zahlung jetzt verknüpfen?', 'Ja, Zahlung verknüpfen', /\/payments$/);
  await expect(page.getByText('zählt', { exact: true }).first()).toBeVisible();
  await expectNoSideScroll(page, 'the tab „Kosten und Zahlungen“');

  // An allocation, then a second one that supersedes it.
  await tab(page, 'Aufteilung').click();
  await enterAllocation(page, '40000,00', '160000,00');
  await expect(page.getByRole('article', { name: 'Aktuelle Aufteilung von Boden und Gebäude', exact: true })).toContainText('40.000,00');
  await enterAllocation(page, '50000,00', '150000,00');
  await expect(page.getByRole('article', { name: 'Aktuelle Aufteilung von Boden und Gebäude', exact: true })).toContainText('50.000,00');
  // Only the list's own items: each card holds a nested list „Hinweise“ whose items getByRole('listitem') would count too.
  await expect(page.getByRole('list', { name: 'Frühere Aufteilungen', exact: true }).locator(':scope > li')).toHaveCount(1);
  await expectNoSideScroll(page, 'the tab „Aufteilung“ with its history');

  // The split per owner: the buyer carries everything, confirmed, no preview label; the table scrolls in its own box.
  await tab(page, 'Verteilung je Eigentümer').click();
  const split = page.getByRole('table', { name: 'Verteilung je Eigentümer', exact: true });
  await expect(split.getByRole('row', { name: new RegExp(`^${BUYER_NAME}`) })).toContainText('200.000,00');
  await expect(split.getByRole('row', { name: /^Summe/ })).toContainText('50.000,00');
  await expect(page.getByText(/^Vorläufig/)).toHaveCount(0);
  await expectNoSideScroll(page, 'the split per owner');
});
