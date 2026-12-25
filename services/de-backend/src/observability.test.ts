import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { clientTagger } from './observability.js';

/**
 * VC-X-10 (api-design.md §93A rules 9, 10 and 12, tests 9a, 9c and 10): the tag of a client address, no file in the two
 * modules, and the log driver and the fixed proxy address of the compose files.
 */
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

describe('clientKey (§93A rule 10, test 9a)', () => {
  it('8 hex digits, equal for one address within a process, different for two, never the address', () => {
    const tag = clientTagger();
    for (const address of ['203.0.113.1', '2001:db8::1']) {
      expect(tag(address)).toMatch(/^[0-9a-f]{8}$/);
      expect(tag(address)).toBe(tag(address));
      expect(tag(address)).not.toContain(address);
    }
    expect(tag('203.0.113.1')).not.toBe(tag('203.0.113.2'));
    expect(tag('2001:db8::1')).not.toBe(tag('2001:db8::2'));
  });

  it('a key drawn at each start: two processes tag one address differently', () => {
    expect(clientTagger()('203.0.113.1')).not.toBe(clientTagger()('203.0.113.1'));
  });
});

/** The import specifiers of a source text that open the file system. */
const fileImports = (source: string) =>
  [...source.matchAll(/from\s+'([^']+)'|import\(\s*'([^']+)'/g)].map((m) => m[1] ?? m[2]).filter((s) => /^(node:)?fs(\/|$)/.test(s ?? ''));

describe('no file on disk (§93A rule 12, test 10)', () => {
  it('request-log.ts and rate-limit.ts import nothing of fs', () => {
    for (const file of ['request-log.ts', 'rate-limit.ts']) expect(fileImports(readFileSync(join(here, 'api', file), 'utf8'))).toEqual([]);
  });

  it('counter-check: an fs import is found', () => {
    expect(fileImports("import { appendFileSync } from 'node:fs';")).toEqual(['node:fs']);
    expect(fileImports("import { open } from 'fs/promises';")).toEqual(['fs/promises']);
  });
});

/** The lines of one top-level service block of a compose file (two-space indentation, as the files are written). */
function serviceBlock(file: string, service: string): string {
  const text = readFileSync(join(root, file), 'utf8');
  const start = text.indexOf(`\n  ${service}:\n`);
  if (start < 0) return '';
  const rest = text.slice(start + 1);
  const end = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n|\n[a-z]/);
  return end < 0 ? rest : rest.slice(0, end + 1);
}

describe('the compose files (§93A rules 9 and 12, test 9c)', () => {
  it('docker-compose.yml: de-backend logs with json-file, max-size 10m and max-file "5"; no DE_TRUSTED_PROXY', () => {
    const block = serviceBlock('docker-compose.yml', 'de-backend');
    expect(block).toContain("    logging:\n      driver: json-file\n      options:\n        max-size: 10m\n        max-file: '5'\n");
    expect(block).not.toContain('DE_TRUSTED_PROXY');
  });

  it('net has a fixed private subnet; caddy has a fixed address in it outside ip_range, the one DE_TRUSTED_PROXY names', () => {
    const base = readFileSync(join(root, 'docker-compose.yml'), 'utf8');
    const net = /\nnetworks:\n {2}net:\n(?:.*\n)*? {8}- subnet: (10\.\d+\.\d+)\.0\/24\n {10}ip_range: (\S+)\n/.exec(base);
    const subnet = net?.[1];
    expect(subnet).toBeDefined();
    expect(subnet?.startsWith('10.8.')).toBe(false);
    // Docker hands out only addresses of ip_range (the lower half); a container started first never takes Caddy's.
    expect(net?.[2]).toBe(`${subnet}.0/25`);
    const caddy = /ipv4_address: (\S+)/.exec(serviceBlock('docker-compose.proxy.yml', 'caddy'))?.[1];
    expect(caddy?.startsWith(`${subnet}.`)).toBe(true);
    const host = Number(caddy?.split('.').at(-1));
    expect(host).toBeGreaterThanOrEqual(128);
    expect(host).toBeLessThanOrEqual(254);
    expect(serviceBlock('docker-compose.proxy.yml', 'de-backend')).toContain(`DE_TRUSTED_PROXY: ${caddy}\n`);
  });
});
