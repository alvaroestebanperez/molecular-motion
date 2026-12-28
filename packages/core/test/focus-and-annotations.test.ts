import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  MechanismValidationError,
  compileMechanism,
  toJsonSchema,
  validateMechanism,
  type MechanismInput,
} from '../src';

function baseDoc(stepOverrides: Record<string, unknown> = {}): MechanismInput {
  return {
    schemaVersion: 8,
    mechanism: { id: 'focus-demo', name: 'Focus and annotations demo' },
    compartments: ['nucleus'],
    actors: [
      {
        id: 'dna',
        type: 'dna',
        compartment: 'nucleus',
        nucleic: { length: 60 },
        sites: [
          { id: 'nick', at: 30, strand: 'top' },
          { id: 'patch', span: [20, 40], strand: 'top' },
        ],
      },
      {
        id: 'parp1',
        type: 'protein',
        label: 'PARP1',
        compartment: 'nucleus',
        sites: [{ id: 'cat', label: 'Catalytic domain' }],
      },
      {
        id: 'rad51',
        type: 'protein',
        label: 'RAD51',
        compartment: 'nucleus',
        copies: 3,
      },
    ],
    steps: [
      {
        id: 'step-1',
        title: 'Damage recognition',
        actions: [
          { type: 'cleave', target: 'dna.nick', lesion: 'nick' },
          { type: 'recruit', actor: 'parp1', target: 'dna.nick' },
        ],
        ...stepOverrides,
      },
    ],
  };
}

