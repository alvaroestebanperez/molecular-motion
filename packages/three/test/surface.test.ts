import { describe, expect, it } from 'vitest';
import { actorParticles, PROTEIN_MORPHOLOGIES, proteinMorphology, type SceneActor } from '../../svg/src/index';
import { Field, pieces, proteinBody } from '../src/surface';
import { scenes } from './scenes';

const proteins = new Map<string, SceneActor>();
for (const { scene } of scenes) for (const actor of scene.actors) if (actor.type !== 'molecule') proteins.set(JSON.stringify([actor.actor, actor.radius, actor.visual, actor.membrane]), actor);

/** Edges used by a number of triangles other than two: none in a closed surface. */
function openEdges(index: ArrayLike<number>): number {
  const edges = new Map<number, number>();
  for (let i = 0; i < index.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const [p, q] = [index[i + a]!, index[i + b]!]; const key = Math.min(p, q) * 1e6 + Math.max(p, q); edges.set(key, (edges.get(key) ?? 0) + 1); }
  return [...edges.values()].filter(count => count % 2).length;
}

describe('protein bodies', () => {
  it.each([...proteins.values()].map(actor => [`${actor.actor} r${actor.radius}`, actor] as const))('%s is one closed piece that fills its outline', (_, actor) => {
    const particles = actorParticles(actor.actor, actor.type, actor.radius, actor.molecule, actor.visual, actor.membrane);
    const { mesh } = proteinBody(particles, actor.radius, actor.color, !!actor.membrane); const position = mesh.getAttribute('position');
    expect(pieces(position.array, mesh.index!.array)).toBe(1); expect(openEdges(mesh.index!.array)).toBe(0);
    expect(position.array.every(Number.isFinite)).toBe(true); expect(mesh.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
    mesh.computeBoundingBox(); const { min, max } = mesh.boundingBox!;
    for (const [low, high, centre, reach] of [[min.x, max.x, 'x', 1], [min.y, max.y, 'y', -1]] as const) {
      const at = particles.map(p => p[centre] * reach);
      expect(low).toBeLessThan(Math.min(...at)); expect(high).toBeGreaterThan(Math.max(...at)); expect(high - low).toBeLessThan(actor.radius * 3.4);
    }
  }, 20_000);

  it('is one piece for every morphology, whatever the seed', () => {
    for (const morphology of PROTEIN_MORPHOLOGIES) {
      for (const seed of Array.from({ length: 60 }, (_, i) => `seed-${i}`).filter(item => proteinMorphology(item) === morphology).slice(0, 3)) {
        const { mesh } = proteinBody(actorParticles(seed, 'protein', 50), 50, '#4477aa', false); expect(pieces(mesh.getAttribute('position').array, mesh.index!.array), `${morphology} ${seed}`).toBe(1);
      }
    }
  }, 20_000);

  it('gives the same distance when it only looks at the volumes nearby', () => {
    const [actor] = proteins.values(); const field = new Field(actorParticles(actor!.actor, actor!.type, actor!.radius), actor!.radius, false, 1.7);
    for (let x = -60; x <= 60; x += 7) for (let y = -60; y <= 60; y += 7) for (let z = -30; z <= 30; z += 7) {
      const all = field.at(x, y, z); if (all < 8) expect(field.at(x, y, z, field.around(x, y, z, 12))).toBeCloseTo(all, 3);
    }
  });
});
