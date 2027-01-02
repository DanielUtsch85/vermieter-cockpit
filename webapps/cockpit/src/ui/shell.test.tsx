import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ApiError, CLIENT_CODES } from '../api/errors';
import { createQueryClient } from '../query';
import { AREAS, MENU_AREAS } from '../routing';
import { createMreAuthenticator } from '../session/mre-authenticator';
import { Session } from '../session/session';
import { SessionContext } from '../session/use-session';
import { AppShell } from './AppShell';
import { describeError, describeFieldError } from './error-text';
import { LoginPage } from './LoginPage';
import { AccessProblem, RealmPage } from './RealmPage';
import { ErrorState, pageTitle } from './states';

const REALM = '64b7f0c2a1b2c3d4e5f60718';

function render(node: ReactNode): string {
  const session = new Session(createMreAuthenticator(() => Promise.reject(new Error('no network in this test'))));
  return renderToStaticMarkup(
    <SessionContext.Provider value={session}>
      <QueryClientProvider client={createQueryClient()}>{node}</QueryClientProvider>
    </SessionContext.Provider>,
  );
}

describe('app shell (ui-guide.md §3.2)', () => {
  const overview = AREAS[0];
  const transactions = AREAS[1];
  if (overview === undefined || transactions === undefined) throw new Error('areas missing');

  it('shows the navigation (version 1, Finanzierung, #409, Personen, VC-X-167, Kautionen, VC-X-125, WEG, VC-X-127, and Erwerbe, VC-X-128) with Realm links, the Realm and the session', () => {
    const html = render(
      <AppShell realmId={REALM} realmName="Bestand Nord" area={transactions} email="admin1@example.com" access={null}>
        <p>Inhalt</p>
      </AppShell>,
    );
    for (const area of MENU_AREAS) expect(html).toContain(`>${area.label}</a>`);
    // VC-X-125 decided question 1: „Kautionen“ has its menu entry since its second code PR, after „Finanzierung“.
    expect(html).toContain(`href="/cockpit/r/${REALM}/kautionen"`);
    expect(html).toContain('>Kautionen</a>');
    expect(html.indexOf('>Finanzierung</a>')).toBeLessThan(html.indexOf('>Kautionen</a>'));
    // VC-X-127 rule 1: „WEG“ has its menu entry since code PR 3, after „Kautionen“.
    expect(html).toContain(`href="/cockpit/r/${REALM}/weg"`);
    expect(html.indexOf('>Kautionen</a>')).toBeLessThan(html.indexOf('>WEG</a>'));
    expect(html).toContain(`href="/cockpit/r/${REALM}/buchungen" aria-current="page"`);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('Bestand Nord');
    expect(html).toContain('Angemeldet als admin1@example.com');
    expect(html).toContain('<h1 tabindex="-1" class="text-title font-semibold">Buchungen</h1>');
    expect(html).toContain(`href="/cockpit/r/${REALM}/finanzierung"`);
    // VC-X-128 rule 1: „Erwerbe“ has its menu entry since code PR 3, after „WEG“.
    expect(html).toContain(`href="/cockpit/r/${REALM}/erwerbe"`);
    expect(html.indexOf('>WEG</a>')).toBeLessThan(html.indexOf('>Erwerbe</a>'));
    // VC-X-131 rule 1: „Steuern“ has its menu entry since code PR 3, after „Erwerbe“.
    expect(html).toContain(`href="/cockpit/r/${REALM}/steuern"`);
    expect(html.indexOf('>Erwerbe</a>')).toBeLessThan(html.indexOf('>Steuern</a>'));
    // api-design §19.2 rule 3 (VC-X-167, question 5): „Personen“ directly after „Finanzierung“, before „Kautionen“.
    expect(html).toContain(`href="/cockpit/r/${REALM}/personen"`);
    expect(html.indexOf('>Finanzierung</a>')).toBeLessThan(html.indexOf('>Personen</a>'));
    expect(html.indexOf('>Personen</a>')).toBeLessThan(html.indexOf('>Kautionen</a>'));
    // Investment is not built (ui-guide.md §3.1).
    expect(html).not.toContain('Investment');
    // VC-X-166: „Neu“ in the head, closed; its list is in the page but hidden (ui-guide.md §3.4).
    expect(html).toMatch(/aria-expanded="false" aria-controls="[^"]+">Neu<\/button>/);
    expect(html).toContain('Mieter, Objekte und Wohnungen pflegen Sie in MRE.');
  });

  it('a Realm page waits for the access check of DE before it shows content', () => {
    const html = render(<RealmPage realmId={REALM} area={overview} epoch={0} email={undefined} renewedAt={undefined} />);
    expect(html).toContain('Zugriff auf den Bestand wird geprüft');
    expect(html).not.toContain('Arbeitsbereiche');
  });

  it('a 403 of the access check offers the Realm choice and no retry; a 503 offers a retry and no other Realm', () => {
    const retry = () => undefined;
    const forbidden = render(<AccessProblem error={new ApiError(403, 'FORBIDDEN', 'No access to this Realm.')} onRetry={retry} />);
    expect(forbidden).toContain('Kein Zugriff');
    expect(forbidden).toContain('Anderen Bestand wählen');
    expect(forbidden).not.toContain('Erneut prüfen');
    const unavailable = render(<AccessProblem error={new ApiError(503, 'EXTERNAL_SYSTEM_ERROR', 'x')} onRetry={retry} />);
    expect(unavailable).toContain('Erneut prüfen');
    expect(unavailable).not.toContain('Anderen Bestand wählen');
  });

  it('the browser tab names the page and the Realm', () => {
    expect(pageTitle('Buchungen', 'Bestand Nord')).toBe('Buchungen · Bestand Nord · Vermieter Cockpit');
    expect(pageTitle('')).toBe('Vermieter Cockpit');
  });

  it('on small screens the navigation is a drawer behind a labelled menu button, closed at first', () => {
    const html = render(
      <AppShell realmId={REALM} realmName={undefined} area={overview} email={undefined} access={null}>
        <p>Inhalt</p>
      </AppShell>,
    );
    expect(html).toContain('aria-expanded="false" aria-controls="hauptnavigation">Menü</button>');
    expect(html).toContain('<nav id="hauptnavigation" aria-label="Hauptnavigation"');
    expect(html).toContain(REALM);
  });

  it('the sign-in page names the MRE account and an expired session', () => {
    expect(render(<LoginPage expired={false} />)).toContain('Mit dem Konto von MicroRealEstate');
    expect(render(<LoginPage expired={true} />)).toContain('Ihre Sitzung ist abgelaufen');
  });
});

