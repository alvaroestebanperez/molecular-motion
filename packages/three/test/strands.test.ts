import { describe, expect, it } from 'vitest';
import { geometryFrame, HELIX, helixY } from '../../svg/src/index';
import { nucleicGeometry, strandAt } from '../src/strands';
import { scenes } from './scenes';

describe('nucleic acids in depth', () => {
  it.each(scenes.map(({ name, scene }) => [name, scene] as const))('%s keeps the strands of the SVG figure', (_, scene) => {
    const frame = geometryFrame(scene); const { runs, slabs } = nucleicGeometry(frame);
    expect(runs.length > 0).toBe(scene.nucleicAcids.length > 0);
    for (const { points, nascent } of runs) {
      expect(nascent).toHaveLength(points.length);
      for (const p of points) { expect(Number.isFinite(p.x + p.y + p.z)).toBe(true); expect(Math.abs(p.z)).toBeLessThanOrEqual(HELIX.amplitude + 20); }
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
});
