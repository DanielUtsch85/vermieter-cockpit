import { createCommands, type BackendInputs, type CommandConfig } from './composition.js';

/**
 * VC-X-141 (api-design.md §96A rule 3, edge case 1): the settings the commands read, set explicitly for the acceptance
 * tests; no test changes the production config. `MRE_TIMEOUT_MS` 150: the write-back's lease is 300 ms, a removal waits
 * 150 ms more (§37.4, §37.5). Test support only.
 */
export const TEST_COMMAND_CONFIG: CommandConfig = {
  DE_ALLOW_SENDING_EMAILS: false,
  DEPRECIATION_RECORDING_ENABLED: false,
  DEPRECIATION_RECORDING_STAGE: 1,
  MRE_TIMEOUT_MS: 150,
};

/** `createCommands` with `TEST_COMMAND_CONFIG`, a setting replaced where a test names it. Nothing else differs from `main.ts`. */
export function testCommands(inputs: Omit<BackendInputs, 'config'> & { readonly config?: Partial<CommandConfig> }) {
  return createCommands({ ...inputs, config: { ...TEST_COMMAND_CONFIG, ...inputs.config } });
}
