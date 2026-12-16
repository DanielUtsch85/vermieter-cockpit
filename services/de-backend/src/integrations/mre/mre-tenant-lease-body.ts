import { z } from 'zod';
import type { MreLeaseExpense, MreLeaseLine, MreTenantLease } from '../../domains/rental-contract-reference/index.js';
import { ExactDecimal, zod3 } from '../../shared/index.js';
import { decimalText } from './mre-property-body.js';

/*
 * The lease of §37.13 (VC-X-103): one Tenant of MRE's list read as its lease fields (rule 4), and the body of
 * `PATCH /tenants/:id` built from the same list record (rule 6). The list record carries the Tenant's name, contacts
 * and address; under rule 3 they pass through here as opaque values and nowhere else.
 */

/**
 * One Tenant's list record, held for the one command that sends it back (§37.13 rule 3). It is never parsed beyond the
 * lease fields, never compared or transformed, and prints as a marker: a log call, an error message or `JSON.stringify`
 * of an object that holds it shows no name, contact or address.
 */
export class MreTenantRecord {
  readonly #value: Readonly<Record<string, unknown>>;

  constructor(value: Readonly<Record<string, unknown>>) {
    this.#value = value;
  }

  /** The record's fields, for the PATCH body only (`leaseWriteBody`). */
  fieldsForWrite(): Readonly<Record<string, unknown>> {
    return this.#value;
  }

  toJSON(): string {
    return '[MRE tenant record]';
  }

  toString(): string {
    return '[MRE tenant record]';
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return '[MRE tenant record]';
  }
}

const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const leaseDate = z.string().regex(dmy).nullish();
const leaseAmount = zod3.number().nullish();
const tenantLeaseDto = z.object({
  _id: z.string().regex(/^[0-9a-f]{24}$/),
  reference: z.string().min(1).nullish(),
  beginDate: leaseDate,
  endDate: leaseDate,
  terminationDate: z.union([leaseDate, z.literal('')]),
  leaseId: z.string().nullish(),
  properties: zod3
    .array(
      z.object({
        propertyId: z.string().regex(/^[0-9a-f]{24}$/),
        rent: leaseAmount,
        entryDate: leaseDate,
        exitDate: leaseDate,
        expenses: zod3.array(z.object({ title: z.string().nullish(), amount: zod3.number(), beginDate: leaseDate, endDate: leaseDate })).nullish(),
      }),
    )
    .nullish(),
});

/** `DD/MM/YYYY` → ISO; null for none. */
export function isoOf(date: string | null | undefined): string | null {
  if (date === null || date === undefined || date === '') return null;
  const match = dmy.exec(date);
  return match === null ? null : `${match[3]}-${match[2]}-${match[1]}`;
}

