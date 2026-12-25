import * as THREE from 'three';
import type { ProteinSphere } from '@molecular-motion/svg';

/**
 * A protein body as a closed surface. The flat ellipses the SVG renderer draws become ellipsoids, fused
 * with a smooth minimum and meshed with surface nets. Schematic, like the 2D silhouette it comes from.
 */
interface Volume { x: number; y: number; z: number; rx: number; ry: number; rz: number; cos: number; sin: number; domain: number }

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Depth is not in the 2D geometry, so it is derived: each lobe sits a little in front of or behind the plane. */
export function volumes(particles: readonly ProteinSphere[], radius: number, flat: boolean): Volume[] {
  return particles.map((p, index) => {
    const minor = Math.min(p.rx, p.ry);
    const turn = p.rotation * Math.PI / 180;
    const lobe = flat || p.chain !== undefined ? 0 : ((p.domain ?? 0) % 2 ? -1 : 1) * (.02 + .05 * hash((p.domain ?? 0) + 1)) * radius;
    const wobble = p.chain !== undefined ? Math.sin(p.chain * .35) * radius * .12 : (hash(index + 40) - .5) * minor * (flat ? .5 : .9);
    return { x: p.x, y: -p.y, z: lobe + wobble, rx: p.rx, ry: p.ry, rz: Math.min(minor * 1.12, Math.max(p.rx, p.ry)), cos: Math.cos(-turn), sin: Math.sin(-turn), domain: p.domain ?? 0 };
  });
}

const RELIEF_CELL = 8.5;

export class Field {
  readonly volumes: Volume[];
  /** Width of the seam over which two volumes run into each other. */
  readonly seam: number;
  /** Relief points around each cell, kept because neighbouring samples ask for the same ones. */
  private readonly bumps = new Map<number, Float64Array>();
  constructor(particles: readonly ProteinSphere[], readonly radius: number, flat = false, readonly relief = 0, blend = 1) {
    this.volumes = volumes(particles, radius, flat); this.seam = Math.max(1.6, radius * .06) * blend;
  }
  /** The volumes that can shape the body within `reach` of a point; the others are too far to matter. */
  around(x: number, y: number, z: number, reach: number): Volume[] {
    return this.volumes.filter(v => Math.hypot(x - v.x, y - v.y, z - v.z) - Math.max(v.rx, v.ry, v.rz) < reach + this.seam);
  }
  /** Signed distance to the fused body, negative inside. */
  smooth(x: number, y: number, z: number, among: readonly Volume[] = this.volumes): number {
    const k = this.seam;
    let d = 1e9;
    for (const v of among) {
      const dx = x - v.x; const dy = y - v.y; const dz = (z - v.z) / v.rz;
      const lx = (dx * v.cos + dy * v.sin) / v.rx; const ly = (-dx * v.sin + dy * v.cos) / v.ry;
      const k0 = Math.sqrt(lx * lx + ly * ly + dz * dz);
      const k1 = Math.sqrt(lx * lx / (v.rx * v.rx) + ly * ly / (v.ry * v.ry) + dz * dz / (v.rz * v.rz));
      const e = k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(v.rx, v.ry, v.rz);
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - h * h * k * .25;
    }
    return d;
  }
  /** The same body with a residue-scale relief. */
  at(x: number, y: number, z: number, among?: readonly Volume[]): number {
    const d = this.smooth(x, y, z, among);
    if (!this.relief || Math.abs(d) > this.relief * 3) return d;
    const bumps = this.bumpsAround(Math.floor(x / RELIEF_CELL), Math.floor(y / RELIEF_CELL), Math.floor(z / RELIEF_CELL));
    let near = 9 * RELIEF_CELL * RELIEF_CELL;
    for (let i = 0; i < bumps.length; i += 3) near = Math.min(near, (bumps[i]! - x) ** 2 + (bumps[i + 1]! - y) ** 2 + (bumps[i + 2]! - z) ** 2);
    return d - this.relief * (1 - Math.min(1, near / (RELIEF_CELL * RELIEF_CELL) * 1.6)) + this.relief * .4;
  }
  private bumpsAround(cx: number, cy: number, cz: number): Float64Array {
    const key = ((cx + 512) * 1024 + cy + 512) * 1024 + cz + 512; let bumps = this.bumps.get(key);
    if (!bumps) {
      this.bumps.set(key, bumps = new Float64Array(81)); let n = 0;
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) for (let l = cz - 1; l <= cz + 1; l++) {
        const seed = i * 17.3 + j * 59.7 + l * 113.9;
        for (const [at, salt] of [[i, 0], [j, 7.7], [l, 3.1]] as const) bumps[n++] = (at + .2 + .6 * hash(seed + salt)) * RELIEF_CELL;
      }
    }
    return bumps;
  }
  lobeAt(x: number, y: number, z: number): number {
    let best = Infinity; let domain = 0;
    for (const v of this.volumes) { const d = Math.hypot(x - v.x, y - v.y, z - v.z) - (v.rx + v.ry) / 2; if (d < best) { best = d; domain = v.domain; } }
    return domain;
  }
  /** Front of the body along the line of sight at (x, y), or 0 where there is none. */
  front(x: number, y: number): number {
    for (let z = this.radius * 1.2; z > -this.radius; z -= 1) if (this.smooth(x, y, z) < 0) return z;
    return 0;
  }
}

