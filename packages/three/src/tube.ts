import * as THREE from 'three';
import type { P3 } from './strands';

const SIDES = 14;

/** A round-capped tube through `points` (canvas coordinates), coloured per point. */
export function tube(points: readonly P3[], colors: readonly THREE.Color[], radius: number): THREE.BufferGeometry {
  const path = points.map(p => new THREE.Vector3(p.x, -p.y, p.z)); const last = path.length - 1;
  const tangent = (i: number) => path[Math.min(last, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!).normalize();
  const cap = (i: number, sign: number) => [0, .35, .65, .88].map(s => ({ p: path[i]!.clone().addScaledVector(tangent(i), sign * radius * (1 - s)), t: tangent(i), r: radius * Math.sqrt(1 - (1 - s) ** 2), lean: sign * (1 - s), c: colors[i]! }));
  const rings = [...cap(0, -1), ...path.map((p, i) => ({ p, t: tangent(i), r: radius, lean: 0, c: colors[i]! })), ...cap(last, 1).reverse()];
  const position: number[] = []; const normal: number[] = []; const color: number[] = []; const index: number[] = [];
  let side = new THREE.Vector3(0, 0, 1);
  rings.forEach(({ p, t, r, lean, c }, ring) => {
    side = side.clone().addScaledVector(t, -side.dot(t)).normalize(); const up = t.clone().cross(side);
    for (let k = 0; k < SIDES; k++) {
      const angle = k / SIDES * Math.PI * 2; const radial = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
      position.push(p.x + radial.x * r, p.y + radial.y * r, p.z + radial.z * r);
      const n = radial.multiplyScalar(Math.sqrt(1 - lean * lean)).addScaledVector(t, lean); normal.push(n.x, n.y, n.z); color.push(c.r, c.g, c.b);
      if (ring < rings.length - 1) { const a = ring * SIDES + k; const b = ring * SIDES + (k + 1) % SIDES; index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
}
