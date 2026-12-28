import {
  BASE_FIELDS,
  STANDARD_COMPARTMENTS,
  builtinRegistry,
  type ActionDefinition,
  type FieldSpec,
} from '@molecular-motion/core';
import { useId, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  ACTOR_TYPE_OPTIONS,
  detectTargetStep,
  extractStepIds,
  insertActionIntoYaml,
  insertActorIntoYaml,
  insertStepIntoYaml,
  slugifyId,
  uniqueId,
  type ActionFieldValue,
  type ActorTypeOption,
  type GuidedInsertResult,
} from './guided-yaml';
import { extractDocumentSymbols, type DocumentSymbols } from './yaml-assist';

type BuilderMode = 'actor' | 'step' | 'action' | null;

interface GuidedBuilderProps {
  source: string;
  cursorOffset: number;
  onApply(result: GuidedInsertResult): void;
}

const PRIMITIVE_ACTIONS = builtinRegistry.list().filter(item => item.kind === 'primitive');
const ALIAS_ACTIONS = builtinRegistry.list().filter(item => item.kind === 'alias');

/**
 * Bidirectional guided YAML builder (+ Actor, + Step, + Action).
 * Every submission inserts clean, schema-valid YAML directly into the real document.
 */
export function GuidedBuilder({ source, cursorOffset, onApply }: GuidedBuilderProps) {
  const [mode, setMode] = useState<BuilderMode>(null);
  const [status, setStatus] = useState('');
  const panelId = useId();

  const symbols = useMemo(() => extractDocumentSymbols(source, cursorOffset), [source, cursorOffset]);
  const existingStepIds = useMemo(() => extractStepIds(source), [source]);
  const targetStep = useMemo(() => detectTargetStep(source, cursorOffset), [source, cursorOffset]);

  const toggle = (next: Exclude<BuilderMode, null>) => {
    setMode(current => (current === next ? null : next));
  };

  const commit = (result: GuidedInsertResult) => {
    onApply(result);
    setStatus(result.summary);
    setMode(null);
  };

  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setMode(null);
    }
  };

  return <div className="guided">
    <div className="guided__bar" role="toolbar" aria-label="Guided YAML insertion">
      <div className="guided__triggers">
        <button
          type="button"
          className="guided__btn"
          aria-expanded={mode === 'actor'}
          aria-controls={mode === 'actor' ? panelId : undefined}
          onClick={() => toggle('actor')}
        >
          + Actor
        </button>
        <button
          type="button"
          className="guided__btn"
          aria-expanded={mode === 'step'}
          aria-controls={mode === 'step' ? panelId : undefined}
          onClick={() => toggle('step')}
        >
          + Step
        </button>
        <button
          type="button"
          className="guided__btn"
          aria-expanded={mode === 'action'}
          aria-controls={mode === 'action' ? panelId : undefined}
          onClick={() => toggle('action')}
        >
          + Action
        </button>
      </div>
      <span className="guided__status" role="status" aria-live="polite">{status}</span>
    </div>

    {mode && <div id={panelId} className="guided__panel" onKeyDown={onPanelKeyDown}>
      {mode === 'actor' && <ActorForm
        source={source}
        symbols={symbols}
        onCancel={() => setMode(null)}
        onSubmit={commit}
      />}
      {mode === 'step' && <StepForm
        source={source}
        existingStepIds={existingStepIds}
        onCancel={() => setMode(null)}
        onSubmit={commit}
      />}
      {mode === 'action' && <ActionForm
        source={source}
        cursorOffset={cursorOffset}
        symbols={symbols}
        targetStep={targetStep}
        onCancel={() => setMode(null)}
        onSubmit={commit}
      />}
    </div>}
  </div>;
}

// ---- + Actor ----