/** Grid points per side of the blocks that share a list of volumes. */
const BLOCK = 6;

function surfaceNets(field: Field, cell: number): { positions: number[]; index: number[] } {
  const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
  for (const v of field.volumes) {
    const r = Math.max(v.rx, v.ry) + 5;
    [[v.x, r], [v.y, r], [v.z, v.rz + 5]].forEach(([c, e], i) => { min[i] = Math.min(min[i]!, c! - e!); max[i] = Math.max(max[i]!, c! + e!); });
  }
  const [nx, ny, nz] = min.map((lo, i) => Math.ceil((max[i]! - lo) / cell) + 2) as [number, number, number];
  // Far from every volume there is only outside: whole blocks are skipped, and the rest look at their own volumes.
  const values = new Float32Array(nx * ny * nz).fill(1);
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let bk = 0; bk < nz; bk += BLOCK) for (let bj = 0; bj < ny; bj += BLOCK) for (let bi = 0; bi < nx; bi += BLOCK) {
    const middle = (BLOCK - 1) / 2 * cell; const among = field.around(min[0]! + bi * cell + middle, min[1]! + bj * cell + middle, min[2]! + bk * cell + middle, middle * Math.sqrt(3) + 8);
    if (!among.length) continue;
    for (let k = bk; k < Math.min(nz, bk + BLOCK); k++) for (let j = bj; j < Math.min(ny, bj + BLOCK); j++) for (let i = bi; i < Math.min(nx, bi + BLOCK); i++) values[id(i, j, k)] = field.at(min[0]! + i * cell, min[1]! + j * cell, min[2]! + k * cell, among);
  }
  const vertex = new Int32Array(nx * ny * nz).fill(-1);
  const positions: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let [sx, sy, sz, count] = [0, 0, 0, 0];
    const edge = (a: [number, number, number], b: [number, number, number]) => {
      const [va, vb] = [values[id(i + a[0], j + a[1], k + a[2])]!, values[id(i + b[0], j + b[1], k + b[2])]!];
      if (va < 0 === vb < 0) return;
      const t = va / (va - vb);
      sx += a[0] + (b[0] - a[0]) * t; sy += a[1] + (b[1] - a[1]) * t; sz += a[2] + (b[2] - a[2]) * t; count++;
    };
    for (const u of [0, 1]) for (const w of [0, 1]) { edge([0, u, w], [1, u, w]); edge([u, 0, w], [u, 1, w]); edge([u, w, 0], [u, w, 1]); }
    if (!count) continue;
    vertex[id(i, j, k)] = positions.length / 3;
    positions.push(min[0]! + (i + sx / count) * cell, min[1]! + (j + sy / count) * cell, min[2]! + (k + sz / count) * cell);
  }
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (flip) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = values[id(i, j, k)]! < 0;
    if (inside !== values[id(i + 1, j, k)]! < 0) quad(vertex[id(i, j - 1, k - 1)]!, vertex[id(i, j, k - 1)]!, vertex[id(i, j, k)]!, vertex[id(i, j - 1, k)]!, !inside);
    if (inside !== values[id(i, j + 1, k)]! < 0) quad(vertex[id(i - 1, j, k - 1)]!, vertex[id(i - 1, j, k)]!, vertex[id(i, j, k)]!, vertex[id(i, j, k - 1)]!, !inside);
    if (inside !== values[id(i, j, k + 1)]! < 0) quad(vertex[id(i - 1, j - 1, k)]!, vertex[id(i, j - 1, k)]!, vertex[id(i, j, k)]!, vertex[id(i - 1, j, k)]!, !inside);
  }
  return { positions, index };
}

