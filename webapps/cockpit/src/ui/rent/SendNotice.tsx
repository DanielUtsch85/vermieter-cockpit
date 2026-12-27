import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { newIdempotencyKey, type DeClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import { DOCUMENT_NOT_RENDERED, RENT_DOCUMENT_LABELS, RENT_DOCUMENTS, type RentDocument } from '../../api/rent-documents';
import { readRentNoticeSending, recipientsOf, SEND_ERRORS, sendRentNotice, type RentNoticeSendDto } from '../../api/rent-notices';
import type { MreTenant } from '../../api/tenants';
import { realmKey } from '../../query';
import { monthName } from '../../rent/month-overview';
import { ConfirmStep } from '../ConfirmStep';
import { describeError } from '../error-text';
import { Notice, secondaryButtonClass } from '../states';
import { tenantKeys } from '../tenants/tenant-keys';
import { sentDay, type ReadTermDocument, type SentNotice } from './RentDocuments';
import { rentKeys } from './rent-keys';
import { useDraft } from '../forms/draft-guard';

/**
 * Sending one rent notice from the cockpit (api-design.md §37.12 rule 5, VC-X-100 code PR (4)). „Senden …“ opens a
 * `ConfirmStep` with the PDF that will be sent, embedded; „Jetzt senden“ stays disabled until that preview is shown and
 * while MRE has no e-mail address. The command goes to the DE backend with one `Idempotency-Key` per open dialog and
 * template: the key belongs to one body, so each template gets its own, made once per dialog and kept in a map, and
 * changing the template and back sends the first one again (Entscheidung des Projektinhabers, 2026-12-16). The Tenant's
 * name and addresses are read in the browser from MRE and never sent to the DE backend.
 */

/** What a page gives the dialog; without it no „Senden …“ is offered. */
export interface NoticeSending {
  readonly client: DeClient;
  readonly realmId: string;
  readonly epoch: number;
  /** MRE's list of Tenants, read in the browser (`listMreTenants`): the recipients' addresses. */
  readonly readTenants: (signal: AbortSignal) => Promise<readonly MreTenant[]>;
  /** One PDF of a term from MRE in the browser (`fetchRentDocument`): the preview. */
  readonly readDocument: ReadTermDocument;
  /** For tests: the Idempotency-Key of a new dialog. */
  readonly newKey?: () => string;
  /**
   * The Realm's registered members, read in the browser from `GET /api/v2/realms` (a count only): MRE puts them in blind
   * copy of each sending. More than one, and the dialog says so (`COPY_TO_MEMBERS`); unknown, and it says nothing.
   */
  readonly realmMembers?: number | undefined;
}

/** The dialog's sentence when the Realm has more than one member (Entscheidung des Projektinhabers, 2026-12-16). */
export const COPY_TO_MEMBERS = 'Kopie an die weiteren Mitglieder des Bestands';

/** The DE backend's switch (question 7), read once per Realm and epoch. */
export const noticeKeys = {
  sending: (realmId: string, epoch: number) => realmKey(realmId, epoch, 'rent-notice-sending'),
};

/** The text while the DE backend's switch is off (rule 5). */
export const SENDING_OFF = 'Senden ist in dieser Installation ausgeschaltet';

interface Outcome {
  readonly tone: 'success' | 'warning';
  readonly text: string;
}

/** Rule 5's texts for the four outcomes. */
export function outcomeText(answer: RentNoticeSendDto): Outcome {
  switch (answer.outcome) {
    case 'SENT':
      return { tone: 'success', text: `Gesendet am ${sentDay(answer.sentAt) ?? 'unbekannt'}` };
    case 'NOT_SENT':
      return { tone: 'warning', text: 'Nicht gesendet: der Versand ist in MRE ausgeschaltet.' };
    case 'NOT_RECORDED':
      return { tone: 'warning', text: 'MRE hat den Versand nicht verbucht. Bitte in MRE prüfen.' };
    case 'UNKNOWN':
      return { tone: 'warning', text: 'Ob die E-Mail gesendet wurde, ist unklar. Bitte in MRE prüfen.' };
  }
}

/** „Senden …“ of one term, or the text for the switch off; nothing while the switch is unread or unreadable. */
export function SendNotice(props: {
  readonly sending: NoticeSending | undefined;
  readonly mreTenantId: string;
  readonly term: string;
  readonly tenantName: string;
  /** The notices MRE recorded for the term, newest first; `null` when MRE gave none. */
  readonly notices: readonly SentNotice[] | null;
}) {
  if (props.sending === undefined) return null;
  return <SendNoticeOffer {...props} sending={props.sending} />;
}

function SendNoticeOffer(props: {
  readonly sending: NoticeSending;
  readonly mreTenantId: string;
  readonly term: string;
  readonly tenantName: string;
  readonly notices: readonly SentNotice[] | null;
}) {
  const { client, realmId, epoch } = props.sending;
  const enabled = useQuery({
    queryKey: noticeKeys.sending(realmId, epoch),
    queryFn: ({ signal }) => readRentNoticeSending(client, signal),
    retry: false,
  });
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | undefined>(undefined);
  const opener = useRef<HTMLButtonElement>(null);
  if (enabled.status !== 'success') return null;
  if (!enabled.data) {
    return (
      <p data-field="senden" className="text-muted">
        {SENDING_OFF}
      </p>
    );
  }
  return (
    <div data-field="senden" className="flex flex-col gap-2">
      {outcome !== undefined && (
        <div role="status">
          <Notice tone={outcome.tone}>{outcome.text}</Notice>
        </div>
      )}
      {open ? (
        <SendDialog
          {...props}
          onDone={(next) => {
            setOpen(false);
            if (next !== undefined) setOutcome(next);
            // Back to the button that opened the dialog, as every ConfirmStep does.
            setTimeout(() => opener.current?.focus(), 0);
          }}
        />
      ) : (
        <div>
          <button
            ref={opener}
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              setOutcome(undefined);
              setOpen(true);
            }}
          >
            Senden …
          </button>
        </div>
      )}
    </div>
  );
}

