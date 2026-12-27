import { createApp } from './api/index.js';
import { createCommands, rateLimiterFrom, requestLogFrom } from './composition.js';
import { loadConfig } from './config.js';
import {
  checkStoredRuleReferences,
  createDatabase,
  purgeExpiredIdempotencyKeys,
  startIdempotencyKeyCleanup,
  pseudonymiseDueAuditRecords,
  startAuditPseudonymisation,
  createPool,
  isDatabaseReachable,
  exitUnlessFitToStart,
} from './infrastructure/postgres/index.js';
import { HttpMreClient } from './integrations/mre/index.js';
import { cachingPrincipalVerifier, mrePrincipalVerifier } from './wiring.js';
import { processLog } from './observability.js';

/**
 * Composition root: configuration, start checks, start and shutdown. The commands come from `createCommands`
 * (`composition.ts`, VC-X-141, api-design.md §96A), the same wiring the acceptance tests call.
 */
const config = loadConfig(process.env);
const pool = createPool(config.DATABASE_URL);
const db = createDatabase(pool);
const mreClient = new HttpMreClient({ apiBaseUrl: config.MRE_API_URL, timeoutMs: config.MRE_TIMEOUT_MS });
// VC-X-10 (api-design.md §93A): a JSON line per request on stdout, the limiter before the guard; start line without address.
const rateLimiter = rateLimiterFrom(config);
const app = createApp({
  requestLog: requestLogFrom(config),
  rateLimiter,
  isReady: () => isDatabaseReachable(pool),
  verifyPrincipal: cachingPrincipalVerifier(mrePrincipalVerifier(mreClient)),
  ...createCommands({ db, mre: mreClient, config }),
});

// VC-X-63 (api-design.md §58Z rule 5): no migration here (`de-migrate` runs them as the owner); exits 1 as a superuser,
// an owner of the schema or on an unmigrated database, naming the remedy.
await exitUnlessFitToStart(pool, processLog.error);
// Every stored rule reference (Taxation's and Depreciation's, §59) resolves against the registry, or the start aborts
// naming the missing ones (§58).
try {
  const rules = await checkStoredRuleReferences(db);
  processLog.info(`tax rule references resolved: ${rules.length === 0 ? 'none stored' : rules.map((r) => `${r.ruleCode}@${r.version}`).join(', ')}`);
} catch (error) {
  processLog.error(String(error));
  await pool.end();
  process.exit(1);
}

// VC-X-12 (api-design.md §15 "Retention"): expired Idempotency-Keys deleted once now and once a day, no external
// scheduler; the interval is unref()'d and cleared on shutdown. The claim treats an expired key as new even before this.
const idempotencyCleanup = startIdempotencyKeyCleanup({
  purge: (now) => purgeExpiredIdempotencyKeys(db, now),
  log: processLog.info,
  logError: processLog.error,
});
await idempotencyCleanup.firstRun;
// VC-X-24 (api-design.md §58U): personal values in AMENDED history past ten years replaced by the marker, once now (also
// after a restore of an older copy, before the first response) and once a day; unref()'d, cleared on shutdown.
const auditPseudonymisation = startAuditPseudonymisation({
  pseudonymise: (now) => pseudonymiseDueAuditRecords(db, now),
  log: processLog.info,
  logError: processLog.error,
});
await auditPseudonymisation.firstRun;

const server = app.listen(config.PORT, (error?: Error) => {
  // Express 5 hands a listen error (a port in use) to this callback, where Express 4 left it unhandled and the process
  // stopped: thrown here, the start fails as before instead of logging "listening" without a server (VC-X-66).
  if (error !== undefined) throw error;
  processLog.info(`de-backend listening on port ${config.PORT}`);
  processLog.info(
    `depreciation schedule recording: ${config.DEPRECIATION_RECORDING_ENABLED ? 'enabled' : 'disabled'}, released stage ${config.DEPRECIATION_RECORDING_STAGE}`,
  );
  processLog.info(`sending rent notices: ${config.DE_ALLOW_SENDING_EMAILS ? 'enabled' : 'disabled'}`);
  processLog.info(
    `rate limit: client address from ${config.DE_TRUSTED_PROXY === undefined ? 'socket address' : 'X-Forwarded-For of the trusted proxy'}, sign-in ${config.DE_RATE_LIMIT_SIGNIN}, requests ${config.DE_RATE_LIMIT_REQUESTS} at ${config.DE_RATE_LIMIT_REQUESTS_PER_MINUTE} a minute`,
  );
});

function shutdown(signal: string): void {
  processLog.info(`${signal} received, shutting down`);
  idempotencyCleanup.stop();
  rateLimiter.stop();
  auditPseudonymisation.stop();
  server.close(() => {
    void pool.end().finally(() => process.exit(0));
  });
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
