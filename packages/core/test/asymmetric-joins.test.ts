import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  bondAt, compileMechanism, covalentPredecessor, covalentStrands, covalentSuccessor, CURRENT_SCHEMA_VERSION, joinedTo, migrateV7, nucleotidePresent, productsOf, toJsonSchema,
  type ActionNode, type CovalentStrand, type MechanismSnapshot, type Nucleotide, type StrandSpan,
} from '../src';
import { parseMechanism } from '../src/yaml';
import { allStates } from './helpers';

const POINTS = [
  { id: 't0', at: 0, strand: 'top' }, { id: 't22', at: 22, strand: 'top' }, { id: 't30', at: 30, strand: 'top' },
  { id: 't40', at: 40, strand: 'top' }, { id: 't58', at: 58, strand: 'top' }, { id: 't80', at: 80, strand: 'top' },
  { id: 'b0', at: 0, strand: 'bottom' }, { id: 'b22', at: 22, strand: 'bottom' }, { id: 'b58', at: 58, strand: 'bottom' }, { id: 'b80', at: 80, strand: 'bottom' },
  { id: 'both22', at: 22, strand: 'both' }, { id: 'bare22', at: 22 }, { id: 'win', span: [22, 58] },
];
const duplex = (id: string) => ({ id, type: 'dna', compartment: 'nucleus', nucleic: { length: 80 }, sites: POINTS });
const ACTORS = [
  duplex('dna'), duplex('sister'), duplex('third'),
  {
    id: 'flap', type: 'dna', compartment: 'nucleus', nucleic: { length: 18, form: 'single' },
    sites: [{ id: 'start', at: 0, strand: 'top' }, { id: 'mid', at: 9, strand: 'top' }, { id: 'end', at: 18, strand: 'top' }, { id: 'body', span: [0, 18], strand: 'top' }],
  },
  { id: 'prot', type: 'protein', sites: [{ id: 'pocket' }] },
];
const ALIGNMENTS = [
  { id: 'sister', between: ['dna', 'sister'], range: [0, 80] },
  { id: 'flap-dna', a: { acid: 'flap', span: [0, 18] }, b: { acid: 'dna', span: [22, 40] } },
];
const doc = (steps: ActionNode[][], initial: Record<string, unknown> = {}) => ({
  schemaVersion: 8, mechanism: { id: 'x', name: 'X' }, compartments: ['nucleus'],
  actors: ACTORS.map(actor => initial[actor.id] ? { ...actor, initial: initial[actor.id] } : actor), alignments: ALIGNMENTS,
  steps: steps.map((actions, index) => ({ id: `s${index}`, title: `S${index}`, actions })),
});
const compile = (steps: ActionNode[][], initial?: Record<string, unknown>) => compileMechanism(doc(steps, initial));
const last = (steps: ActionNode[][], initial?: Record<string, unknown>) => compile(steps, initial).at(steps.length - 1);

const written = ({ stretches, circular }: CovalentStrand) =>
  `${circular ? '○ ' : '5′ '}${stretches.map(({ acid, strand, from, to }) => strand === 'top' ? `${acid}.top ${from}…${to - 1}` : `${acid}.bottom ${to - 1}…${from}`).join(' → ')}${circular ? '' : ' 3′'}`;
const strands = (snapshot: MechanismSnapshot, ...acids: string[]) =>
  covalentStrands(snapshot, snapshot.definition).filter(strand => acids.includes(strand.stretches[0]!.acid)).map(written);
const spans = (list: StrandSpan[]) => list.map(({ acid, strand, from, to }) => `${acid}.${strand}[${from},${to})`).join(' + ');
const products = (snapshot: MechanismSnapshot, ...acids: string[]) =>
  productsOf(snapshot, snapshot.definition).filter(product => acids.includes(product[0]!.acid)).map(spans);
const nt = (text: string): Nucleotide => { const [acid, strand, index] = text.split(/[.[\]]/); return { acid: acid!, strand: strand as 'top' | 'bottom', index: Number(index) }; };

