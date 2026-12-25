import type { ReactNode } from 'react';
import {
  CLASSIFICATIONS,
  COST_GROUPS,
  emptyReserveLine,
  emptyStatementLine,
  lineSource,
  MAX_RESERVE_LINES,
  MAX_STATEMENT_LINES,
  RESERVE_KINDS,
  RESERVE_SOURCES,
  type ReserveLineForm,
  type StatementForm,
  type StatementLineForm,
} from '../../weg/statement-draft';
import { FormField } from '../financing/form-parts';
import { secondaryButtonClass } from '../states';
import { inputClass } from '../transactions/SplitRows';
import { groupText } from './weg-labels';
import { classificationSourceText, classificationText, reserveKindText, reserveSourceText, UNRESOLVED_SOURCE_TEXT } from './weg-statement-labels';

/** The problems of one control by its path (`costLines.0.account`), already as texts. */
export type ProblemsAt = (at: string) => readonly string[];
export type Update = (next: (current: StatementForm) => StatementForm) => void;

const LINE_TEXTS = [
  ['position', 'Position', 'numeric'],
  ['account', 'Konto / Bezeichnung', 'text'],
  ['allocationKey', 'Verteilerschlüssel', 'text'],
  ['allocationTotal', 'Gesamt (Menge, optional)', 'decimal'],
  ['allocationShare', 'Anteil (Menge, optional)', 'decimal'],
  ['totalAmount', 'Gesamtbetrag', 'decimal'],
  ['unitShare', 'Anteil der Wohnung', 'decimal'],
] as const;

function Input(props: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly problems: readonly string[];
  readonly onChange: (value: string) => void;
  readonly mode?: 'numeric' | 'decimal' | 'text';
  readonly type?: 'date';
  readonly hint?: string;
}) {
  return (
    <FormField
      id={props.id}
      label={props.label}
      problems={props.problems}
      server={undefined}
      {...(props.hint === undefined ? {} : { hint: props.hint })}
      render={(aria) => (
        <input
          id={props.id}
          type={props.type ?? 'text'}
          autoComplete="off"
          inputMode={props.mode === 'text' || props.mode === undefined ? undefined : props.mode}
          className={inputClass}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          {...aria}
        />
      )}
    />
  );
}

function Select(props: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly (readonly [string, string])[];
  readonly onChange: (value: string) => void;
  readonly hint?: string;
}) {
  return (
    <FormField
      id={props.id}
      label={props.label}
      problems={[]}
      server={undefined}
      {...(props.hint === undefined ? {} : { hint: props.hint })}
      render={(aria) => (
        <select id={props.id} className={inputClass} value={props.value} onChange={(e) => props.onChange(e.target.value)} {...aria}>
          {props.options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      )}
    />
  );
}

/** The cost lines (1–200, rule 7): as printed, each with its group and its classification and the classification's source. */
export function CostLinesFields(props: {
  readonly form: StatementForm;
  readonly update: Update;
  readonly problems: ProblemsAt;
  readonly server: readonly string[];
  readonly children?: ReactNode;
}) {
  const setLine = (index: number, patch: Partial<StatementLineForm>) =>
    props.update((current) => ({ ...current, costLines: current.costLines.map((line, i) => (i === index ? { ...line, ...patch } : line)) }));
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="font-semibold">Kostenzeilen</legend>
      {props.children}
      {[...props.problems('costLines'), ...props.server].map((message) => (
        <p key={message} className="text-label text-danger-text">
          {message}
        </p>
      ))}
      {props.form.costLines.map((line, index) => {
        const source = lineSource(line);
        const shown = line.classification !== '' ? line.classification : source !== undefined ? (line.inherited?.classification ?? '') : '';
        return (
          <div key={index} role="group" aria-label={`Kostenzeile ${index + 1}`} className="grid gap-2 rounded-card border border-border p-3 sm:grid-cols-3">
            {LINE_TEXTS.map(([field, label, mode]) => (
              <Input
                key={field}
                id={`abr-zeile-${index}-${field}`}
                label={label}
                mode={mode}
                value={line[field]}
                problems={props.problems(`costLines.${index}.${field}`)}
                onChange={(value) => setLine(index, { [field]: value })}
              />
            ))}
            <Select
              id={`abr-zeile-${index}-gruppe`}
              label="Gruppe (gedruckt)"
              value={line.group}
              options={COST_GROUPS.map((g) => [g, groupText(g)] as const)}
              onChange={(value) => setLine(index, { group: COST_GROUPS.find((g) => g === value) ?? 'RECOVERABLE' })}
            />
            <Select
              id={`abr-zeile-${index}-einordnung`}
              label="Einordnung"
              value={shown}
              hint={`Quelle: ${source === undefined ? UNRESOLVED_SOURCE_TEXT : classificationSourceText(source)}`}
              options={[['', 'nicht gewählt'] as const, ...CLASSIFICATIONS.map((c) => [c, classificationText(c)] as const)]}
              onChange={(value) => setLine(index, { classification: CLASSIFICATIONS.find((c) => c === value) ?? '' })}
            />
            <div className="flex items-end">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => props.update((current) => ({ ...current, costLines: current.costLines.filter((_, i) => i !== index) }))}
              >
                Zeile entfernen
              </button>
            </div>
          </div>
        );
      })}
      {props.form.costLines.length < MAX_STATEMENT_LINES && (
        <div>
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => props.update((current) => ({ ...current, costLines: [...current.costLines, emptyStatementLine(current.costLines.length + 1)] }))}
          >
            Zeile hinzufügen
          </button>
        </div>
      )}
    </fieldset>
  );
}

