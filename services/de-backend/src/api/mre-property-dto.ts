import { MRE_ADDRESS_KEYS, type MreEditableProperty } from '../application/index.js';

/** The seven fields, nothing else (rule 4): decimals as texts, the address with its six keys. */
export function toMrePropertyDto(state: MreEditableProperty) {
  return {
    mrePropertyId: state.mrePropertyId,
    type: state.type,
    name: state.name,
    description: state.description,
    surface: state.surface,
    price: state.price,
    address: Object.fromEntries(MRE_ADDRESS_KEYS.map((key) => [key, state.address[key]])) as Record<(typeof MRE_ADDRESS_KEYS)[number], string>,
  };
}
