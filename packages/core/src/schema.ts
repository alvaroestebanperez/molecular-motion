import { builtinRegistry } from './actions';
import { COMPARTMENT_KINDS } from './compartments';
import { CURRENT_SCHEMA_VERSION } from './migrate';
import { BASE_FIELDS, type ActionRegistry, type FieldSpec } from './registry';

type JsonSchema = Record<string, unknown>;

/** Where the JSON Schema of every version is served: `<base>/v8.json`. The demo site publishes them there. */
export const SCHEMA_BASE_URL = 'https://molecular-motion.alvaroesteban.dev/schema';

const ID = '^[a-z][a-z0-9-]*$';
/** An actor id, or one copy of it (`rad51#3`, RFC 0005). */
const INSTANCE = '[a-z][a-z0-9-]*(#[1-9][0-9]*)?';
const REFERENCE = `^${INSTANCE}(\\.[a-z][a-z0-9-]*)?$`;
const SITE = `^${INSTANCE}\\.[a-z][a-z0-9-]*$`;

function fieldSchema(spec: FieldSpec): JsonSchema {
  const description = spec.description ? { description: spec.description } : {};
  switch (spec.kind) {
    case 'actor': return { $ref: '#/$defs/instance', ...description };
    case 'actors': return { type: 'array', minItems: 1, uniqueItems: true, items: { $ref: '#/$defs/instance' }, ...description };
    case 'interval': return { type: 'array', prefixItems: [{ type: 'integer', minimum: 0 }, { type: 'integer', minimum: 1 }], minItems: 2, maxItems: 2, ...description };
    case 'compartment': return { $ref: '#/$defs/id', ...description };
    case 'reference': return { type: 'string', pattern: REFERENCE, ...description };
    case 'site': return { type: 'string', pattern: SITE, ...description };
    case 'string': return { type: 'string', minLength: 1, ...description };
    case 'boolean': return { type: 'boolean', ...description };
    case 'integer': return { type: 'integer', ...(spec.min !== undefined && { minimum: spec.min }), ...description };
    case 'enum': return { enum: [...spec.values], ...description };
  }
}

