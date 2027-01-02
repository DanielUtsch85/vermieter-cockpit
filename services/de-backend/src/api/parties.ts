import express, { type Response, type Router } from 'express';
import { z } from 'zod';
import { zod3 } from '../shared/index.js';
import {
  MRE_EXTERNAL_ID,
  PARTY_STATUSES,
  PARTY_TYPES,
  type AmendParty,
  type CreateParty,
  type DeactivateParty,
  type GetParty,
  type ListParties,
  type Party,
  type PartyChange,
  type PartyRefusal,
  type PartyWithUses,
} from '../application/index.js';
import { principalOf } from './access-middleware.js';
import { partyRefusalAnswer } from './error-answers/parties.js';
import { sendAnswer } from './errors.js';
import { readRouteInput } from './route-input.js';
import { jsonBody, PAGING } from './validation.js';

/** Trimmed, at most `max`; empty (or null) becomes null (api-design.md §19.1). */
const optionalText = (max: number) => zod3.transform(z.string().trim().max(max).nullable(), (value) => (value === '' ? null : value));
/** One `@` with text on both sides; no further validation (§19.1). */
const email = zod3
  .transform(z.string().trim().max(254).nullable(), (value) => (value === '' ? null : value))
  .refine((value) => value === null || /^[^@\s]+@[^@\s]+$/.test(value));
const displayName = z.string().trim().min(1).max(200);

const dataFields = {
  firstName: optionalText(200),
  lastName: optionalText(200),
  legalName: optionalText(200),
  registrationNumber: optionalText(100),
  email,
  phone: optionalText(50),
};

/** Field names verbatim from data-model.md §7.2–7.4; `organizationType` and `dateOfBirth` are not accepted yet. */
export const createBody = z
  .object({
    partyType: z.enum(PARTY_TYPES),
    displayName,
    ...Object.fromEntries(Object.entries(dataFields).map(([key, schema]) => [key, schema.optional()])),
  })
  .strict() as z.ZodType<{ partyType: (typeof PARTY_TYPES)[number]; displayName: string } & Partial<Record<keyof typeof dataFields, string | null>>>;

export const amendBody = z
  .object({ displayName: displayName.optional(), ...Object.fromEntries(Object.entries(dataFields).map(([key, schema]) => [key, schema.optional()])) })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { params: { code: 'REQUIRED' } }) as z.ZodType<
  { displayName?: string } & Partial<Record<keyof typeof dataFields, string | null>>
>;

export const deactivateBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();

const listQuery = z
  .object({
    partyType: z.enum(PARTY_TYPES).optional(),
    status: z.enum(PARTY_STATUSES).optional(),
    name: z.string().min(1).max(100).optional(),
    externalSystem: z.literal('MRE').optional(),
    externalId: z.string().regex(MRE_EXTERNAL_ID).optional(),
    ...PAGING,
  })
  // The two come together (api-design.md §20.1): one alone would silently match nothing or everything.
  .refine((query) => (query.externalSystem === undefined) === (query.externalId === undefined), {
    path: ['externalId'],
    params: { code: 'REQUIRED' },
  });

export interface PartyCommands {
  readonly create: CreateParty;
  readonly get: GetParty;
  readonly list: ListParties;
  readonly amend: AmendParty;
  readonly deactivate: DeactivateParty;
}

