import { ExactDecimal, canonicalJson, type AuditActor, type Fingerprinter } from '../../shared/index.js';
import type { MreObservation } from './property-reference.js';

/**
 * Editing an MRE property through the DE backend (api-design.md §37.11, VC-X-98, VC-X-91): the editable state as DE reads
 * it, its `ETag`, the amendment, and the checks of the command (no-op, verification). MRE stays the source of the data;
 * DE stores none of it (#455 answer 2), apart from the idempotency record, the AuditRecord and a linked PropertyReference's
 * cache (§37.11 question 6).
 */

/** MRE's eight property types (`webapps/landlord/src/components/properties/types.js`) and `house` (VC-X-91). */
export const MRE_PROPERTY_TYPES = ['store', 'building', 'apartment', 'room', 'office', 'garage', 'parking', 'letterbox', 'house'] as const;
export type MrePropertyType = (typeof MRE_PROPERTY_TYPES)[number];

/** The six keys of MRE's `address`, always all of them: MRE sets the nested path as a whole (§37.11 rule 3). */
export const MRE_ADDRESS_KEYS = ['street1', 'street2', 'zipCode', 'city', 'state', 'country'] as const;
export type MreAddressLines = { readonly [K in (typeof MRE_ADDRESS_KEYS)[number]]: string };

/**
 * One MRE property's editable fields as DE reads them (§37.11 rule 4): each as MRE holds it, `""` for a missing text,
 * `surface` and `price` as decimal texts or `null`. `price` is read and hashed, never written (question 4).
 */
export interface MreEditableProperty {
  readonly mrePropertyId: string;
  readonly type: string;
  readonly name: string;
  readonly description: string;
  readonly surface: string | null;
  readonly price: string | null;
  readonly address: MreAddressLines;
}

/** The fields the command may change, in the order of §37.11 rule 5. `price` is not one of them (question 4). */
export const AMENDABLE_FIELDS = ['type', 'name', 'description', 'surface', 'address'] as const;
export type AmendableField = (typeof AMENDABLE_FIELDS)[number];

/** The body of `POST /mre-properties/{id}/amend`, validated (§37.11 rule 5): at least one field. */
export interface MrePropertyAmendment {
  readonly type?: MrePropertyType;
  readonly name?: string;
  readonly description?: string;
  /** A canonical decimal text, or null for none. */
  readonly surface?: string | null;
  readonly address?: MreAddressLines;
}

/**
 * The strong `ETag` of a read state (§37.11 rule 4): `mp-` and the first 32 hex digits of SHA-256 over the canonical JSON
 * of exactly the seven fields. Any change of one of them changes it; `phone`, `digicode` and the occupancy are not read.
 */
export function mrePropertyETag(state: MreEditableProperty, fingerprinter: Fingerprinter): string {
  const seven = {
    mrePropertyId: state.mrePropertyId,
    type: state.type,
    name: state.name,
    description: state.description,
    surface: state.surface,
    price: state.price,
    address: Object.fromEntries(MRE_ADDRESS_KEYS.map((key) => [key, state.address[key]])),
  };
  return `mp-${fingerprinter.sha256Hex(canonicalJson(seven)).slice(0, 32)}`;
}

/** An `If-Match` tag of this command: `mp-` and 32 lower-case hex digits; any other tag never matches. */
export const MRE_PROPERTY_ETAG = /^mp-[0-9a-f]{32}$/;

/** Numeric equality of two decimal texts (`64.5` and `64.50` are one surface); texts that do not parse compare as text. */
function sameDecimal(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  try {
    return ExactDecimal.of(a).equals(ExactDecimal.of(b));
  } catch {
    return a === b;
  }
}

function sameField(field: AmendableField, state: MreEditableProperty, amendment: MrePropertyAmendment): boolean {
  switch (field) {
    case 'surface':
      return sameDecimal(state.surface, amendment.surface ?? null);
    case 'address':
      return MRE_ADDRESS_KEYS.every((key) => state.address[key] === amendment.address?.[key]);
    default:
      return state[field] === amendment[field];
  }
}

/** The fields of the amendment whose value differs from the state, in §37.11's order. */
export function changedFields(state: MreEditableProperty, amendment: MrePropertyAmendment): AmendableField[] {
  // `surface: null` is a value (none), so only `undefined` means "not in the amendment".
  return AMENDABLE_FIELDS.filter((field) => amendment[field] !== undefined && !sameField(field, state, amendment));
}

