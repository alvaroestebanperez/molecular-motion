import { builtinRegistry, toJsonSchema, type ActionRegistry } from '@molecular-motion/core';

export interface SchemaObjectMeta {
  properties: Record<string, SchemaPropMeta>;
  required: Set<string>;
  description?: string;
}

export interface SchemaPropMeta {
  description?: string;
  enum?: string[];
  type?: string;
  const?: unknown;
  isCollection?: boolean;
  isObject?: boolean;
}

interface JsonSchemaNode {
  type?: string;
  description?: string;
  enum?: unknown[];
  const?: unknown;
  required?: string[];
  properties?: Record<string, JsonSchemaNode>;
  $ref?: string;
  oneOf?: JsonSchemaNode[];
  items?: JsonSchemaNode;
  prefixItems?: JsonSchemaNode[];
}

export interface SchemaCatalog {
  root: SchemaObjectMeta;
  defs: Record<string, SchemaObjectMeta>;
}

export const FALLBACK_DESCRIPTIONS: Record<string, string> = {
  schemaVersion: 'Mechanism schema version (8).',
  mechanism: 'Mechanism metadata: id, name, description and references.',
  compartments: 'Cellular compartments where actors reside or translocate.',
  actors: 'Molecules, proteins, complexes, DNA and RNA participating in the mechanism.',
  alignments: 'Homologous nucleic-acid ranges whose strands may pair.',
  steps: 'Ordered sequence of biological steps and their actions.',
  references: 'Scientific citations referenced by the mechanism or steps.',
  'mechanism.id': 'Unique lowercase hyphenated identifier matching the filename.',
  'mechanism.name': 'Human-readable mechanism title.',
  'mechanism.description': 'Overview of the biological mechanism.',
  'mechanism.references': 'List of reference IDs defined in top-level references.',
  'actor.id': 'Unique lowercase actor identifier (e.g. dna, parp1).',
  'actor.type': 'Molecular class of the actor.',
  'actor.label': 'Display label shown in the figure.',
  'actor.description': 'Short biological summary of the actor.',
  'actor.color': 'CSS colour for the actor (e.g. "#8b78d0").',
  'actor.compartment': 'Initial compartment ID declared in compartments.',
  'actor.sites': 'Named sites on this actor (coordinates on DNA/RNA).',
  'actor.initial': 'Initial presence, visibility, activity or strand state.',
  'actor.position': 'Optional manual layout override { x, y }.',
  'site.id': 'Unique site identifier within this actor.',
  'site.type': 'Optional biological site type (e.g. guanine, promoter).',
  'site.label': 'Display label for the site.',
  'step.id': 'Unique lowercase step identifier.',
  'step.title': 'Short heading shown for this step.',
  'step.summary': 'One-line explanation shown beneath the step heading.',
  'step.description': 'Detailed biological narrative for the step.',
  'step.keyEvents': 'Bullet list of notable molecular events in this step.',
  'step.references': 'Reference IDs supporting this step.',
  'step.focus': 'Semantic camera focus naming biological actors, sites, or a nucleic-acid span.',
  'step.annotations': 'Scene-anchored notes or alerts attached to actors or sites in this step.',
  'step.duration': 'Step duration override in milliseconds.',
  'step.actions': 'Actions (or sequence/parallel groups) executed in this step.',
  'stepFocus.actors': 'Actor instances or nucleic acids to keep in frame.',
  'stepFocus.target': 'Focal actor instance or site (actor or actor.site).',
  'stepFocus.span': 'Optional interbase interval [from, to] on the nucleic acid named by target.',
  'stepAnnotation.id': 'Optional stable key across steps, unique within the step.',
  'stepAnnotation.target': 'Actor instance or site (actor or actor.site) the annotation points to.',
  'stepAnnotation.text': 'Human-readable annotation label shown on the scene.',
  'stepAnnotation.emphasis': 'Visual emphasis: note (default) or alert.',
  'action.type': 'Registered biological action or alias.',
  'action.sequence': 'Run child actions sequentially one after another.',
  'action.parallel': 'Run child actions concurrently within the same step.',
};

export const BLOCK_COLLECTION_KEYS = new Set([
  'mechanism',
  'actors',
  'sites',
  'steps',
  'actions',
  'sequence',
  'parallel',
  'alignments',
  'interfaces',
  'initial',
  'nucleic',
  'footprint',
  'strands',
  'position',
  'a',
  'b',
  'missing',
  'nascent',
  'open',
  'excised',
  'focus',
  'annotations',
]);

