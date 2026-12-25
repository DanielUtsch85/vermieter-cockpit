import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = { DATABASE_URL: 'postgres://u:p@db:5432/de', MRE_API_URL: 'http://gateway:8080/api/v2' };

describe('loadConfig', () => {
  it('reads and defaults values', () => {
    expect(loadConfig(base)).toEqual({
      ...base,
      PORT: 8090,
      MRE_TIMEOUT_MS: 5000,
      DEPRECIATION_RECORDING_ENABLED: false,
      DE_ALLOW_SENDING_EMAILS: false,
      DEPRECIATION_RECORDING_STAGE: 1,
      DE_RATE_LIMIT_SIGNIN: 'on',
      DE_RATE_LIMIT_REQUESTS: 'on',
      DE_RATE_LIMIT_REQUESTS_PER_MINUTE: 600,
    });
    expect(loadConfig({ ...base, PORT: '9000', MRE_TIMEOUT_MS: '1500' })).toMatchObject({ PORT: 9000, MRE_TIMEOUT_MS: 1500 });
  });

  it('fails fast on missing or invalid values without echoing them', () => {
    expect(() => loadConfig({})).toThrow('Invalid configuration: DATABASE_URL, MRE_API_URL');
    expect(() => loadConfig({ ...base, PORT: 'x' })).toThrow('PORT');
    expect(() => loadConfig({ ...base, DATABASE_URL: 'secret-not-a-url' })).toThrow(/^(?!.*secret)/);
  });

  describe('DEPRECIATION_RECORDING_ENABLED (api-design.md §60 "The recording switch")', () => {
    it('unset is false (the shipped default: recording off); exactly "true" and "false" are read', () => {
      expect(loadConfig(base).DEPRECIATION_RECORDING_ENABLED).toBe(false);
      expect(loadConfig({ ...base, DEPRECIATION_RECORDING_ENABLED: 'true' }).DEPRECIATION_RECORDING_ENABLED).toBe(true);
      // Counter-check against z.coerce.boolean(), which reads the string "false" as true.
      expect(loadConfig({ ...base, DEPRECIATION_RECORDING_ENABLED: 'false' }).DEPRECIATION_RECORDING_ENABLED).toBe(false);
    });

    it.each(['', 'TRUE', 'True', '1', 'yes', 'on', '0'])('%j fails the start, naming the switch without the value', (value) => {
      expect(() => loadConfig({ ...base, DEPRECIATION_RECORDING_ENABLED: value })).toThrow(/^Invalid configuration: DEPRECIATION_RECORDING_ENABLED$/);
    });
  });

  describe('DE_ALLOW_SENDING_EMAILS (api-design.md §37.12 question 7)', () => {
    it('unset is false (the shipped default: no sending); exactly "true" and "false" are read', () => {
      expect(loadConfig(base).DE_ALLOW_SENDING_EMAILS).toBe(false);
      expect(loadConfig({ ...base, DE_ALLOW_SENDING_EMAILS: 'true' }).DE_ALLOW_SENDING_EMAILS).toBe(true);
      expect(loadConfig({ ...base, DE_ALLOW_SENDING_EMAILS: 'false' }).DE_ALLOW_SENDING_EMAILS).toBe(false);
    });

    it.each(['', 'TRUE', '1', 'yes', 'on'])('%j fails the start, naming the switch without the value', (value) => {
      expect(() => loadConfig({ ...base, DE_ALLOW_SENDING_EMAILS: value })).toThrow(/^Invalid configuration: DE_ALLOW_SENDING_EMAILS$/);
    });

    it('is independent of the other switches', () => {
      expect(loadConfig({ ...base, DEPRECIATION_RECORDING_ENABLED: 'true' }).DE_ALLOW_SENDING_EMAILS).toBe(false);
      expect(loadConfig({ ...base, DE_ALLOW_SENDING_EMAILS: 'true' }).DEPRECIATION_RECORDING_ENABLED).toBe(false);
    });
  });

  describe('DEPRECIATION_RECORDING_STAGE (VC-X-45, the released stage)', () => {
    it('unset is 1; exactly "1", "2" and "3" are read as numbers', () => {
      expect(loadConfig(base).DEPRECIATION_RECORDING_STAGE).toBe(1);
      expect(['1', '2', '3'].map((v) => loadConfig({ ...base, DEPRECIATION_RECORDING_STAGE: v }).DEPRECIATION_RECORDING_STAGE)).toEqual([1, 2, 3]);
    });

    it.each(['', '0', '4', '01', '1.0', ' 1', ' 2', 'two', 'true', '-1'])('%j fails the start, naming the stage without the value', (value) => {
      expect(() => loadConfig({ ...base, DEPRECIATION_RECORDING_STAGE: value })).toThrow(/^Invalid configuration: DEPRECIATION_RECORDING_STAGE$/);
    });

    it('a stage without the main switch is allowed (A6): the switch stays off, the stage is read and reported', () => {
      const config = loadConfig({ ...base, DEPRECIATION_RECORDING_STAGE: '3' });
      expect([config.DEPRECIATION_RECORDING_ENABLED, config.DEPRECIATION_RECORDING_STAGE]).toEqual([false, 3]);
      // The stage never turns the switch on, whatever its value.
      for (const v of ['1', '2', '3']) expect(loadConfig({ ...base, DEPRECIATION_RECORDING_STAGE: v }).DEPRECIATION_RECORDING_ENABLED).toBe(false);
    });

    it('an invalid stage and an invalid switch are both named', () => {
      expect(() => loadConfig({ ...base, DEPRECIATION_RECORDING_ENABLED: 'yes', DEPRECIATION_RECORDING_STAGE: '9' })).toThrow(
        /^Invalid configuration: DEPRECIATION_RECORDING_ENABLED, DEPRECIATION_RECORDING_STAGE$/,
      );
    });
  });

  describe('VC-X-10 (api-design.md §93A rules 8 and 10, tests 7 and 9a)', () => {
    it('DE_TRUSTED_PROXY is one IPv4 or IPv6 address, or unset', () => {
      expect(loadConfig(base).DE_TRUSTED_PROXY).toBeUndefined();
      expect(loadConfig({ ...base, DE_TRUSTED_PROXY: '172.30.0.10' }).DE_TRUSTED_PROXY).toBe('172.30.0.10');
      expect(loadConfig({ ...base, DE_TRUSTED_PROXY: 'fd00::10' }).DE_TRUSTED_PROXY).toBe('fd00::10');
    });

    it.each(['', 'caddy', '172.30.0.0/24', '172.30.0.10,172.30.0.11', '300.1.1.1', 'true'])('DE_TRUSTED_PROXY %j stops the start', (value) => {
      expect(() => loadConfig({ ...base, DE_TRUSTED_PROXY: value })).toThrow(/^Invalid configuration: DE_TRUSTED_PROXY$/);
    });

    it('each limit is on or log-only on its own; the number of (b) is read', () => {
      expect(loadConfig({ ...base, DE_RATE_LIMIT_SIGNIN: 'log-only', DE_RATE_LIMIT_REQUESTS_PER_MINUTE: '1800' })).toMatchObject({
        DE_RATE_LIMIT_SIGNIN: 'log-only',
        DE_RATE_LIMIT_REQUESTS: 'on',
        DE_RATE_LIMIT_REQUESTS_PER_MINUTE: 1800,
      });
      expect(loadConfig({ ...base, DE_RATE_LIMIT_REQUESTS: 'log-only' })).toMatchObject({ DE_RATE_LIMIT_SIGNIN: 'on', DE_RATE_LIMIT_REQUESTS: 'log-only' });
    });

    it.each([
      ['DE_RATE_LIMIT_SIGNIN', 'off'],
      ['DE_RATE_LIMIT_SIGNIN', 'ON'],
      ['DE_RATE_LIMIT_REQUESTS', 'off'],
      ['DE_RATE_LIMIT_REQUESTS', ''],
      ['DE_RATE_LIMIT_REQUESTS_PER_MINUTE', '0'],
      ['DE_RATE_LIMIT_REQUESTS_PER_MINUTE', '1.5'],
      ['DE_RATE_LIMIT_REQUESTS_PER_MINUTE', 'abc'],
      ['DE_RATE_LIMIT_REQUESTS_PER_MINUTE', '100001'],
    ])('%s=%j stops the start, naming it without the value', (name, value) => {
      expect(() => loadConfig({ ...base, [name]: value })).toThrow(new RegExp(`^Invalid configuration: ${name}$`));
    });
  });
});