describe('field errors in an error state (ui-guide.md §7.4, §90, §58W, §58X)', () => {
  const fields = [
    { field: 'splits.0.amount', code: 'SCALE_EXCEEDED' },
    { field: 'splits.0.zzz', code: 'INVALID_FORMAT' },
    { field: 'splits.0.amount.zzz', code: 'INVALID_FORMAT' },
    { field: '(body)', code: 'REQUIRED' },
    { field: '', code: 'INVALID_FORMAT' },
    { field: 'If-Match', code: 'SOMETHING_NEW' },
  ];

  it('shows every entry in the server order, dotted paths with their index as sent', () => {
    const html = render(<ErrorState error={new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', { fields }, fields)} />);
    const entries = [...html.matchAll(/<li><code class="font-mono">([^<]*)<\/code>: ([^<]*)<\/li>/g)].map((match) => `${match[1]}: ${match[2]}`);
    expect(entries).toEqual([
      'splits.0.amount: zu viele Nachkommastellen',
      'splits.0.zzz: ungültig oder nicht vorgesehen',
      'splits.0.amount.zzz: ungültig oder nicht vorgesehen',
      'Anfrageinhalt: fehlt',
      'Feld ohne Namen: ungültig oder nicht vorgesehen',
      'If-Match: Code SOMETHING_NEW',
    ]);
    expect(html).toContain('Eingaben prüfen');
    expect(html).toContain('Code VALIDATION_ERROR');
  });

  it('the 422 of the resolve of a review item shows its fields the same way (§58X question 2)', () => {
    const resolve = [{ field: 'decision', code: 'REQUIRED' }];
    const html = render(<ErrorState error={new ApiError(422, 'VALIDATION_ERROR', 'x', { fields: resolve }, resolve)} />);
    expect(html).toContain('<code class="font-mono">decision</code>: fehlt');
  });

  it('a refusal without fields has no list; names and codes that look special are taken literally', () => {
    expect(render(<ErrorState error={new ApiError(409, 'CONFLICT', 'x')} />)).not.toContain('Abgelehnte Angaben');
    expect(describeFieldError({ field: 'toString', code: 'constructor' })).toEqual({ name: 'toString', text: 'Code constructor' });
    expect(describeFieldError({ field: '(query)', code: 'INVALID_FORMAT' }).name).toBe('Abfrage');
  });

  it('the split codes of the area „Buchungen“ have German texts (VC-X-170, §90A); the name stays as sent', () => {
    const text = (field: string, code: string) => describeFieldError({ field, code });
    expect(text('splits.0.financialCategoryCode', 'UNKNOWN_CATEGORY')).toEqual({
      name: 'splits.0.financialCategoryCode',
      text: 'unbekannte oder nicht mehr aktive Kategorie',
    });
    expect(text('replacement.splits.1.loanId', 'NOT_ALLOWED_WITH_SECURITY_DEPOSIT').text).toBe(
      'neben einer Kaution nicht vorgesehen (eine Kaution gehört zu keinem Objekt und keinem Darlehen)',
    );
    expect(text('splits.0.loanId', 'NOT_ALLOWED_WITH_WEG_STATEMENT').text).toBe('neben einer Jahresabrechnung nicht vorgesehen');
    expect(text('splits.0.wegAnnualStatementId', 'NOT_ALLOWED_WITH_WEG_ASSESSMENT').text).toBe('neben einer Sonderumlage nicht vorgesehen');
    const unknown = [{ field: 'splits.0.financialCategoryCode', code: 'UNKNOWN_CATEGORY' }];
    const html = render(<ErrorState error={new ApiError(400, 'VALIDATION_ERROR', 'x', { fields: unknown }, unknown)} />);
    expect(html).toContain('unbekannte oder nicht mehr aktive Kategorie');
    expect(html).not.toContain('Code UNKNOWN_CATEGORY');
  });

  it('the codes of the area „Darlehen“ have German texts (VC-X-170, §90A item 2)', () => {
    const text = (field: string, code: string) => describeFieldError({ field, code }).text;
    expect(text('refinancedByLoanId', 'NOT_ALLOWED_FOR_REASON')).toBe('nur beim Grund „Umgeschuldet“ vorgesehen');
    expect(text('refinancedByLoanId', 'SELF_REFERENCE')).toBe('das Darlehen kann nicht sein eigenes Nachfolgedarlehen sein');
    expect(text('to', 'BEFORE_FROM')).toBe('liegt vor dem Beginn des Zeitraums');
    expect(text('principalOriginal', 'NOT_AMENDABLE')).toBe('nach dem Anlegen nicht mehr änderbar');
  });

  it('the codes of the area „Steuern und AfA“ have German texts (VC-X-170, §90A item 3)', () => {
    const text = (field: string, code: string) => describeFieldError({ field, code }).text;
    expect(text('amount.currency', 'NOT_ALLOWED')).toBe('in diesem Zusammenhang nicht vorgesehen');
    expect(text('distributionYears', 'NOT_ALLOWED_WITH_TREATMENT')).toBe('bei dieser steuerlichen Behandlung nicht vorgesehen');
    expect(text('itemized', 'NOT_ALLOWED_WITH_TAX_CATEGORY')).toBe('bei dieser Steuerkategorie nicht vorgesehen');
    expect(text('treatment', 'TAX_CATEGORY_TREATMENT_MISMATCH')).toBe('passt nicht zur Steuerkategorie');
    expect(text('reviewState', 'COMPLETION_YEAR_REQUIRED')).toBe('ohne Jahr der Fertigstellung nicht zu bestätigen');
    // §59H amendment of 2027-01-01, rule 9 (VC-X-158; Entscheidung des Projektinhabers, 2027-01-02, question 2): verbatim,
    // character for character, the full stop included.
    expect(text('items', 'ADDITION_IN_ACQUISITION_YEAR')).toBe(
      'Zugang im Erwerbsjahr oder davor: gehört zu den Anschaffungskosten des Wirtschaftsguts, nicht zu den nachträglichen Kosten; Einordnung prüfen.',
    );
  });

  it('the codes of the area „WEG“ have German texts (VC-X-170, §90A item 4)', () => {
    const text = (field: string, code: string) => describeFieldError({ field, code }).text;
    expect(text('instalments', 'INSTALMENTS_DO_NOT_SUM')).toBe('die Raten ergeben zusammen nicht den Anteil der Wohnung');
    expect(text('instalments', 'DUE_DATES_NOT_INCREASING')).toBe('die Fälligkeiten steigen nicht in der Reihenfolge der Positionen');
  });

  it('the codes of the area „Miete und MRE“ have German texts (VC-X-170, §90A item 5)', () => {
    const text = (field: string, code: string) => describeFieldError({ field, code }).text;
    expect(text('mreRentTerm', 'INVALID_TERM')).toBe('kein gültiger Terminschlüssel aus MRE (JJJJMMTTHH)');
    expect(text('to', 'RANGE_TOO_LONG')).toBe('Zeitraum länger als 12 Monate');
    expect(text('rent', 'NOT_ALLOWED_FOR_CHANGE')).toBe('bei dieser Art der Änderung nicht vorgesehen');
    expect(text('rentDueDays.1.validFrom', 'NOT_ASCENDING')).toBe('liegt nicht nach dem vorigen Eintrag');
  });
});

describe('error texts (ui-guide.md §7.4)', () => {
  it('403 says no access and offers no other Realm by itself', () => {
    expect(describeError(new ApiError(403, 'FORBIDDEN', 'No access to this Realm.')).title).toBe('Kein Zugriff');
  });

  it('503 names the service and the Retry-After', () => {
    expect(describeError(new ApiError(503, 'EXTERNAL_SYSTEM_ERROR', 'x', undefined, [], 12)).text).toContain('in 12 Sekunden');
  });

  it('no answer says the outcome is unclear; an unknown status keeps the code', () => {
    expect(describeError(new ApiError(0, CLIENT_CODES.network, 'x')).text).toContain('unklar');
    expect(describeError(new ApiError(418, 'SOMETHING_NEW', 'x')).text).toBe('HTTP 418, Code SOMETHING_NEW.');
    expect(describeError(new Error('x')).title).toBe('Unerwarteter Fehler');
  });
});
