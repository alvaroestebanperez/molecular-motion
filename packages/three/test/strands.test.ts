import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileMechanism } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';
import { buildSvgScene, geometryFrame, HELIX, helixY } from '../../svg/src/index';
import { nucleicGeometry, strandAt } from '../src/strands';
import { scenes } from './scenes';

describe('nucleic acids in depth', () => {
  it.each(scenes.map(({ name, scene }) => [name, scene] as const))('%s keeps the strands of the SVG figure', (_, scene) => {
    const frame = geometryFrame(scene); const { runs, slabs } = nucleicGeometry(frame);
    expect(runs.length > 0).toBe(scene.nucleicAcids.length > 0);
    for (const { points, nascent } of runs) {
      expect(nascent).toHaveLength(points.length);
      for (const p of points) { expect(Number.isFinite(p.x + p.y + p.z)).toBe(true); expect(Math.abs(p.z)).toBeLessThanOrEqual(HELIX.amplitude + 25); }
      // No jump along a strand: what looks continuous is.
      points.slice(1).forEach((p, i) => { const q = points[i]!; expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeLessThan(HELIX.wavelength / 4); });
    }
    // Strands on their own helix are at the height the SVG renderer gives them.
    const own = runs.filter(run => scene.nucleicAcids.some(acid => run.points.every(p => Math.abs(p.y - helixY(acid, run.strand, p.x, frame.width)) < .01)));
    expect(own.length > 0).toBe(scene.nucleicAcids.length > 0);
    for (const { from, to } of slabs) expect(Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)).toBeLessThan(HELIX.amplitude * 2 + 20);
  });

  it('is a right-handed helix of two opposite strands', () => {
    const { scene } = scenes.find(({ scene }) => scene.nucleicAcids.some(acid => !acid.open && !acid.missing && !acid.away))!; const acid = scene.nucleicAcids.find(item => !item.open && !item.missing && !item.away)!;
    for (let x = 100; x < 400; x += 11) {
      const [a, b] = [strandAt(acid, 0, x, scene.width), strandAt(acid, 0, x + 1, scene.width)]; const other = strandAt(acid, 1, x, scene.width);
      // Along +x a right-handed helix turns from up (y of three.js, minus the canvas's) towards the reader (+z).
      expect(-(a.y - acid.y) * b.z - a.z * -(b.y - acid.y)).toBeGreaterThan(0);
      expect(other.z).toBeCloseTo(-a.z, 6); expect(Math.hypot(a.y - acid.y, a.z)).toBeCloseTo(HELIX.amplitude, 1);
    }
  });

  it('propagates origin colours, pairing loops and dual-origin asymmetric joins into 3D geometry (ADR 0005)', () => {
    const prime = compileMechanism(parseMechanism(readFileSync(new URL('../../../examples/prime-editing.yaml', import.meta.url), 'utf8')));
    const rt = nucleicGeometry(geometryFrame(buildSvgScene(prime.at('reverse-transcription'))));
    expect(rt.runs.some(run => run.color === '#d97706')).toBe(true);
    expect(rt.runs.some(run => run.color === '#2a9d8f')).toBe(true);
    // Asymmetric join transitions from default DNA to the amber flap origin colour.
    expect(rt.runs.some(run => run.color === undefined && run.endColor === '#d97706')).toBe(true);

    // Pairing loop across an excision emits a continuous 3D arch in the traveller's origin colour.
    const looped = compileMechanism({
      schemaVersion: 8, mechanism: { id: 'loop', name: 'Loop' },
      actors: [
        { id: 'mrna', type: 'rna', color: '#2a9d8f', nucleic: { length: 36 }, sites: [{ id: 'intron', span: [12, 24] }, { id: 'e1', span: [0, 12] }, { id: 'e2', span: [24, 36] }] },
        { id: 'gene', type: 'dna', nucleic: { length: 36 }, sites: [{ id: 'all', span: [0, 36] }] },
      ],
      alignments: [{ id: 'g', between: ['mrna', 'gene'], range: [0, 36] }],
      steps: [{ id: 's', title: 'S', actions: [{ type: 'unwind', target: 'gene.all' }, { type: 'excise-interval', target: 'mrna.intron' }, { type: 'pair', target: 'mrna.e1', with: 'gene' }, { type: 'pair', target: 'mrna.e2', with: 'gene' }] }],
    });
    const loopGeo = nucleicGeometry(geometryFrame(buildSvgScene(looped.at(0))));
    const tealRuns = loopGeo.runs.filter(run => run.color === '#2a9d8f');
    expect(tealRuns.length).toBeGreaterThanOrEqual(3); // 2 paired flanks + 1 continuous loop run
    expect(tealRuns.some(run => run.points.some(p => p.z > 10))).toBe(true);
  });

  it('separates clustered multi-joins in 3D depth as well as xy', () => {
    const points = [{ id: 't22', at: 22, strand: 'top' }, { id: 'b22', at: 22, strand: 'bottom' }];
    const multi = compileMechanism({
      schemaVersion: 8, mechanism: { id: 'multi', name: 'Multi' },
      actors: [
        { id: 'dna', type: 'dna', nucleic: { length: 80 }, sites: points },
        { id: 'sister', type: 'dna', nucleic: { length: 80 }, sites: points },
      ],
      alignments: [{ id: 's', between: ['dna', 'sister'], range: [0, 80] }],
      steps: [{ id: 's', title: 'S', actions: [{ type: 'reconnect-strands', target: 'dna.t22', with: 'sister.t22' }, { type: 'reconnect-strands', target: 'dna.b22', with: 'sister.b22' }] }],
    });
    const geo = nucleicGeometry(geometryFrame(buildSvgScene(multi.at(0))));
    const joinRuns = geo.runs.slice(-4);
    const midZs = joinRuns.map(run => run.points[Math.floor(run.points.length / 2)]!.z);
    expect(new Set(midZs.map(z => Math.round(z))).size).toBeGreaterThanOrEqual(3);
  });
});
