// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FlagEntry } from './TaxItems';

/**
 * VC-X-146 (api/taxation.md §58D Amendment of 2026-12-27, rule 6): the open item flag `LOAN_BORROWER_NOT_OWNER` with the
 * label and the sentence of ui-guide §6.13, word for word (Go des Projektinhabers, 2026-12-27, Abend, Frage 4 zu #648),
 * and its code; never „Hinweis von DE“. Synthetic ids.
 */
const SENTENCE =
  'Ein Darlehensnehmer dieses Darlehens ist am maßgeblichen Tag nicht Eigentümer des Objekts; DE rechnet ihm keine Zinsen zu. Prüfen Sie die Darlehensnehmer des Darlehens und die Eigentumsanteile; wer die Zinsen tatsächlich trägt, klären Sie mit Ihrer Kanzlei.';

describe('LOAN_BORROWER_NOT_OWNER in the tax-year view (VC-X-146)', () => {
  afterEach(cleanup);

  it('shows „Darlehensnehmer ohne Eigentum am Objekt“, the code, „(offen)“ and the sentence of ui-guide §6.13', () => {
    render(
      <ul>
        <FlagEntry
          flag={{
            code: 'LOAN_BORROWER_NOT_OWNER',
            level: 'OPEN',
            details: { loanId: '0000bbbb-0000-4000-8000-000000000001', borrowersNotOwners: ['0000dddd-0000-4000-8000-000000000001'] },
          }}
        />
      </ul>,
    );
    const entry = screen.getByRole('listitem');
    expect(entry.textContent).toContain('Darlehensnehmer ohne Eigentum am Objekt LOAN_BORROWER_NOT_OWNER (offen)');
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(entry.textContent).not.toContain('Hinweis von DE');
  });
});