type Preview =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'shown'; readonly url: string }
  | { readonly status: 'error'; readonly text: string };

function previewProblem(error: unknown): string {
  if (error instanceof ApiError && error.code === DOCUMENT_NOT_RENDERED) return 'Dieses Dokument kann MRE gerade nicht erzeugen.';
  const { title, text } = describeError(error);
  return `${title}: ${text}`;
}

function sendProblem(error: unknown): { readonly done?: Outcome; readonly alert?: string; readonly switchedOff?: boolean } {
  if (error instanceof ApiError && error.code === SEND_ERRORS.inProgress) return { done: { tone: 'warning', text: 'Diese E-Mail wird gerade gesendet.' } };
  if (error instanceof ApiError && error.code === SEND_ERRORS.disabled) return { switchedOff: true };
  // Edge case 2: no mail account in MRE (or the Tenant has no address after all); recorded, a retry sends nothing.
  if (error instanceof ApiError && error.code === SEND_ERRORS.mreFailed) {
    return { done: { tone: 'warning', text: 'MRE konnte die E-Mail nicht senden. Ist in MRE ein E-Mail-Konto eingerichtet?' } };
  }
  const { title, text } = describeError(error);
  return { alert: `${title}: ${text}` };
}

function SendDialog(props: {
  readonly sending: NoticeSending;
  readonly mreTenantId: string;
  readonly term: string;
  readonly tenantName: string;
  readonly notices: readonly SentNotice[] | null;
  readonly onDone: (outcome: Outcome | undefined) => void;
}) {
  const { client, realmId, epoch, readTenants, readDocument } = props.sending;
  const newKey = props.sending.newKey ?? newIdempotencyKey;
  const queryClient = useQueryClient();
  const [document, setDocument] = useState<RentDocument>('rentcall');
  // One key per template, made once per dialog: back to a template is its first key again, so a retry after a failure
  // without an answer, through another template and back, cannot send twice.
  const keys = useRef(new Map<RentDocument, string>());
  const keyOf = (d: RentDocument): string => {
    const known = keys.current.get(d);
    if (known !== undefined) return known;
    const made = newKey();
    keys.current.set(d, made);
    return made;
  };
  keyOf(document);
  const [preview, setPreview] = useState<Preview>({ status: 'idle' });
  const [sending, setSending] = useState(false);
  // mre-integration.md §47.3 rule 1: the form's changed inputs, or its request on the way, are the page's draft.
  useDraft(sending);
  const [alert, setAlert] = useState<string | undefined>(undefined);
  const abort = useRef<AbortController | undefined>(undefined);
  const shownUrl = useRef<string | undefined>(undefined);

  const tenants = useQuery({ queryKey: tenantKeys.list(realmId, epoch), queryFn: ({ signal }) => readTenants(signal), retry: false });
  const recipients = tenants.status === 'success' ? recipientsOf(tenants.data, props.mreTenantId) : undefined;

  // The preview's blob: URL lives while the dialog shows it; it is revoked on a new template and when the dialog closes.
  const dropPreview = () => {
    abort.current?.abort();
    abort.current = undefined;
    if (shownUrl.current !== undefined) URL.revokeObjectURL(shownUrl.current);
    shownUrl.current = undefined;
  };
  useEffect(() => dropPreview, []);

  const choose = (next: RentDocument) => {
    if (next === document) return;
    dropPreview();
    setPreview({ status: 'idle' });
    setAlert(undefined);
    setDocument(next);
  };

  const showPreview = async () => {
    dropPreview();
    const controller = new AbortController();
    abort.current = controller;
    setPreview({ status: 'loading' });
    try {
      const blob = await readDocument({ document, mreTenantId: props.mreTenantId, term: props.term }, controller.signal);
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      shownUrl.current = url;
      setPreview({ status: 'shown', url });
    } catch (error) {
      if (!controller.signal.aborted) setPreview({ status: 'error', text: previewProblem(error) });
    }
  };

  const confirm = async () => {
    // One sending per dialog: the button is disabled while the request runs, and the backend's claim sends a second
    // request with the same key at most once (rule 4).
    setSending(true);
    setAlert(undefined);
    try {
      const answer = await sendRentNotice(client, keyOf(document), { mreTenantId: props.mreTenantId, term: props.term, document });
      dropPreview();
      props.onDone(outcomeText(answer));
      void queryClient.invalidateQueries({ queryKey: rentKeys.all(realmId, epoch) });
    } catch (error) {
      const problem = sendProblem(error);
      if (problem.switchedOff === true) {
        dropPreview();
        props.onDone(undefined);
        void queryClient.invalidateQueries({ queryKey: noticeKeys.sending(realmId, epoch) });
      } else if (problem.done !== undefined) {
        dropPreview();
        props.onDone(problem.done);
        void queryClient.invalidateQueries({ queryKey: rentKeys.all(realmId, epoch) });
      } else {
        // The same key for a retry of this dialog: the backend sends at most once.
        setAlert(problem.alert);
      }
    } finally {
      setSending(false);
    }
  };

  const id = `senden-${props.mreTenantId}-${props.term}`;
  const label = RENT_DOCUMENT_LABELS[document];
  const last = props.notices === null ? undefined : props.notices.find((n) => n.document === document);
  const lastText =
    props.notices === null ? 'unbekannt (MRE hat keinen Stand geliefert)' : last === undefined ? 'noch nie' : (sentDay(last.sentAt) ?? 'unbekannt');
  const hasRecipients = recipients !== undefined && recipients.length > 0;
  const waitText = preview.status !== 'shown' ? '„Jetzt senden“ ist erst möglich, wenn die Vorschau angezeigt wird.' : undefined;

  return (
    <ConfirmStep
      id={id}
      title="E-Mail senden"
      confirmLabel="Jetzt senden"
      sendingLabel="Wird gesendet …"
      sending={sending}
      disabled={preview.status !== 'shown' || !hasRecipients}
      describedBy={waitText === undefined ? undefined : `${id}-warten`}
      onConfirm={() => void confirm()}
      onCancel={() => {
        dropPreview();
        props.onDone(undefined);
      }}
    >
      <div className="mt-2 flex flex-col gap-2">
        <label className="flex flex-wrap items-center gap-x-3">
          <span>Art:</span>
          <select
            className="rounded-input border border-border px-2 py-1"
            value={document}
            disabled={sending}
            onChange={(event) => choose(event.target.value as RentDocument)}
          >
            {RENT_DOCUMENTS.map((d) => (
              <option key={d} value={d}>
                {RENT_DOCUMENT_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt>Monat</dt>
          <dd>{monthName(`${props.term.slice(0, 4)}-${props.term.slice(4, 6)}`)}</dd>
          <dt>Mieter</dt>
          <dd>{props.tenantName === '' ? 'Name in MRE nicht lesbar' : props.tenantName}</dd>
          <dt>Empfänger</dt>
          <dd data-field="empfaenger">
            {tenants.status === 'pending'
              ? 'wird aus MRE gelesen …'
              : tenants.status === 'error'
                ? 'Die Adressen aus MRE sind gerade nicht lesbar.'
                : hasRecipients
                  ? recipients.join(', ')
                  : 'Keine E-Mail-Adresse in MRE'}
          </dd>
          <dt>{`Zuletzt gesendet (${label})`}</dt>
          <dd>{lastText}</dd>
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={secondaryButtonClass} disabled={preview.status === 'loading' || sending} onClick={() => void showPreview()}>
            {preview.status === 'shown' ? 'Vorschau neu laden' : 'Vorschau anzeigen'}
          </button>
          {preview.status === 'loading' && <span className="text-muted">wird von MRE erzeugt …</span>}
          {preview.status === 'error' && (
            <span role="alert" className="text-danger-text">
              {preview.text}
            </span>
          )}
        </div>
        {preview.status === 'shown' && <iframe title={`Vorschau: ${label}`} src={preview.url} className="h-96 w-full rounded-card border border-border" />}
        {waitText !== undefined && (
          <p id={`${id}-warten`} className="text-label text-muted">
            {waitText}
          </p>
        )}
        {hasRecipients && <p className="font-semibold">{`Die E-Mail geht sofort an ${recipients.join(', ')}. Sie lässt sich nicht zurückholen.`}</p>}
        {(props.sending.realmMembers ?? 0) > 1 && <p data-field="kopie">{COPY_TO_MEMBERS}</p>}
        {alert !== undefined && (
          <p role="alert" className="text-danger-text">
            {alert}
          </p>
        )}
      </div>
    </ConfirmStep>
  );
}