function ActorForm({
  source,
  symbols,
  onCancel,
  onSubmit,
}: {
  source: string;
  symbols: DocumentSymbols;
  onCancel(): void;
  onSubmit(result: GuidedInsertResult): void;
}) {
  const baseId = useId();
  const [label, setLabel] = useState('');
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [type, setType] = useState<ActorTypeOption>('protein');
  const [compartment, setCompartment] = useState(symbols.compartments[0] ?? 'nucleus');
  const [length, setLength] = useState('40');
  const [error, setError] = useState('');

  const declaredCompartments = symbols.compartments;
  const standardExtras = Object.keys(STANDARD_COMPARTMENTS).filter(item => !declaredCompartments.includes(item));
  const isNucleic = type === 'dna' || type === 'rna';

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const rawId = (idTouched ? id : id || label).trim();
    if (!rawId) {
      setError('Enter an actor ID or label.');
      return;
    }
    const existingIds = symbols.actors.map(actor => actor.id);
    const cleanId = slugifyId(rawId, 'actor');
    if (existingIds.includes(cleanId)) {
      setError(`Actor "${cleanId}" already exists.`);
      return;
    }
    const parsedLength = isNucleic ? Number.parseInt(length, 10) : undefined;
    if (isNucleic && (!Number.isInteger(parsedLength) || (parsedLength ?? 0) < 1)) {
      setError('Nucleic acid length must be a positive integer.');
      return;
    }
    onSubmit(insertActorIntoYaml(source, {
      id: cleanId,
      label: label.trim() || undefined,
      type,
      compartment: compartment || undefined,
      length: parsedLength,
    }));
  };

  return <form className="guided__form" onSubmit={handleSubmit}>
    <div className="guided__form-head">
      <strong>Add actor</strong>
      <span>Inserts into <code>actors:</code></span>
    </div>
    <div className="guided__fields">
      <label htmlFor={`${baseId}-label`}>
        Label
        <input
          id={`${baseId}-label`}
          type="text"
          placeholder="e.g. Kinase X"
          value={label}
          autoFocus
          onChange={event => {
            const nextLabel = event.target.value;
            setLabel(nextLabel);
            if (!idTouched) {
              setId(nextLabel.trim() ? uniqueId(nextLabel, symbols.actors.map(a => a.id)) : '');
            }
            setError('');
          }}
        />
      </label>
      <label htmlFor={`${baseId}-id`}>
        ID
        <input
          id={`${baseId}-id`}
          type="text"
          placeholder="e.g. kinase-x"
          value={id}
          required
          onChange={event => {
            setIdTouched(true);
            setId(event.target.value);
            setError('');
          }}
        />
      </label>
      <label htmlFor={`${baseId}-type`}>
        Type
        <select
          id={`${baseId}-type`}
          value={type}
          onChange={event => setType(event.target.value as ActorTypeOption)}
        >
          {ACTOR_TYPE_OPTIONS.map(option => <option key={option} value={option}>{option}</option>)}
        </select>
      </label>
      <label htmlFor={`${baseId}-comp`}>
        Compartment
        <select
          id={`${baseId}-comp`}
          value={compartment}
          onChange={event => setCompartment(event.target.value)}
        >
          <option value="">None</option>
          {declaredCompartments.length > 0 && <optgroup label="Declared in mechanism">
            {declaredCompartments.map(comp => <option key={comp} value={comp}>{comp}</option>)}
          </optgroup>}
          {standardExtras.length > 0 && <optgroup label="Standard compartments">
            {standardExtras.map(comp => <option key={comp} value={comp}>{comp}</option>)}
          </optgroup>}
        </select>
      </label>
      {isNucleic && <label htmlFor={`${baseId}-len`}>
        Length (nt)
        <input
          id={`${baseId}-len`}
          type="number"
          min={1}
          step={1}
          value={length}
          onChange={event => setLength(event.target.value)}
        />
      </label>}
    </div>
    {error && <p className="guided__error" role="alert">{error}</p>}
    <div className="guided__actions">
      <button type="submit" className="guided__submit">Insert actor</button>
      <button type="button" className="guided__cancel" onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}

// ---- + Step ----