/** ISO → MRE's `DD/MM/YYYY`. */
export function dmyOf(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/**
 * An MRE number as its exact decimal text; undefined when it is not one. Never rounded here: the write body sends every
 * amount the change does not set back as MRE holds it, since MRE rebuilds every term of a line from its `rent` and
 * `expenses` (a rounded `700.005` would change each past term). Rule 4's answer rounds (`toMreTenantLeaseDto`).
 */
function exactText(value: number): string | undefined {
  const text = decimalText(value);
  if (text === undefined) return undefined;
  try {
    return ExactDecimal.of(text).toString();
  } catch {
    return undefined;
  }
}

/**
 * One list entry as its lease (rule 4) and the record it came from; undefined for an entry DE cannot read as a lease, so
 * no editor shows a value MRE does not hold. A Tenant without `reference` is unreadable too: a body without it would get
 * a new random one (contract case 2), and DE never sends one without it.
 */
export function readTenantLease(value: unknown): { readonly lease: MreTenantLease; readonly record: MreTenantRecord } | undefined {
  const parsed = tenantLeaseDto.safeParse(value);
  if (!parsed.success || typeof parsed.data.reference !== 'string') return undefined;
  const t = parsed.data;
  const lines: MreLeaseLine[] = [];
  for (const p of t.properties ?? []) {
    const rent = p.rent === null || p.rent === undefined ? null : exactText(p.rent);
    if (rent === undefined) return undefined;
    const expenses: MreLeaseExpense[] = [];
    for (const e of p.expenses ?? []) {
      const amount = exactText(e.amount);
      if (amount === undefined) return undefined;
      expenses.push({ title: e.title ?? '', amount, beginDate: isoOf(e.beginDate), endDate: isoOf(e.endDate) });
    }
    lines.push({ mrePropertyId: p.propertyId, entryDate: isoOf(p.entryDate), exitDate: isoOf(p.exitDate), rent, expenses });
  }
  return {
    lease: {
      mreTenantId: t._id,
      beginDate: isoOf(t.beginDate),
      endDate: isoOf(t.endDate),
      terminationDate: isoOf(t.terminationDate),
      leaseTypeId: t.leaseId ?? null,
      lines,
    },
    record: new MreTenantRecord(value as Record<string, unknown>),
  };
}

/**
 * The top-level fields never sent back (rule 6, the exact list contract case 1 proves a no-op): MRE's own (`realmId`,
 * `rents`, `documents`, `stepperMode`, `__v`, `frequency`) and those `toOccupantData` adds.
 */
export const NOT_SENT_FIELDS: readonly string[] = [
  'realmId',
  'rents',
  'documents',
  'stepperMode',
  '__v',
  'frequency',
  'status',
  'terminated',
  'lease',
  'office',
  'parking',
  'contactEmails',
  'hasContactEmails',
  'rental',
  'expenses',
  'preTaxTotal',
  'vat',
  'total',
  'filesToUpload',
  'hasPayments',
];

/** A decimal text as a JSON number, parsed from the text, never by float arithmetic (§37.4's rule for `amount`). */
const numberOf = (text: string): number => Number(ExactDecimal.of(text).toString());

/**
 * The body of `PATCH /tenants/:id` (rule 6): every top-level field of the list record but `NOT_SENT_FIELDS`, `reference`
 * always; the lease's dates, `terminationDate` **always as the lease holds it** (contract case 8: without it MRE keeps
 * the stored termination but rebuilds the schedule to the end); each line with `propertyId`, `rent`, `entryDate`,
 * `exitDate` and `expenses` only, never the copy `property`; never a `$` key.
 */
export function leaseWriteBody(record: MreTenantRecord, lease: MreTenantLease): Record<string, unknown> {
  const fields = record.fieldsForWrite();
  if (typeof fields['reference'] !== 'string' || fields['reference'] === '') throw new Error('leaseWriteBody: a Tenant PATCH needs its reference');
  if (fields['_id'] !== lease.mreTenantId) throw new Error('leaseWriteBody: the record is not the lease’s Tenant');
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (NOT_SENT_FIELDS.includes(key) || key.startsWith('$')) continue;
    body[key] = value;
  }
  if (lease.beginDate !== null) body['beginDate'] = dmyOf(lease.beginDate);
  if (lease.endDate !== null) body['endDate'] = dmyOf(lease.endDate);
  body['terminationDate'] = lease.terminationDate === null ? null : dmyOf(lease.terminationDate);
  body['properties'] = lease.lines.map((line) => ({
    propertyId: line.mrePropertyId,
    rent: line.rent === null ? null : numberOf(line.rent),
    entryDate: line.entryDate === null ? null : dmyOf(line.entryDate),
    exitDate: line.exitDate === null ? null : dmyOf(line.exitDate),
    expenses: line.expenses.map((e) => ({
      title: e.title,
      amount: numberOf(e.amount),
      beginDate: e.beginDate === null ? null : dmyOf(e.beginDate),
      endDate: e.endDate === null ? null : dmyOf(e.endDate),
    })),
  }));
  return body;
}
