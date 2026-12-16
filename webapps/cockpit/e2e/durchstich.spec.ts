import { readFile } from 'node:fs/promises';
import { devices, expect, test, type Download, type Locator, type Page, type Request } from '@playwright/test';
import { expectAccess, expectNoSideScroll, realmPath, signIn } from './session';
import {
  ACCOUNT_IBAN,
  ACCOUNT_NAME,
  addLeaseTenant,
  addMonths,
  addPropertyToEdit,
  berlinToday,
  addSecondTenant,
  EDITED_PROPERTY_NAME,
  BORROWER_NAME,
  LENDER_NAME,
  CREATED_ACCOUNT_IBAN,
  CREATED_ACCOUNT_NAME,
  FIGURES_CONTRACT_NUMBER,
  FIGURES_LENDER_NAME,
  FIGURES_PROPERTY_NAME,
  LEASE_PROPERTY_NAME,
  LEASE_TENANT_NAME,
  mrePayments,
  mrePropertyType,
  PROPERTY_NAME,
  SECOND_PROPERTY_NAME,
  SECOND_TENANT_NAME,
  seed,
  TERM_OCT,
  WALK_CSV,
  WALK_CSV_NAME,
} from './stack';

/**
 * A reduced walk over steps 1–7 of ui-guide.md §10 plus step 8 against the real backend, the pinned MRE and PostgreSQL,
 * through Caddy (backlog VC-X-70): sign-in, the setup of Issue #365 (an account created and an MRE property linked in
 * the cockpit), CSV import with a synthetic file, the import found again in „Bisherige Importe“ (#369), both decisions
 * on review items, the split
 * from MRE's proposal (step 8) saved and the booking confirmed, the rent suggestion confirmed and written back to MRE.
 * The jsdom Durchstich (src/durchstich) stays the place for error and conflict cases and exact request bodies; this file
 * shows that the same clicks work against the real services. One test: each step needs the one before.
 */

const NBSP = ' ';
const euro = (amount: string) => `${amount}${NBSP}€`;

/** „Mieten“ opens on the month overview of the current month (api-design.md §37.10 rule 1); the other areas on their own page. */
async function nav(page: Page, area: 'Buchungen' | 'Import' | 'Mieten' | 'Mieter' | 'Objekte' | 'Finanzierung') {
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: area }).click();
  await expect(page.getByRole('heading', { level: 1, name: area === 'Mieten' ? 'Monatsübersicht' : area, exact: true })).toBeVisible();
}

async function openOverview(page: Page) {
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Übersicht' }).click();
  await expect(page.getByRole('region', { name: 'Verbindung', exact: true })).toBeVisible();
}

const openTasks = (page: Page) => page.getByRole('region', { name: 'Offene Aufgaben' });

/** Clicks a download button and reads the file the browser saved: its suggested name and its text (BOM kept). */
async function download(page: Page, button: string): Promise<{ name: string; text: string }> {
  const saved: Promise<Download> = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).click();
  const file = await saved;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}

