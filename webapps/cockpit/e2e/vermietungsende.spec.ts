import { expect, test } from '@playwright/test';
import { expectNoSideScroll, realmPath, signIn } from './session';
import { LETTING_END_LENDER_NAME, LETTING_END_PROPERTY_NAME, seed } from './stack';

// A file of its own (coding-guidelines §3: durchstich.spec.ts is at its size limit). Its Realm L is its own, so the order
// of the files does not matter for it.

const NBSP = '\u00a0';
const euro = (amount: string) => `${amount}${NBSP}€`;

/**
 * The Loan after the end of letting (VC-X-121; api-design.md financing amendment of 2026-12-23, "Tests the implementation
 * needs" 6) against the real backend: the seed's Loan in Realm L, whose financed object is sold, shows the open review on
 * its Überblick; the proposal is read with an input, first a ratio, then fully repayable; the set prepared from it is
 * recorded after the confirmation, and the notice is resolved. Each view without side scroll at 390 px. The proposal's
 * inputs never reach the URL. The jsdom tests hold the refusals, the prefill conditions and the mutations.
 */
test('Darlehen nach dem Vermietungsende: the review, the proposal and the set from the end of letting', async ({ page }) => {
  const s = seed();
  const L = s.realmL.id;
  const urls: string[] = [];
  page.on('framenavigated', (frame) => urls.push(frame.url()));
  await page.goto(realmPath(L, `finanzierung/${s.loanL}`));
  await signIn(page, s.admin);
  await expect(page.getByRole('heading', { level: 1, name: `Darlehen bei ${LETTING_END_LENDER_NAME}` })).toBeVisible();

  const notice = page.getByRole('status').filter({ hasText: 'Vermietung des finanzierten Objekts beendet' });
  await expect(notice).toContainText('Satz ab dem Vermietungsende prüfen (Erlösverwendung, Ablösbarkeit).');
  await expect(notice).toContainText(LETTING_END_PROPERTY_NAME);
  await expect(notice).toContainText('Vermietungsende: 01.04.2026');
  await expectNoSideScroll(page, 'loan overview with the review');

  await notice.getByRole('button', { name: 'Vorschlag zur Zinsquote' }).click();
  await expect(notice.getByLabel('Tag der Verwendung')).toHaveValue('2026-04-01');
  // Case B of the section: 180.000,00 at the day before, 150.000,00 usable → 30.000,00 not repayable, ratio 1/6.
  await notice.getByLabel('Einsetzbarer Erlös').fill('150.000,00');
  const read = page.waitForResponse((r) => r.url().includes('/reviews/letting-ended'));
  await notice.getByRole('button', { name: 'Vorschlag lesen' }).click();
  const asked = new URL((await read).url());
  expect([...asked.searchParams.keys()]).toEqual(['propertyReferenceId', 'usableProceeds', 'asOf']);
  expect(asked.searchParams.get('usableProceeds')).toBe('150000.00');
  const figures = notice.getByRole('group', { name: 'Vorschlag' });
  await expect(figures).toContainText(`Restschuld am Tag vor dem Vermietungsende${euro('180.000,00')}`);
  await expect(figures).toContainText(`Kaufpreis laut Erwerb, nur zur Information${euro('250.000,00')}`);
  await expect(figures).toContainText(`Nicht ablösbar${euro('30.000,00')}`);
  await expect(figures).toContainText('1/6 (16,67 %)');
  await expect(notice).toContainText('Der Vorschlag wird nicht übernommen. Erfassen Sie den Satz selbst; DE speichert nichts.');
  await expectNoSideScroll(page, 'proposal of a ratio');

  // Case C: the proceeds cover the debt → fully repayable; prepared as a set wholly outside letting.
  await notice.getByLabel('Einsetzbarer Erlös').fill('200.000,00');
  await notice.getByRole('button', { name: 'Vorschlag lesen' }).click();
  await expect(figures).toContainText('vollständig ablösbar: kein vermietungsbezogener Anteil');
  await notice.getByRole('button', { name: 'Als Satz ab 01.04.2026 vorbereiten' }).click();
  await expect(page).toHaveURL(realmPath(L, `finanzierung/${s.loanL}/zuordnung`));
  const form = page.getByRole('form', { name: 'Zuordnung anhängen' });
  await expect(form.getByRole('radio', { name: 'Ganz außerhalb der Vermietung (keine Objekte)' })).toBeChecked();
  await expect(form.getByLabel('Gültig ab')).toHaveValue('2026-04-01');
  await form.getByLabel('Nachweise der Mittelverwendung').fill('E2E Notarvertrag Verkauf vom 01.03.2026 (synthetisch)');
  await expectNoSideScroll(page, 'set wholly outside letting');
  await form.getByRole('button', { name: 'Angaben prüfen' }).click();
  await expect(page.getByRole('dialog', { name: 'Zuordnung jetzt anhängen?' })).toContainText('Ganz außerhalb der Vermietung');
  const created = page.waitForResponse((r) => r.url().endsWith('/allocations') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Zuordnung jetzt anhängen' }).click();
  const answer = await created;
  expect(answer.status()).toBe(201);
  expect(answer.request().headers()['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  expect(answer.request().postDataJSON()).toEqual({
    validFrom: '2026-04-01',
    basis: 'MANUAL',
    allocations: [],
    outsideLetting: { share: '1/1' },
    useEvidence: ['E2E Notarvertrag Verkauf vom 01.03.2026 (synthetisch)'],
  });
  await expect(page.getByRole('listitem', { name: 'Ab 01.04.2026' })).toContainText('Ganz außerhalb der Vermietung');

  // The review is resolved: one neutral line with a link to the set.
  await page.getByRole('navigation', { name: 'Teile des Darlehens' }).getByRole('link', { name: 'Überblick' }).click();
  await expect(page.getByText(`Vermietungsende 01.04.2026 (${LETTING_END_PROPERTY_NAME}): geprüft, Satz ab 01.04.2026`)).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Vermietung des finanzierten Objekts beendet' })).toHaveCount(0);
  await expectNoSideScroll(page, 'loan overview, review resolved');
  expect(urls.filter((url) => url.includes('150000') || url.includes('200000') || url.includes('150.000'))).toEqual([]);
});