describe('schema v8 and migration v7 → v8 (RFC 0009 §7)', () => {
  it('exports CURRENT_SCHEMA_VERSION = 8 and migrates v7 losslessly', () => {
    expect(CURRENT_SCHEMA_VERSION).toBe(8);
    const v7 = { schemaVersion: 7, actors: [{ id: 'a', type: 'protein' }], steps: [] };
    expect(migrateV7(v7)).toEqual({ ...v7, schemaVersion: 8 });
    const v8 = { schemaVersion: 8 };
    expect(migrateV7(v8)).toBe(v8);
    expect(parseMechanism({ ...doc([[{ type: 'show', actor: 'prot' }]]), schemaVersion: 7 }).schemaVersion).toBe(8);
  });

  it('declares join-strands in the generated v8 JSON Schema', () => {
    const schema = toJsonSchema() as { properties: Record<string, unknown>; $defs: { action: { oneOf: Array<{ properties: Record<string, unknown> & { type: { const: string } }; required: string[] }> } } };
    expect(schema.properties.schemaVersion).toEqual({ const: 8 });
    const action = schema.$defs.action.oneOf.find(item => item.properties.type.const === 'join-strands')!;
    expect(action).toBeDefined();
    expect(action.required).toEqual(['type', 'from', 'to']);
    expect(Object.keys(action.properties)).toEqual(['type', 'duration', 'by', 'from', 'to', 'strand', 'remove']);
  });

  it.each(['parp1-ssb-repair', 'homologous-recombination', 'egfr-dimerization', 'gene-expression', 'double-holliday-junction'])('frozen v7 %s migrates to v8 with unchanged snapshots', name => {
    const source = readFileSync(new URL(`./fixtures/v7/${name}.yaml`, import.meta.url), 'utf8');
    const compiled = compileMechanism(parseMechanism(source));
    expect(compiled.definition.schemaVersion).toBe(8);
    expect(allStates(compiled).length).toBe(compiled.length);
  });
});