/** How far out occlusion looks. */
const OCCLUSION = [4, 9, 16];
/** Occlusion by the body itself, baked per vertex: crevices between lobes go darker. */
const occlusion = (field: Field, p: THREE.Vector3, n: THREE.Vector3, among: readonly Volume[]) => {
  let open = 0;
  for (const h of OCCLUSION) open += Math.min(1, Math.max(0, field.smooth(p.x + n.x * h, p.y + n.y * h, p.z + n.z * h, among) / h)) / OCCLUSION.length;
  return open;
};

const gradient = (field: Field, p: THREE.Vector3, detail: boolean, among: readonly Volume[]) => {
  const f = (x: number, y: number, z: number) => detail ? field.at(x, y, z, among) : field.smooth(x, y, z, among); const e = 1;
  return new THREE.Vector3(f(p.x + e, p.y, p.z) - f(p.x - e, p.y, p.z), f(p.x, p.y + e, p.z) - f(p.x, p.y - e, p.z), f(p.x, p.y, p.z + e) - f(p.x, p.y, p.z - e)).normalize();
};

function tint(color: THREE.Color, open: number, lobe: number): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 }; color.getHSL(hsl);
  const shade = .42 + .58 * open;
  return new THREE.Color().setHSL(hsl.h - .018 * (1 - open), Math.min(1, hsl.s * (1.05 + .25 * (1 - open))), Math.min(.92, (hsl.l + (lobe % 3 - 1) * .035) * shade + .02));
}

export interface Body { field: Field; mesh: THREE.BufferGeometry }

/** How many separate pieces a surface has, ignoring specks. A body must be one. */
export function pieces(positions: ArrayLike<number>, index: ArrayLike<number>): number {
  const parent = Array.from({ length: positions.length / 3 }, (_, i) => i);
  const root = (i: number) => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  for (let i = 0; i < index.length; i += 3) { parent[root(index[i]!)] = root(index[i + 1]!); parent[root(index[i + 1]!)] = root(index[i + 2]!); }
  const size = new Map<number, number>(); parent.forEach((_, i) => size.set(root(i), (size.get(root(i)) ?? 0) + 1));
  return [...size.values()].filter(count => count > parent.length * .01).length;
}

/** Mesh the body made of `particles`. Costs tens of milliseconds: keep the result. */
export function proteinBody(particles: readonly ProteinSphere[], radius: number, fill: string, flat: boolean): Body {
  const small = radius < 36;
  const build = (blend: number) => { const field = new Field(particles, radius, flat, small ? 1 : 1.7, blend); return { field, ...surfaceNets(field, small ? 1.7 : 2.3) }; };
  // Lobes that only just meet in 2D can come apart in depth: fuse them harder until the body is one piece.
  let built = build(1);
  for (const blend of [2, 3.5, 5]) { if (pieces(built.positions, built.index) === 1) break; built = build(blend); }
  const { field, positions, index } = built;
  const color = new THREE.Color(fill); const p = new THREE.Vector3();
  const normals: number[] = []; const colors: number[] = [];
  const cube = 14; const near = new Map<string, Volume[]>();
  for (let i = 0; i < positions.length; i += 3) {
    p.set(positions[i]!, positions[i + 1]!, positions[i + 2]!);
    const [cx, cy, cz] = [Math.floor(p.x / cube), Math.floor(p.y / cube), Math.floor(p.z / cube)]; const key = `${cx},${cy},${cz}`; let among = near.get(key);
    if (!among) near.set(key, among = field.around((cx + .5) * cube, (cy + .5) * cube, (cz + .5) * cube, cube * Math.sqrt(3) / 2 + OCCLUSION.at(-1)! * 2));
    const n = gradient(field, p, true, among);
    const c = tint(color, occlusion(field, p, gradient(field, p, false, among), among), field.lobeAt(p.x, p.y, p.z));
    normals.push(n.x, n.y, n.z); colors.push(c.r, c.g, c.b);
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.setIndex(index);
  return { field, mesh };
}
