import { describe, expect, it } from 'vitest';
import { createDeClient } from './client';
import { ApiError } from './errors';
import { countingTokens, json, scriptedFetch } from './fetch.test-support';
import { readRentNoticeSending, recipientsOf, sendRentNotice } from './rent-notices';
import type { MreTenant } from './tenants';

/** §37.12 rules 4 and 5, question 7 (VC-X-100): the two DE calls and the recipients read in the browser. Synthetic. */
const TENANT = '64b7f0c2a1b2c3d4e5f60720';
const request = { mreTenantId: TENANT, term: '2026030100', document: 'rentcall' as const };
const client = (...answers: Response[]) => {
  const { fetch, calls } = scriptedFetch(...answers);
  return { client: createDeClient({ tokens: countingTokens(), realmId: 'realm-a', fetch }), calls };
};
const tenant = (id: string, emails: string[]): MreTenant =>
  ({ id, contacts: emails.map((email) => ({ name: '', email, phones: [] })) }) as unknown as MreTenant;

describe('readRentNoticeSending', () => {
  it('reads the switch and refuses anything else', async () => {
    expect(await readRentNoticeSending(client(json(200, { enabled: true })).client)).toBe(true);
    expect(await readRentNoticeSending(client(json(200, { enabled: false })).client)).toBe(false);
    await expect(readRentNoticeSending(client(json(200, { enabled: 'true' })).client)).rejects.toBeInstanceOf(ApiError);
  });
});

describe('sendRentNotice', () => {
  const answer = { ...request, sentAt: '2026-03-02T09:15:00.000Z', outcome: 'SENT' };

  it('posts the body with the key and returns the answer', async () => {
    const { client: c, calls } = client(json(200, answer));
    expect(await sendRentNotice(c, 'k-1', request)).toEqual(answer);
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.headers.get('idempotency-key')).toBe('k-1');
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual(request);
  });

  it.each([
    ['another Tenant', { ...answer, mreTenantId: '64b7f0c2a1b2c3d4e5f60721' }],
    ['another template', { ...answer, document: 'invoice' }],
    ['another term', { ...answer, term: '2026040100' }],
    ['an unknown outcome', { ...answer, outcome: 'QUEUED' }],
    ['no time', { ...answer, sentAt: undefined }],
  ])('refuses an answer with %s', async (_name, body) => {
    await expect(sendRentNotice(client(json(200, body)).client, 'k-1', request)).rejects.toBeInstanceOf(ApiError);
  });
});

describe('recipientsOf', () => {
  it('every distinct address, lower-cased, in the contacts’ order; empty ones and other Tenants left out', () => {
    const list = [tenant(TENANT, ['B@Example.org', '', '  ', 'b@example.org', 'a@example.org']), tenant('other', ['x@example.org'])];
    expect(recipientsOf(list, TENANT)).toEqual(['b@example.org', 'a@example.org']);
    expect(recipientsOf(list, 'missing')).toEqual([]);
    expect(recipientsOf([tenant(TENANT, [])], TENANT)).toEqual([]);
  });
});
