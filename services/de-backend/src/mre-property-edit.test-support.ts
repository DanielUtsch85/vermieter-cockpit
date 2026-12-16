import type { Kysely } from 'kysely';
import { sha256Fingerprinter } from './infrastructure/hashing/index.js';
import { PostgresMrePropertyAmendStore } from './infrastructure/postgres/index.js';
import type { Database } from './infrastructure/postgres/schema.js';
import type { MreClient } from './integrations/mre/index.js';
import { mrePropertyCommands as wire, mreTenantLeaseCommands as wireLease } from './wiring.js';

/** §37.11's read and amend of an MRE property (VC-X-98) wired as in main.ts, for the acceptance suites' full command sets. Test support only. */
export function mrePropertyCommands(db: Kysely<Database>, client: MreClient, now?: () => Date) {
  return wire(client, new PostgresMrePropertyAmendStore(db), sha256Fingerprinter, now);
}

/** §37.13's read and amend of an MRE Tenant's lease (VC-X-103) wired as in main.ts. Test support only. */
export function mreTenantLeaseCommands(db: Kysely<Database>, client: MreClient) {
  return wireLease(client, db, sha256Fingerprinter);
}