/** JSON Schema for mechanism documents, generated from the registry so the two cannot drift. */
export function toJsonSchema(registry: ActionRegistry = builtinRegistry): JsonSchema {
  const actions = registry.list().map(definition => {
    const fields = { ...BASE_FIELDS, ...definition.fields };
    return {
      type: 'object',
      description: definition.description,
      required: ['type', ...Object.entries(fields).filter(([, spec]) => spec.required).map(([key]) => key)],
      properties: {
        type: { const: definition.type },
        ...Object.fromEntries(Object.entries(fields).map(([key, spec]) => [key, fieldSchema(spec)])),
      },
      additionalProperties: false,
    };
  });

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `${SCHEMA_BASE_URL}/v${CURRENT_SCHEMA_VERSION}.json`,
    title: 'Molecular Motion mechanism',
    type: 'object',
    required: ['schemaVersion', 'mechanism', 'actors', 'steps'],
    additionalProperties: false,
    properties: {
      schemaVersion: { const: CURRENT_SCHEMA_VERSION },
      mechanism: {
        type: 'object',
        required: ['id', 'name'],
        additionalProperties: false,
        properties: {
          id: { $ref: '#/$defs/id' },
          name: { type: 'string', minLength: 1 },
          description: { type: 'string' },
          references: { $ref: '#/$defs/referenceIds' },
        },
      },
      references: { type: 'array', items: { $ref: '#/$defs/reference' } },
      compartments: { type: 'array', items: { $ref: '#/$defs/compartment' } },
      actors: { type: 'array', minItems: 1, items: { $ref: '#/$defs/actor' } },
      alignments: { type: 'array', items: { $ref: '#/$defs/alignment' }, description: 'Ranges of nucleic acids whose strands may pair (RFC 0006). A declared correspondence, never state.' },
      steps: { type: 'array', minItems: 1, items: { $ref: '#/$defs/step' } },
    },
    $defs: {
      id: { type: 'string', pattern: ID },
      instance: { type: 'string', pattern: `^${INSTANCE}$`, description: 'An actor id, or one of its copies: rad51#3.' },
      referenceIds: { type: 'array', items: { type: 'string', minLength: 1 } },
      reference: {
        type: 'object',
        required: ['id'],
        additionalProperties: false,
        anyOf: [{ required: ['pmid'] }, { required: ['doi'] }, { required: ['reactome'] }, { required: ['url'] }],
        properties: {
          id: { type: 'string', minLength: 1 },
          citation: { type: 'string', minLength: 1, description: 'Human-readable short citation, e.g. "Ray Chaudhuri & Nussenzweig (2017) Nat Rev Mol Cell Biol".' },
          pmid: { type: 'string', pattern: '^\\d{1,9}$' },
          doi: { type: 'string', pattern: '^10\\.\\d{4,9}/\\S+$' },
          reactome: { type: 'string', pattern: '^R-[A-Z]{3}-\\d+(\\.\\d+)?$' },
          url: { type: 'string', format: 'uri' },
        },
      },
      point: {
        type: 'object',
        required: ['x', 'y'],
        properties: { x: { type: 'number' }, y: { type: 'number' } },
        additionalProperties: false,
      },
      compartment: {
        oneOf: [
          { type: 'string', description: 'A standard compartment id.' },
          {
            type: 'object',
            required: ['id'],
            additionalProperties: false,
            properties: {
              id: { $ref: '#/$defs/id' },
              kind: { enum: [...COMPARTMENT_KINDS] },
              label: { type: 'string' },
              parent: { $ref: '#/$defs/id' },
            },
          },
        ],
      },
      site: {
        type: 'object',
        required: ['id'],
        additionalProperties: false,
        properties: {
          id: { $ref: '#/$defs/id' },
          type: { type: 'string' },
          label: { type: 'string' },
          at: { type: 'integer', minimum: 0, description: 'Nucleic acids: interbase coordinate, 0 … length. A nucleotide-level site at n is the nucleotide [n, n + 1).' },
          span: { type: 'array', prefixItems: [{ type: 'integer', minimum: 0 }, { type: 'integer', minimum: 1 }], minItems: 2, maxItems: 2, description: 'Nucleic acids: interbase interval [from, to).' },
          strand: { enum: ['top', 'bottom', 'both'], description: 'Nucleic acids: strand the site lies on; top runs 5′→3′ with increasing coordinate.' },
          position: { $ref: '#/$defs/point', description: 'Layout override only; never a coordinate.' },
        },
        not: { anyOf: [{ required: ['at', 'span'] }, { required: ['at', 'position'] }, { required: ['span', 'position'] }] },
      },
      nucleic: {
        type: 'object',
        additionalProperties: false,
        description: 'dna/rna actors only: biological geometry (RFC 0004).',
        properties: {
          length: { type: 'integer', minimum: 1, description: 'Nucleotides or base pairs. Defaults to 100.' },
          form: { enum: ['duplex', 'single'], description: 'Defaults to duplex for dna and single for rna.' },
          strands: {
            type: 'object',
            additionalProperties: false,
            properties: Object.fromEntries(['top', 'bottom'].map(strand => [strand, {
              type: 'object', additionalProperties: false, properties: { label: { type: 'string' } },
            }])),
          },
        },
      },
      interval: {
        type: 'object', required: ['from', 'to'], additionalProperties: false,
        description: 'Interbase interval [from, to).',
        properties: { from: { type: 'integer', minimum: 0 }, to: { type: 'integer', minimum: 1 } },
      },
      strandRange: {
        type: 'object', required: ['strand', 'from', 'to'], additionalProperties: false,
        description: 'Nucleotides of one strand, as an interbase interval [from, to).',
        properties: { strand: { enum: ['top', 'bottom'] }, from: { type: 'integer', minimum: 0 }, to: { type: 'integer', minimum: 1 } },
      },
      nucleicState: {
        type: 'object',
        additionalProperties: false,
        description: 'dna/rna actors only: the strand state the molecule begins with (RFC 0007). State, not an event: nothing is narrated.',
        properties: {
          missing: { type: 'array', items: { $ref: '#/$defs/strandRange' }, description: 'Nucleotides absent from a strand: a gap, which extend may fill.' },
          nascent: { type: 'array', items: { $ref: '#/$defs/strandRange' }, description: 'Nucleotides marked as newly made.' },
          open: { type: 'array', items: { $ref: '#/$defs/interval' }, description: 'Duplex only: regions where both strands are present but unpaired.' },
          excised: { type: 'array', items: { $ref: '#/$defs/interval' }, description: 'Internal intervals removed from the molecule; the nucleotides either side of each are covalent neighbours.' },
        },
      },
      alignmentSide: {
        type: 'object', required: ['acid', 'span'], additionalProperties: false,
        properties: { acid: { $ref: '#/$defs/id' }, span: { $ref: '#/$defs/range' } },
      },
      range: { type: 'array', prefixItems: [{ type: 'integer', minimum: 0 }, { type: 'integer', minimum: 1 }], minItems: 2, maxItems: 2, description: 'Interbase interval [from, to).' },
      alignment: {
        type: 'object',
        required: ['id'],
        additionalProperties: false,
        oneOf: [{ required: ['between', 'range'] }, { required: ['a', 'b'] }],
        properties: {
          id: { $ref: '#/$defs/id' },
          between: { type: 'array', items: { $ref: '#/$defs/id' }, minItems: 2, maxItems: 2, description: 'Two nucleic acids aligned over the same range.' },
          range: { $ref: '#/$defs/range' },
          a: { $ref: '#/$defs/alignmentSide' },
          b: { $ref: '#/$defs/alignmentSide' },
          orientation: { enum: ['same', 'opposite'], description: 'same (default): a strand may pair with the other molecule\'s opposite strand, position for position. opposite: with the strand of the same name, mirrored.' },
        },
      },
      actor: {
        type: 'object',
        required: ['id', 'type'],
        additionalProperties: false,
        properties: {
          id: { $ref: '#/$defs/id' },
          type: { enum: ['dna', 'rna', 'protein', 'molecule', 'complex'] },
          label: { type: 'string' },
          description: { type: 'string' },
          color: { type: 'string' },
          position: { $ref: '#/$defs/point' },
          sites: { type: 'array', items: { $ref: '#/$defs/site' } },
          nucleic: { $ref: '#/$defs/nucleic' },
          interfaces: {
            type: 'array',
            description: 'Binding interfaces; valence (default 1) caps simultaneous partners per instance.',
            items: { type: 'object', required: ['id'], additionalProperties: false, properties: { id: { $ref: '#/$defs/id' }, valence: { type: 'integer', minimum: 1 } } },
          },
          footprint: {
            type: 'object', required: ['length'], additionalProperties: false,
            description: 'Nucleotides one copy covers when it occupies a nucleic acid, and the form the covered strands must have.',
            properties: { length: { type: 'integer', minimum: 1 }, form: { enum: ['single', 'duplex', 'any'] } },
          },
          copies: { type: 'integer', minimum: 2, description: 'Number of copies; compiles to instances id#1 … id#n, each with its own state. Not allowed on dna/rna.' },
          compartment: { $ref: '#/$defs/id' },
          molecule: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$', description: 'Molecule actors only: key of the small-molecule vocabulary naming its structure, e.g. atp or nad-plus.' },
          initial: {
            type: 'object',
            additionalProperties: false,
            properties: {
              present: { type: 'boolean' },
              visible: { type: 'boolean' },
              activity: { enum: ['active', 'inactive', 'inhibited'] },
              nucleic: { $ref: '#/$defs/nucleicState' },
            },
          },
        },
      },
      stepFocus: {
        type: 'object',
        additionalProperties: false,
        description: 'Semantic camera focus for this step (RFC 0010): names biological entities, never pixels or camera coordinates.',
        anyOf: [{ required: ['actors'] }, { required: ['target'] }],
        properties: {
          actors: { type: 'array', minItems: 1, uniqueItems: true, items: { $ref: '#/$defs/instance' }, description: 'Actor instances or nucleic acids to keep in frame.' },
          target: { type: 'string', pattern: REFERENCE, description: 'Focal actor instance or site (actor or actor.site).' },
          span: { $ref: '#/$defs/range', description: 'Optional interbase interval [from, to] on a nucleic acid named by target.' },
        },
      },
      stepAnnotation: {
        type: 'object',
        required: ['target', 'text'],
        additionalProperties: false,
        description: 'Scene-anchored annotation attached to a step (RFC 0010).',
        properties: {
          id: { type: 'string', minLength: 1, description: 'Optional stable key across steps, unique within the step.' },
          target: { type: 'string', pattern: REFERENCE, description: 'Actor instance or site (actor or actor.site) this annotation points to.' },
          text: { type: 'string', minLength: 1, description: 'Human-readable annotation text.' },
          emphasis: { enum: ['note', 'alert'], description: 'Visual emphasis: note (default) or alert.' },
        },
      },
      step: {
        type: 'object',
        required: ['id', 'title', 'actions'],
        additionalProperties: false,
        properties: {
          id: { $ref: '#/$defs/id' },
          title: { type: 'string', minLength: 1 },
          summary: { type: 'string', minLength: 1 },
          description: { type: 'string' },
          keyEvents: { type: 'array', items: { type: 'string', minLength: 1 } },
          references: { $ref: '#/$defs/referenceIds' },
          focus: { $ref: '#/$defs/stepFocus' },
          annotations: { type: 'array', items: { $ref: '#/$defs/stepAnnotation' } },
          duration: { type: 'number', minimum: 0 },
          actions: { type: 'array', items: { $ref: '#/$defs/node' } },
        },
      },
      node: {
        oneOf: [
          { $ref: '#/$defs/action' },
          { type: 'object', required: ['sequence'], additionalProperties: false, properties: { sequence: { type: 'array', minItems: 1, items: { $ref: '#/$defs/node' } } } },
          { type: 'object', required: ['parallel'], additionalProperties: false, properties: { parallel: { type: 'array', minItems: 1, items: { $ref: '#/$defs/node' } } } },
        ],
      },
      action: { oneOf: actions },
    },
  };
}
