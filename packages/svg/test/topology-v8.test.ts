import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileMechanism, type ActionNode, type MechanismDefinition } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';
import {
  buildSvgScene, describeScene, exportSvg, geometryFrame, interpolateGeometry, joinGeometry, NUCLEIC_ORIGIN_PALETTE,
  nucleicLayerMarkup, pairingGeometry, pairingLoopGeometry, renderSvg, type SvgScene,
} from '../src';

const compile = (actors: object[], steps: ActionNode[][], alignments: object[] = []) => compileMechanism({
  schemaVersion: 8, mechanism: { id: 'x', name: 'X' }, actors, alignments,
  steps: steps.map((actions, index) => ({ id: `s${index}`, title: `S${index}`, actions })),
} as unknown as MechanismDefinition);

const polarity = (scene: SvgScene, id: string) => {
  const acid = scene.nucleicAcids.find(item => item.id === id)!;
  const group = renderSvg(scene).match(new RegExp(`<g class="mm-dna__polarities" data-acid="${id}">(.*?)</g>`))?.[1] ?? '';
  return [...group.matchAll(/x="([\d.-]+)" y="([\d.-]+)">([^<]+)</g)].map(([, x, y, label]) => ({ x: Number(x), strand: Number(y) < acid.y ? 'top' : 'bottom', label: label! }));
};

describe('pairing loops across excised intervals (ADR 0005 D1)', () => {
  it('bridges two paired flanks when the travelling molecule is excised between them', () => {
    const compiled = compile([
      { id: 'mrna', type: 'rna', color: '#2a9d8f', nucleic: { length: 36 }, sites: [{ id: 'intron', span: [12, 24] }, { id: 'e1', span: [0, 12] }, { id: 'e2', span: [24, 36] }] },
      { id: 'gene', type: 'dna', nucleic: { length: 36 }, sites: [{ id: 'all', span: [0, 36] }] },
    ], [
      [{ type: 'unwind', target: 'gene.all' }, { type: 'excise-interval', target: 'mrna.intron' }, { type: 'pair', target: 'mrna.e1', with: 'gene' }, { type: 'pair', target: 'mrna.e2', with: 'gene' }],
    ], [{ id: 'g', between: ['mrna', 'gene'], range: [0, 36] }]);
    const scene = buildSvgScene(compiled.at(0));
    expect(scene.pairings).toHaveLength(1);
    const pairing = scene.pairings[0]!;
    expect(pairing.segments).toHaveLength(2);
    expect(pairing.loops).toEqual([{ from: 0, to: 1, excisionOn: 'traveller' }]);
    const [leftGeo, rightGeo] = pairing.segments.map(seg => pairingGeometry(scene, seg)!);
    const loopGeo = pairingLoopGeometry(scene, pairing.segments, pairing.loops![0]!)!;
    expect(loopGeo.points[0]).toEqual(leftGeo!.points.at(-1));
    expect(loopGeo.points.at(-1)).toEqual(rightGeo!.points[0]);
    expect(loopGeo.color).toBe('#2a9d8f');
    // Inner ends are bridged by the loop, so no end labels appear at the splice junction.
    expect(leftGeo!.ends.map(end => end.label)).toEqual(['5′']);
    expect(rightGeo!.ends.map(end => end.label)).toEqual(['3′']);
    const svg = renderSvg(scene);
    expect(svg).toContain('class="mm-pairing__loop"');
    expect(describeScene(scene)).toContain('loops continuously across the excision');
  });

  it('draws a continuous bulging loop when the host molecule is excised between the two paired flanks', () => {
    const compiled = compile([
      { id: 'probe', type: 'dna', color: '#d97706', nucleic: { length: 36, form: 'single' }, sites: [{ id: 'e1', span: [0, 12] }, { id: 'e2', span: [24, 36] }] },
      { id: 'spliced', type: 'dna', nucleic: { length: 36 }, sites: [{ id: 'intron', span: [12, 24] }, { id: 'l', span: [0, 12] }, { id: 'r', span: [24, 36] }] },
    ], [
      [{ type: 'excise-interval', target: 'spliced.intron' }, { type: 'unwind', target: 'spliced.l' }, { type: 'unwind', target: 'spliced.r' }],
      [{ type: 'pair', target: 'probe.e1', with: 'spliced' }, { type: 'pair', target: 'probe.e2', with: 'spliced' }],
    ], [{ id: 'a', between: ['probe', 'spliced'], range: [0, 36] }]);
    const [before, after] = [0, 1].map(i => buildSvgScene(compiled.at(i)));
    const pairing = after!.pairings[0]!;
    expect(pairing.loops).toEqual([{ from: 0, to: 1, excisionOn: 'host', span: { acid: 'probe', strand: 'top', from: 12, to: 24 } }]);
    const loopGeo = pairingLoopGeometry(after!, pairing.segments, pairing.loops![0]!)!;
    const apex = loopGeo.points[Math.floor(loopGeo.points.length / 2)]!;
    // Bulges away from the host junction smoothly.
    expect(Math.abs(apex.y - loopGeo.points[0]!.y)).toBeGreaterThan(20);
    // Intervening nucleotides [12, 24) are marked away on probe's row so they are not drawn twice.
    expect(after!.nucleicAcids.find(acid => acid.id === 'probe')!.away).toContainEqual(expect.objectContaining({ from: 12, to: 24, looped: [true, true] }));
    // Smooth interpolation preserves the loop cleanly during transitions.
    const mid = interpolateGeometry(geometryFrame(before!), geometryFrame(after!), .5);
    expect(mid.pairings[0]!.loops).toHaveLength(1);
    expect(nucleicLayerMarkup(mid, 't').pairings).toContain('mm-pairing__loop');
  });
});