const RESERVE_FIGURES = [
  ['opening', 'Anfangsbestand der WEG'],
  ['addition', 'Zuführung der WEG'],
  ['withdrawal', 'Entnahme der WEG'],
  ['closing', 'Endbestand der WEG'],
] as const;

/** The reserve section (optional, up to 20 lines): nothing printed stays empty, nothing is estimated (§50). */
export function ReserveFields(props: {
  readonly form: StatementForm;
  readonly update: Update;
  readonly problems: ProblemsAt;
  readonly server: readonly string[];
}) {
  const { form, update } = props;
  const setLine = (index: number, patch: Partial<ReserveLineForm>) =>
    update((current) => ({ ...current, reserveLines: current.reserveLines.map((line, i) => (i === index ? { ...line, ...patch } : line)) }));
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="font-semibold">Rücklage</legend>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={form.reserve} onChange={(e) => update((current) => ({ ...current, reserve: e.target.checked }))} />
        Rücklagenteil erfassen (wie gedruckt)
      </label>
      {props.server.map((message) => (
        <p key={message} className="text-label text-danger-text">
          {message}
        </p>
      ))}
      {form.reserve && (
        <>
          <Select
            id="abr-ruecklage-quelle"
            label="Quelle der Rücklagenangaben"
            value={form.reserveSource}
            options={RESERVE_SOURCES.map((source) => [source, reserveSourceText(source)] as const)}
            onChange={(value) => update((current) => ({ ...current, reserveSource: RESERVE_SOURCES.find((s) => s === value) ?? 'ANNUAL_STATEMENT' }))}
          />
          {form.reserveLines.map((line, index) => (
            <div
              key={index}
              role="group"
              aria-label={`Rücklagenzeile ${index + 1}`}
              className="grid gap-2 rounded-card border border-border p-3 sm:grid-cols-3"
            >
              <Input
                id={`abr-ruecklage-${index}-position`}
                label="Position"
                mode="numeric"
                value={line.position}
                problems={props.problems(`reserveLines.${index}.position`)}
                onChange={(value) => setLine(index, { position: value })}
              />
              <Input
                id={`abr-ruecklage-${index}-bezeichnung`}
                label="Bezeichnung"
                value={line.description}
                problems={props.problems(`reserveLines.${index}.description`)}
                onChange={(value) => setLine(index, { description: value })}
              />
              <Select
                id={`abr-ruecklage-${index}-art`}
                label="Art"
                value={line.kind}
                options={RESERVE_KINDS.map((kind) => [kind, reserveKindText(kind)] as const)}
                onChange={(value) => setLine(index, { kind: RESERVE_KINDS.find((k) => k === value) ?? 'OTHER' })}
              />
              {RESERVE_FIGURES.map(([field, label]) => (
                <Input
                  key={field}
                  id={`abr-ruecklage-${index}-${field}`}
                  label={`${label} (optional)`}
                  mode="decimal"
                  value={line[field]}
                  problems={props.problems(`reserveLines.${index}.${field}`)}
                  onChange={(value) => setLine(index, { [field]: value })}
                />
              ))}
              {line.kind === 'WITHDRAWAL' && (
                <Input
                  id={`abr-ruecklage-${index}-datum`}
                  label="Datum der Entnahme (optional)"
                  type="date"
                  value={line.date}
                  problems={props.problems(`reserveLines.${index}.date`)}
                  onChange={(value) => setLine(index, { date: value })}
                />
              )}
              <div className="flex items-end">
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => update((current) => ({ ...current, reserveLines: current.reserveLines.filter((_, i) => i !== index) }))}
                >
                  Rücklagenzeile entfernen
                </button>
              </div>
            </div>
          ))}
          {form.reserveLines.length < MAX_RESERVE_LINES && (
            <div>
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() =>
                  update((current) => ({ ...current, reserveLines: [...current.reserveLines, emptyReserveLine(current.reserveLines.length + 1)] }))
                }
              >
                Rücklagenzeile hinzufügen
              </button>
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              id="abr-ruecklage-anfang"
              label="Anteil der Wohnung am Anfangsbestand (optional)"
              mode="decimal"
              value={form.unitShareOpening}
              problems={props.problems('unitShareOpening')}
              onChange={(value) => update((current) => ({ ...current, unitShareOpening: value }))}
            />
            <Input
              id="abr-ruecklage-ende"
              label="Anteil der Wohnung am Endbestand (optional)"
              mode="decimal"
              value={form.unitShareClosing}
              problems={props.problems('unitShareClosing')}
              onChange={(value) => update((current) => ({ ...current, unitShareClosing: value }))}
            />
          </div>
        </>
      )}
    </fieldset>
  );
}

export { Input as StatementInput };