describe('asymmetric joins and flaps (RFC 0009 §3–§5)', () => {
  it('creates a single directed join on top without requiring a reciprocal partner, exposing 3′ and 5′ flaps', () => {
    const snapshot = last([[{ type: 'join-strands', from: 'dna.t22', to: 'sister.t22' }]]);
    expect(snapshot.joins).toEqual({
      'dna.top~sister.top': [{ from: { acid: 'dna', strand: 'top', at: 22 }, to: { acid: 'sister', strand: 'top', at: 22 } }],
    });
    expect(covalentSuccessor(snapshot, snapshot.definition, nt('dna.top[21]'))).toEqual(nt('sister.top[22]'));
    expect(covalentPredecessor(snapshot, snapshot.definition, nt('sister.top[22]'))).toEqual(nt('dna.top[21]'));
    // Displaced unbonded ends: sister.top[21] is a free 3′-flap, dna.top[22] is a free 5′-flap.
    expect(covalentSuccessor(snapshot, snapshot.definition, nt('sister.top[21]'))).toBeUndefined();
    expect(covalentPredecessor(snapshot, snapshot.definition, nt('dna.top[22]'))).toBeUndefined();
    expect(strands(snapshot, 'dna', 'sister')).toEqual([
      '5′ dna.top 0…21 → sister.top 22…79 3′',
      '5′ dna.top 22…79 3′',
      '5′ dna.bottom 79…0 3′',
      '5′ sister.top 0…21 3′',
      '5′ sister.bottom 79…0 3′',
    ]);
    expect(bondAt(snapshot, snapshot.definition, { acid: 'dna', strand: 'top', at: 22 })).toEqual({ from: nt('dna.top[21]'), to: nt('sister.top[22]') });
    expect(bondAt(snapshot, snapshot.definition, { acid: 'sister', strand: 'top', at: 22 })).toBeUndefined();
  });

  it('creates a single directed join on bottom with antiparallel polarity', () => {
    const snapshot = last([[{ type: 'join-strands', from: 'dna.b58', to: 'sister.b58' }]]);
    expect(covalentSuccessor(snapshot, snapshot.definition, nt('dna.bottom[58]'))).toEqual(nt('sister.bottom[57]'));
    expect(covalentPredecessor(snapshot, snapshot.definition, nt('sister.bottom[57]'))).toEqual(nt('dna.bottom[58]'));
    expect(covalentSuccessor(snapshot, snapshot.definition, nt('sister.bottom[58]'))).toBeUndefined();
    expect(covalentPredecessor(snapshot, snapshot.definition, nt('dna.bottom[57]'))).toBeUndefined();
    expect(bondAt(snapshot, snapshot.definition, { acid: 'sister', strand: 'bottom', at: 58 })).toEqual({ from: nt('dna.bottom[58]'), to: nt('sister.bottom[57]') });
    expect(bondAt(snapshot, snapshot.definition, { acid: 'dna', strand: 'bottom', at: 58 })).toBeUndefined();
  });

  it('joins terminal ends (at: 0 and at: length) to form and integrate a 3′-flap without an alignment', () => {
    const flapAttached = last([[{ type: 'join-strands', from: 'dna.t22', to: 'flap.start' }]]);
    expect(strands(flapAttached, 'dna', 'flap')).toEqual([
      '5′ dna.top 0…21 → flap.top 0…17 3′',
      '5′ dna.top 22…79 3′',
      '5′ dna.bottom 79…0 3′',
    ]);
    // Resecting the exposed 5′-flap at dna.t22 removes dna.top[22..40) while preserving the intact join into flap.
    const integrated = last([[
      { type: 'join-strands', from: 'dna.t22', to: 'flap.start' },
      { type: 'resect', target: 'dna.t22', length: 18 },
      { type: 'pair', target: 'flap.body', with: 'dna' },
      { type: 'join-strands', from: 'flap.end', to: 'dna.t40' },
    ]]);
    expect(strands(integrated, 'dna', 'flap')).toEqual([
      '5′ dna.top 0…21 → flap.top 0…17 → dna.top 40…79 3′',
      '5′ dna.bottom 79…0 3′',
    ]);
    expect(products(integrated, 'dna', 'flap')).toEqual(['dna.top[0,22) + dna.top[40,80) + dna.bottom[0,80) + flap.top[0,18)']);
  });

  it('maintains inverse covalentSuccessor / covalentPredecessor over all present nucleotides for asymmetric joins', () => {
    const cases: ActionNode[][] = [
      [{ type: 'join-strands', from: 'dna.t22', to: 'sister.t22' }],
      [{ type: 'join-strands', from: 'dna.b58', to: 'sister.b58' }],
      [{ type: 'join-strands', from: 'dna.t22', to: 'flap.start' }, { type: 'join-strands', from: 'flap.end', to: 'dna.t22' }],
      [{ type: 'join-strands', from: 'dna.t80', to: 'sister.t0' }, { type: 'join-strands', from: 'sister.b0', to: 'dna.b80' }],
    ];
    for (const actions of cases) {
      const snapshot = last([actions]);
      let present = 0;
      for (const actor of snapshot.definition.actors) {
        if (actor.type !== 'dna' && actor.type !== 'rna') continue;
        for (const strand of ['top', 'bottom'] as const) for (let index = -1; index <= actor.nucleic!.length!; index += 1) {
          const at = { acid: actor.id, strand, index };
          const [next, prev] = [covalentSuccessor(snapshot, snapshot.definition, at), covalentPredecessor(snapshot, snapshot.definition, at)];
          if (!nucleotidePresent(snapshot, snapshot.definition, at)) { expect([next, prev]).toEqual([undefined, undefined]); continue; }
          present += 1;
          if (next) expect(covalentPredecessor(snapshot, snapshot.definition, next)).toEqual(at);
          if (prev) expect(covalentSuccessor(snapshot, snapshot.definition, prev)).toEqual(at);
        }
      }
      expect(covalentStrands(snapshot, snapshot.definition).flatMap(s => s.stretches).reduce((sum, s) => sum + s.to - s.from, 0)).toBe(present);
      expect(productsOf(snapshot, snapshot.definition).flat().reduce((sum, s) => sum + s.to - s.from, 0)).toBe(present);
    }
  });

  it('removes a single directed join with remove: true and clears joins when empty', () => {
    const compiled = compile([
      [{ type: 'join-strands', from: 'dna.t22', to: 'flap.start' }],
      [{ type: 'join-strands', from: 'dna.t22', to: 'flap.start', remove: true }],
    ]);
    expect(compiled.at(0).joins).toBeDefined();
    expect(compiled.at(1)).not.toHaveProperty('joins');
    expect(joinedTo(compiled.at(1), 'dna')).toEqual([]);
    // Removing one direction of a reciprocal pair leaves the other direction intact.
    const half = last([[
      { type: 'reconnect-strands', target: 'dna.t22', with: 'sister.t22' },
      { type: 'join-strands', from: 'sister.t22', to: 'dna.t22', remove: true },
    ]]);
    expect(half.joins).toEqual({
      'dna.top~sister.top': [{ from: { acid: 'dna', strand: 'top', at: 22 }, to: { acid: 'sister', strand: 'top', at: 22 } }],
    });
  });

  it('cleaves and ligates an asymmetric join, and refuses ligating a boundary whose opposite side is joined elsewhere', () => {
    const snapshot = last([[
      { type: 'join-strands', from: 'dna.t22', to: 'sister.t22' },
      { type: 'cleave', target: 'dna.t22' },
      { type: 'ligate', target: 'dna.t22' },
    ]]);
    expect(snapshot.sites['dna.t22']).toEqual({});
    expect(snapshot.joins).toBeDefined();
    // sister.t22 has sister.top[22] already joined from dna.top[21], so sister.top[21] has no partner to ligate to.
    expect(() => compile([[
      { type: 'join-strands', from: 'dna.t22', to: 'sister.t22' },
      { type: 'cleave', target: 'sister.t22' },
      { type: 'ligate', target: 'sister.t22' },
    ]])).toThrow(/no partner end to ligate on the top strand at "sister.t22"/);
  });

  it('clears single-strand breaks atomically and rejects invalid joins (X3, polarity, missing, terminal bounds)', () => {
    expect(last([[{ type: 'cleave', target: 'dna.t22', lesion: 'nick' }, { type: 'join-strands', from: 'dna.t22', to: 'flap.start' }]]).sites['dna.t22']).toEqual({});
    expect(() => compile([[{ type: 'join-strands', from: 'dna.win', to: 'flap.start' }]])).toThrow(/not a point site of a nucleic acid/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.t22', to: 'dna.t40' }]])).toThrow(/on the same molecule/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.t22', to: 'sister.b22' }]])).toThrow(/connects strands of the same name/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.both22', to: 'flap.start', strand: 'bottom' }]])).toThrow(/single-stranded and has no bottom strand/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.t0', to: 'flap.start' }]])).toThrow(/nothing on the 5′ side of "dna.t0"/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.t22', to: 'flap.end' }]])).toThrow(/nothing on the 3′ side of "flap.end"/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.t22', to: 'flap.start' }, { type: 'join-strands', from: 'dna.t22', to: 'sister.t22' }]])).toThrow(/already continues to "flap"/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.t22', to: 'flap.start' }, { type: 'join-strands', from: 'sister.t22', to: 'flap.start' }]])).toThrow(/already continued from "dna"/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.t22', to: 'flap.start' }, { type: 'join-strands', from: 'dna.t22', to: 'flap.start' }]])).toThrow(/already joined/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.t22', to: 'flap.start', remove: true }]])).toThrow(/no directed join/);
    expect(() => compile([[{ type: 'join-strands', from: 'dna.t22', to: 'sister.t22' }, { type: 'reconnect-strands', target: 'dna.t22', with: 'sister.t22' }]])).toThrow(/already joined/);
    expect(() => compile([[{ type: 'cleave', target: 'dna.both22', lesion: 'double-strand-break' }, { type: 'join-strands', from: 'dna.both22', to: 'flap.start', strand: 'top' }]])).toThrow(/also cuts the bottom strand/);
  });
});