describe('origin colour by nucleic molecule (ADR 0005 D2)', () => {
  it('propagates explicit nucleic colours to acids, pairings, and midpoint-split two-origin join links', () => {
    const compiled = compile([
      { id: 'dna', type: 'dna', nucleic: { length: 60 }, sites: [{ id: 'nick', at: 20, strand: 'top' }] },
      { id: 'flap', type: 'dna', color: '#d97706', nucleic: { length: 20, form: 'single' }, sites: [{ id: 'start', at: 0, strand: 'top' }, { id: 'all', span: [0, 20], strand: 'top' }] },
    ], [
      [{ type: 'join-strands', from: 'dna.nick', to: 'flap.start' }],
    ]);
    const scene = buildSvgScene(compiled.at(0));
    const join = scene.joins![0]!;
    const geo = joinGeometry(scene, join)!;
    expect(geo.fromColor).toBeUndefined();
    expect(geo.toColor).toBe('#d97706');
    const svg = renderSvg(scene);
    expect(svg).toContain('data-key="acid:flap" style="--mm-dna:#d97706');
    expect(svg).not.toContain('data-key="acid:dna" style=');
    // Two-origin join link splits into two halves, the destination half carrying flap's colour.
    const joinMarkup = svg.match(/<g class="mm-dna mm-join"[^>]*>([\s\S]*?)<\/g>(?=<\/g>)/)![1]!;
    expect(joinMarkup.match(/class="mm-dna__front"/g)).toHaveLength(2);
    expect(joinMarkup).toContain('--mm-dna:#d97706');
  });

  it('supports opt-in originColors while keeping uncolored default scenes free of inline colour styles', () => {
    const compiled = compile([
      { id: 'a', type: 'dna', nucleic: { length: 60 }, sites: [{ id: 'p', at: 20, strand: 'top' }] },
      { id: 'b', type: 'dna', nucleic: { length: 60 }, sites: [{ id: 'p', at: 20, strand: 'top' }] },
    ], [[{ type: 'join-strands', from: 'a.p', to: 'b.p' }]]);
    const plain = buildSvgScene(compiled.at(0));
    expect(plain.nucleicAcids.every(acid => acid.color === undefined)).toBe(true);
    expect(renderSvg(plain)).not.toContain('--mm-dna:#');
    const colored = buildSvgScene(compiled.at(0), { originColors: true });
    expect(colored.nucleicAcids[0]!.color).toBeUndefined();
    expect(colored.nucleicAcids[1]!.color).toBe(NUCLEIC_ORIGIN_PALETTE[0]);
    expect(renderSvg(colored)).toContain(`--mm-dna:${NUCLEIC_ORIGIN_PALETTE[0]}`);
  });
});

