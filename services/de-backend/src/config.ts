import { isIP } from 'node:net';
import { z } from 'zod';
import { zod3 } from './shared/index.js';

/** Runtime configuration from environment variables, validated at startup. */
const configSchema = z.object({
  PORT: zod3.coercedInteger(1, 65535).default(8090),
  DATABASE_URL: z.string().url(),
  /** MRE landlord API base URL including /api/v2, e.g. http://gateway:8080/api/v2. */
  MRE_API_URL: z.string().url(),
  MRE_TIMEOUT_MS: zod3.coercedInteger(100, 60_000).default(5000),
  /**
   * The recording switch of api-design.md §60 (decided 2026-10-31, second and third set): exactly `true` or `false`,
   * unset is `false`. Never `z.coerce.boolean()`, which reads the string `"false"` as on. Read once at startup; a change
   * needs a restart. The first productive enablement is the binding freeze point of the AfA rule versions.
   */
  DEPRECIATION_RECORDING_ENABLED: zod3.transform(z.enum(['true', 'false']).default('false'), (value) => value === 'true'),
  /**
   * The released stage of recording (VC-X-45; api-design.md §60 "As implemented (VC-X-45, stage 1)"): exactly `1`, `2`
   * or `3`, unset is `1`; any other value fails the start like the main switch. It only limits what the main switch
   * allows: while `DEPRECIATION_RECORDING_ENABLED` is off it has no effect and is only reported by the schedule read (A6).
   */
  /**
   * The DE backend's own sending switch (api-design.md §37.12 question 7, VC-X-100 code PR (4)): exactly `true` or
   * `false`, unset is `false`. Independent of the MRE emailer's `ALLOW_SENDING_EMAILS` (both must be on for a mail to
   * leave). Only the project owner turns either on (`betrieb.md` §9.10). Read once at startup.
   */
  DE_ALLOW_SENDING_EMAILS: zod3.transform(z.enum(['true', 'false']).default('false'), (value) => value === 'true'),
  DEPRECIATION_RECORDING_STAGE: zod3.transform(z.enum(['1', '2', '3']).default('1'), (value) => Number(value) as 1 | 2 | 3),
  /**
   * VC-X-10 (api-design.md §93A rule 8): the one proxy address (Caddy's) whose last `X-Forwarded-For` entry is the
   * client address; exactly one IPv4 or IPv6 address, unset means the socket address is used and the header ignored.
   */
  DE_TRUSTED_PROXY: z
    .string()
    .refine((value) => isIP(value) !== 0)
    .optional(),
  /** §93A rule 10: each limit `on` (the default) or `log-only`, on its own (Entscheidung des Projektinhabers, 2026-12-25). */
  DE_RATE_LIMIT_SIGNIN: z.enum(['on', 'log-only']).default('on'),
  DE_RATE_LIMIT_REQUESTS: z.enum(['on', 'log-only']).default('on'),
  /** §93A rule 10: the number of limit (b) per address and minute; 1 800 with one address shared by every device. */
  DE_RATE_LIMIT_REQUESTS_PER_MINUTE: zod3.coercedInteger(1, 100_000).default(600),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid configuration: ${fields}`);
  }
  return parsed.data;
}