function StepForm({
  source,
  existingStepIds,
  onCancel,
  onSubmit,
}: {
  source: string;
  existingStepIds: readonly string[];
  onCancel(): void;
  onSubmit(result: GuidedInsertResult): void;
}) {
  const baseId = useId();
  const [title, setTitle] = useState('');
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a step title.');
      return;
    }
    const cleanId = slugifyId(id || cleanTitle, 'step');
    if (existingStepIds.includes(cleanId)) {
      setError(`Step "${cleanId}" already exists.`);
      return;
    }
    onSubmit(insertStepIntoYaml(source, {
      id: cleanId,
      title: cleanTitle,
      summary: summary.trim() || undefined,
    }));
  };

  return <form className="guided__form" onSubmit={handleSubmit}>
    <div className="guided__form-head">
      <strong>Add step</strong>
      <span>Appends to <code>steps:</code> and places cursor in <code>actions:</code></span>
    </div>
    <div className="guided__fields">
      <label htmlFor={`${baseId}-title`}>
        Title
        <input
          id={`${baseId}-title`}
          type="text"
          placeholder="e.g. Complex dissociation"
          value={title}
          required
          autoFocus
          onChange={event => {
            const nextTitle = event.target.value;
            setTitle(nextTitle);
            if (!idTouched) {
              setId(nextTitle.trim() ? uniqueId(nextTitle, existingStepIds) : '');
            }
            setError('');
          }}
        />
      </label>
      <label htmlFor={`${baseId}-id`}>
        ID
        <input
          id={`${baseId}-id`}
          type="text"
          placeholder="auto-generated"
          value={id}
          required
          onChange={event => {
            setIdTouched(true);
            setId(event.target.value);
            setError('');
          }}
        />
      </label>
      <label htmlFor={`${baseId}-summary`} className="guided__field--wide">
        Summary (optional)
        <input
          id={`${baseId}-summary`}
          type="text"
          placeholder="One-line biological summary"
          value={summary}
          onChange={event => setSummary(event.target.value)}
        />
      </label>
    </div>
    {error && <p className="guided__error" role="alert">{error}</p>}
    <div className="guided__actions">
      <button type="submit" className="guided__submit">Insert step</button>
      <button type="button" className="guided__cancel" onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}

// ---- + Action ----

interface IntervalDraft {
  from: string;
  to: string;
}

type FieldFormState = Record<string, string | string[] | IntervalDraft>;

function initialActionFields(def: ActionDefinition, symbols: DocumentSymbols): FieldFormState {
  const initial: FieldFormState = {};
  const firstActor = symbols.instances[0]?.id ?? '';
  const secondActor = symbols.instances[1]?.id ?? firstActor;
  const firstSite = symbols.sites[0]?.ref ?? '';
  const firstComp = symbols.compartments[0] ?? 'nucleus';

  for (const [key, spec] of Object.entries(def.fields)) {
    if (!spec.required) continue;
    switch (spec.kind) {
      case 'actor':
        initial[key] = key === 'with' ? secondActor : firstActor;
        break;
      case 'actors':
        initial[key] = firstActor ? [firstActor] : [];
        break;
      case 'site':
        initial[key] = firstSite;
        break;
      case 'reference':
        initial[key] = key === 'target' ? (firstSite || secondActor || firstActor) : (firstActor || firstSite);
        break;
      case 'compartment':
        initial[key] = firstComp;
        break;
      case 'enum':
        initial[key] = spec.values[0] ?? '';
        break;
      case 'integer':
        initial[key] = String(spec.min ?? 1);
        break;
      case 'interval':
        initial[key] = { from: '0', to: '10' };
        break;
      default:
        initial[key] = '';
    }
  }
  return initial;
}