describe('multi-join routing and asymmetric flap labels (ADR 0005 D3–D4)', () => {
  it('separates crossing reciprocal and co-located joins onto distinct non-overlapping curves', () => {
    const points = [{ id: 't22', at: 22, strand: 'top' }, { id: 'b22', at: 22, strand: 'bottom' }];
    const compiled = compile([
      { id: 'dna', type: 'dna', nucleic: { length: 80 }, sites: points },
      { id: 'sister', type: 'dna', nucleic: { length: 80 }, sites: points },
    ], [[
      { type: 'reconnect-strands', target: 'dna.t22', with: 'sister.t22' },
      { type: 'reconnect-strands', target: 'dna.b22', with: 'sister.b22' },
    ]], [{ id: 's', between: ['dna', 'sister'], range: [0, 80] }]);
    const scene = buildSvgScene(compiled.at(0));
    const geometries = scene.joins!.map(join => joinGeometry(scene, join)!);
    expect(geometries).toHaveLength(4);
    expect(new Set(geometries.map(g => g.lane)).size).toBe(4);
    // All four cubic curves have distinct midpoints (at t = 0.5).
    const cubicMid = (g: ReturnType<typeof joinGeometry> & object) => ({
      x: (g.from.x + 3 * g.controls[0].x + 3 * g.controls[1].x + g.to.x) / 8,
      y: (g.from.y + 3 * g.controls[0].y + 3 * g.controls[1].y + g.to.y) / 8,
    });
    const mids = geometries.map(cubicMid);
    for (let i = 0; i < mids.length; i += 1) {
      for (let j = i + 1; j < mids.length; j += 1) {
        expect(Math.hypot(mids[i]!.x - mids[j]!.x, mids[i]!.y - mids[j]!.y)).toBeGreaterThan(5);
      }
    }
  });

  it('bows a join laterally when it crosses an intermediate nucleic-acid row', () => {
    const compiled = compile([
      { id: 'top-dna', type: 'dna', nucleic: { length: 80 }, position: { x: 480, y: 120 }, sites: [{ id: 'p', at: 40, strand: 'top' }] },
      { id: 'middle-dna', type: 'dna', nucleic: { length: 80 }, position: { x: 480, y: 270 } },
      { id: 'bottom-dna', type: 'dna', nucleic: { length: 80 }, position: { x: 480, y: 420 }, sites: [{ id: 'p', at: 40, strand: 'top' }] },
    ], [[{ type: 'join-strands', from: 'top-dna.p', to: 'bottom-dna.p' }]]);
    const scene = buildSvgScene(compiled.at(0));
    const geo = joinGeometry(scene, scene.joins![0]!)!;
    const midX = (geo.from.x + geo.to.x) / 2;
    const ctrlMidX = (geo.controls[0].x + geo.controls[1].x) / 2;
    expect(Math.abs(ctrlMidX - midX)).toBeGreaterThan(25);
  });

  it('labels exposed 3′ and 5′ flap ends created by an asymmetric join and suppresses labels on joined terminal ends', () => {
    const compiled = compile([
      { id: 'dna', type: 'dna', nucleic: { length: 80 }, sites: [{ id: 'nick', at: 30, strand: 'top' }] },
      { id: 'flap', type: 'dna', nucleic: { length: 20, form: 'single' }, sites: [{ id: 'start', at: 0, strand: 'top' }] },
    ], [[{ type: 'join-strands', from: 'dna.nick', to: 'flap.start' }]]);
    const scene = buildSvgScene(compiled.at(0));
    // dna.top[30] is an exposed 5′-flap; dna.top[29] is joined to flap.top[0], so no 3′ label at 30.
    const dnaInternal = polarity(scene, 'dna').filter(end => end.x > 30 && end.x < scene.width - 30);
    expect(dnaInternal).toEqual([expect.objectContaining({ strand: 'top', label: '5′' })]);
    // flap.top[0] is joined from dna.top[29], so flap shows only its free 3′ end (no 5′ end).
    expect(polarity(scene, 'flap').map(end => end.label)).toEqual(['3′']);
  });
});

describe('v8 biological examples render cleanly in SVG', () => {
  it.each(['prime-editing', 'nucleotide-excision-repair'])('%s renders every step, theme and transition', name => {
    const source = readFileSync(new URL(`../../../examples/${name}.yaml`, import.meta.url), 'utf8');
    const compiled = compileMechanism(parseMechanism(source));
    for (let index = 0; index < compiled.length; index += 1) {
      const scene = buildSvgScene(compiled.at(index));
      const svg = renderSvg(scene);
      expect(svg).toMatch(/^<svg[\s\S]*<\/svg>\s*$/);
      expect(exportSvg(scene, { theme: 'light' })).toContain('<svg');
      expect(exportSvg(scene, { theme: 'dark' })).toContain('<svg');
      expect(renderSvg(scene, { compact: true })).toContain('<svg');
      if (index > 0) {
        const prev = geometryFrame(buildSvgScene(compiled.at(index - 1)));
        const next = geometryFrame(scene);
        for (const t of [.25, .5, .75]) expect(() => nucleicLayerMarkup(interpolateGeometry(prev, next, t), 't')).not.toThrow();
      }
    }
  });
});
