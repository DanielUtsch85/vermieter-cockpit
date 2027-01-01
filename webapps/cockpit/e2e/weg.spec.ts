import { expect, test, type Page } from '@playwright/test';
import { expectNoSideScroll, realmPath, signIn } from './session';
import { seed, WEG_NAME, WEG_UNIT_NAME } from './stack';

// A file of its own (weg.md amendment of 2026-12-24, test 11: "a new browser-e2e file"). Its Realm E is its own, so the
// order of the files does not matter for it.

/** Clicks „Angaben prüfen“, then the dialog's yes, and waits for the write's answer. */
async function askAndSend(page: Page, dialog: string, yes: string, path: RegExp): Promise<void> {
  await page.getByRole('button', { name: 'Angaben prüfen', exact: true }).click();
  const written = page.waitForResponse((r) => path.test(new URL(r.url()).pathname) && r.request().method() !== 'GET');
  await page.getByRole('dialog', { name: dialog, exact: true }).getByRole('button', { name: yes, exact: true }).click();
  expect((await written).status()).toBeLessThan(300);
}

/** Saves the split editor and confirms the booking (the split is frozen from then on). */
async function saveAndConfirm(page: Page, transactionId: string): Promise<void> {
  const editor = page.getByRole('region', { name: 'Aufteilung bearbeiten', exact: true });
  const split = page.waitForResponse((r) => r.url().endsWith(`/transactions/${transactionId}/splits`) && r.request().method() === 'PUT');
  await editor.getByRole('button', { name: 'Aufteilung speichern', exact: true }).click();
  expect((await split).status()).toBe(200);
  await expect(editor.getByText('Aufteilung gespeichert (Status „Aufgeteilt“).', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Buchung bestätigen', exact: true }).click();
  await page.getByRole('button', { name: 'Jetzt bestätigen', exact: true }).click();
  await expect(page.getByText('Buchung bestätigt (Status „Bestätigt“). Die Aufteilung ist jetzt unveränderlich.', { exact: true })).toBeVisible();
  // A confirmed booking gets no proposal (rule 11).
  await expect(page.getByRole('button', { name: 'Hausgeld-Vorschlag', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Jahresabrechnung wählen', exact: true })).toHaveCount(0);
}

/**
 * WEG code PR 3 (VC-X-127, test 11) against the real backend and MRE: „WEG“ is in the menu; a WEG is created, the flat
 * added as membership and a plan entered; the imported Hausgeld debit is split by „Hausgeld-Vorschlag“ after the
 * Rückfrage (origin, the plan's three components) and confirmed; a statement 2026 is entered and confirmed and its
 * comparison read; the debit of the Abrechnungsspitze is split by „Abrechnung ausgleichen“ and confirmed, and the detail
 * links the statement. The jsdom tests hold the choice rules, the refusal texts, AMBIGUOUS and the URL.
 */
test('WEG: create, membership, plan; Hausgeld by proposal; statement with comparison; settle the Abrechnungsspitze by proposal', async ({ page }) => {
  const s = seed();
  const E = s.realmE.id;
  await page.goto(realmPath(E, 'weg'));
  await signIn(page, s.admin);
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'WEG', exact: true })).toBeVisible();

  // The WEG.
  await page.getByRole('link', { name: 'WEG anlegen', exact: true }).first().click();
  await page.getByLabel('Name', { exact: true }).fill(WEG_NAME);
  await askAndSend(page, 'WEG jetzt anlegen?', 'WEG jetzt anlegen', /\/api\/v1\/wegs$/);
  await expect(page.getByRole('heading', { name: WEG_NAME, exact: true })).toBeVisible();

  // The membership of the flat from 01.01.2026.
  await page.getByRole('button', { name: 'Mitgliedschaft hinzufügen', exact: true }).click();
  const membership = page.getByRole('form', { name: 'Mitgliedschaft hinzufügen', exact: true });
  await membership.getByLabel('Wohnung', { exact: true }).selectOption({ index: 1 });
  await membership.getByLabel('Anteil', { exact: true }).fill('125,5');
  await membership.getByLabel('Gesamt', { exact: true }).fill('10.000');
  await membership.getByLabel('von', { exact: true }).fill('2026-01-01');
  await askAndSend(page, 'Mitgliedschaft jetzt hinzufügen?', 'Ja, hinzufügen', /\/memberships$/);
  await expect(page.getByRole('table', { name: 'Mitgliedschaften der WEG', exact: true })).toContainText(WEG_UNIT_NAME);

  // The plan 2026: 300,00 Hausgeld and 50,00 Rücklage a month, resolved on 20.11.2025.
  await page.getByRole('navigation', { name: 'Teile der WEG', exact: true }).getByRole('link', { name: 'Wirtschaftsplan', exact: true }).click();
  await page.getByRole('button', { name: 'Wirtschaftsplan erfassen', exact: true }).click();
  await page.getByLabel('Wirtschaftsjahr', { exact: true }).fill('2026');
  await page.getByLabel('gilt ab', { exact: true }).fill('2026-01-01');
  await page.getByLabel('Beschluss vom (optional)', { exact: true }).fill('2025-11-20');
  await page.getByLabel('Hausgeld monatlich', { exact: true }).fill('300,00');
  await page.getByLabel('Rücklage monatlich', { exact: true }).fill('50,00');
  await page.getByLabel('Umlagefähige Kosten (Jahr, gedruckt)', { exact: true }).fill('2.400,00');
  await page.getByLabel('Nicht umlagefähige Kosten (Jahr, gedruckt)', { exact: true }).fill('1.200,00');
  await askAndSend(page, 'Wirtschaftsplan jetzt erfassen?', 'Ja, erfassen', /\/economic-plans$/);
  await expect(page.getByRole('list', { name: 'Wirtschaftspläne', exact: true })).toContainText('2026');

  // The Hausgeld debit: the proposal asks first, fills only after „Ja“, and the URL stays.
  await page.goto(realmPath(E, `buchungen/${s.hausgeldE}`));
  const url = page.url();
  await page.locator('#hausgeld-wohnung').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Hausgeld-Vorschlag', exact: true }).click();
  const ask = page.getByRole('group', { name: 'Hausgeld-Vorschlag übernehmen?', exact: true });
  await expect(ask).toContainText('Vorschlag aus dem Wirtschaftsplan vom 20.11.2025.');
  await expect(ask.getByRole('list', { name: 'Vorgeschlagene Teilbeträge', exact: true }).getByRole('listitem')).toHaveCount(3);
  await expectNoSideScroll(page, 'the Rückfrage of the Hausgeld proposal');
  await ask.getByRole('button', { name: 'Ja, in den Entwurf übernehmen', exact: true }).click();
  expect(page.url()).toBe(url);
  await saveAndConfirm(page, s.hausgeldE);

  // The statement 2026: 150,60 costs, 120,00 paid, Abrechnungsspitze 30,60 (Nachzahlung); confirmed; its comparison.
  await page.goto(realmPath(E, 'weg'));
  await page.getByRole('link', { name: `WEG ${WEG_NAME} öffnen`, exact: true }).click();
  await page.getByRole('navigation', { name: 'Teile der WEG', exact: true }).getByRole('link', { name: 'Jahresabrechnung', exact: true }).click();
  await page.getByRole('button', { name: 'Jahresabrechnung erfassen', exact: true }).click();
  const form = page.getByRole('form', { name: 'Jahresabrechnung erfassen', exact: true });
  await form.getByLabel('Wirtschaftsjahr', { exact: true }).fill('2026');
  await form.getByLabel('Zeitraum von', { exact: true }).fill('2026-01-01');
  await form.getByLabel('Zeitraum bis', { exact: true }).fill('2026-12-31');
  const line = form.getByRole('group', { name: 'Kostenzeile 1', exact: true });
  await line.getByLabel('Konto / Bezeichnung', { exact: true }).fill('Hausmeister');
  await line.getByLabel('Verteilerschlüssel', { exact: true }).fill('MEA');
  await line.getByLabel('Gesamtbetrag', { exact: true }).fill('12.000,00');
  await line.getByLabel('Anteil der Wohnung', { exact: true }).fill('150,60');
  for (const [label, value] of [
    ['Zwischensumme umlagefähig', '150,60'],
    ['Zwischensumme nicht umlagefähig', '0'],
    ['Gesamtkosten der Wohnung', '150,60'],
    ['Hausgeld angefordert', '120'],
    ['Hausgeld bezahlt', '120'],
    ['Abrechnungsspitze', '30,60'],
  ] as const)
    await form.getByLabel(label, { exact: true }).fill(value);
  await askAndSend(page, 'Jahresabrechnung jetzt als Entwurf erfassen?', 'Ja, erfassen', /\/annual-statements$/);
  const statement = page.getByRole('region', { name: /^Jahresabrechnung 2026/ });
  await expect(statement).toBeVisible();
  const confirmed = page.waitForResponse((r) => r.url().endsWith('/confirm') && r.request().method() === 'POST');
  await statement.getByRole('button', { name: 'Bestätigen', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Jahresabrechnung 2026 bestätigen?', exact: true })
    .getByRole('button', { name: 'Ja, bestätigen', exact: true })
    .click();
  expect((await confirmed).status()).toBe(200);
  const comparison = page.getByRole('region', { name: 'Abgleich', exact: true });
  await expect(comparison.getByLabel('Abrechnungsspitze', { exact: true })).toContainText('30,60');
  await expect(comparison).toContainText('Noch keine Buchung gleicht diese Abrechnung aus.');

  // The debit of the Abrechnungsspitze: settled by proposal against the confirmed statement.
  await page.goto(realmPath(E, `buchungen/${s.settlementE}`));
  await page.getByRole('button', { name: 'Jahresabrechnung wählen', exact: true }).click();
  await page.locator('#ausgleich-wohnung').selectOption({ index: 1 });
  await page.locator('#ausgleich-abrechnung').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Abrechnung ausgleichen', exact: true }).click();
  const settle = page.getByRole('group', { name: 'Abrechnungsausgleich übernehmen?', exact: true });
  await expect(settle).toContainText(`Vorschlag aus der Jahresabrechnung 2026 (${WEG_NAME}).`);
  await expect(settle).toContainText('Nachzahlung');
  await settle.getByRole('button', { name: 'Ja, in den Entwurf übernehmen', exact: true }).click();
  await saveAndConfirm(page, s.settlementE);
  const stored = page.getByRole('region', { name: 'Aufteilung', exact: true });
  await expect(stored.getByRole('link', { name: `Jahresabrechnung 2026 (${WEG_NAME})`, exact: true }).first()).toBeVisible();
  await expectNoSideScroll(page, 'the settled booking');
});
