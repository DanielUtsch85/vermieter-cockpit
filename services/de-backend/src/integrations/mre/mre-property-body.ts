import { z } from 'zod';
import { MRE_ADDRESS_KEYS, type MreEditableProperty, type MrePropertyAmendment } from '../../domains/property-reference/index.js';
import { zod3 } from '../../shared/index.js';

/* The editable property of §37.11 (VC-X-98): MRE's answer read as its seven fields, and the PATCH body. Split from `http-mre-client.ts`. */

/**
 * A property's editable fields (api-design.md §37.11 rule 4): `_id` and, each optional, `type`, `name`, `description`,
 * `surface`, `price` and `address`. A text that is not a string, a number that is not finite, or an address that is not
 * an object fails the whole read (`UNAVAILABLE`), since an editor must not show a value MRE does not hold. `phone`,
 * `digicode`, `status`, `occupantLabel`, `occupancyHistory` and the rest are dropped unread (not even checked).
 */
const editableText = z.string().nullish();
const editableNumber = zod3.number().nullish();
const editablePropertyDto = z.object({
  _id: z.string().regex(/^[0-9a-f]{24}$/),
  type: editableText,
  name: editableText,
  description: editableText,
  surface: editableNumber,
  price: editableNumber,
  address: z
    .object({ street1: editableText, street2: editableText, zipCode: editableText, city: editableText, state: editableText, country: editableText })
    .nullish(),
});

/**
 * The body of a property PATCH (§37.11 rule 3): `_id` always, then only the fields of `write`; `address` with all six keys;
 * `surface` a JSON number parsed from its decimal text (no float arithmetic), `null` for none. Nothing else is ever sent.
 */
export function propertyWriteBody(mrePropertyId: string, write: MrePropertyAmendment): Record<string, unknown> {
  if (!/^[0-9a-f]{24}$/.test(mrePropertyId)) throw new Error('propertyWriteBody: a property PATCH needs its _id');
  const body: Record<string, unknown> = { _id: mrePropertyId };
  if (write.type !== undefined) body['type'] = write.type;
  if (write.name !== undefined) body['name'] = write.name;
  if (write.description !== undefined) body['description'] = write.description;
  if (write.surface !== undefined) body['surface'] = write.surface === null ? null : Number(write.surface);
  if (write.address !== undefined) body['address'] = Object.fromEntries(MRE_ADDRESS_KEYS.map((key) => [key, write.address?.[key] ?? '']));
  return body;
}

/** A property of the list or of the PATCH's answer as its editable state; undefined for any other shape. */
export function toEditable(value: unknown): MreEditableProperty | undefined {
  const parsed = editablePropertyDto.safeParse(value);
  if (!parsed.success) return undefined;
  const p = parsed.data;
  const address = p.address ?? {};
  return {
    mrePropertyId: p._id,
    type: p.type ?? '',
    name: p.name ?? '',
    description: p.description ?? '',
    surface: editableDecimal(p.surface),
    price: editableDecimal(p.price),
    address: Object.fromEntries(MRE_ADDRESS_KEYS.map((key) => [key, address[key] ?? ''])) as MreEditableProperty['address'],
  };
}

/** A finite MRE number as a decimal text of up to 15 significant digits (§37.11 edge case 5: `99.99000000001` stays). */
function editableDecimal(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return decimalText(Number(value.toPrecision(15))) ?? null;
}

/** A finite JS number's shortest round-trip text as a canonical decimal string, exponent notation expanded. */
export function decimalText(value: number): string | undefined {
  if (!Number.isFinite(value)) return undefined;
  const text = String(value);
  const match = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
  if (match === null) return text;
  const [, sign = '', integer = '', fraction = '', exponent = '0'] = match;
  const digits = integer + fraction;
  const point = integer.length + Number(exponent);
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return `${sign}${digits}${'0'.repeat(point - digits.length)}`;
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}