test('import, review items, split from the MRE proposal, confirm, rent suggestion confirmed and written back to MRE', async ({ page }) => {
  const s = seed();
  const W = s.realmW.id;

  // Step 1: a deep link into the Realm, signed out; after the sign-in the same page.
  await page.goto(realmPath(W));
  await signIn(page, s.admin);
  await expectAccess(page, W);
  await expectNoSideScroll(page, 'overview');

  // Setup (Issue #365): an account created in the cockpit, with its IBAN required and checked, and the second MRE
  // property linked from MRE's list of the Realm; the seed's account and link were made through the API.
  const setup = page.getByRole('region', { name: 'Einrichtung' });
  await setup.getByRole('link', { name: 'Konto anlegen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Konto anlegen' })).toBeFocused();
  await expect(page.getByRole('list', { name: 'Konten' })).toContainText(ACCOUNT_NAME);
  await page.getByLabel('Kontoart').selectOption({ label: 'Kautionskonto' });
  await page.getByLabel('Name', { exact: true }).fill(CREATED_ACCOUNT_NAME);
  await page.getByRole('button', { name: 'Konto anlegen' }).click();
  await expect(page.getByText(/Für diese Kontoart ist die IBAN Pflicht/)).toBeVisible();
  await page.getByLabel('IBAN', { exact: true }).fill('DE02 1203 0000 0000 2020 52');
  await page.getByRole('button', { name: 'Konto anlegen' }).click();
  await expect(page.getByText(/Keine gültige IBAN/)).toBeVisible();
  await page.getByLabel('IBAN', { exact: true }).fill('de02 1203 0000 0000 2020 51');
  const createAccount = page.waitForResponse((r) => r.url().endsWith('/api/v1/financial-accounts') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Konto anlegen' }).click();
  const created = await createAccount;
  expect(created.status()).toBe(201);
  expect(created.request().postDataJSON()).toEqual({
    accountType: 'SECURITY_DEPOSIT',
    displayName: CREATED_ACCOUNT_NAME,
    currency: 'EUR',
    iban: CREATED_ACCOUNT_IBAN,
  });
  expect(created.request().headers()['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByText(`Konto „${CREATED_ACCOUNT_NAME}“ angelegt (Kautionskonto, IBAN ${CREATED_ACCOUNT_IBAN}).`)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Konten' })).toContainText(CREATED_ACCOUNT_NAME);
  await expectNoSideScroll(page, 'account setup');

  await page.getByRole('navigation', { name: 'Brotkrumen' }).getByRole('link', { name: 'Übersicht' }).click();
  await setup.getByRole('link', { name: 'Objekte verknüpfen' }).click();
  const mreList = page.getByRole('list', { name: 'Objekte in MicroRealEstate' });
  await expect(mreList.getByRole('listitem').filter({ hasText: PROPERTY_NAME })).toContainText('Verknüpft');
  // Objects are created in MRE: its landlord interface at /landlord of the same origin, in a new tab (Entscheidungen des
  // Projektinhabers, 2026-11-16, #372, und 2026-11-17, VC-X-80). The link is followed: the new tab loads the landlord UI
  // of the stack (service landlord-frontend behind the gateway), the cockpit tab stays where it is. Only the page load is
  // checked, not MRE's own pages after it (the curl checks of /landlord are in .github/scripts/compose-cockpit-gate.sh).
  const mreLink = page.getByRole('link', { name: 'MicroRealEstate öffnen' });
  await expect(mreLink).toHaveAttribute('href', '/landlord');
  await expect(mreLink).toHaveAttribute('target', '_blank');
  await expect(mreLink).toHaveAttribute('rel', 'noopener noreferrer');
  // The new tab's page load, as the browser itself records it (Navigation Timing): MRE may first redirect /landlord to the
  // browser's language (307 to /landlord/de-DE); the page it ends on is a 200 HTML document under /landlord.
  const [landlordTab] = await Promise.all([page.context().waitForEvent('page'), mreLink.click()]);
  await landlordTab.waitForLoadState('load');
  const loaded = await landlordTab.evaluate(() => {
    const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    return { path: new URL(entry?.name ?? 'about:blank').pathname, status: entry?.responseStatus, type: document.contentType };
  });
  expect(loaded.path).toMatch(/^\/landlord(\/|$)/);
  expect([loaded.status, loaded.type]).toEqual([200, 'text/html']);
  await landlordTab.close();
  expect(new URL(page.url()).pathname).toMatch(/\/einrichtung\/objekte$/);
  const link = page.waitForResponse((r) => r.url().endsWith('/api/v1/property-references/link'));
  await page.getByRole('button', { name: `${SECOND_PROPERTY_NAME} verknüpfen` }).click();
  expect((await link).status()).toBe(201);
  await expect(page.getByText(`„${SECOND_PROPERTY_NAME}“ ist verknüpft.`)).toBeVisible();
  await expect(mreList.getByRole('listitem').filter({ hasText: SECOND_PROPERTY_NAME })).toContainText('Verknüpft');
  await expectNoSideScroll(page, 'property setup');

  // Step 5: import the synthetic statement; the new row is booked, the two rows of the earlier import are review items.
  await nav(page, 'Import');
  // Exact: „Konto der Importe“ of the list's filter (VC-X-76) is on the same page.
  await page.getByLabel('Konto', { exact: true }).selectOption({ label: `${ACCOUNT_NAME} · ${ACCOUNT_IBAN}` });
  await page.getByLabel('CSV-Datei').setInputFiles({ name: WALK_CSV_NAME, mimeType: 'text/csv', buffer: Buffer.from(WALK_CSV) });
  const upload = page.waitForResponse((r) => r.url().endsWith('/api/v1/imports/bank-transactions') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Import ausführen' }).click();
  expect((await upload).status()).toBe(201);
  await expect(page.getByRole('heading', { name: 'Ergebnis des Imports' })).toBeVisible();
  const rows = page.getByRole('region', { name: 'Zeilen der Datei' }).getByRole('row');
  // By default only the rows with a hint; every row with „Alle Zeilen“.
  await expect(rows).toHaveCount(3);
  await expectNoSideScroll(page, 'import result');
  await page.getByRole('button', { name: 'Alle Zeilen' }).click();
  // „Alle Zeilen“ is the URL's `?zeilen=alle` (review of #349; optional, the owner has not decided on it).
  await expect(page).toHaveURL(/[?&]zeilen=alle$/);
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: 'Neu angelegt' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Klärfall' })).toHaveCount(2);

  // „Bisherige Importe“ under the form (#369, api-design.md §32.6): this import first, highlighted with its two open review
  // items, the seed's earlier import below it; the import is reached again from the list, without its address.
  const resultPath = new URL(page.url()).pathname;
  await nav(page, 'Import');
  const history = page.getByRole('list', { name: /^Bisherige Importe, Seite 1 von 1$/ });
  await expect(history.getByRole('listitem')).toHaveCount(2);
  const pending = history.getByRole('listitem').first();
  await expect(pending).toHaveAccessibleName(`${WALK_CSV_NAME}, Klärfälle offen`);
  await expect(pending).toContainText('2 offene Klärfälle');
  await expect(history.getByRole('listitem').nth(1)).toHaveAccessibleName('e2e-umsaetze-frueher.csv');
  // VC-X-75: the booking range of each import's own rows (the rent created, the two review items; the seed's two rows).
  await expect(pending).toContainText('Buchungen 01.10.2026 – 15.10.2026');
  await expect(history.getByRole('listitem').nth(1)).toContainText('Buchungen 05.10.2026 – 15.10.2026');
  await expectNoSideScroll(page, 'import list');
  // VC-X-76: „Nur mit offenen Klärfällen“ in the URL leaves this import only.
  await page.getByLabel('Nur mit offenen Klärfällen').check();
  await page.getByRole('button', { name: 'Filter anwenden' }).click();
  await expect(page).toHaveURL(/[?&]status=NEEDS_REVIEW$/);
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expectNoSideScroll(page, 'filtered import list');
  await pending.getByRole('link', { name: 'Klärfälle bearbeiten' }).click();
  await expect(page).toHaveURL(new RegExp(`${resultPath}$`));

  // Both decisions, each with its confirmation step.
  const insurance = page.getByRole('article').filter({ hasText: 'Gutschrift Testversicherung Nachtrag' });
  await insurance.getByRole('button', { name: 'Als eigenständige Buchung übernehmen' }).click();
  await insurance.getByRole('button', { name: 'Jetzt übernehmen' }).click();
  await expect(insurance.getByText(/Entschieden: Als eigenständige Buchung übernommen/)).toBeVisible();
  const utility = page.getByRole('article').filter({ hasText: 'Abschlag Testzaehler' });
  await utility.getByRole('button', { name: 'Nicht als neue Buchung übernehmen' }).click();
  await utility.getByRole('button', { name: 'Jetzt nicht übernehmen' }).click();
  await expect(utility.getByText(/Entschieden: Nicht als neue Buchung übernommen/)).toBeVisible();

  // Step 2: the rent in the list, opened by its date.
  await nav(page, 'Buchungen');
  await expectNoSideScroll(page, 'booking list');
  // At 1280 px the purpose carries its whole text as title (Issue #353, point 7); the account takes at most two lines,
  // with its whole name as title (Entscheidung des Projektinhabers, 2026-11-13). Herkunft is the short text without „Aus“.
  const rent = page.getByRole('row').filter({ hasText: 'Miete Oktober Testwohnung' });
  await expect(rent.getByTitle('Miete Oktober Testwohnung', { exact: true })).toBeVisible();
  const account = rent.getByTitle(ACCOUNT_NAME, { exact: true });
  expect(await account.evaluate((el) => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) * 2.5)).toBe(true);
  expect(await account.evaluate((el) => getComputedStyle(el).webkitLineClamp)).toBe('2');
  await expect(rent.getByRole('cell', { name: 'Bankimport (CSV)', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Buchung vom 01.10.2026 öffnen' }).click();
  await expect(page.getByText('Miete Oktober Testwohnung').first()).toBeVisible();
  // The h1 names the page; the area is in the breadcrumbs and the tab, the focus is on the title (Issue #353, point 5).
  const title = page.getByRole('heading', { level: 1, name: 'Buchung vom 01.10.2026' });
  await expect(title).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Brotkrumen' }).getByRole('link', { name: 'Buchungen' })).toBeVisible();
  await expect(page).toHaveTitle(/^Buchung vom 01\.10\.2026 · Buchungen · /);

  // Step 8 into step 3: MRE's proposal for the October term, taken over into the draft, then saved exactly.
  const proposal = page.getByRole('region', { name: 'Aufteilungsvorschlag aus MRE' });
  // The proposal starts collapsed, its first sentence as the summary (Issue #353, point 9).
  await expect(proposal.getByLabel('Mieter in MRE (ID)')).toBeHidden();
  await proposal.getByText('Für einen Mieteingang: Mieter und Miettermin in MRE wählen, bei einer Sammelzahlung mehrere.').click();
  // #364: the Realm has no earlier match, so the list of Tenants is empty and the MRE id is typed (the free text the owner
  // kept for a Tenant without an earlier match); the term is chosen from the Tenant's terms around the booking date.
  await expect(proposal.getByLabel('Mieter aus bisherigen Zuordnungen')).toBeDisabled();
  await proposal.getByLabel('Mieter in MRE (ID)').fill(s.tenantId);
  const termList = proposal.getByLabel('Miettermin aus MRE');
  await expect(termList).toBeEnabled();
  await expect(proposal.getByText(/Termine von 08\.2026 bis 11\.2026, um das Buchungsdatum\./)).toBeVisible();
  await termList.selectOption(TERM_OCT);
  await expect(proposal.getByLabel('Miettermin (MRE-Schlüssel JJJJMMTTHH)')).toHaveValue(TERM_OCT);
  await proposal.getByRole('button', { name: 'Vorschlag laden' }).click();
  const terms = proposal.getByRole('list', { name: 'Gewählte Termine' });
  await expect(terms).toContainText(`Kaltmiete laut Mietvertrag${euro('700,00')}`);
  await expect(terms).toContainText(`Nebenkosten laut Mietvertrag${euro('150,00')}`);
  await expect(terms).toContainText(`Sollbetrag des Termins (MRE)${euro('850,00')}`);
  await expect(proposal).toContainText('deckt sie genau.');
  await proposal.getByRole('button', { name: 'Vorschlag in Aufteilung übernehmen' }).click();
  await expect(page.getByText(/Vorschlag in den Entwurf übernommen/)).toBeVisible();
  const editor = page.getByRole('region', { name: 'Aufteilung bearbeiten' });
  const split = page.waitForResponse((r) => /\/api\/v1\/transactions\/[^/]+\/splits$/.test(r.url()) && r.request().method() === 'PUT');
  await editor.getByRole('button', { name: 'Aufteilung speichern' }).click();
  expect((await split).status()).toBe(200);
  // #368: the Tenant's lease has one object, linked by the seed, so the proposal set it on both splits.
  const sent = (await split).request().postDataJSON() as { splits: { propertyReferenceId?: unknown }[] };
  expect(sent.splits.map((s) => typeof s.propertyReferenceId)).toEqual(['string', 'string']);
  // The version is in „Technische Angaben“, not in the message (Entscheidung des Projektinhabers, 2026-11-13).
  await expect(editor.getByText('Aufteilung gespeichert (Status „Aufgeteilt“).', { exact: true })).toBeVisible();
  // The saved split at a phone's width: no side scroll, and both amounts of the read-only table whole on the screen.
  await expect(page.getByRole('region', { name: 'Aufteilung', exact: true }).getByRole('row')).toHaveCount(3);
  await expectNoSideScroll(page, 'booking detail');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const amount of [euro('700,00'), euro('150,00')]) {
    const cell = page.getByRole('region', { name: 'Aufteilung', exact: true }).getByText(amount, { exact: true });
    await cell.scrollIntoViewIfNeeded();
    const box = await cell.boundingBox();
    expect(box !== null && box.x >= 0 && box.x + box.width <= 390, amount).toBe(true);
  }
  await page.setViewportSize(devices['Desktop Chrome'].viewport);

  // Step 4: confirm the booking with its confirmation step; the proposal is gone, the rent cash is free for matching.
  await page.getByRole('button', { name: 'Buchung bestätigen' }).click();
  await page.getByRole('button', { name: 'Jetzt bestätigen' }).click();
  await expect(page.getByText('Buchung bestätigt (Status „Bestätigt“). Die Aufteilung ist jetzt unveränderlich.', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Aufteilungsvorschlag aus MRE' })).toHaveCount(0);
  const coverage = page.getByRole('region', { name: 'Mietabgleich dieser Buchung' });
  await expect(coverage).toContainText(`Mietanteil der Buchung${euro('850,00')}Davon bestätigt zugeordnet${euro('0,00')}Noch frei${euro('850,00')}`);

  // #381 part 2 (api-design.md §30.1A): in the Buchungsliste the confirmed rent payment reads „Miete nicht zugeordnet“
  // under its status, and „Mietanteil noch frei“ finds it.
  await nav(page, 'Buchungen');
  await expect(page.getByText('Miete nicht zugeordnet', { exact: true })).toHaveCount(1);
  await page.getByRole('checkbox', { name: 'Mietanteil noch frei' }).check();
  await page.getByRole('button', { name: 'Filter anwenden' }).click();
  await expect(page).toHaveURL(/\?rentAllocation=NONE%2CPARTIAL$/);
  await expect(page.getByRole('link', { name: 'Buchung vom 01.10.2026 öffnen' })).toHaveCount(1);
  await expectNoSideScroll(page, 'transaction list with the rent allocation');

  // Issue #441: the Kassenbuch of this filtered list as a file, fetched through the client with token and Realm header,
  // in both dialects of api-design.md §58S; the scope over the buttons comes from the list's total.
  await expect(page.getByText('Mit den aktuellen Filtern, 1 Buchung.', { exact: true })).toBeVisible();
  const plain = await download(page, 'Kassenbuch herunterladen');
  expect(plain.name).toMatch(/^kassenbuch-\d{4}-\d{2}-\d{2}\.csv$/);
  expect(plain.text.startsWith('transactionId,bookingDate,valueDate,')).toBe(true);
  expect(plain.text.split('\r\n').filter((line) => line !== '')).toHaveLength(2);
  expect(plain.text).toContain(',850.00,850.00,EUR,CONFIRMED,BANK_CSV,Miete Oktober Testwohnung,');
  const excel = await download(page, 'Kassenbuch herunterladen für Excel');
  expect(excel.name).toMatch(/^kassenbuch-\d{4}-\d{2}-\d{2}-excel-de\.csv$/);
  expect(excel.text.startsWith('\ufefftransactionId;bookingDate;valueDate;')).toBe(true);
  expect(excel.text).toContain(';850,00;850,00;EUR;CONFIRMED;BANK_CSV;Miete Oktober Testwohnung;');
  await expect(page.getByText(/^Heruntergeladen: kassenbuch-.*-excel-de\.csv, 1 Buchung\.$/)).toBeVisible();

  // Step 6: suggest October, confirm the one suggestion, then write it back to MRE as its own step. „Abgleich“ is the
  // sub-page of „Mieten“ (§37.10).
  await nav(page, 'Mieten');
  await page.getByRole('link', { name: 'Abgleich', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Abgleich', exact: true })).toBeFocused();
  await page.getByLabel('Erster Monat').fill('2026-10');
  await page.getByLabel('Letzter Monat').fill('2026-10');
  await page.getByRole('button', { name: 'Vorschläge ermitteln' }).click();
  await expect(page.getByText('1 neuer Vorschlag für 2026-10 bis 2026-10.')).toBeVisible();
  await expectNoSideScroll(page, 'rent suggestions');
  await page.getByRole('list', { name: 'Neue Vorschläge' }).getByRole('link', { name: 'Vorschlag prüfen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Zuordnung' })).toBeFocused();
  await expect(page.getByLabel('Zu bestätigender Betrag (€)')).toHaveValue('850,00');
  await page.getByRole('button', { name: 'Zuordnung bestätigen' }).click();
  await expect(page.getByText('Zuordnung bestätigt', { exact: false }).first()).toBeVisible();
  expect(await mrePayments(s, TERM_OCT)).toEqual([]);

  // Issue #439: „Offene Aufgaben“ on the overview counts the confirmed match not yet in MRE and links the rent list with
  // exactly that filter (VC-X-87); opening the overview sends nothing but reads.
  const commandsSent: string[] = [];
  // Every command under /api/ except the session's token refresh (`POST /api/v2/authenticator/…`), which may fall into any
  // step; a write to MRE stays visible (review of #447).
  const watch = (r: Request) => {
    const path = new URL(r.url()).pathname;
    if (r.method() !== 'GET' && path.startsWith('/api/') && !path.startsWith('/api/v2/authenticator/')) commandsSent.push(`${r.method()} ${r.url()}`);
  };
  page.on('request', watch);
  await openOverview(page);
  const rentTask = openTasks(page).getByRole('listitem', { name: 'Übertragung an MRE ausstehend' });
  await expect(rentTask).toContainText('1 bestätigte Zuordnung nicht an MRE übertragen');
  await expect(openTasks(page).getByText(/^Abgerufen /)).toBeVisible();
  await expectNoSideScroll(page, 'overview with open tasks');
  page.off('request', watch);
  expect(commandsSent).toEqual([]);
  await rentTask.getByRole('link', { name: 'Übertragung an MRE ausstehend' }).click();
  await expect(page).toHaveURL(/\/mieten\/abgleich\?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED$/);
  const pendingList = page.getByRole('list', { name: /^Zuordnungen, Seite 1 von 1/ });
  await expect(pendingList.getByRole('listitem')).toHaveCount(1);
  // §37.10 rule 1: an old bookmark of the list, with the same filter, is forwarded in the cockpit, the query unchanged.
  await page.goto(`${realmPath(W, 'mietabgleich')}?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED`);
  await expect(page).toHaveURL(/\/mieten\/abgleich\?status=CONFIRMED&mreWriteBackState=NOT_WRITTEN%2CFAILED$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Abgleich', exact: true })).toBeVisible();
  await expect(pendingList.getByRole('listitem')).toHaveCount(1);
  await pendingList.getByRole('link', { name: 'Zuordnung öffnen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Zuordnung' })).toBeFocused();

  const writeBack = page.waitForResponse((r) => r.url().endsWith('/write-back-to-mre'));
  await page.getByRole('button', { name: 'An MRE übertragen' }).click();
  await page.getByRole('button', { name: 'Jetzt an MRE übertragen' }).click();
  expect((await writeBack).status()).toBe(200);
  await expect(page.getByText('MRE: übertragen')).toBeVisible();
  // Issue #361 des Projektinhabers, 2026-11-16: the answer of the decision („nichts übertragen“) is gone after the transfer.
  await expect(page.getByText(/nichts übertragen/)).toHaveCount(0);
  await expectNoSideScroll(page, 'rent reconciliation');
  const reconciliation = new URL(page.url()).pathname.split('/').at(-1) ?? '';
  expect(await mrePayments(s, TERM_OCT)).toEqual([{ amount: 850, reference: `DE-RPR-${reconciliation}` }]);
  // Issue #439: once written back, the overview no longer counts it.
  await openOverview(page);
  await expect(openTasks(page).getByRole('listitem', { name: 'Übertragung an MRE ausstehend' })).toContainText(
    '0 bestätigte Zuordnungen nicht an MRE übertragen',
  );

  // Issue #440 (api-design.md §37.8) and VC-X-94 (§37.9): the „Monatsübersicht“ is the landing page of „Mieten“ and shows
  // a month's terms read-only. October has two Tenants: the seed's, matched in DE and paid in MRE through the write-back
  // above, and a second one, unpaid in both. The names come from MRE's tenant list in the browser and never reach DE.
  const second = await addSecondTenant(s);
  const toDe: string[] = [];
  const recordDe = (r: Request) => {
    if (new URL(r.url()).pathname.startsWith('/api/v1/')) toDe.push([r.url(), r.postData() ?? '', JSON.stringify(r.headers())].join('\n'));
  };
  page.on('request', watch);
  page.on('request', recordDe);
  await nav(page, 'Mieten');
  await expect(page.getByRole('heading', { level: 1, name: 'Monatsübersicht', exact: true })).toBeFocused();
  await page.goto(realmPath(W, 'mieten/monat/2026-10'));
  const october = page.getByRole('list', { name: 'Miettermine Oktober 2026', exact: true });
  await expect(page.getByText('1 von 2 Terminen offen', { exact: true })).toBeVisible();
  await expect(october.getByRole('listitem')).toHaveCount(2);
  const paidRow = october.getByRole('listitem').filter({ hasText: TERM_OCT }).filter({ hasText: 'E2E Mieterin' });
  await expect(paidRow).toContainText('Deckung (Bankabgleich): Vollständig zugeordnet');
  await expect(paidRow).toContainText(/Stand laut MRE: bezahlt, gezahlt 850,00\s€ von 850,00\s€/);
  const unpaidRow = october.getByRole('listitem').filter({ hasText: SECOND_TENANT_NAME });
  await expect(unpaidRow).toContainText(SECOND_PROPERTY_NAME);
  await expect(unpaidRow).toContainText('Deckung (Bankabgleich): Nicht zugeordnet');
  await expect(unpaidRow).toContainText(/Stand laut MRE: nicht bezahlt, gezahlt 0,00\s€ von 500,00\s€/);
  await expect(unpaidRow).toContainText(second);
  await expect(page.getByLabel('Summen des Monats')).toHaveText(
    /Soll laut MRE: 1\.350,00\s€.*bestätigt zugeordnet auf Termine laut MRE: 850,00\s€.*offen: 500,00\s€.*überzahlt: 0,00\s€/,
  );
  await expect(page.getByRole('link', { name: 'In MRE öffnen', exact: true })).toHaveAttribute(
    'href',
    `/landlord/${encodeURIComponent(s.realmW.name)}/rents/2026.10`,
  );
  await page.getByRole('searchbox').fill('Zweiter');
  await expect(october.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('searchbox').fill('');
  await page.getByRole('link', { name: 'gedeckt', exact: true }).click();
  await expect(page).toHaveURL(/\/mieten\/monat\/2026-10\?deckung=gedeckt$/);
  await expect(october.getByRole('listitem')).toHaveCount(1);
  await expect(october.getByRole('listitem')).toContainText('E2E Mieterin');
  await expectNoSideScroll(page, 'month overview');
  await page.getByRole('link', { name: 'Nächster Monat', exact: true }).click();
  await expect(page).toHaveURL(/\/mieten\/monat\/2026-11\?deckung=gedeckt$/);
  await page.goto(realmPath(W, 'mieten/monat/2026-11'));
  const november = page.getByRole('list', { name: 'Miettermine November 2026', exact: true });
  await expect(page.getByText('2 von 2 Terminen offen', { exact: true })).toBeVisible();
  const novemberOwn = november.getByRole('listitem').filter({ hasText: 'E2E Mieterin' });
  await expect(novemberOwn).toContainText('Nicht zugeordnet');
  await expect(novemberOwn).toContainText('ohne Zuordnung');
  await novemberOwn.getByRole('link', { name: 'Termin öffnen', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Abdeckung eines Termins', exact: true })).toBeFocused();

  // VC-X-97 (api-design.md §37.10 rules 2 to 4): „Mieter“ lists both Tenants from MRE's own list, read-only; the seed's
  // detail shows its lease and the rent history, where October is the term matched in DE and paid in MRE above. The
  // history is DE's read by the Tenant's MRE id; no name reaches DE (checked with the month view's requests below).
  await nav(page, 'Mieter');
  const tenants = page.getByRole('region', { name: 'Mieter', exact: true }).getByRole('table');
  await expect(tenants.getByRole('row')).toHaveCount(3);
  const ownRow = tenants.getByRole('row').filter({ hasText: 'E2E Mieterin' });
  await expect(ownRow).toContainText(PROPERTY_NAME);
  await expect(ownRow).toContainText(/01\.10\.2026.*30\.09\.2027.*läuft.*850,00\s€ je Monat/);
  await expect(tenants.getByRole('row').filter({ hasText: SECOND_TENANT_NAME })).toContainText(SECOND_PROPERTY_NAME);
  await expectNoSideScroll(page, 'tenant list');
  await ownRow.getByRole('link', { name: 'E2E Mieterin', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/mieter/${s.tenantId}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Mieter im Detail', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'E2E Mieterin', exact: true })).toBeVisible();
  const lease = page.getByRole('region', { name: 'Mietvertrag', exact: true });
  await expect(lease).toContainText(PROPERTY_NAME);
  await expect(lease).toContainText(/Miete laut Vertrag: 700,00\s€/);
  await expect(lease).toContainText(/Nebenkosten: 150,00\s€/);
  const rentHistory = page.getByRole('region', { name: 'Mietgeschichte', exact: true });
  // Whether October 2026 is due depends on the day of the run: a future term sits behind the button.
  const future = rentHistory.getByRole('button', { name: /^Auch künftige Termine zeigen/ });
  await expect(rentHistory.getByRole('listitem').or(future).first()).toBeVisible();
  if (await future.isVisible()) await future.click();
  const octoberTerm = rentHistory.getByRole('listitem').filter({ hasText: 'Termin 01.10.2026' });
  await expect(octoberTerm).toContainText(/Zugeordnet \(Bankabgleich\): 850,00\s€ \(1 Zuordnung\)/);
  await expect(octoberTerm).toContainText('Deckung (Bankabgleich): Vollständig zugeordnet');
  await expect(octoberTerm).toContainText(/Stand laut MRE: bezahlt, gezahlt 850,00\s€ von 850,00\s€/);
  await expect(rentHistory.getByRole('listitem').filter({ hasText: 'Termin 01.11.2026' })).toContainText(/Zugeordnet \(Bankabgleich\): 0,00\s€/);
  await expectNoSideScroll(page, 'tenant detail');

  // VC-X-97 (§37.10 rules 5 and 6): the lease's property opens its detail, taken from MRE's own property list; the
  // property shows „vermietet an“ the Tenant, is linked in the cockpit (set up above) and lists the Tenant in its
  // occupancy. „Objekte“ lists both properties of the Realm, each with its Tenant.
  await lease.getByRole('link', { name: PROPERTY_NAME, exact: true }).click();
  await expect(page).toHaveURL(/\/objekte\/[0-9a-f]{24}$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Objekt im Detail', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: PROPERTY_NAME, exact: true })).toBeVisible();
  const propertyData = page.getByRole('region', { name: 'Objekt laut MRE', exact: true });
  await expect(propertyData).toContainText('vermietet an E2E Mieterin');
  await expect(propertyData).toContainText(/Fläche60\sm²/);
  await expect(propertyData).toContainText(/Im Cockpit verknüpftja/);
  const occupancy = page.getByRole('region', { name: 'Belegung', exact: true });
  await expect(occupancy.getByRole('link', { name: 'E2E Mieterin', exact: true })).toHaveAttribute('href', new RegExp(`/mieter/${s.tenantId}$`));
  await expectNoSideScroll(page, 'property detail');
  await nav(page, 'Objekte');
  const propertyRows = page.getByRole('region', { name: 'Objekte', exact: true }).getByRole('table').getByRole('row');
  await expect(propertyRows).toHaveCount(3);
  await expect(propertyRows.filter({ hasText: PROPERTY_NAME })).toContainText(/vermietet an E2E Mieterin\s*ja/);
  await expect(propertyRows.filter({ hasText: SECOND_PROPERTY_NAME })).toContainText(`vermietet an ${SECOND_TENANT_NAME}`);
  await expectNoSideScroll(page, 'property list');
  page.off('request', watch);
  page.off('request', recordDe);
  expect(commandsSent).toEqual([]);
  expect(toDe.length).toBeGreaterThan(0);
  expect(toDe.some((sent) => sent.includes(`/api/v1/rent-reconciliations/tenants/${s.tenantId}/history`))).toBe(true);
  for (const sent of toDe) for (const name of ['E2E Mieterin', SECOND_TENANT_NAME, SECOND_PROPERTY_NAME, 'Zweiter']) expect(sent).not.toContain(name);

  // #381 part 2: after the confirmed match the list reads „Miete zugeordnet“; the status stays „Bestätigt“ (P4-D3).
  await nav(page, 'Buchungen');
  await expect(page.getByText('Miete zugeordnet', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Miete nicht zugeordnet', { exact: true })).toHaveCount(0);
});

/**
 * Finanzierung, step F1 (Issue #409; ui-guide.md §6.8): a Loan created in the browser with its confirmation step, one
 * period of terms and one allocation set on the seed's linked property, each a `POST` with its `Idempotency-Key`, and
 * every new view without side scroll at 390 px. The seed creates no Party: lender and borrower are made in the browser
 * with „Person anlegen“ in „Darlehen anlegen“ (Entscheidung des Projektinhabers, 2026-12-06), so a new Realm comes to a
 * Loan without any API call (#409 acceptance). The jsdom Durchstich (src/durchstich/durchstich-finanzierung.test.tsx) holds the refusals and the Realm isolation.
 */
test('Finanzierung F1: a Loan with terms and an allocation set, made in the browser', async ({ page }) => {
  const s = seed();
  const W = s.realmW.id;
  await page.goto(realmPath(W));
  await signIn(page, s.admin);
  await expectAccess(page, W);
  await nav(page, 'Finanzierung');
  await expect(page.getByText('In diesem Bestand gibt es noch kein Darlehen.')).toBeVisible();
  await expectNoSideScroll(page, 'loan list, empty');

  await page.getByRole('link', { name: 'Darlehen anlegen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Darlehen anlegen' })).toBeFocused();
  // No Party yet: the notice offers „Person anlegen“ for the lender and for a borrower; the bank becomes the lender.
  await expect(page.getByText(/Dieser Bestand hat noch keine aktive Person/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Person anlegen (Darlehensnehmer)' })).toBeVisible();
  await expectNoSideScroll(page, 'loan form without parties');
  await page.getByRole('button', { name: 'Person anlegen (Kreditgeber)' }).click();
  await expect(page.getByRole('heading', { name: 'Person anlegen (Kreditgeber)' })).toBeFocused();
  await page.getByLabel('Art', { exact: true }).selectOption({ label: 'Organisation' });
  await page.getByLabel('Name', { exact: true }).fill(LENDER_NAME);
  await expectNoSideScroll(page, 'party form');
  await page.getByRole('button', { name: 'Person prüfen' }).click();
  await expect(page.getByRole('dialog', { name: 'Person jetzt anlegen?' })).toContainText(`Name: ${LENDER_NAME}`);
  await expectNoSideScroll(page, 'party confirmation');
  const createLender = page.waitForResponse((r) => r.url().endsWith('/api/v1/parties') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Person jetzt anlegen' }).click();
  const lender = await createLender;
  expect(lender.status()).toBe(201);
  expect(lender.request().headers()['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  expect(lender.request().postDataJSON()).toEqual({ partyType: 'ORGANIZATION', displayName: LENDER_NAME });
  await expect(page.getByText(`Person „${LENDER_NAME}“ angelegt und als Kreditgeber gewählt.`)).toBeVisible();
  await expect(page.getByLabel('Kreditgeber', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Kreditgeber', { exact: true }).locator('option:checked')).toHaveText(LENDER_NAME);
  // The borrower from the borrowers' picker: a person, ticked at once.
  await page.getByRole('button', { name: 'Person anlegen (Darlehensnehmer)' }).click();
  await page.getByLabel('Art', { exact: true }).selectOption({ label: 'Person' });
  await page.getByLabel('Name', { exact: true }).fill(BORROWER_NAME);
  await page.getByRole('button', { name: 'Person prüfen' }).click();
  const createBorrower = page.waitForResponse((r) => r.url().endsWith('/api/v1/parties') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Person jetzt anlegen' }).click();
  expect((await createBorrower).request().postDataJSON()).toEqual({ partyType: 'PERSON', displayName: BORROWER_NAME });
  await expect(page.getByRole('checkbox', { name: BORROWER_NAME })).toBeChecked();
  await page.getByLabel('Ursprungsbetrag in Euro').fill('250.000,00');
  await page.getByLabel('Vertragsdatum').fill('2026-01-15');
  await page.getByLabel('Auszahlung (optional)').fill('2026-02-01');
  await expectNoSideScroll(page, 'loan form');
  await page.getByRole('button', { name: 'Angaben prüfen' }).click();
  await expect(page.getByRole('dialog', { name: 'Darlehen jetzt anlegen?' })).toContainText(`Kreditgeber: ${LENDER_NAME}`);
  await expectNoSideScroll(page, 'loan confirmation');
  const createLoan = page.waitForResponse((r) => r.url().endsWith('/api/v1/loans') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Darlehen jetzt anlegen' }).click();
  const created = await createLoan;
  expect(created.status()).toBe(201);
  expect(created.request().headers()['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  expect(created.request().postDataJSON()).toMatchObject({
    principalOriginal: { amount: '250000.00', currency: 'EUR' },
    startDate: '2026-01-15',
    disbursementDate: '2026-02-01',
  });
  await expect(page.getByText(`Darlehen bei ${LENDER_NAME} über ${euro('250.000,00')} angelegt (Vertragsdatum 15.01.2026).`)).toBeVisible();

  await page.getByRole('link', { name: 'Darlehen öffnen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Darlehen bei ${LENDER_NAME}` })).toBeFocused();
  const overview = page.getByRole('region', { name: 'Angaben zum Darlehen' });
  await expect(overview).toContainText(BORROWER_NAME);
  await expect(overview).toContainText(euro('250.000,00'));
  await expectNoSideScroll(page, 'loan overview');

  await page.getByRole('navigation', { name: 'Teile des Darlehens' }).getByRole('link', { name: 'Konditionen' }).click();
  await expect(page).toHaveURL(/\/konditionen$/);
  await page.getByLabel('Gültig ab').fill('2026-02-01');
  await page.getByLabel('Zinssatz in % p. a.').fill('3,45');
  await page.getByLabel('Rate in Euro').fill('1.135,42');
  await page.getByLabel('Erste Zahlung').fill('2026-02-28');
  await page.getByLabel('Zinsbindung bis (optional)').fill('2036-01-31');
  await expectNoSideScroll(page, 'terms form');
  await page.getByRole('button', { name: 'Angaben prüfen' }).click();
  const createTerms = page.waitForResponse((r) => /\/api\/v1\/loans\/[^/]+\/terms$/.test(r.url()) && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Periode jetzt anhängen' }).click();
  expect((await createTerms).status()).toBe(201);
  const periods = page.getByRole('list', { name: 'Perioden' });
  await expect(periods).toContainText(`3,450${NBSP}% p. a.`);
  await expect(periods).toContainText(euro('1.135,42'));
  await expectNoSideScroll(page, 'loan terms');

  await page.getByRole('navigation', { name: 'Teile des Darlehens' }).getByRole('link', { name: 'Zuordnung' }).click();
  await expect(page).toHaveURL(/\/zuordnung$/);
  await page.getByLabel('Gültig ab').fill('2026-02-01');
  await page.getByLabel('Objekt 1').selectOption({ label: PROPERTY_NAME });
  await page.getByLabel('Anteil 1').fill('1/1');
  await expectNoSideScroll(page, 'allocation form');
  await page.getByRole('button', { name: 'Angaben prüfen' }).click();
  const createSet = page.waitForResponse((r) => /\/api\/v1\/loans\/[^/]+\/allocations$/.test(r.url()) && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Zuordnung jetzt anhängen' }).click();
  const set = await createSet;
  expect(set.status()).toBe(201);
  expect(set.request().postDataJSON()).toMatchObject({ validFrom: '2026-02-01', basis: 'MANUAL', allocations: [{ share: '1/1' }] });
  await expect(page.getByRole('list', { name: 'Anteile je Objekt' })).toContainText(`${PROPERTY_NAME}1/1`);
  await expectNoSideScroll(page, 'loan allocation');

  await nav(page, 'Finanzierung');
  await expect(page.getByRole('link', { name: `Darlehen vom 15.01.2026 bei ${LENDER_NAME} öffnen` })).toBeVisible();
  await expectNoSideScroll(page, 'loan list');
});

/**
 * Finanzierung, step F2 (Issue #409; ui-guide.md §6.8): the plan, the remaining debt on a chosen day, the payments of a
 * year and a lender's statement for the seed's Loan in Realm F, whose first rate is booked with another split than the
 * plan's. Every figure is the backend's (api-design.md §41.4, §41.6); the browser only shows it, each view without side
 * scroll at 390 px. The jsdom tests hold the refusals, the edge cases and the Realm isolation.
 */
test('Finanzierung F2: plan, remaining debt, payments and a lender statement of a booked Loan', async ({ page }) => {
  const s = seed();
  const F = s.realmF.id;
  const loan = `/cockpit/r/${F}/finanzierung/${s.loanF}`;
  await page.goto(realmPath(F, 'finanzierung'));
  await signIn(page, s.admin);
  await page.getByRole('link', { name: `Darlehen vom 15.01.2026 bei ${FIGURES_LENDER_NAME} öffnen` }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Darlehen bei ${FIGURES_LENDER_NAME}` })).toBeFocused();

  // Überblick: the remaining debt on 15.03.2026, chosen in the page; 10 000,00 less 940,00 booked principal.
  await page.getByLabel('Stichtag', { exact: true }).fill('2026-03-15');
  await page.getByRole('button', { name: 'Anzeigen' }).click();
  await expect(page).toHaveURL(`${loan}?stichtag=2026-03-15`);
  const debt = page.getByLabel('Restschuld am 15.03.2026');
  await expect(debt).toContainText(`Restschuld (Ist)${euro('9.060,00')}Aus bestätigten Buchungen`);
  await expect(debt).toContainText(`Restschuld (Plan)${euro('9.060,00')}`);
  await expect(debt).toContainText(`Restschuld laut Vertragsplan${euro('9.050,00')}`);
  await expect(debt).toContainText(`Abweichung zum Vertragsplan${euro('10,00')}`);
  await expect(page.getByRole('table', { name: 'Restschuld je Objekt am 15.03.2026' })).toContainText(`${FIGURES_PROPERTY_NAME}1/1${euro('9.060,00')}`);
  await expectNoSideScroll(page, 'loan overview with remaining debt');

  // Plan: the entries from the terms, the booked split differing from the first one, the rebasing on the booking.
  const tabs = page.getByRole('navigation', { name: 'Teile des Darlehens' });
  await tabs.getByRole('link', { name: 'Plan' }).click();
  await expect(page).toHaveURL(`${loan}/plan`);
  // The year in the URL (Entscheidung des Projektinhabers, 2026-12-06, zu #414 Frage 2); the seed's plan runs in 2026.
  await page.goto(`${loan}/plan?jahr=2026`);
  const plan = page.getByRole('table', { name: /^Planeinträge 2026, \d+ Zahlungen$/ });
  await expect(plan.getByRole('row').nth(1)).toHaveText(
    `Nr. 1 · 28.02.2026${euro('10.000,00')}${euro('50,00')}${euro('950,00')}${euro('1.000,00')}${euro('9.050,00')}`,
  );
  await expect(page.getByRole('list', { name: 'Hinweise zu Zahlung 1' })).toContainText(
    `gebucht Zinsen ${euro('60,00')}, Tilgung ${euro('940,00')}; geplant Zinsen ${euro('50,00')}, Tilgung ${euro('950,00')}`,
  );
  await expect(page.getByLabel('Zusammenfassung des Plans')).toContainText('Der Zins nach der Zinsbindung ist noch nicht bekannt');
  await expectNoSideScroll(page, 'loan plan');
  const years = page.getByRole('navigation', { name: 'Jahre des Plans' });
  await years.getByRole('link', { name: 'Folgejahr' }).click();
  await expect(page).toHaveURL(`${loan}/plan?jahr=2027`);
  await expect(page.getByText(/^Im Jahr 2027 ist keine Zahlung geplant; der Plan läuft vom 28\.02\.2026 bis zum/)).toBeVisible();
  await expectNoSideScroll(page, 'loan plan, year without entries');
  await years.getByRole('link', { name: 'Vorjahr' }).click();
  await expect(page).toHaveURL(`${loan}/plan?jahr=2026`);
  await expect(plan.getByRole('row').nth(1)).toContainText('Nr. 1 · 28.02.2026');

  // Zahlungen 2026: what the confirmed booking says, per object.
  await page.goto(`${loan}/zahlungen?jahr=2026`);
  await expect(page.getByLabel('Zahlungen 2026 insgesamt')).toHaveText(
    `Gezahlte Zinsen${euro('60,00')}Gezahlte Tilgung${euro('940,00')}Buchungen1 bestätigte Buchung`,
  );
  await expect(page.getByRole('table', { name: 'Zahlungen 2026 je Objekt' })).toContainText(`${FIGURES_PROPERTY_NAME}${euro('60,00')}${euro('940,00')}`);
  await expectNoSideScroll(page, 'loan payments');

  // Bankbestätigungen: amount, day and source with the confirmation step; DE compares it with the actual debt.
  await tabs.getByRole('link', { name: 'Bankbestätigungen' }).click();
  await expect(page.getByText('Noch keine Bankbestätigung erfasst.')).toBeVisible();
  await page.getByLabel('Datum der Bestätigung').fill('2026-03-31');
  await page.getByLabel('Saldo laut Bank in Euro').fill('9.000,00');
  await page.getByLabel('Quelle', { exact: true }).fill('E2E Saldenmitteilung (synthetisch)');
  await expectNoSideScroll(page, 'statement form');
  await page.getByRole('button', { name: 'Angaben prüfen' }).click();
  await expectNoSideScroll(page, 'statement confirmation');
  const created = page.waitForResponse((r) => r.url().endsWith('/balance-statements') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Bankbestätigung jetzt erfassen' }).click();
  const answer = await created;
  expect(answer.status()).toBe(201);
  expect(answer.request().headers()['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  expect(answer.request().postDataJSON()).toEqual({
    statementDate: '2026-03-31',
    balance: { amount: '9000.00', currency: 'EUR' },
    source: 'E2E Saldenmitteilung (synthetisch)',
  });
  const statements = page.getByRole('list', { name: 'Bankbestätigungen' });
  await expect(statements).toContainText(`Ist-Restschuld an dem Tag${euro('9.060,00')}`);
  await expect(statements).toContainText(`Abweichung${euro('-60,00')}`);
  await expectNoSideScroll(page, 'loan statements');
});

/**
 * Finanzierung, step F3 (Issue #409; ui-guide.md §6.8, api-design.md §41.5): the second rate of the Loan in Realm F, an
 * unconfirmed outflow of the seed on 31.03.2026, is split in the browser from „Zinsen und Tilgung vorschlagen“ (the plan's
 * nearest entry 2 of 28.03.2026: 45,25 interest, 954,75 principal on 9 050,00), saved with „Aufteilung speichern“ and confirmed as its own step;
 * then the Loan's tab „Zahlungen“ counts it. Nothing is saved or confirmed by the proposal itself. Runs after F2, whose
 * figures are of the first rate only. Issue #420: the Loan is named the same in the card, the rows and the stored split
 * set (its contract number first, visible at 390 px), and the confirmed rate is corrected with its Loan chosen in
 * „Korrigieren“ (§41.5: a wrong split of a Loan is fixed by `correct`); the payments then count the replacement.
 */
test('Finanzierung F3: a Loan rate split from the payment proposal, saved, confirmed, counted and corrected', async ({ page }) => {
  const s = seed();
  const F = s.realmF.id;
  await page.goto(realmPath(F, `buchungen/${s.rateF}`));
  await signIn(page, s.admin);
  await expect(page.getByRole('heading', { level: 1, name: 'Buchung vom 31.03.2026' })).toBeVisible();

  const rate = page.getByRole('region', { name: 'Darlehensrate' });
  // The Realm's only Loan is chosen already; the button only reads.
  const choice = rate.getByLabel('Darlehen', { exact: true });
  await expect(choice).toHaveValue(s.loanF);
  const loanName = `${FIGURES_CONTRACT_NUMBER} · ${FIGURES_LENDER_NAME} · ${euro('10.000,00')} · 15.01.2026`;
  await expect(choice.locator('option:checked')).toHaveText(loanName);
  await expectContractNumberShown(page, choice);
  const proposed = page.waitForResponse((r) => r.url().includes('/payment-proposal?') && r.request().method() === 'GET');
  await rate.getByRole('button', { name: 'Zinsen und Tilgung vorschlagen' }).click();
  const answer = await proposed;
  expect(answer.status()).toBe(200);
  expect(new URL(answer.url()).searchParams.get('transactionId')).toBe(s.rateF);
  await expect(rate.getByText(/Vorschlag in den Entwurf übernommen/)).toBeVisible();
  await expect(rate).toContainText('Aus dem Tilgungsplan (Plan aus Konditionen)');
  await expect(rate).toContainText(`Nr. 2 · 28.03.2026: Rate ${euro('1.000,00')}, Restschuld vorher ${euro('9.050,00')}`);
  await expect(rate).toContainText(`Zinsen ${euro('45,25')}, Tilgung ${euro('954,75')}`);
  await expect(rate.getByRole('list', { name: 'Vorgeschlagene Teilbeträge' })).toContainText(`Nicht zugeordneter Rest${euro('0,00')}`);
  const editor = page.getByRole('region', { name: 'Aufteilung bearbeiten' });
  await expect(editor.getByLabel('Betrag in EUR').first()).toHaveValue('45,25');
  await expect(editor.getByLabel('Betrag in EUR').nth(1)).toHaveValue('954,75');
  // Nothing is saved yet: without a stored split set the booking offers no „Buchung bestätigen“.
  await expect(page.getByRole('button', { name: 'Buchung bestätigen' })).toHaveCount(0);
  await expectNoSideScroll(page, 'payment proposal in the split editor');

  const split = page.waitForResponse((r) => /\/api\/v1\/transactions\/[^/]+\/splits$/.test(r.url()) && r.request().method() === 'PUT');
  await editor.getByRole('button', { name: 'Aufteilung speichern' }).click();
  expect((await split).status()).toBe(200);
  expect((await split).request().postDataJSON()).toEqual({
    splits: [
      { amount: { amount: '45.25', currency: 'EUR' }, financialCategoryCode: 'LOAN_INTEREST', loanId: s.loanF },
      { amount: { amount: '954.75', currency: 'EUR' }, financialCategoryCode: 'LOAN_PRINCIPAL', loanId: s.loanF },
    ],
  });
  await expect(editor.getByText('Aufteilung gespeichert (Status „Aufgeteilt“).', { exact: true })).toBeVisible();
  // The stored split set names the Loan as the editor does; its id only in the title (Issue #420 point 1).
  const stored = page.getByRole('region', { name: 'Aufteilung', exact: true });
  await expect(stored.getByRole('listitem').filter({ hasText: `Darlehen: ${loanName}` })).toHaveCount(2);
  await expect(stored).not.toContainText(s.loanF);
  await expectNoSideScroll(page, 'loan rate saved');

  await page.getByRole('button', { name: 'Buchung bestätigen' }).click();
  const confirmed = page.waitForResponse((r) => r.url().endsWith(`/transactions/${s.rateF}/confirm`) && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Jetzt bestätigen' }).click();
  expect((await confirmed).status()).toBe(200);
  await expect(page.getByText('Buchung bestätigt (Status „Bestätigt“). Die Aufteilung ist jetzt unveränderlich.', { exact: true })).toBeVisible();

  // The Loan's payments of 2026 now count both rates: 60,00 + 45,25 interest, 940,00 + 954,75 principal (DE's sums).
  await page.goto(`/cockpit/r/${F}/finanzierung/${s.loanF}/zahlungen?jahr=2026`);
  await expect(page.getByLabel('Zahlungen 2026 insgesamt')).toHaveText(
    `Gezahlte Zinsen${euro('105,25')}Gezahlte Tilgung${euro('1.894,75')}Buchungen2 bestätigte Buchungen`,
  );
  await expect(page.getByRole('table', { name: 'Zahlungen 2026 je Objekt' })).toContainText(`${FIGURES_PROPERTY_NAME}${euro('105,25')}${euro('1.894,75')}`);
  await expectNoSideScroll(page, 'loan payments after the booked rate');

  // „Korrigieren“ (Issue #420 point 5): the rate was split 25 cents off; the replacement's splits name the Loan again,
  // the second one chosen anew from the Loan list, with the split editor's rules.
  await page.goto(realmPath(F, `buchungen/${s.rateF}`));
  await page.getByRole('button', { name: 'Korrektur erfassen' }).click();
  await page.locator('#korrektur-reason').fill('Aufteilung laut Bankmitteilung');
  await page.getByRole('checkbox', { name: 'Aufteilung der Ersatzbuchung ändern' }).check();
  await page.locator('#korrektur-split-0-amount').fill('45,00');
  await page.locator('#korrektur-split-1-amount').fill('955,00');
  await page.locator('#korrektur-split-1-reference').selectOption('none');
  await page.locator('#korrektur-split-1-reference').selectOption('loan');
  await page.locator('#korrektur-split-1-loan').selectOption({ label: loanName });
  await expectContractNumberShown(page, page.locator('#korrektur-split-1-loan'));
  await expectNoSideScroll(page, 'correction with a Loan');
  await page.getByRole('button', { name: 'Korrektur ausführen' }).click();
  const corrected = page.waitForResponse((r) => r.url().endsWith(`/transactions/${s.rateF}/correct`) && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Jetzt korrigieren' }).click();
  expect((await corrected).status()).toBe(201);
  expect((await corrected).request().postDataJSON()).toEqual({
    reason: 'Aufteilung laut Bankmitteilung',
    replacement: {
      splits: [
        { amount: { amount: '45.00', currency: 'EUR' }, financialCategoryCode: 'LOAN_INTEREST', loanId: s.loanF },
        { amount: { amount: '955.00', currency: 'EUR' }, financialCategoryCode: 'LOAN_PRINCIPAL', loanId: s.loanF },
      ],
    },
  });
  await expect(page.getByRole('heading', { name: 'Korrektur ausgeführt' })).toBeVisible();

  // The replacement counts, the corrected original and its reversal do not: 60,00 + 45,00 and 940,00 + 955,00.
  await page.goto(`/cockpit/r/${F}/finanzierung/${s.loanF}/zahlungen?jahr=2026`);
  await expect(page.getByLabel('Zahlungen 2026 insgesamt')).toHaveText(
    `Gezahlte Zinsen${euro('105,00')}Gezahlte Tilgung${euro('1.895,00')}Buchungen2 bestätigte Buchungen`,
  );
  await expectNoSideScroll(page, 'loan payments after the correction');
});

/**
 * At 390 px the chosen Loan's text starts with its contract number and the number fits into the select (Issue #420
 * point 3: before, the end with the number was cut off). Measured with the select's own font, so no guess of a width.
 */
async function expectContractNumberShown(page: Page, select: Locator): Promise<void> {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(select.locator('option:checked')).toHaveText(new RegExp(`^${FIGURES_CONTRACT_NUMBER} · `));
  const fits = await select.evaluate((element, number) => {
    const style = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d');
    if (context === null) return false;
    context.font = style.font;
    const room = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return element.getBoundingClientRect().right <= 390 && context.measureText(number).width < room;
  }, FIGURES_CONTRACT_NUMBER);
  expect(fits, 'the contract number fits into the Loan choice at 390 px').toBe(true);
  if (before !== null) await page.setViewportSize(before);
}

/**
 * The property editor (api-design.md §37.11 rule 6, VC-X-98) against the real backend and the pinned MRE: „Bearbeiten“
 * on the property detail, the type set to „Haus“, saved through the DE backend, and MRE's own list then answers `house`.
 * The browser sends no changing request to MRE (rule 1, mutation 13); the detail says „Kein WEG-Objekt“ (VC-X-91). The
 * jsdom tests (src/ui/properties/property-editor.test.tsx) hold the conflict, the retry and the refusals.
 */
test('Objekt bearbeiten: the type set to „Haus“ in the cockpit, written to MRE through the DE backend', async ({ page }) => {
  const s = seed();
  const W = s.realmW.id;
  const propertyId = await addPropertyToEdit(s);
  const toMre: string[] = [];
  page.on('request', (request: Request) => {
    // MRE's data routes only: sign-in and token refresh of the authenticator are POSTs too, and no property write.
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/v2/') && !path.startsWith('/api/v2/authenticator/') && request.method() !== 'GET')
      toMre.push(`${request.method()} ${request.url()}`);
  });
  await page.goto(realmPath(W, `objekte/${propertyId}`));
  await signIn(page, s.admin);
  await expect(page.getByRole('heading', { level: 2, name: EDITED_PROPERTY_NAME, exact: true })).toBeVisible();
  await expect(page.getByText('Kein WEG-Objekt')).toHaveCount(0);
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  const form = page.getByRole('form', { name: 'Objekt bearbeiten' });
  await expect(form.getByLabel('Name', { exact: true })).toHaveValue(EDITED_PROPERTY_NAME);
  await expectNoSideScroll(page, 'property editor');
  await form.getByLabel('Art', { exact: true }).selectOption({ label: 'Haus' });
  const amend = page.waitForResponse((r) => r.url().endsWith(`/api/v1/mre-properties/${propertyId}/amend`) && r.request().method() === 'POST');
  await form.getByRole('button', { name: 'Speichern' }).click();
  const answer = await amend;
  expect(answer.status()).toBe(200);
  expect(answer.request().postDataJSON()).toEqual({ type: 'house' });
  await expect(page.getByText('Gespeichert in MRE.')).toBeVisible();
  const propertyData = page.getByRole('region', { name: 'Objekt laut MRE', exact: true });
  await expect(propertyData).toContainText(/ArtHaus\s*Kein WEG-Objekt/);
  expect(await mrePropertyType(s, propertyId)).toBe('house');
  expect(toMre).toEqual([]);
});

test('Dokumente (PDF): a term’s invoice from MRE, shown in a new tab and saved under <typ>-<YYYY-MM>-<name>.pdf (§37.12 rule 3)', async ({ page }) => {
  const s = seed();
  const W = s.realmW.id;
  const toDe: string[] = [];
  page.on('request', (request: Request) => {
    if (new URL(request.url()).pathname.startsWith('/api/v1/')) toDe.push(`${request.method()} ${decodeURIComponent(request.url())}`);
  });
  await page.goto(realmPath(W, `mieter/${s.tenantId}`));
  await signIn(page, s.admin);
  const history = page.getByRole('region', { name: 'Mietgeschichte' });
  const october = history.getByRole('listitem').filter({ hasText: 'Termin 01.10.2026' }).first();
  await october.getByText('Dokumente (PDF)', { exact: true }).click();
  const invoice = october.getByRole('listitem').filter({ hasText: /^Rechnung/ });
  await expectNoSideScroll(page, 'tenant history with the PDFs open');

  // „Anzeigen“: the PDF in a new tab from a blob: URL, fetched in the browser directly from MRE.
  const fromMre = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v2/documents/invoice/${s.tenantId}/${TERM_OCT}`);
  const popup = page.waitForEvent('popup');
  // Headless Chromium has no PDF viewer: the tab's navigation to the PDF becomes a download of the `blob:` URL and the
  // tab stays on about:blank. Listen on the new tab before the click, so the download cannot come first.
  const inTab = new Promise<Download>((resolve) => page.context().once('page', (opened) => opened.once('download', resolve)));
  await invoice.getByRole('button', { name: 'Anzeigen', exact: true }).click();
  const answer = await fromMre;
  expect(answer.status()).toBe(200);
  expect(answer.headers()['content-type']).toMatch(/^application\/pdf/);
  expect(answer.request().headers()['organizationid']).toBe(W);
  const tab = await popup;
  const shown = await inTab;
  expect(shown.url()).toMatch(/^blob:/);
  expect((await readFile(await shown.path())).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await tab.close();

  // „Herunterladen“: the cockpit's own file name, the name in the overlay's character set, no id.
  const saved: Promise<Download> = page.waitForEvent('download');
  await invoice.getByRole('button', { name: 'Herunterladen', exact: true }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toBe('rechnung-2026-10-E2E Mieterin.pdf');
  expect((await readFile(await file.path())).subarray(0, 5).toString('latin1')).toBe('%PDF-');

  // The PDF never passes the DE backend, and no request to it carries the Tenant's name.
  expect(toDe.filter((r) => r.includes('documents'))).toEqual([]);
  expect(toDe.filter((r) => r.includes('Mieterin'))).toEqual([]);
});

test('Senden: with the DE backend’s switch off, the month view and the term show the text and no „Senden …“ (§37.12 rule 5)', async ({ page }) => {
  const s = seed();
  const W = s.realmW.id;
  const sends: string[] = [];
  page.on('request', (request: Request) => {
    if (new URL(request.url()).pathname === '/api/v1/mre-rent-notices/send') sends.push(request.url());
  });
  // The stack passes no DE_ALLOW_SENDING_EMAILS to the DE backend (betrieb.md §9.4): the switch reads as off.
  const sending = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/mre-rent-notices/sending');
  await page.goto(realmPath(W, 'mieten/monat/2026-10'));
  await signIn(page, s.admin);
  expect(await (await sending).json()).toEqual({ enabled: false });
  const october = page.getByRole('list', { name: 'Miettermine Oktober 2026', exact: true });
  const row = october.getByRole('listitem').filter({ hasText: TERM_OCT }).filter({ hasText: 'E2E Mieterin' });
  await expect(row.getByText('Senden ist in dieser Installation ausgeschaltet', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Senden …' })).toHaveCount(0);
  await expectNoSideScroll(page, 'month overview with the sending switch off');

  await page.goto(realmPath(W, `mieten/termin/${s.tenantId}/${TERM_OCT}`));
  const documents = page.getByRole('region', { name: 'Dokumente aus MRE' });
  await expect(documents.getByText('Senden ist in dieser Installation ausgeschaltet', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Senden …' })).toHaveCount(0);
  expect(sends).toEqual([]);
});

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