function ActionForm({
  source,
  cursorOffset,
  symbols,
  targetStep,
  onCancel,
  onSubmit,
}: {
  source: string;
  cursorOffset: number;
  symbols: DocumentSymbols;
  targetStep: { index: number; id?: string; title?: string } | null;
  onCancel(): void;
  onSubmit(result: GuidedInsertResult): void;
}) {
  const baseId = useId();
  const [actionType, setActionType] = useState('bind');
  const actionDef = useMemo(() => builtinRegistry.get(actionType) ?? PRIMITIVE_ACTIONS[0]!, [actionType]);
  const [values, setValues] = useState<FieldFormState>(() => initialActionFields(actionDef, symbols));
  const [showOptional, setShowOptional] = useState(false);
  const [error, setError] = useState('');

  const requiredFields = useMemo(
    () => Object.entries(actionDef.fields).filter(([, spec]) => spec.required),
    [actionDef],
  );
  const optionalFields = useMemo(
    () => [
      ...Object.entries(actionDef.fields).filter(([, spec]) => !spec.required),
      ['by', BASE_FIELDS.by!] as [string, FieldSpec],
    ],
    [actionDef],
  );

  const handleActionTypeChange = (nextType: string) => {
    setActionType(nextType);
    const nextDef = builtinRegistry.get(nextType) ?? PRIMITIVE_ACTIONS[0]!;
    setValues(initialActionFields(nextDef, symbols));
    setError('');
  };

  const setField = (key: string, nextValue: string | string[] | IntervalDraft) => {
    setValues(prev => ({ ...prev, [key]: nextValue }));
    setError('');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const compiled: Record<string, ActionFieldValue> = {};
    const allFields: [string, FieldSpec][] = [...requiredFields, ...optionalFields];

    for (const [key, spec] of allFields) {
      const raw = values[key];
      if (spec.kind === 'actors') {
        const list = Array.isArray(raw) ? raw : [];
        if (spec.required && list.length === 0) {
          setError(`Select at least one actor for "${key}".`);
          return;
        }
        if (list.length > 0) compiled[key] = list;
        continue;
      }
      if (spec.kind === 'interval') {
        const pair = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : { from: '', to: '' };
        const hasAny = pair.from.trim() !== '' || pair.to.trim() !== '';
        if (!hasAny) {
          if (spec.required) {
            setError(`Enter a valid [from, to] span for "${key}".`);
            return;
          }
          continue;
        }
        const from = Number.parseInt(pair.from, 10);
        const to = Number.parseInt(pair.to, 10);
        if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from) {
          setError(`"${key}" must satisfy 0 <= from < to.`);
          return;
        }
        compiled[key] = [from, to];
        continue;
      }

      const str = typeof raw === 'string' ? raw.trim() : '';
      if (!str) {
        if (spec.required) {
          setError(`"${key}" is required for "${actionDef.type}".`);
          return;
        }
        continue;
      }

      if (spec.kind === 'integer') {
        const num = Number.parseInt(str, 10);
        const min = spec.min ?? 0;
        if (!Number.isInteger(num) || num < min) {
          setError(`"${key}" must be an integer >= ${min}.`);
          return;
        }
        compiled[key] = num;
      } else if (spec.kind === 'boolean') {
        compiled[key] = str === 'true';
      } else {
        compiled[key] = str;
      }
    }

    onSubmit(insertActionIntoYaml(source, cursorOffset, { type: actionDef.type, fields: compiled }));
  };

  return <form className="guided__form" onSubmit={handleSubmit}>
    <div className="guided__form-head">
      <strong>Add action</strong>
      <span>
        {targetStep
          ? `Into step ${targetStep.index + 1}${targetStep.title ? ` · ${targetStep.title}` : ''}`
          : 'Creates step 1'}
      </span>
    </div>

    <div className="guided__fields">
      <label htmlFor={`${baseId}-action-type`} className="guided__field--wide">
        Action type
        <select
          id={`${baseId}-action-type`}
          value={actionType}
          autoFocus
          onChange={event => handleActionTypeChange(event.target.value)}
        >
          <optgroup label="Core primitives">
            {PRIMITIVE_ACTIONS.map(def => <option key={def.type} value={def.type}>{def.type}</option>)}
          </optgroup>
          <optgroup label="Biological aliases">
            {ALIAS_ACTIONS.map(def => <option key={def.type} value={def.type}>{def.type}</option>)}
          </optgroup>
        </select>
      </label>
    </div>

    <p className="guided__desc">{actionDef.description}</p>

    <div className="guided__fields">
      {requiredFields.map(([key, spec]) => <ActionFieldControl
        key={`${actionType}:${key}`}
        idPrefix={baseId}
        fieldKey={key}
        spec={spec}
        value={values[key]}
        allValues={values}
        symbols={symbols}
        onChange={next => setField(key, next)}
      />)}
    </div>

    {optionalFields.length > 0 && <div className="guided__optional">
      <button
        type="button"
        className="guided__toggle-opt"
        aria-expanded={showOptional}
        onClick={() => setShowOptional(prev => !prev)}
      >
        {showOptional ? 'Hide optional fields' : `Optional fields (${optionalFields.length})`}
      </button>
      {showOptional && <div className="guided__fields">
        {optionalFields.map(([key, spec]) => <ActionFieldControl
          key={`${actionType}:opt:${key}`}
          idPrefix={baseId}
          fieldKey={key}
          spec={spec}
          value={values[key]}
          allValues={values}
          symbols={symbols}
          onChange={next => setField(key, next)}
        />)}
      </div>}
    </div>}

    {error && <p className="guided__error" role="alert">{error}</p>}
    <div className="guided__actions">
      <button type="submit" className="guided__submit">Insert action</button>
      <button type="button" className="guided__cancel" onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}

