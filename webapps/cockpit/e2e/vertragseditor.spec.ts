import { expect, test, type Request } from '@playwright/test';
import { expectNoSideScroll, realmPath, signIn } from './session';
import { addLeaseTenant, addMonths, berlinToday, LEASE_PROPERTY_NAME, LEASE_TENANT_NAME, seed } from './stack';

// A file of its own (coding-guidelines §3: durchstich.spec.ts is at its size limit). Its name sorts after
// durchstich.spec.ts on purpose: Playwright runs the files in order with one worker, and the Tenant this test adds to
// Realm W must not exist yet when durchstich.spec.ts counts the Realm's Tenants (`toHaveCount(3)` in the Mieter list).

/**
 * The lease editor (api-design.md §37.13 rule 8 and "Tests the implementation needs", VC-X-105) against the real backend
 * and the pinned MRE: on a Tenant of its own, „Vertrag ändern“ opens the three changes, each dialog without side scroll
 * at 390 px; the rent is changed from next month, confirmed after the preview and written to MRE through the DE backend.
 * The history then shows the new amount from that month and the old one before. The browser sends no changing request to
 * MRE and no name to DE. The jsdom tests (src/ui/tenants/lease-editor.test.tsx) hold the conflict, the refusals and the
 * drift; contract case 3 (services/de-backend) shows that MRE keeps the earlier terms.
 */
test('Vertrag ändern: the rent from next month changed in the cockpit, written to MRE through the DE backend', async ({ page }) => {
  const s = seed();
  const W = s.realmW.id;
  const tenantId = await addLeaseTenant(s);
  const thisMonth = berlinToday().slice(0, 7);
  const nextMonth = addMonths(thisMonth, 1);
  const term = (month: string) => `Termin 01.${month.slice(5)}.${month.slice(0, 4)}`;
  const toDe: string[] = [];
  const toMre: string[] = [];
  page.on('request', (request: Request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/v1/')) toDe.push(`${request.method()} ${decodeURIComponent(request.url())} ${request.postData() ?? ''}`);
    if (path.startsWith('/api/v2/') && !path.startsWith('/api/v2/authenticator/') && request.method() !== 'GET')
      toMre.push(`${request.method()} ${request.url()}`);
  });
  await page.goto(realmPath(W, `mieter/${tenantId}`));
  await signIn(page, s.admin);
  await expect(page.getByRole('heading', { level: 2, name: LEASE_TENANT_NAME, exact: true })).toBeVisible();
  const lease = page.getByRole('region', { name: 'Mietvertrag', exact: true });
  await expect(lease).toContainText(LEASE_PROPERTY_NAME);
  await expect(lease).toContainText(/Miete laut Vertrag: 600,00\s€/);
  const history = page.getByRole('region', { name: 'Mietgeschichte', exact: true });
  const dueIn = async (month: string) => {
    // Next month is a future term, folded behind the button (§37.10); it stays open once shown.
    const future = history.getByRole('button', { name: /^Auch künftige Termine zeigen/ });
    await expect(
      history
        .getByRole('listitem')
        .filter({ hasText: term(thisMonth) })
        .first(),
    ).toBeVisible();
    if (await future.isVisible()) await future.click();
    return history
      .getByRole('listitem')
      .filter({ hasText: term(month) })
      .first();
  };
  await expect(await dueIn(thisMonth)).toContainText(/Soll laut MRE: 700,00\s€/);
  await expect(await dueIn(nextMonth)).toContainText(/Soll laut MRE: 700,00\s€/);

  // The three changes, each dialog at 390 px (§37.13 "Tests the implementation needs", Cockpit).
  await page.getByRole('button', { name: 'Vertrag ändern', exact: true }).click();
  const changes = page.getByRole('region', { name: 'Vertrag ändern', exact: true });
  await expect(changes.getByRole('button', { name: 'Kündigung eintragen', exact: true })).toBeEnabled();
  await expectNoSideScroll(page, 'lease changes');
  for (const [kind, field] of [
    ['Kündigung eintragen', 'Gekündigt zum'],
    ['Vertrag verlängern', 'Neues Mietende'],
  ] as const) {
    await changes.getByRole('button', { name: kind, exact: true }).click();
    const dialog = page.getByRole('region', { name: kind, exact: true });
    await expect(dialog.getByLabel(field, { exact: true })).toBeVisible();
    await expectNoSideScroll(page, `lease dialog ${kind}`);
    await dialog.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  }
  const title = 'Miete oder Nebenkosten ändern ab …';
  await changes.getByRole('button', { name: title, exact: true }).click();
  const form = page.getByRole('form', { name: title });
  await expect(form.getByLabel('Ab Monat', { exact: true })).toHaveValue(nextMonth);
  await expect(form.getByLabel('Miete (Kaltmiete) ab dem Monat', { exact: true })).toHaveValue('600,00');
  await expectNoSideScroll(page, 'lease dialog amounts');
  await form.getByLabel('Miete (Kaltmiete) ab dem Monat', { exact: true }).fill('650,00');
  await form.getByRole('button', { name: 'Weiter', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: `${title}: bestätigen` });
  await expect(confirm).toContainText(/Miete laut MRE 600,00\s€ → 650,00\s€/);
  const send = confirm.getByRole('button', { name: 'In MRE ändern', exact: true });
  await expect(send).toBeEnabled();
  await expectNoSideScroll(page, 'lease change confirmation');
  const amend = page.waitForResponse((r) => r.url().endsWith(`/api/v1/mre-tenants/${tenantId}/lease/amend`) && r.request().method() === 'POST');
  // The history read again after the change: the checks below run on MRE's state after it, not on the page's earlier one.
  const reread = page.waitForResponse((r) => r.url().includes(`/api/v1/rent-reconciliations/tenants/${tenantId}/history`) && r.request().method() === 'GET');
  await send.click();
  const answer = await amend;
  expect(answer.status()).toBe(200);
  const body = answer.request().postDataJSON() as Record<string, unknown>;
  expect(body).toEqual({ change: 'AMOUNTS_FROM', mrePropertyId: expect.stringMatching(/^[0-9a-f]{24}$/), effectiveMonth: nextMonth, rent: '650.00' });
  expect(answer.request().headers()['if-match']).toMatch(/^"ml-[0-9a-f]{32}"$/);
  await expect(page.getByText(/^Vertrag in MRE geändert\./)).toBeVisible();
  await expect(page.getByText('Die Änderung ist in MRE gespeichert, aber MRE hat', { exact: false })).toHaveCount(0);

  // The history read again: the new amount from next month on, the old one before.
  expect((await reread).status()).toBe(200);
  await expect(await dueIn(nextMonth)).toContainText(/Soll laut MRE: 750,00\s€/);
  await expect(await dueIn(addMonths(nextMonth, 1))).toContainText(/Soll laut MRE: 750,00\s€/);
  await expect(await dueIn(thisMonth)).toContainText(/Soll laut MRE: 700,00\s€/);
  await expectNoSideScroll(page, 'tenant detail after the lease change');

  expect(toMre).toEqual([]);
  expect(toDe.some((sent) => sent.startsWith(`POST `) && sent.includes(`/mre-tenants/${tenantId}/lease/amend`))).toBe(true);
  for (const sent of toDe) for (const name of [LEASE_TENANT_NAME, 'Quendel', LEASE_PROPERTY_NAME]) expect(sent).not.toContain(name);
});
