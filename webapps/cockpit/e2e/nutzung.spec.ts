import { expect, test } from '@playwright/test';
import { seedUseRealm } from './nutzung-seed';
import { expectNoSideScroll, realmPath, signIn } from './session';
import { seed } from './stack';

// A file of its own; its Realm N is its own and seeded here, so the order of the files does not matter for it.

/**
 * „Nutzung im Jahr“ (VC-X-134 code PR 2; taxation.md §58ZA, test 16; ui-guide.md §6.13) against the real backend: 2026
 * without a statement shows every day „zu prüfen“ and the year „Vorläufig“; „Nutzung angeben“ is prefilled with the run,
 * FULL_RENT is chosen and sent after the Rückfrage, the view read again shows the period as DE sends it and no day
 * without a statement; „Ungültig setzen“ with a reason gives the year back its uncovered days, and „Angaben anzeigen“
 * lists the voided statement with its reason. The jsdom tests hold the refusals, the edge cases and the mutations.
 */
test('Nutzung im Jahr: entered as FULL_RENT, shown as DE sends it, voided with a reason', async ({ page }) => {
  const s = seed();
  const { realmN, referenceN } = await seedUseRealm(s);
  await page.goto(realmPath(realmN.id, `steuern/${referenceN}/2026`));
  await signIn(page, s.admin);
  const block = page.getByRole('region', { name: 'Nutzung im Jahr', exact: true });
  await expect(block.getByText('Für 2026 gibt es noch keine Angabe zur Nutzung.', { exact: true })).toBeVisible();
  await expect(block.getByRole('list', { name: 'Tage ohne Angabe', exact: true })).toHaveText('Ohne Angabe: 01.01.2026 bis 31.12.2026 (365 Tage) – zu prüfen');
  await expect(page.getByRole('region', { name: 'Stand des Jahres', exact: true }).getByText('Vorläufig', { exact: true })).toBeVisible();
  const flags = page.getByRole('region', { name: 'Stand des Jahres', exact: true }).getByRole('list', { name: 'Hinweise zum Jahr', exact: true });
  await expect(flags).toContainText('USE_STATUS_MISSING');

  await block.getByRole('button', { name: 'Nutzung angeben', exact: true }).click();
  const form = page.getByRole('region', { name: 'Nutzung angeben', exact: true });
  const first = form.getByRole('group', { name: 'Zeitraum 1', exact: true });
  await expect(first.getByLabel('von', { exact: true })).toHaveValue('2026-01-01');
  await expect(first.getByLabel('bis', { exact: true })).toHaveValue('2026-12-31');
  await first.getByRole('radio', { name: 'voll vermietet', exact: true }).check();
  await expectNoSideScroll(page, 'the form „Nutzung angeben“');
  await form.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(form.getByRole('dialog', { name: 'Nutzung für 2026 angeben?', exact: true })).toContainText(
    'Zeitraum 1: 01.01.2026 bis 31.12.2026, voll vermietet',
  );
  const created = page.waitForResponse((r) => r.url().endsWith(`/property-references/${referenceN}/use-statements`) && r.request().method() === 'POST');
  await form.getByRole('button', { name: 'Ja, Nutzung angeben', exact: true }).click();
  expect((await created).status()).toBe(201);
  expect((await created).request().postDataJSON()).toEqual({ year: 2026, periods: [{ from: '2026-01-01', until: '2026-12-31', use: 'FULL_RENT' }] });
  expect((await created).request().headers()['idempotency-key']).toMatch(/\S/);

  await expect(block.getByRole('list', { name: 'Zeiträume der Nutzung', exact: true })).toHaveText('01.01.2026 bis 31.12.2026 · 365 Tage · voll vermietet');
  await expect(block.getByRole('list', { name: 'Tage ohne Angabe', exact: true })).toHaveCount(0);
  await expect(page.getByText('USE_STATUS_MISSING')).toHaveCount(0);
  await expect(block.getByText('Nicht änderbar: Angabe ungültig setzen und neu angeben.', { exact: true })).toBeVisible();
  await expectNoSideScroll(page, 'the block „Nutzung im Jahr“');

  await block.getByRole('button', { name: 'Ungültig setzen', exact: true }).click();
  await block.getByLabel('Grund (Pflicht)', { exact: true }).fill('E2E falsch erfasst (synthetisch)');
  await block.getByRole('button', { name: 'Weiter', exact: true }).click();
  const voided = page.waitForResponse((r) => /\/use-statements\/[^/]+\/void$/.test(r.url()) && r.request().method() === 'POST');
  await block.getByRole('button', { name: 'Ja, ungültig setzen', exact: true }).click();
  expect((await voided).status()).toBe(200);
  expect((await voided).request().headers()['if-match']).toBe('"1"');
  await expect(block.getByRole('list', { name: 'Tage ohne Angabe', exact: true })).toHaveText('Ohne Angabe: 01.01.2026 bis 31.12.2026 (365 Tage) – zu prüfen');

  await block.getByRole('button', { name: 'Angaben anzeigen', exact: true }).click();
  await expect(block.getByRole('list', { name: 'Frühere Angaben', exact: true })).toContainText('E2E falsch erfasst (synthetisch)');
});
