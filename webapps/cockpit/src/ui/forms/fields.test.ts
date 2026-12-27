import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LOAN_PROBLEM_TEXTS } from '../financing/financing-labels';
import { fieldMaps, LOAN_CREATE_FIELDS } from './fields';

/**
 * #625 step 2 (mre-integration.md §47.3): every field name the route's own schema can name in `details.fields` maps to
 * a control of the form's field list, so no server error stays unmarked. The schema is the backend's, loaded by path
 * in the test only (as real-mappings.test-support.ts does); the bundle takes nothing of it.
 */
const backendSrc = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../services/de-backend/src');

interface ZodLike {
  readonly _zod: {
    readonly def: {
      readonly type: string;
      readonly shape?: Record<string, ZodLike>;
      readonly innerType?: ZodLike;
      readonly element?: ZodLike;
      readonly in?: ZodLike;
    };
  };
}

/** The dotted names of a schema's fields (`field`, `field.part`, `field.*`), as `details.fields` names them. */
function fieldNames(schema: ZodLike, prefix = ''): string[] {
  const def = schema._zod.def;
  if (def.innerType !== undefined) return fieldNames(def.innerType, prefix);
  if (def.type === 'pipe' && def.in !== undefined) return fieldNames(def.in, prefix);
  if (def.type === 'object' && def.shape !== undefined) {
    return Object.entries(def.shape).flatMap(([key, child]) => {
      const name = prefix === '' ? key : `${prefix}.${key}`;
      return [name, ...fieldNames(child, name)];
    });
  }
  if (def.type === 'array' && def.element !== undefined) return [`${prefix}.*`, ...fieldNames(def.element, `${prefix}.*`)];
  return [];
}

/** Fields of the schema the form never sends, with the reason. */
const NOT_SENT: Readonly<Record<string, string>> = {
  // Documents do not exist yet: the route refuses the field (NOT_SUPPORTED); the form has no control for it.
  documentIds: 'refused by the route, never sent by the form',
};

describe('the field list of „Darlehen anlegen“ (#625 step 2)', () => {
  it('every field name of the schema of POST /api/v1/loans maps to a control of the list', async () => {
    const loans = (await import(/* @vite-ignore */ resolve(backendSrc, 'api/loans.ts'))) as { createBody: ZodLike };
    const names = fieldNames(loans.createBody).filter((name) => !Object.hasOwn(NOT_SENT, name.split('.')[0] ?? name));
    expect(names.length).toBeGreaterThan(10);
    const { serverFields } = fieldMaps(LOAN_CREATE_FIELDS);
    expect(names.filter((name) => !Object.hasOwn(serverFields, name))).toEqual([]);
    // And no name in the list that the schema does not have (a typo would bind nothing).
    expect(Object.keys(serverFields).filter((name) => !names.includes(name))).toEqual([]);
  });

  it('every problem of the form is shown at one control; ids and controls are unique', () => {
    const { problemControl } = fieldMaps(LOAN_CREATE_FIELDS);
    expect(Object.keys(LOAN_PROBLEM_TEXTS).filter((problem) => !Object.hasOwn(problemControl, problem))).toEqual([]);
    const ids = LOAN_CREATE_FIELDS.map((entry) => entry.id);
    const controls = LOAN_CREATE_FIELDS.map((entry) => entry.control);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(controls).size).toBe(controls.length);
  });
});
