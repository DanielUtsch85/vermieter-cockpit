import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { ExclusionEvidenceRequiredError, type CreateTaxClassificationInput } from '../application/index.js';
import { createApp } from './app.js';
import { commandsWith, type CommandOverrides } from './app.test-support.js';
import { OTHER, admin, body, classification, post } from './tax-classifications.test-support.js';

/**
 * VC-X-138 Part 2 HTTP contract (api/taxation.md §58B Amendment of 2026-12-27): the field rules of
 * `anschaffungsnaheTreatment` and `anschaffungsnaheExclusionReason`, their passing to the command, the DTO and the
 * `422 EXCLUSION_EVIDENCE_REQUIRED`. Beside tax-classifications.test.ts (its size limit). Figures are invented.
 */
let server: Server | undefined;

async function start(commands: CommandOverrides): Promise<string> {
  server = createApp({ isReady: async () => true, verifyPrincipal: admin, ...commandsWith(commands) }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server?.once('listening', () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

const fields = async (res: Response) => {
  expect(res.status).toBe(400);
  return ((await res.json()) as { error: { details: { fields: { field: string; code: string }[] } } }).error.details.fields;
};

describe('the anschaffungsnahe treatment (§58B Amendment of 2026-12-27, VC-X-138 Part 2): the field rules, passed through, the DTO, the 422', () => {
  const ACQ = '7c6f1f9e-2f2c-4a8e-9d55-1f0d8c1e2a3d';
  const T = 'anschaffungsnaheTreatment';
  const R = 'anschaffungsnaheExclusionReason';

  it('every field rule (rules 1, 2 and 4; edge cases 7–9, 14 and 16) with its field; each allowed combination passed through', async () => {
    const seen: CreateTaxClassificationInput[] = [];
    const base = await start({
      taxation: {
        create: async (input) => {
          seen.push(input);
          return { classification, replayed: false };
        },
      },
    });
    const send = (payload: unknown) => post(base, '/tax-classifications', payload);
    const capitalised = { ...body, taxCategory: 'MAINTENANCE', treatment: 'CAPITALIZED' };
    const deductible = { ...capitalised, treatment: 'DEDUCTIBLE' };
    const one = (field: string, code: string) => [{ field, code }];
    // Edge case 7: EXCLUDED without a reason; a reason without EXCLUDED.
    expect(await fields(await send({ ...capitalised, [T]: 'EXCLUDED' }))).toEqual(one(R, 'REQUIRED'));
    expect(await fields(await send({ ...capitalised, [R]: 'EXTENSION' }))).toEqual(one(R, 'NOT_ALLOWED_WITH_TREATMENT'));
    expect(await fields(await send({ ...capitalised, [T]: 'COUNTS', [R]: 'EXTENSION' }))).toEqual(one(R, 'NOT_ALLOWED_WITH_TREATMENT'));
    // Edge case 8: ANNUAL_MAINTENANCE without annuallyRecurring.
    expect(await fields(await send({ ...capitalised, [T]: 'EXCLUDED', [R]: 'ANNUAL_MAINTENANCE' }))).toEqual(one(R, 'NOT_ALLOWED_WITH_TREATMENT'));
    // Edge case 9: the old field is an unknown field of the strict body (§58X).
    expect(await fields(await send({ ...capitalised, anschaffungsnaheExtension: true }))).toEqual(one('anschaffungsnaheExtension', 'INVALID_FORMAT'));
    // Edge case 14: DEDUCTIBLE takes only EXCLUDED with LATER_DAMAGE or NOT_BUILDING_WORK; DISTRIBUTED_82B never.
    for (const value of ['COUNTS', 'OPEN']) expect(await fields(await send({ ...deductible, [T]: value }))).toEqual(one(T, 'NOT_ALLOWED_WITH_TREATMENT'));
    for (const reason of ['EXTENSION', 'ANNUAL_MAINTENANCE']) {
      expect(await fields(await send({ ...deductible, [T]: 'EXCLUDED', [R]: reason }))).toEqual(one(R, 'NOT_ALLOWED_WITH_TREATMENT'));
    }
    const election = { ...capitalised, treatment: 'DISTRIBUTED_82B', distributionYears: 3, mostlyResidentialConfirmed: true };
    expect(await fields(await send({ ...election, [T]: 'EXCLUDED', [R]: 'LATER_DAMAGE' }))).toEqual(one(T, 'NOT_ALLOWED_WITH_TREATMENT'));
    // Elsewhere: another line, the link, a cost line.
    expect(await fields(await send({ ...capitalised, taxCategory: 'INSURANCE', treatment: 'DEDUCTIBLE', [T]: 'EXCLUDED', [R]: 'LATER_DAMAGE' }))).toEqual(
      one(T, 'NOT_ALLOWED_WITH_TREATMENT'),
    );
    expect(await fields(await send({ ...capitalised, anschaffungsnaheAcquisitionId: ACQ, [T]: 'COUNTS' }))).toEqual(one(T, 'NOT_ALLOWED_WITH_TREATMENT'));
    const costLine = {
      ...body,
      sourceType: 'WEG_STATEMENT_COST_LINE',
      sourceId: OTHER,
      sourcePosition: 3,
      taxCategory: 'MAINTENANCE',
      treatment: 'DEDUCTIBLE',
    };
    expect(await fields(await send({ ...costLine, [T]: 'EXCLUDED', [R]: 'LATER_DAMAGE' }))).toEqual([
      { field: T, code: 'NOT_ALLOWED_WITH_TREATMENT' },
      { field: R, code: 'NOT_ALLOWED_WITH_TREATMENT' },
    ]);
    // Edge case 16: with annuallyRecurring only EXCLUDED/ANNUAL_MAINTENANCE.
    const recurring = { ...capitalised, annuallyRecurring: true };
    for (const value of ['COUNTS', 'OPEN']) expect(await fields(await send({ ...recurring, [T]: value }))).toEqual(one(T, 'NOT_ALLOWED'));
    for (const reason of ['EXTENSION', 'LATER_DAMAGE', 'NOT_BUILDING_WORK']) {
      expect(await fields(await send({ ...recurring, [T]: 'EXCLUDED', [R]: reason }))).toEqual(one(R, 'NOT_ALLOWED'));
      expect(await fields(await send({ ...deductible, annuallyRecurring: true, [T]: 'EXCLUDED', [R]: reason }))).toHaveLength(1);
    }
    // Invalid values.
    expect(await fields(await send({ ...capitalised, [T]: 'COUNTED' }))).toEqual(one(T, 'INVALID_FORMAT'));
    expect(await fields(await send({ ...capitalised, [T]: 'EXCLUDED', [R]: 'OTHER' }))).toEqual(one(R, 'INVALID_FORMAT'));
    expect(seen).toEqual([]);
    // The allowed combinations, passed through; without the field the request keeps its shape.
    const allowed: Record<string, unknown>[] = [
      { ...capitalised, [T]: 'COUNTS' },
      { ...capitalised, [T]: 'OPEN' },
      ...['EXTENSION', 'LATER_DAMAGE', 'NOT_BUILDING_WORK'].map((reason) => ({ ...capitalised, [T]: 'EXCLUDED', [R]: reason })),
      { ...recurring, [T]: 'EXCLUDED', [R]: 'ANNUAL_MAINTENANCE' },
      ...['LATER_DAMAGE', 'NOT_BUILDING_WORK'].map((reason) => ({ ...deductible, [T]: 'EXCLUDED', [R]: reason })),
      { ...capitalised, taxCategory: 'WEG_SPENDING', sourceType: 'WEG_RESERVE_WITHDRAWAL', sourcePosition: 2, [T]: 'COUNTS' },
    ];
    for (const payload of allowed) {
      expect((await send(payload)).status).toBe(201);
      expect(seen.at(-1)).toMatchObject({ [T]: payload[T], ...(payload[R] === undefined ? {} : { [R]: payload[R] }) });
      if (payload[R] === undefined) expect(seen.at(-1)).not.toHaveProperty(R);
    }
    expect((await send(capitalised)).status).toBe(201);
    expect(seen.at(-1)).not.toHaveProperty(T);
    expect(seen.at(-1)).not.toHaveProperty(R);
  });

  it('the DTO shows the treatment and its reason only when stored; 422 EXCLUSION_EVIDENCE_REQUIRED (edge case 13)', async () => {
    const stored = { ...classification, anschaffungsnaheTreatment: 'EXCLUDED' as const, anschaffungsnaheExclusionReason: 'LATER_DAMAGE' as const };
    let base = await start({ taxation: { create: async () => ({ classification: stored, replayed: false }) } });
    const dto = (await (await post(base, '/tax-classifications', body)).json()) as Record<string, unknown>;
    expect([dto[T], dto[R], 'anschaffungsnaheExtension' in dto]).toEqual(['EXCLUDED', 'LATER_DAMAGE', false]);
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    base = await start({ taxation: { create: async () => ({ classification, replayed: false }) } });
    const plain = (await (await post(base, '/tax-classifications', body)).json()) as Record<string, unknown>;
    expect([T in plain, R in plain, 'anschaffungsnaheExtension' in plain]).toEqual([false, false, false]);
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    base = await start({ taxation: { create: () => Promise.reject(new ExclusionEvidenceRequiredError()) } });
    const res = await post(base, '/tax-classifications', body);
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: unknown }).error).toEqual({
      code: 'EXCLUSION_EVIDENCE_REQUIRED',
      message: 'An exclusion of an immediately deductible expense needs a source reference as evidence.',
      details: {},
    });
  });
});