function ActionFieldControl({
  idPrefix,
  fieldKey,
  spec,
  value,
  allValues,
  symbols,
  onChange,
}: {
  idPrefix: string;
  fieldKey: string;
  spec: FieldSpec;
  value: string | string[] | IntervalDraft | undefined;
  allValues: FieldFormState;
  symbols: DocumentSymbols;
  onChange(next: string | string[] | IntervalDraft): void;
}) {
  const controlId = `${idPrefix}-f-${fieldKey}`;
  const labelText = spec.required ? `${fieldKey} *` : fieldKey;

  if (spec.kind === 'actors') {
    const selected = Array.isArray(value) ? value : [];
    const toggleActor = (id: string) => {
      const next = selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id];
      onChange(next);
    };
    return <fieldset className="guided__fieldset guided__field--wide">
      <legend>{labelText}</legend>
      {symbols.instances.length > 0 ? <div className="guided__checks">
        {symbols.instances.map(inst => <label key={inst.id} className="guided__check">
          <input
            type="checkbox"
            checked={selected.includes(inst.id)}
            onChange={() => toggleActor(inst.id)}
          />
          <span>{inst.id}</span>
        </label>)}
      </div> : <span className="guided__empty">Declare actors first.</span>}
    </fieldset>;
  }

  if (spec.kind === 'interval') {
    const interval = (value && typeof value === 'object' && !Array.isArray(value))
      ? value
      : { from: '', to: '' };
    return <fieldset className="guided__fieldset">
      <legend>{labelText}</legend>
      <div className="guided__interval">
        <label htmlFor={`${controlId}-from`}>
          From
          <input
            id={`${controlId}-from`}
            type="number"
            min={0}
            step={1}
            value={interval.from}
            onChange={event => onChange({ ...interval, from: event.target.value })}
          />
        </label>
        <label htmlFor={`${controlId}-to`}>
          To
          <input
            id={`${controlId}-to`}
            type="number"
            min={1}
            step={1}
            value={interval.to}
            onChange={event => onChange({ ...interval, to: event.target.value })}
          />
        </label>
      </div>
    </fieldset>;
  }

  const strValue = typeof value === 'string' ? value : '';

  if (spec.kind === 'actor') {
    return <label htmlFor={controlId}>
      {labelText}
      {symbols.instances.length > 0 ? <select
        id={controlId}
        value={strValue}
        onChange={event => onChange(event.target.value)}
      >
        <option value="">{spec.required ? 'Select actor…' : '— None —'}</option>
        {symbols.instances.map(inst => <option key={inst.id} value={inst.id}>
          {inst.label && inst.label !== inst.id ? `${inst.id} (${inst.label})` : inst.id}
        </option>)}
      </select> : <input
        id={controlId}
        type="text"
        placeholder="actor id"
        value={strValue}
        onChange={event => onChange(event.target.value)}
      />}
    </label>;
  }

  if (spec.kind === 'site') {
    return <label htmlFor={controlId}>
      {labelText}
      {symbols.sites.length > 0 ? <select
        id={controlId}
        value={strValue}
        onChange={event => onChange(event.target.value)}
      >
        <option value="">{spec.required ? 'Select site…' : '— None —'}</option>
        {symbols.sites.map(site => <option key={site.ref} value={site.ref}>
          {site.label ? `${site.ref} (${site.label})` : site.ref}
        </option>)}
      </select> : <input
        id={controlId}
        type="text"
        placeholder="actor.site"
        value={strValue}
        onChange={event => onChange(event.target.value)}
      />}
    </label>;
  }

  if (spec.kind === 'reference') {
    const hasOptions = symbols.sites.length > 0 || symbols.instances.length > 0;
    return <label htmlFor={controlId}>
      {labelText}
      {hasOptions ? <select
        id={controlId}
        value={strValue}
        onChange={event => onChange(event.target.value)}
      >
        <option value="">{spec.required ? 'Select target…' : '— None —'}</option>
        {symbols.sites.length > 0 && <optgroup label="Sites (actor.site)">
          {symbols.sites.map(site => <option key={site.ref} value={site.ref}>
            {site.label ? `${site.ref} (${site.label})` : site.ref}
          </option>)}
        </optgroup>}
        {symbols.instances.length > 0 && <optgroup label="Actors">
          {symbols.instances.map(inst => <option key={inst.id} value={inst.id}>
            {inst.label && inst.label !== inst.id ? `${inst.id} (${inst.label})` : inst.id}
          </option>)}
        </optgroup>}
      </select> : <input
        id={controlId}
        type="text"
        placeholder="actor or actor.site"
        value={strValue}
        onChange={event => onChange(event.target.value)}
      />}
    </label>;
  }

  if (spec.kind === 'compartment') {
    const declared = symbols.compartments;
    const standardExtras = Object.keys(STANDARD_COMPARTMENTS).filter(item => !declared.includes(item));
    return <label htmlFor={controlId}>
      {labelText}
      <select
        id={controlId}
        value={strValue}
        onChange={event => onChange(event.target.value)}
      >
        <option value="">{spec.required ? 'Select compartment…' : '— None —'}</option>
        {declared.length > 0 && <optgroup label="Declared">
          {declared.map(comp => <option key={comp} value={comp}>{comp}</option>)}
        </optgroup>}
        {standardExtras.length > 0 && <optgroup label="Standard">
          {standardExtras.map(comp => <option key={comp} value={comp}>{comp}</option>)}
        </optgroup>}
      </select>
    </label>;
  }

  if (spec.kind === 'enum') {
    return <label htmlFor={controlId}>
      {labelText}
      <select
        id={controlId}
        value={strValue}
        onChange={event => onChange(event.target.value)}
      >
        {!spec.required && <option value="">— Default —</option>}
        {spec.values.map(opt => <option key={opt} value={opt}>{opt}</option>)}
      </select>
    </label>;
  }

  if (spec.kind === 'boolean') {
    return <label htmlFor={controlId}>
      {labelText}
      <select
        id={controlId}
        value={strValue}
        onChange={event => onChange(event.target.value)}
      >
        <option value="">— Unset —</option>
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    </label>;
  }

  if (spec.kind === 'integer') {
    return <label htmlFor={controlId}>
      {labelText}
      <input
        id={controlId}
        type="number"
        min={spec.min ?? 0}
        step={1}
        value={strValue}
        onChange={event => onChange(event.target.value)}
      />
    </label>;
  }

  // Contextual string dropdowns for alignments and actor interfaces
  if (fieldKey === 'alignment' && symbols.alignments.length > 0) {
    return <label htmlFor={controlId}>
      {labelText}
      <select id={controlId} value={strValue} onChange={event => onChange(event.target.value)}>
        <option value="">— Auto —</option>
        {symbols.alignments.map(id => <option key={id} value={id}>{id}</option>)}
      </select>
    </label>;
  }

  if (fieldKey === 'interface' || fieldKey === 'targetInterface') {
    const ownerRef = typeof allValues[fieldKey === 'interface' ? 'actor' : 'target'] === 'string'
      ? (allValues[fieldKey === 'interface' ? 'actor' : 'target'] as string)
      : '';
    const baseActorId = ownerRef.split('#')[0]?.split('.')[0];
    const ownerActor = symbols.actors.find(a => a.id === baseActorId);
    if (ownerActor && ownerActor.interfaces.length > 0) {
      return <label htmlFor={controlId}>
        {labelText}
        <select id={controlId} value={strValue} onChange={event => onChange(event.target.value)}>
          <option value="">— None —</option>
          {ownerActor.interfaces.map(iface => <option key={iface} value={iface}>{iface}</option>)}
        </select>
      </label>;
    }
  }

  return <label htmlFor={controlId}>
    {labelText}
    <input
      id={controlId}
      type="text"
      placeholder={spec.description ?? fieldKey}
      value={strValue}
      onChange={event => onChange(event.target.value)}
    />
  </label>;
}