export const INLINE_ARRAY_KEYS = new Set([
  'compartments',
  'references',
  'keyEvents',
  'span',
  'range',
  'between',
]);

let cachedCatalog: SchemaCatalog | null = null;

function resolveRef(ref: string, defs: Record<string, JsonSchemaNode>): JsonSchemaNode | undefined {
  const match = /^#\/\$defs\/(.+)$/.exec(ref);
  return match ? defs[match[1]!] : undefined;
}

function readSchemaObject(node: JsonSchemaNode | undefined, defs: Record<string, JsonSchemaNode>, prefix: string): SchemaObjectMeta {
  const properties: Record<string, SchemaPropMeta> = {};
  const required = new Set(node?.required ?? []);
  for (const [key, raw] of Object.entries(node?.properties ?? {})) {
    const resolved = raw.$ref ? resolveRef(raw.$ref, defs) : raw;
    const isArray = resolved?.type === 'array' || Boolean(resolved?.items) || Boolean(resolved?.prefixItems);
    const isObject = resolved?.type === 'object' || Boolean(resolved?.properties);
    properties[key] = {
      description: raw.description ?? resolved?.description ?? FALLBACK_DESCRIPTIONS[prefix ? `${prefix}.${key}` : key],
      enum: Array.isArray(resolved?.enum) ? resolved.enum.map(String) : undefined,
      type: resolved?.type,
      const: resolved?.const,
      isCollection: isArray || isObject,
      isObject,
    };
  }
  return { properties, required, description: node?.description };
}

export function getSchemaCatalog(registry: ActionRegistry = builtinRegistry): SchemaCatalog {
  if (registry === builtinRegistry && cachedCatalog) return cachedCatalog;
  const schema = toJsonSchema(registry) as JsonSchemaNode & { $defs?: Record<string, JsonSchemaNode> };
  const rawDefs = schema.$defs ?? {};
  const compartmentObj = rawDefs.compartment?.oneOf?.find(branch => branch.type === 'object');
  const actorInterface = rawDefs.actor?.properties?.interfaces?.items;
  const actorFootprint = rawDefs.actor?.properties?.footprint;
  const actorInitial = rawDefs.actor?.properties?.initial;
  const nucleicStrands = rawDefs.nucleic?.properties?.strands;

  const catalog: SchemaCatalog = {
    root: readSchemaObject(schema, rawDefs, ''),
    defs: {
      mechanism: readSchemaObject(schema.properties?.mechanism, rawDefs, 'mechanism'),
      reference: readSchemaObject(rawDefs.reference, rawDefs, 'reference'),
      compartment: readSchemaObject(compartmentObj, rawDefs, 'compartment'),
      actor: readSchemaObject(rawDefs.actor, rawDefs, 'actor'),
      site: readSchemaObject(rawDefs.site, rawDefs, 'site'),
      nucleic: readSchemaObject(rawDefs.nucleic, rawDefs, 'nucleic'),
      nucleicStrands: readSchemaObject(nucleicStrands, rawDefs, 'nucleic.strands'),
      nucleicStrand: { properties: { label: { type: 'string', description: 'Optional display label for this strand.' } }, required: new Set() },
      nucleicState: readSchemaObject(rawDefs.nucleicState, rawDefs, 'nucleicState'),
      interval: readSchemaObject(rawDefs.interval, rawDefs, 'interval'),
      strandRange: readSchemaObject(rawDefs.strandRange, rawDefs, 'strandRange'),
      alignment: readSchemaObject(rawDefs.alignment, rawDefs, 'alignment'),
      alignmentSide: readSchemaObject(rawDefs.alignmentSide, rawDefs, 'alignmentSide'),
      point: readSchemaObject(rawDefs.point, rawDefs, 'point'),
      interface: readSchemaObject(actorInterface, rawDefs, 'interface'),
      footprint: readSchemaObject(actorFootprint, rawDefs, 'footprint'),
      initial: readSchemaObject(actorInitial, rawDefs, 'initial'),
      step: readSchemaObject(rawDefs.step, rawDefs, 'step'),
      stepFocus: readSchemaObject(rawDefs.stepFocus, rawDefs, 'stepFocus'),
      stepAnnotation: readSchemaObject(rawDefs.stepAnnotation, rawDefs, 'stepAnnotation'),
    },
  };
  if (registry === builtinRegistry) cachedCatalog = catalog;
  return catalog;
}