/** Whether every field of the amendment holds its value in the state: the no-op (rule 5 step 5) and the verification (step 8). */
export function holdsAmendment(state: MreEditableProperty, amendment: MrePropertyAmendment): boolean {
  return changedFields(state, amendment).length === 0;
}

/** What DE writes (rule 3): only the fields that differ from the state read, `address` whole. */
export function amendmentWrite(state: MreEditableProperty, amendment: MrePropertyAmendment): MrePropertyAmendment {
  const write: Record<string, unknown> = {};
  for (const field of changedFields(state, amendment)) write[field] = amendment[field] ?? null;
  return write;
}

/**
 * The identity of a request for `Idempotency-Key` (§15, rule 5 step 3): the path's id and the normalised body, not
 * `If-Match`. The surface is compared as a number, so `70.5` and `70.50` are one request.
 */
export function amendFingerprint(mrePropertyId: string, amendment: MrePropertyAmendment): string {
  const surface = amendment.surface === undefined || amendment.surface === null ? amendment.surface : ExactDecimal.of(amendment.surface).toString();
  return canonicalJson({ mrePropertyId, ...amendment, ...(surface === undefined ? {} : { surface }) });
}

/** The answer of a successful amend (rule 5, "Success"), as recorded for a replay: the state after the write and its tag. */
export interface MrePropertyAmendResult {
  readonly state: MreEditableProperty;
  readonly etag: string;
}

/**
 * What the record step keeps (rule 5 step 9): the idempotency row with the result, an AuditRecord of the change (none for a
 * no-op: nothing changed), and question 6's cache step for the Realm's PropertyReference linked to the property, if any.
 */
export interface MrePropertyAmendRecord {
  readonly mreRealmId: string;
  readonly key: string;
  readonly fingerprint: string;
  readonly result: MrePropertyAmendResult;
  /** Field names only, plus `type` before and after (question 8); undefined for a no-op. */
  readonly change?: { readonly fields: readonly AmendableField[]; readonly typeBefore: string; readonly typeAfter: string };
  /** The state as a FOUND observation for the linked reference's cache, started before the MRE read. */
  readonly observation: MreObservation;
  readonly actor: AuditActor;
}

export type MrePropertyAmendKey =
  /** Same key, same request: the result the first request recorded. */
  | { readonly kind: 'REPLAY'; readonly result: MrePropertyAmendResult }
  /** Same key, another request (→ 409). */
  | { readonly kind: 'CONFLICT' };

/** Persistence port of the command (scope `mre-property.amend`), implemented in infrastructure/postgres. */
export interface MrePropertyAmendStore {
  /** The key before any MRE call (step 3): undefined when it is new or expired, a request still running included. */
  peek(mreRealmId: string, key: string, fingerprint: string): Promise<MrePropertyAmendKey | undefined>;
  /**
   * Step 9 in one READ COMMITTED transaction after the MRE call: claims the key, records the result, writes the
   * AuditRecord and the cache step. A key a concurrent request recorded in between answers its result or a conflict.
   */
  record(record: MrePropertyAmendRecord): Promise<{ readonly kind: 'RECORDED' } | MrePropertyAmendKey>;
}

/**
 * The state as a PropertyReference's cache sees it (data-model §9, as `HttpMreClient.listProperties` reads it): an empty
 * name is none, the address keeps its non-empty keys (none at all is null), a surface that is no decimal ≥ 0 is none.
 */
export function cacheObservation(state: MreEditableProperty, observedAt: Date): MreObservation {
  const parts = Object.fromEntries(MRE_ADDRESS_KEYS.filter((key) => state.address[key] !== '').map((key) => [key, state.address[key]]));
  let surface: ExactDecimal | null;
  try {
    surface = state.surface === null ? null : ExactDecimal.of(state.surface);
  } catch {
    surface = null;
  }
  return {
    kind: 'FOUND',
    observedAt,
    displayName: state.name === '' ? null : state.name,
    cachedAddress: Object.keys(parts).length === 0 ? null : parts,
    cachedSurface: surface !== null && surface.isNegative() ? null : surface,
  };
}