/** Party API (api-design.md §19.1, backlog VC-2-01). */
export function partyRoutes(commands: PartyCommands): Router {
  const router = express.Router();

  router.post('/parties', jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { idempotency: true, bodySchema: createBody });
    if (input === undefined) return;
    const body = input.bodyData;
    commands
      .create({
        principal: principalOf(res),
        partyType: body.partyType,
        displayName: body.displayName,
        firstName: body.firstName ?? null,
        lastName: body.lastName ?? null,
        legalName: body.legalName ?? null,
        registrationNumber: body.registrationNumber ?? null,
        email: body.email ?? null,
        phone: body.phone ?? null,
        ...input.idempotency,
      })
      .then((result) => {
        if (!result.ok) return sendRefusal(res, result.refusal);
        if (result.value.replayed) res.setHeader('Idempotent-Replayed', 'true');
        sendParty(res.status(201), result.value.party);
      })
      .catch(next);
  });

  router.get('/parties', (req, res, next) => {
    const input = readRouteInput(req, res, { querySchema: listQuery });
    if (input === undefined) return;
    const { page, pageSize, ...filter } = input.queryData;
    commands
      .list({
        principal: principalOf(res),
        filter: {
          ...(filter.partyType === undefined ? {} : { partyType: filter.partyType }),
          ...(filter.status === undefined ? {} : { status: filter.status }),
          ...(filter.name === undefined ? {} : { name: filter.name }),
          ...(filter.externalSystem === undefined || filter.externalId === undefined
            ? {}
            : { externalReference: { system: filter.externalSystem, externalId: filter.externalId } }),
        },
        page: { page, pageSize },
      })
      .then((result) => {
        res.json({ items: result.items.map(toDtoWithUses), page: result.page, pageSize: result.pageSize, total: result.total });
      })
      .catch(next);
  });

  router.get('/parties/:partyId', (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'partyId' });
    if (input === undefined) return;
    const partyId = input.id;
    commands
      .get({ principal: principalOf(res), partyId })
      .then((result) => {
        if (!result.ok) return sendRefusal(res, result.refusal);
        res.setHeader('ETag', `"${result.value.version}"`);
        res.json(toDtoWithUses(result.value));
      })
      .catch(next);
  });

  router.post('/parties/:partyId/amend', jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'partyId', ifMatch: true, bodySchema: amendBody });
    if (input === undefined) return;
    const partyId = input.id;
    commands
      .amend({
        principal: principalOf(res),
        partyId,
        changes: input.bodyData,
        ...input.expected,
      })
      .then((result) => sendChange(res, result))
      .catch(next);
  });

  router.post('/parties/:partyId/deactivate', jsonBody('16kb'), (req, res, next) => {
    const input = readRouteInput(req, res, { id: 'partyId', ifMatch: true, bodySchema: deactivateBody });
    if (input === undefined) return;
    const partyId = input.id;
    commands
      .deactivate({
        principal: principalOf(res),
        partyId,
        reason: input.bodyData.reason,
        ...input.expected,
      })
      .then((result) => sendChange(res, result))
      .catch(next);
  });

  return router;
}

/** A refusal of a Party command or read, answered from its table (VC-X-142). */
function sendRefusal(res: Response, refusal: PartyRefusal): void {
  sendAnswer(res, partyRefusalAnswer(refusal));
}

/** The Party amend or deactivate wrote (or left unchanged), or the refusal. */
function sendChange(res: Response, result: PartyChange): void {
  if (!result.ok) return sendRefusal(res, result.refusal);
  sendParty(res, result.value.party);
}

/** A single Party with its version as `ETag` for the next `If-Match` (api-design.md §16.1). */
function sendParty(res: Response, party: Party): void {
  res.setHeader('ETag', `"${party.version}"`);
  res.json(toDto(party));
}

export function toDto(party: Party) {
  const typeFields =
    party.partyType === 'PERSON'
      ? { firstName: party.firstName, lastName: party.lastName }
      : { legalName: party.legalName, registrationNumber: party.registrationNumber };
  return {
    partyId: party.id,
    mreRealmId: party.mreRealmId,
    partyType: party.partyType,
    displayName: party.displayName,
    ...typeFields,
    email: party.email,
    phone: party.phone,
    status: party.status,
    deactivatedAt: party.deactivatedAt?.toISOString() ?? null,
    deactivationReason: party.deactivationReason,
    createdAt: party.createdAt.toISOString(),
    version: party.version,
  };
}

/**
 * The Party with its `uses` (api-design §19.2 rule 1), on the two reads only (`GET /parties` items and
 * `GET /parties/{id}`); the commands' answers stay as §19.1 has them.
 */
export function toDtoWithUses(party: PartyWithUses) {
  return { ...toDto(party), uses: { roles: [...party.uses.roles], inUse: party.uses.inUse } };
}