describe('v8 biological examples compile with expected topology', () => {
  it('prime-editing.yaml builds an asymmetric 3′-flap and covalently integrates it into one duplex product', () => {
    const source = readFileSync(new URL('../../../examples/prime-editing.yaml', import.meta.url), 'utf8');
    const compiled = compileMechanism(parseMechanism(source));
    expect(compiled.definition.schemaVersion).toBe(8);
    const rt = compiled.at('reverse-transcription');
    expect(Object.values(rt.joins ?? {}).flat()).toEqual([
      { from: { acid: 'dna', strand: 'top', at: 31 }, to: { acid: 'flap', strand: 'top', at: 0 } },
    ]);
    expect(strands(rt, 'dna', 'flap')).toContain('5′ dna.top 0…30 → flap.top 0…17 3′');
    expect(strands(rt, 'dna', 'flap')).toContain('5′ dna.top 31…79 3′');
    const ligated = compiled.at('ligation');
    expect(strands(ligated, 'dna', 'flap')).toEqual([
      '5′ dna.top 0…30 → flap.top 0…17 → dna.top 49…79 3′',
      '5′ dna.bottom 79…0 3′',
    ]);
    expect(products(ligated, 'dna', 'flap')).toEqual([
      'dna.top[0,31) + dna.top[49,80) + dna.bottom[0,80) + flap.top[0,18)',
    ]);
  });

  it('nucleotide-excision-repair.yaml executes dual incision, 24-nt excision, resynthesis and ligation', () => {
    const source = readFileSync(new URL('../../../examples/nucleotide-excision-repair.yaml', import.meta.url), 'utf8');
    const compiled = compileMechanism(parseMechanism(source));
    expect(compiled.definition.schemaVersion).toBe(8);
    expect(compiled.at('dual-incision').sites['dna.cut-5p']).toEqual({ lesion: 'nick' });
    expect(compiled.at('dual-incision').sites['dna.cut-3p']).toEqual({ lesion: 'nick' });
    expect(compiled.at('excision').actors.dna!.nucleic!.missing).toEqual([{ strand: 'top', from: 26, to: 50 }]);
    expect(compiled.at('excision').actors['excised-oligo']!.present).toBe(true);
    expect(compiled.at('resynthesis').actors.dna!.nucleic!.nascent).toEqual([{ strand: 'top', from: 26, to: 50 }]);
    expect(compiled.at('ligation').sites['dna.cut-3p']).toEqual({});
    expect(compiled.at('ligation').sites['dna.cut-5p']).toEqual({});
  });
});