describe('RFC 0010: step.focus and step.annotations in core', () => {
  it('keeps CURRENT_SCHEMA_VERSION at 8 and exposes focus and annotations in JSON Schema', () => {
    expect(CURRENT_SCHEMA_VERSION).toBe(8);
    const schema = toJsonSchema() as {
      properties: { schemaVersion: { const: number } };
      $defs: Record<string, { properties?: Record<string, unknown> }>;
    };
    expect(schema.properties.schemaVersion.const).toBe(8);
    expect(schema.$defs.step?.properties).toHaveProperty('focus');
    expect(schema.$defs.step?.properties).toHaveProperty('annotations');
    expect(schema.$defs.stepFocus?.properties).toHaveProperty('actors');
    expect(schema.$defs.stepFocus?.properties).toHaveProperty('target');
    expect(schema.$defs.stepFocus?.properties).toHaveProperty('span');
    expect(schema.$defs.stepAnnotation?.properties).toHaveProperty('target');
    expect(schema.$defs.stepAnnotation?.properties).toHaveProperty('text');
    expect(schema.$defs.stepAnnotation?.properties).toHaveProperty('emphasis');
  });

  it('validates and compiles valid focus and annotations without altering simulation state', () => {
    const plain = compileMechanism(baseDoc()).at(0);
    const rich = compileMechanism(baseDoc({
      focus: { target: 'dna', span: [20, 40], actors: ['parp1', 'rad51#2'] },
      annotations: [
        { id: 'nick-note', target: 'dna.nick', text: 'Single-strand nick', emphasis: 'alert' },
        { target: 'parp1.cat', text: 'Activated upon binding', emphasis: 'note' },
        { target: 'rad51#1', text: 'Monomer copy 1' },
      ],
    })).at(0);

    expect(rich.step.focus).toEqual({ target: 'dna', span: [20, 40], actors: ['parp1', 'rad51#2'] });
    expect(rich.step.annotations).toEqual([
      { id: 'nick-note', target: 'dna.nick', text: 'Single-strand nick', emphasis: 'alert' },
      { target: 'parp1.cat', text: 'Activated upon binding', emphasis: 'note' },
      { target: 'rad51#1', text: 'Monomer copy 1' },
    ]);
    expect(Object.isFrozen(rich.step.focus)).toBe(true);
    expect(Object.isFrozen(rich.step.annotations)).toBe(true);

    // Simulation state and timeline are completely unaffected (RFC 0010 S2).
    expect(rich.actors).toEqual(plain.actors);
    expect(rich.sites).toEqual(plain.sites);
    expect(rich.interactions).toEqual(plain.interactions);
    expect(rich.occupancy).toEqual(plain.occupancy);
    expect(rich.pairings).toEqual(plain.pairings);
    expect(rich.joins).toEqual(plain.joins);
    expect(rich.timeline).toEqual(plain.timeline);

    // Plain documents keep focus and annotations absent.
    expect(plain.step.focus).toBeUndefined();
    expect(plain.step.annotations).toBeUndefined();
  });

  it('accepts focus with only actors or only a site target', () => {
    expect(() => validateMechanism(baseDoc({ focus: { actors: ['parp1'] } }))).not.toThrow();
    expect(() => validateMechanism(baseDoc({ focus: { target: 'dna.nick' } }))).not.toThrow();
    expect(() => validateMechanism(baseDoc({ focus: { target: 'parp1.cat' } }))).not.toThrow();
  });

  it.each([
    ['non-object focus', { focus: 'dna' }, /steps\[0\]\.focus must be an object/],
    ['empty focus object', { focus: {} }, /at least one of: actors, target/],
    ['unsupported key on focus', { focus: { target: 'dna', zoom: 2 } }, /steps\[0\]\.focus\.zoom is not supported/],
    ['empty actors array', { focus: { actors: [] } }, /steps\[0\]\.focus\.actors must be a non-empty list/],
    ['duplicate actor in focus.actors', { focus: { actors: ['parp1', 'parp1'] } }, /lists an instance twice/],
    ['unknown actor in focus.actors', { focus: { actors: ['ghost'] } }, /unknown actor "ghost"/],
    ['bare multi-copy actor in focus.actors', { focus: { actors: ['rad51'] } }, /has 3 copies/],
    ['unknown target in focus', { focus: { target: 'dna.nope' } }, /unknown site "dna\.nope"/],
    ['span without target', { focus: { actors: ['dna'], span: [0, 10] } }, /span requires target/],
    ['span with site target', { focus: { target: 'dna.nick', span: [10, 20] } }, /not a site/],
    ['span with protein target', { focus: { target: 'parp1', span: [10, 20] } }, /dna or rna actor/],
    ['span out of molecule length', { focus: { target: 'dna', span: [10, 61] } }, /0 ≤ from < to ≤ 60/],
    ['span reversed', { focus: { target: 'dna', span: [30, 20] } }, /0 ≤ from < to ≤ 60/],
    ['span non-integer', { focus: { target: 'dna', span: [10.5, 20] } }, /0 ≤ from < to ≤ 60/],
  ])('rejects invalid focus: %s', (_label, override, pattern) => {
    expect(() => validateMechanism(baseDoc(override))).toThrow(MechanismValidationError);
    expect(() => validateMechanism(baseDoc(override))).toThrow(pattern);
  });

  it.each([
    ['non-array annotations', { annotations: {} }, /steps\[0\]\.annotations must be an array/],
    ['non-object annotation item', { annotations: ['hi'] }, /steps\[0\]\.annotations\[0\] must be an object/],
    ['unsupported annotation field', { annotations: [{ target: 'parp1', text: 'hi', x: 10 }] }, /\.x is not supported/],
    ['missing target', { annotations: [{ text: 'hi' }] }, /\.target is required/],
    ['unknown target', { annotations: [{ target: 'missing', text: 'hi' }] }, /unknown actor "missing"/],
    ['unknown site target', { annotations: [{ target: 'parp1.unknown', text: 'hi' }] }, /unknown site "parp1\.unknown"/],
    ['bare multi-copy target', { annotations: [{ target: 'rad51', text: 'hi' }] }, /has 3 copies/],
    ['empty text', { annotations: [{ target: 'parp1', text: '   ' }] }, /\.text must be a non-empty string/],
    ['empty id', { annotations: [{ id: ' ', target: 'parp1', text: 'hi' }] }, /\.id must be a non-empty string/],
    ['duplicate id in same step', {
      annotations: [
        { id: 'dup', target: 'parp1', text: 'First' },
        { id: 'dup', target: 'dna.nick', text: 'Second' },
      ],
    }, /duplicates annotation id "dup"/],
    ['invalid emphasis', { annotations: [{ target: 'parp1', text: 'hi', emphasis: 'warning' }] }, /must be one of: note, alert/],
  ])('rejects invalid annotations: %s', (_label, override, pattern) => {
    expect(() => validateMechanism(baseDoc(override))).toThrow(MechanismValidationError);
    expect(() => validateMechanism(baseDoc(override))).toThrow(pattern);
  });
});
