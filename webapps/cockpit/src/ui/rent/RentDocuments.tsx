import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { DOCUMENT_NOT_RENDERED, RENT_DOCUMENT_LABELS, RENT_DOCUMENTS, rentDocumentFileName, type RentDocument } from '../../api/rent-documents';
import { describeError } from '../error-text';
import { OBJECT_URL_LIFETIME_MS, saveFile } from '../save-file';
import { secondaryButtonClass } from '../states';

/** A sending MRE recorded for a term, as the DE backend answers it (api-design.md §37.12 rule 2). */
export interface SentNotice {
  readonly document: RentDocument;
  /** ISO 8601 instant. */
  readonly sentAt: string;
}

/** Reads one PDF of the term in the browser, directly from MRE (`fetchRentDocument` with the session). */
export type ReadRentDocument = (document: RentDocument, signal?: AbortSignal) => Promise<Blob>;

/** Reads one PDF of any term of the Realm (`fetchRentDocument` with the session and the Realm), given by the realm page. */
export type ReadTermDocument = (
  request: { readonly document: RentDocument; readonly mreTenantId: string; readonly term: string },
  signal?: AbortSignal,
) => Promise<Blob>;

/** „Dokumente (PDF)“ of one term from the Realm's reader; nothing when the page has no reader. */
export function TermDocuments(props: {
  readonly read: ReadTermDocument | undefined;
  readonly mreTenantId: string;
  readonly term: string;
  readonly tenantName: string;
}) {
  const { read, mreTenantId, term } = props;
  if (read === undefined) return null;
  return <RentDocuments read={(document, signal) => read({ document, mreTenantId, term }, signal)} term={term} tenantName={props.tenantName} />;
}

const berlinDay = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Berlin' });

/** The day of a sending in Europe/Berlin, `DD.MM.YYYY`; undefined when unreadable. */
export function sentDay(sentAt: string): string | undefined {
  const time = Date.parse(sentAt);
  return Number.isNaN(time) ? undefined : berlinDay.format(time);
}

/**
 * „Gesendet laut MRE“ (§37.12 rule 2): per template, in MRE's order, the day of the last sending and the count when
 * more than one. The notices come newest first. No recipient: the DE backend never has it. `null` (MRE gave no state
 * for the term) shows nothing.
 */
export function SentNotices({ notices }: { readonly notices: readonly SentNotice[] | null }) {
  if (notices === null) return null;
  const sent = RENT_DOCUMENTS.map((document) => ({ document, sendings: notices.filter((n) => n.document === document) })).filter((d) => d.sendings.length > 0);
  return (
    <p data-field="gesendet">
      {'Gesendet laut MRE: '}
      {sent.length === 0
        ? 'nichts'
        : sent.map((d, index) => (
            <span key={d.document}>
              {index > 0 && ' · '}
              {`${RENT_DOCUMENT_LABELS[d.document]} am ${sentDay(d.sendings[0]?.sentAt ?? '') ?? 'unbekannt'}`}
              {d.sendings.length > 1 && ` (${d.sendings.length}-mal)`}
            </span>
          ))}
    </p>
  );
}

/** The sentence under the notices: what „gesendet“ means (rule 2). */
export const SENT_MEANING = '„Gesendet“ heißt: MRE hat den Versand verbucht. Ob die E-Mail angekommen ist oder gelesen wurde, sieht das Cockpit nicht.';

function problemText(error: unknown): string {
  if (error instanceof ApiError && error.code === DOCUMENT_NOT_RENDERED) return 'Dieses Dokument kann MRE gerade nicht erzeugen.';
  const { title, text } = describeError(error);
  return `${title}: ${text}`;
}

/**
 * „Dokumente (PDF)“ of one term (§37.12 rule 3): the four PDFs, each to show („Anzeigen“, a new tab with a `blob:`
 * URL) or to save („Herunterladen“, `<typ>-<YYYY-MM>-<name>.pdf`). Folded, so a list row stays short at 390 px. Each
 * click fetches the PDF afresh from MRE; nothing is kept, and the `blob:` URL is revoked after
 * `OBJECT_URL_LIFETIME_MS`. A `404` shows rule 3's text; nothing is retried.
 */
export function RentDocuments(props: { readonly read: ReadRentDocument; readonly term: string; readonly tenantName: string }) {
  const [busy, setBusy] = useState<RentDocument | undefined>(undefined);
  const [problems, setProblems] = useState<Partial<Record<RentDocument, string>>>({});
  const aborts = useRef<AbortController[]>([]);
  useEffect(
    () => () => {
      for (const a of aborts.current) a.abort();
    },
    [],
  );

  const run = async (document: RentDocument, use: (blob: Blob) => void, tab?: Window | null) => {
    const abort = new AbortController();
    aborts.current.push(abort);
    setBusy(document);
    setProblems((p) => ({ ...p, [document]: undefined }));
    try {
      use(await props.read(document, abort.signal));
    } catch (error) {
      tab?.close();
      if (!abort.signal.aborted) setProblems((p) => ({ ...p, [document]: problemText(error) }));
    } finally {
      aborts.current = aborts.current.filter((a) => a !== abort);
      if (!abort.signal.aborted) setBusy(undefined);
    }
  };

  const show = (document: RentDocument) => {
    // The tab is opened inside the click, so no popup blocker stops it; the PDF follows once it is read.
    const tab = window.open('', '_blank');
    if (tab !== null) tab.opener = null;
    void run(
      document,
      (blob) => {
        const url = URL.createObjectURL(blob);
        if (tab === null) window.open(url, '_blank', 'noopener');
        else tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
      },
      tab,
    );
  };
  const save = (document: RentDocument) => void run(document, (blob) => saveFile(blob, rentDocumentFileName(document, props.term, props.tenantName)));

  return (
    <details>
      <summary className="min-h-touch cursor-pointer py-2">Dokumente (PDF)</summary>
      <ul aria-label="Dokumente des Termins (PDF aus MRE)" className="flex flex-col gap-2">
        {RENT_DOCUMENTS.map((document) => (
          <li key={document} className="flex flex-wrap items-center gap-2">
            <span className="min-w-40">{RENT_DOCUMENT_LABELS[document]}</span>
            <button type="button" className={secondaryButtonClass} disabled={busy !== undefined} onClick={() => show(document)}>
              Anzeigen
            </button>
            <button type="button" className={secondaryButtonClass} disabled={busy !== undefined} onClick={() => save(document)}>
              Herunterladen
            </button>
            {busy === document && <span className="text-muted">wird von MRE erzeugt …</span>}
            {problems[document] !== undefined && (
              <span role="alert" className="text-danger-text">
                {problems[document]}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-label text-muted">Die PDFs erzeugt MRE mit seinen eigenen Beträgen; das Cockpit speichert sie nicht.</p>
    </details>
  );
}
