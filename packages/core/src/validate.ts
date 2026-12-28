import { builtinRegistry } from './actions';
import { normalizeCompartments } from './compartments';
import { instanceIds, INSTANCE_SEPARATOR } from './instances';
import { extantIntervals, normalizeNucleicState, nucleicForm, nucleicLength, strandIntervals } from './nucleic';
import { overlapsInterval, subtractInterval, type Interval } from './intervals';
import { CURRENT_SCHEMA_VERSION, migrateV1, migrateV2, migrateV3, migrateV4, migrateV5, migrateV6, migrateV7 } from './migrate';
import { BASE_FIELDS, MAX_ALIAS_DEPTH, type ActionRegistry, type FieldSpec } from './registry';
import type { ActionSpec, ActorDefinition, AlignmentDefinition, MechanismDefinition, NucleicState } from './types';

const ACTOR_TYPES = new Set(['dna', 'rna', 'protein', 'molecule', 'complex']);
const ACTIVITIES = new Set(['active', 'inactive', 'inhibited']);
const FORMS = new Set(['duplex', 'single']);
const STRANDS = new Set(['top', 'bottom']);
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export class MechanismValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid molecular mechanism:\n- ${issues.join('\n- ')}`);
    this.name = 'MechanismValidationError';
  }
}

export interface ValidateOptions { registry?: ActionRegistry }

interface References {
  /** Instance id (the actor id for single-copy actors) → the actor's site ids. */
  actors: Map<string, Set<string>>;
  /** Actors declared with `copies`, so a bare id or an out-of-range copy gets a precise message. */
  copies: Map<string, number>;
  compartments: Set<string>;
}

/**
 * Structural and referential validation. Accepts v1–v7 documents (migrated automatically) and
 * returns a normalised, deep-copied v8 definition. State-dependent checks happen later, during compilation.
 */
export function validateMechanism(input: unknown, options: ValidateOptions = {}): MechanismDefinition {
  const registry = options.registry ?? builtinRegistry;
  const value = migrateV7(migrateV6(migrateV5(migrateV4(migrateV3(migrateV2(migrateV1(input)))))));
  const issues: string[] = [];
  if (!isObject(value)) throw new MechanismValidationError(['root must be an object']);
  if (value.schemaVersion !== CURRENT_SCHEMA_VERSION) issues.push('schemaVersion must be 1, 2, 3, 4, 5, 6, 7 or 8');
  if (!isObject(value.mechanism)) issues.push('mechanism must be an object');
  else {
    requiredString(value.mechanism.id, 'mechanism.id', issues);
    requiredString(value.mechanism.name, 'mechanism.name', issues);
    optionalString(value.mechanism.description, 'mechanism.description', issues);
  }
  if (value.compartments !== undefined && !Array.isArray(value.compartments)) issues.push('compartments must be an array');
  if (!Array.isArray(value.actors) || value.actors.length === 0) issues.push('actors must be a non-empty array');
  if (!Array.isArray(value.steps) || value.steps.length === 0) issues.push('steps must be a non-empty array');

  const compartments = normalizeCompartments(Array.isArray(value.compartments) ? value.compartments : [], issues);
  if (value.references !== undefined && !Array.isArray(value.references)) issues.push('references must be an array');
  const references = Array.isArray(value.references) ? value.references : [];
  const referenceIds = validateReferences(references, issues);
  const checkReferenceIds = (ids: unknown, path: string) => {
    if (ids === undefined) return;
    if (!Array.isArray(ids)) return issues.push(`${path} must be an array of reference ids`);
    ids.forEach((id, index) => {
      if (typeof id !== 'string' || !referenceIds.has(id)) issues.push(`${path}[${index}] references unknown reference "${String(id)}"`);
    });
  };
  if (isObject(value.mechanism)) checkReferenceIds(value.mechanism.references, 'mechanism.references');
  const refs: References = { actors: new Map(), copies: new Map(), compartments: new Set(compartments.map(compartment => compartment.id)) };
  const actorIds = new Set<string>();
  const acids = new Map<string, NucleicDescriptor>();

  if (Array.isArray(value.actors)) value.actors.forEach((actor, index) => {
    const path = `actors[${index}]`;
    if (!isObject(actor)) return issues.push(`${path} must be an object`);
    requiredString(actor.id, `${path}.id`, issues);
    for (const key of ['label', 'description', 'color']) optionalString(actor[key], `${path}.${key}`, issues);
    if (actor.position !== undefined && !isPoint(actor.position)) issues.push(`${path}.position must be a point { x, y }`);
    const sites = new Set<string>();
    const copies = validateCopies(actor, path, issues);
    if (typeof actor.id === 'string') {
      if (actor.id.includes(INSTANCE_SEPARATOR)) issues.push(`${path}.id must not contain "${INSTANCE_SEPARATOR}", which separates copy numbers`);
      else if (actorIds.has(actor.id)) issues.push(`${path}.id duplicates "${actor.id}"`);
      else {
        actorIds.add(actor.id);
        if (copies !== undefined) refs.copies.set(actor.id, copies);
        for (const id of instanceIds({ id: actor.id, copies })) refs.actors.set(id, sites);
      }
    }
    if (typeof actor.type !== 'string' || !ACTOR_TYPES.has(actor.type)) issues.push(`${path}.type is not supported`);
    if (actor.compartment !== undefined && !refs.compartments.has(actor.compartment as string)) issues.push(`${path}.compartment references unknown compartment "${String(actor.compartment)}"`);
    if (actor.molecule !== undefined) {
      if (actor.type !== 'molecule') issues.push(`${path}.molecule is only allowed on molecule actors`);
      else if (typeof actor.molecule !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(actor.molecule)) issues.push(`${path}.molecule must be a lowercase key such as "atp" or "nad-plus"`);
    }
    const acid = nucleicDescriptor(actor);
    if (actor.initial !== undefined) validateInitial(actor.initial, `${path}.initial`, acid, issues);
    if (actor.interfaces !== undefined) validateInterfaces(actor, path, issues);
    if (actor.footprint !== undefined) validateFootprint(actor, path, issues);
    if (acid && typeof actor.id === 'string') acids.set(actor.id, acid);
    if (actor.nucleic !== undefined) {
      if (!acid) issues.push(`${path}.nucleic is only allowed on dna and rna actors`);
      else validateNucleic(actor.nucleic, `${path}.nucleic`, issues);
    }
    if (actor.sites !== undefined && !Array.isArray(actor.sites)) issues.push(`${path}.sites must be an array`);
    if (Array.isArray(actor.sites)) actor.sites.forEach((site, siteIndex) => {
      if (!isObject(site) || typeof site.id !== 'string' || !site.id) issues.push(`${path}.sites[${siteIndex}].id must be a non-empty string`);
      else if (sites.has(site.id)) issues.push(`${path}.sites duplicates "${site.id}"`);
      else sites.add(site.id);
      if (isObject(site)) {
        const at = `${path}.sites[${siteIndex}]`;
        optionalString(site.label, `${at}.label`, issues);
        optionalString(site.type, `${at}.type`, issues);
        validateSiteGeometry(site, at, acid, issues);
      }
    });
  });

  if (value.alignments !== undefined && !Array.isArray(value.alignments)) issues.push('alignments must be an array');
  const alignments = validateAlignments(Array.isArray(value.alignments) ? value.alignments : [], acids, issues);

  const definition = { ...value, references, compartments, alignments } as unknown as MechanismDefinition;
  // Primitive validators look up sites and interfaces on the typed definition.
  const validDeclarations = issues.length === 0;
  const stepIds = new Set<string>();
  if (Array.isArray(value.steps)) value.steps.forEach((step, stepIndex) => {
    const path = `steps[${stepIndex}]`;
    if (!isObject(step)) return issues.push(`${path} must be an object`);
    requiredString(step.id, `${path}.id`, issues);
    requiredString(step.title, `${path}.title`, issues);
    optionalString(step.description, `${path}.description`, issues);
    if (step.duration !== undefined && (typeof step.duration !== 'number' || !Number.isFinite(step.duration) || step.duration < 0)) {
      issues.push(`${path}.duration must be a non-negative number`);
    }
    if (step.summary !== undefined) requiredString(step.summary, `${path}.summary`, issues);
    if (step.keyEvents !== undefined && (!Array.isArray(step.keyEvents) || step.keyEvents.some(event => typeof event !== 'string' || !event.trim()))) {
      issues.push(`${path}.keyEvents must be an array of non-empty strings`);
    }
    checkReferenceIds(step.references, `${path}.references`);
    if (step.focus !== undefined) validateStepFocus(step.focus, `${path}.focus`, refs, acids, issues);
    if (step.annotations !== undefined) validateStepAnnotations(step.annotations, `${path}.annotations`, refs, issues);
    if (typeof step.id === 'string') {
      if (stepIds.has(step.id)) issues.push(`${path}.id duplicates "${step.id}"`);
      stepIds.add(step.id);
    }
    if (!Array.isArray(step.actions)) return issues.push(`${path}.actions must be an array`);
    step.actions.forEach((node, index) => validateNode(node, `${path}.actions[${index}]`));
  });

  function validateNode(node: unknown, path: string): void {
    if (!isObject(node)) { issues.push(`${path} must be an object`); return; }
    for (const group of ['sequence', 'parallel'] as const) {
      if (!(group in node)) continue;
      const children = node[group];
      if (Object.keys(node).length > 1) issues.push(`${path} must contain only "${group}"`);
      if (!Array.isArray(children) || children.length === 0) issues.push(`${path}.${group} must be a non-empty array`);
      else children.forEach((child, index) => validateNode(child, `${path}.${group}[${index}]`));
      return;
    }
    validateAction(node, path);
  }

  function validateAction(action: Record<string, unknown>, path: string, expandedFrom?: string, depth = 0): void {
    const at = expandedFrom ? `${path} (expanded from "${expandedFrom}")` : path;
    if (typeof action.type !== 'string') { issues.push(`${at}.type must be a string`); return; }
    const definitionEntry = registry.get(action.type);
    if (!definitionEntry) { issues.push(`${at}.type "${action.type}" is not a registered action`); return; }
    const fields = { ...BASE_FIELDS, ...definitionEntry.fields };
    const before = issues.length;
    for (const key of Object.keys(action)) {
      if (key !== 'type' && !(key in fields)) issues.push(`${at}.${key} is not a field of "${action.type}"`);
    }
    for (const [key, spec] of Object.entries(fields)) validateField(action[key], spec, `${at}.${key}`, refs, issues);
    if (issues.length > before) return;
    if (definitionEntry.kind === 'primitive') {
      if (validDeclarations) definitionEntry.validate?.(action as ActionSpec, { definition, issue: message => issues.push(`${at}: ${message}`) });
    } else if (depth >= MAX_ALIAS_DEPTH) {
      issues.push(`${path}: Alias "${expandedFrom ?? action.type}" expands too deeply`);
    } else {
      validateAction(definitionEntry.expand(action as ActionSpec) as Record<string, unknown>, path, expandedFrom ?? action.type, depth + 1);
    }
  }

  if (issues.length) throw new MechanismValidationError(issues);
  return structuredClone(definition);
}

function validateField(value: unknown, spec: FieldSpec, path: string, refs: References, issues: string[]) {
  if (value === undefined) {
    if (spec.required) issues.push(`${path} is required`);
    return;
  }
  switch (spec.kind) {
    case 'string':
      if (typeof value !== 'string' || !value) issues.push(`${path} must be a non-empty string`);
      break;
    case 'boolean':
      if (typeof value !== 'boolean') issues.push(`${path} must be a boolean`);
      break;
    case 'actors':
      if (!Array.isArray(value) || value.length === 0) { issues.push(`${path} must be a non-empty list of instances`); break; }
      value.forEach((item, index) => { if (typeof item !== 'string' || !refs.actors.has(item)) issues.push(`${path}[${index}] ${unknownActor(String(item), refs)}`); });
      if (new Set(value).size !== value.length) issues.push(`${path} lists an instance twice`);
      break;
    case 'interval':
      if (!Array.isArray(value) || value.length !== 2 || !value.every(item => Number.isInteger(item) && item >= 0) || value[0] >= value[1]) issues.push(`${path} must be [from, to] with integers 0 ≤ from < to`);
      break;
    case 'integer':
      if (!Number.isInteger(value) || (spec.min !== undefined && (value as number) < spec.min)) issues.push(`${path} must be an integer${spec.min !== undefined ? ` ≥ ${spec.min}` : ''}`);
      break;
    case 'enum':
      if (!spec.values.includes(value as string)) issues.push(`${path} must be one of: ${spec.values.join(', ')}`);
      break;
    case 'actor':
      if (typeof value !== 'string' || !refs.actors.has(value)) issues.push(`${path} ${unknownActor(String(value), refs)}`);
      break;
    case 'compartment':
      if (typeof value !== 'string' || !refs.compartments.has(value)) issues.push(`${path} references unknown compartment "${String(value)}"`);
      break;
    case 'reference':
    case 'site': {
      if (typeof value !== 'string') { issues.push(`${path} must be a string`); break; }
      const [actorId, siteId, ...extra] = value.split('.');
      const sites = actorId ? refs.actors.get(actorId) : undefined;
      if (!sites) issues.push(`${path} ${unknownActor(String(actorId), refs)}`);
      else if (extra.length) issues.push(`${path} must use actor or actor.site syntax`);
      else if (spec.kind === 'site' && !siteId) issues.push(`${path} must reference a site (actor.site)`);
      else if (siteId && !sites.has(siteId)) issues.push(`${path} references unknown site "${value}"`);
    }
  }
}

type NucleicDescriptor = Pick<ActorDefinition, 'type' | 'nucleic'>;

/** The geometry a dna/rna actor's sites are checked against; invalid `nucleic` values fall back to the defaults. */
function nucleicDescriptor(actor: Record<string, unknown>): NucleicDescriptor | undefined {
  if (actor.type !== 'dna' && actor.type !== 'rna') return undefined;
  const declared = isObject(actor.nucleic) ? actor.nucleic : {};
  return {
    type: actor.type,
    nucleic: {
      ...(Number.isInteger(declared.length) && (declared.length as number) >= 1 && { length: declared.length as number }),
      ...(FORMS.has(declared.form as string) && { form: declared.form as 'duplex' | 'single' }),
    },
  };
}

function validateNucleic(nucleic: unknown, path: string, issues: string[]) {
  if (!isObject(nucleic)) return issues.push(`${path} must be an object`);
  for (const key of Object.keys(nucleic)) if (!['length', 'form', 'strands'].includes(key)) issues.push(`${path}.${key} is not supported`);
  if (nucleic.length !== undefined && (!Number.isInteger(nucleic.length) || (nucleic.length as number) < 1)) issues.push(`${path}.length must be an integer ≥ 1`);
  if (nucleic.form !== undefined && !FORMS.has(nucleic.form as string)) issues.push(`${path}.form must be one of: duplex, single`);
  if (nucleic.strands === undefined) return;
  if (!isObject(nucleic.strands)) return issues.push(`${path}.strands must be an object`);
  for (const [strand, value] of Object.entries(nucleic.strands)) {
    if (!STRANDS.has(strand)) issues.push(`${path}.strands.${strand} is not a strand (top, bottom)`);
    else if (strand === 'bottom' && nucleic.form === 'single') issues.push(`${path}.strands.bottom is not allowed on a single-stranded molecule`);
    if (!isObject(value) || Object.keys(value).some(key => key !== 'label') || (value.label !== undefined && typeof value.label !== 'string')) {
      issues.push(`${path}.strands.${strand} must be an object with an optional string label`);
    }
  }
}

/**
 * Coordinates are biology, `position` is layout (RFC 0004 §6). A nucleic-acid site has exactly one
 * of `at`, `span` (a coordinate) or a `Point` position (none); other actors' sites have no geometry
 * beyond an optional `Point`.
 */
function validateSiteGeometry(site: Record<string, unknown>, path: string, acid: NucleicDescriptor | undefined, issues: string[]) {
  if (site.position !== undefined && !isPoint(site.position)) {
    issues.push(`${path}.position must be a point { x, y }${typeof site.position === 'string' ? '; use `at` for a coordinate' : ''}`);
  }
  if (!acid) {
    for (const key of ['at', 'span', 'strand']) if (site[key] !== undefined) issues.push(`${path}.${key} is only allowed on dna and rna sites`);
    return;
  }
  const length = nucleicLength(acid);
  const inRange = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= length;
  const located = [site.at, site.span, site.position].filter(value => value !== undefined).length;
  if (located === 0) issues.push(`${path} needs a coordinate (at or span) or a position`);
  if (located > 1) issues.push(`${path} must use only one of at, span, position`);
  if (site.at !== undefined && !inRange(site.at)) issues.push(`${path}.at must be an integer between 0 and ${length}`);
  if (site.span !== undefined && !(Array.isArray(site.span) && site.span.length === 2 && site.span.every(inRange) && site.span[0] < site.span[1])) {
    issues.push(`${path}.span must be [from, to] with 0 ≤ from < to ≤ ${length}`);
  }
  if (site.strand !== undefined) {
    if (site.strand !== 'top' && site.strand !== 'bottom' && site.strand !== 'both') issues.push(`${path}.strand must be one of: top, bottom, both`);
    else if (site.strand !== 'top' && nucleicForm(acid) === 'single') issues.push(`${path}.strand must be top on a single-stranded molecule`);
  }
}

const ALIGNMENT_ID = /^[a-z][a-z0-9-]*$/;

/**
 * Alignments (RFC 0006 §4): two ranges of equal length on nucleic acids. Returns them in the
 * normalised `a`/`b` form; `between` + `range` is shorthand for the same range on both molecules.
 */
function validateAlignments(alignments: unknown[], acids: Map<string, NucleicDescriptor>, issues: string[]): AlignmentDefinition[] {
  const ids = new Set<string>();
  const out: AlignmentDefinition[] = [];
  alignments.forEach((alignment, index) => {
    const path = `alignments[${index}]`;
    if (!isObject(alignment)) return issues.push(`${path} must be an object`);
    const before = issues.length;
    if (typeof alignment.id !== 'string' || !ALIGNMENT_ID.test(alignment.id)) issues.push(`${path}.id must be a lowercase id such as "sister"`);
    else if (ids.has(alignment.id)) issues.push(`${path}.id duplicates "${alignment.id}"`);
    else ids.add(alignment.id);
    for (const key of Object.keys(alignment)) if (!['id', 'between', 'range', 'a', 'b', 'orientation'].includes(key)) issues.push(`${path}.${key} is not supported`);
    if (alignment.orientation !== undefined && alignment.orientation !== 'same' && alignment.orientation !== 'opposite') issues.push(`${path}.orientation must be one of: same, opposite`);
    const shorthand = alignment.between !== undefined || alignment.range !== undefined;
    const explicit = alignment.a !== undefined || alignment.b !== undefined;
    if (shorthand === explicit) return issues.push(`${path} needs either between and range, or a and b`);
    const between = alignment.between;
    if (shorthand && !(Array.isArray(between) && between.length === 2)) return issues.push(`${path}.between must name two nucleic acids`);
    const sides = shorthand
      ? (between as unknown[]).map(acid => ({ acid, span: alignment.range }))
      : [alignment.a, alignment.b];
    const checked = sides.map((side, sideIndex) => {
      const at = shorthand ? `${path}.between[${sideIndex}]` : `${path}.${sideIndex ? 'b' : 'a'}`;
      if (!isObject(side) || Object.keys(side).some(key => key !== 'acid' && key !== 'span')) { issues.push(`${at} must be { acid, span }`); return undefined; }
      const acid = typeof side.acid === 'string' ? acids.get(side.acid) : undefined;
      if (!acid) { issues.push(`${at} references "${String(side.acid)}", which is not a dna or rna actor`); return undefined; }
      const length = nucleicLength(acid);
      const span = side.span;
      if (!(Array.isArray(span) && span.length === 2 && span.every(item => Number.isInteger(item) && item >= 0 && item <= length) && span[0] < span[1])) {
        issues.push(`${shorthand ? `${path}.range` : `${at}.span`} must be [from, to] with 0 ≤ from < to ≤ ${length} on "${side.acid as string}"`);
        return undefined;
      }
      return { acid: side.acid as string, span: [span[0], span[1]] as [number, number] };
    });
    const [a, b] = checked;
    if (!a || !b) return;
    if (a.span[1] - a.span[0] !== b.span[1] - b.span[0]) issues.push(`${path} aligns ${a.span[1] - a.span[0]} nt with ${b.span[1] - b.span[0]} nt; both ranges must have the same length`);
    if (a.acid === b.acid && a.span[0] < b.span[1] && b.span[0] < a.span[1]) issues.push(`${path} aligns "${a.acid}" with itself over overlapping ranges`);
    if (issues.length === before) out.push({ id: alignment.id as string, a, b, orientation: (alignment.orientation as 'same' | 'opposite' | undefined) ?? 'same' });
  });
  return out;
}

/** Interfaces: unique ids, valence an integer ≥ 1; nucleic acids bind by occupancy and declare none. */
function validateInterfaces(actor: Record<string, unknown>, path: string, issues: string[]) {
  if (actor.type === 'dna' || actor.type === 'rna') return issues.push(`${path}.interfaces is not allowed on dna and rna: proteins rest on them by occupancy`);
  if (!Array.isArray(actor.interfaces)) return issues.push(`${path}.interfaces must be an array`);
  const ids = new Set<string>();
  actor.interfaces.forEach((item, index) => {
    const at = `${path}.interfaces[${index}]`;
    if (!isObject(item) || typeof item.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(item.id)) return issues.push(`${at}.id must be a lowercase id such as "dimer"`);
    if (ids.has(item.id)) issues.push(`${path}.interfaces duplicates "${item.id}"`);
    ids.add(item.id);
    for (const key of Object.keys(item)) if (key !== 'id' && key !== 'valence') issues.push(`${at}.${key} is not supported`);
    if (item.valence !== undefined && (!Number.isInteger(item.valence) || (item.valence as number) < 1)) issues.push(`${at}.valence must be an integer ≥ 1`);
  });
}

function validateFootprint(actor: Record<string, unknown>, path: string, issues: string[]) {
  if (actor.type === 'dna' || actor.type === 'rna') return issues.push(`${path}.footprint is not allowed on dna and rna`);
  const footprint = actor.footprint;
  if (!isObject(footprint)) return issues.push(`${path}.footprint must be an object`);
  for (const key of Object.keys(footprint)) if (key !== 'length' && key !== 'form') issues.push(`${path}.footprint.${key} is not supported`);
  if (!Number.isInteger(footprint.length) || (footprint.length as number) < 1) issues.push(`${path}.footprint.length must be an integer ≥ 1`);
  if (footprint.form !== undefined && !['single', 'duplex', 'any'].includes(footprint.form as string)) issues.push(`${path}.footprint.form must be one of: single, duplex, any`);
}

/** `copies` is an integer ≥ 2 (omit it for one copy) and is not allowed on nucleic acids (RFC 0005 §6). */
function validateCopies(actor: Record<string, unknown>, path: string, issues: string[]): number | undefined {
  if (actor.copies === undefined) return undefined;
  if (!Number.isInteger(actor.copies) || (actor.copies as number) < 2) { issues.push(`${path}.copies must be an integer ≥ 2 (omit it for a single copy)`); return undefined; }
  if (actor.type === 'dna' || actor.type === 'rna') { issues.push(`${path}.copies is not allowed on dna and rna: each nucleic-acid molecule is its own actor`); return undefined; }
  return actor.copies as number;
}

/** Message for a reference that names no instance, explaining copies when that is the cause. */
function unknownActor(value: string, refs: References): string {
  const [actorId, copy] = value.split(INSTANCE_SEPARATOR);
  const copies = refs.copies.get(actorId!);
  if (copies !== undefined && copy === undefined) return `references "${actorId}", which has ${copies} copies; name one instance such as "${actorId}${INSTANCE_SEPARATOR}1"`;
  if (copies !== undefined) return `references unknown instance "${value}" ("${actorId}" has ${copies} copies)`;
  return `references unknown actor "${value}"`;
}

function validateInitial(initial: unknown, path: string, acid: NucleicDescriptor | undefined, issues: string[]) {
  if (!isObject(initial)) return issues.push(`${path} must be an object`);
  for (const key of Object.keys(initial)) {
    if (key === 'present' || key === 'visible') { if (typeof initial[key] !== 'boolean') issues.push(`${path}.${key} must be a boolean`); }
    else if (key === 'activity') { if (!ACTIVITIES.has(initial.activity as string)) issues.push(`${path}.activity must be one of: active, inactive, inhibited`); }
    else if (key === 'nucleic') validateInitialNucleic(initial, `${path}.nucleic`, acid, issues);
    else issues.push(`${path}.${key} is not supported`);
  }
}

const STRAND_STATE_LISTS = ['missing', 'nascent', 'open', 'excised'] as const;

/**
 * Initial strand state (RFC 0007 §3). It obeys the invariants of any snapshot and no others (I7):
 * whether it is valid never depends on some sequence of actions being able to reach it.
 */
function validateInitialNucleic(initial: Record<string, unknown>, path: string, acid: NucleicDescriptor | undefined, issues: string[]) {
  const value = initial.nucleic;
  if (!acid) return issues.push(`${path} is only allowed on dna and rna actors`);
  if (initial.present === false) return issues.push(`${path} is not allowed with present: false: a product that does not exist yet has no strand state`);
  if (!isObject(value)) return issues.push(`${path} must be an object`);
  const length = nucleicLength(acid);
  const duplex = nucleicForm(acid) === 'duplex';
  const before = issues.length;
  for (const key of Object.keys(value)) if (!(STRAND_STATE_LISTS as readonly string[]).includes(key)) issues.push(`${path}.${key} is not supported`);
  for (const key of STRAND_STATE_LISTS) {
    const list = value[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) { issues.push(`${path}.${key} must be an array`); continue; }
    const stranded = key === 'missing' || key === 'nascent';
    const shape = stranded ? '{ strand, from, to }' : '{ from, to }';
    list.forEach((item, index) => {
      const at = `${path}.${key}[${index}]`;
      const keys = stranded ? ['strand', 'from', 'to'] : ['from', 'to'];
      if (!isObject(item) || Object.keys(item).some(name => !keys.includes(name)) || !Number.isInteger(item.from) || !Number.isInteger(item.to)) return issues.push(`${at} must be ${shape} with integer coordinates`);
      if (stranded && !STRANDS.has(item.strand as string)) issues.push(`${at}.strand must be one of: top, bottom`);
      else if (stranded && item.strand === 'bottom' && !duplex) issues.push(`${at}.strand: a single-stranded molecule has no bottom strand`);
      const [from, to] = [item.from as number, item.to as number];
      if (from < 0 || to > length || from >= to) issues.push(`${at} is empty or runs past the molecule: it needs 0 ≤ from < to ≤ ${length}`);
    });
  }
  if (issues.length > before) return;

  const state = normalizeNucleicState(value as Partial<NucleicState>);
  const strands = duplex ? ['top', 'bottom'] as const : ['top'] as const;
  const label = ({ from, to }: Interval) => `${from}–${to}`;
  const clash = (list: readonly Interval[], others: readonly Interval[]) => list.find(item => overlapsInterval(others, item));
  for (const strand of strands) {
    const both = clash(strandIntervals(state.nascent, strand), strandIntervals(state.missing, strand));
    if (both) issues.push(`${path}: missing and nascent overlap on the ${strand} strand around ${label(both)}; a nucleotide cannot be both absent and newly made`);
  }
  if (state.open.length && !duplex) issues.push(`${path}.open: a bubble needs both strands present, and this molecule is single-stranded`);
  else for (const strand of strands) {
    const gone = clash(state.open, strandIntervals(state.missing, strand));
    if (gone) issues.push(`${path}.open ${label(gone)}: a bubble needs both strands present, but the ${strand} strand is missing there`);
  }
  // The same rules as after excise-interval (I2, I3): internal, and in no other list.
  for (const item of state.excised) {
    if (item.from === 0 || item.to === length) issues.push(`${path}.excised ${label(item)} is not internal: removing an end of the molecule is truncation, not excision`);
    const lists = { missing: state.missing, nascent: state.nascent, open: state.open };
    for (const [name, list] of Object.entries(lists)) {
      if (overlapsInterval(list, item)) issues.push(`${path}.excised ${label(item)} overlaps ${name}: an excised nucleotide is neither a gap, newly made, nor unwound`);
    }
  }
  const extant = extantIntervals(state.excised, { from: 0, to: length });
  const present = (strand: 'top' | 'bottom') => strandIntervals(state.missing, strand).reduce<Interval[]>((rest, gap) => subtractInterval(rest, gap), extant).length > 0;
  if (!strands.some(present)) issues.push(`${path}: nothing is present; use initial: { present: false }`);
}

const IDENTIFIERS = {
  pmid: /^\d{1,9}$/,
  doi: /^10\.\d{4,9}\/\S+$/,
  reactome: /^R-[A-Z]{3}-\d+(\.\d+)?$/,
  url: /^https?:\/\/\S+$/,
} as const;

function validateReferences(references: unknown[], issues: string[]): Set<string> {
  const ids = new Set<string>();
  references.forEach((reference, index) => {
    const path = `references[${index}]`;
    if (!isObject(reference)) return issues.push(`${path} must be an object`);
    requiredString(reference.id, `${path}.id`, issues);
    if (typeof reference.id === 'string') {
      if (ids.has(reference.id)) issues.push(`${path}.id duplicates "${reference.id}"`);
      ids.add(reference.id);
    }
    for (const key of Object.keys(reference)) {
      if (key === 'id') continue;
      if (key === 'citation') { requiredString(reference.citation, `${path}.citation`, issues); continue; }
      const pattern = IDENTIFIERS[key as keyof typeof IDENTIFIERS];
      if (!pattern) issues.push(`${path}.${key} is not supported`);
      else if (typeof reference[key] !== 'string' || !pattern.test(reference[key] as string)) issues.push(`${path}.${key} is not a valid ${key}`);
    }
    if (!Object.keys(IDENTIFIERS).some(key => key in reference)) issues.push(`${path} needs at least one of: pmid, doi, reactome, url`);
  });
  return ids;
}

const ANNOTATION_EMPHASES = new Set(['note', 'alert']);

function validateStepFocus(
  focus: unknown,
  path: string,
  refs: References,
  acids: Map<string, NucleicDescriptor>,
  issues: string[],
) {
  if (!isObject(focus)) return issues.push(`${path} must be an object`);
  for (const key of Object.keys(focus)) {
    if (key !== 'actors' && key !== 'target' && key !== 'span') issues.push(`${path}.${key} is not supported`);
  }
  if (focus.actors === undefined && focus.target === undefined) {
    issues.push(`${path} must specify at least one of: actors, target`);
  }
  if (focus.actors !== undefined) validateField(focus.actors, { kind: 'actors' }, `${path}.actors`, refs, issues);
  if (focus.target !== undefined) validateField(focus.target, { kind: 'reference' }, `${path}.target`, refs, issues);
  if (focus.span !== undefined) {
    if (focus.target === undefined) {
      issues.push(`${path}.span requires target to name a dna or rna actor`);
      validateField(focus.span, { kind: 'interval' }, `${path}.span`, refs, issues);
    } else if (typeof focus.target === 'string') {
      if (focus.target.includes('.')) {
        issues.push(`${path}.span is only allowed when target names a dna or rna actor, not a site`);
        validateField(focus.span, { kind: 'interval' }, `${path}.span`, refs, issues);
      } else {
        const acid = acids.get(focus.target);
        if (!acid) {
          if (refs.actors.has(focus.target)) issues.push(`${path}.span is only allowed when target is a dna or rna actor`);
          validateField(focus.span, { kind: 'interval' }, `${path}.span`, refs, issues);
        } else {
          const length = nucleicLength(acid);
          const valid = Array.isArray(focus.span)
            && focus.span.length === 2
            && focus.span.every(item => Number.isInteger(item) && (item as number) >= 0 && (item as number) <= length)
            && (focus.span[0] as number) < (focus.span[1] as number);
          if (!valid) issues.push(`${path}.span must be [from, to] with 0 ≤ from < to ≤ ${length} on "${focus.target}"`);
        }
      }
    } else {
      validateField(focus.span, { kind: 'interval' }, `${path}.span`, refs, issues);
    }
  }
}

function validateStepAnnotations(
  annotations: unknown,
  path: string,
  refs: References,
  issues: string[],
) {
  if (!Array.isArray(annotations)) return issues.push(`${path} must be an array`);
  const ids = new Set<string>();
  annotations.forEach((item, index) => {
    const at = `${path}[${index}]`;
    if (!isObject(item)) return issues.push(`${at} must be an object`);
    for (const key of Object.keys(item)) {
      if (key !== 'id' && key !== 'target' && key !== 'text' && key !== 'emphasis') {
        issues.push(`${at}.${key} is not supported`);
      }
    }
    if (item.id !== undefined) {
      requiredString(item.id, `${at}.id`, issues);
      if (typeof item.id === 'string' && item.id.trim()) {
        if (ids.has(item.id)) issues.push(`${path} duplicates annotation id "${item.id}"`);
        else ids.add(item.id);
      }
    }
    validateField(item.target, { kind: 'reference', required: true }, `${at}.target`, refs, issues);
    requiredString(item.text, `${at}.text`, issues);
    if (item.emphasis !== undefined && !ANNOTATION_EMPHASES.has(item.emphasis as string)) {
      issues.push(`${at}.emphasis must be one of: note, alert`);
    }
  });
}

function isPoint(value: unknown) {
  return isObject(value) && Number.isFinite(value.x) && Number.isFinite(value.y);
}

function optionalString(value: unknown, path: string, issues: string[]) {
  if (value !== undefined && typeof value !== 'string') issues.push(`${path} must be a string`);
}

function requiredString(value: unknown, path: string, issues: string[]) {
  if (typeof value !== 'string' || !value.trim()) issues.push(`${path} must be a non-empty string`);
}
