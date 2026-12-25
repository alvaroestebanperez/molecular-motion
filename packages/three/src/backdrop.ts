import * as THREE from 'three';
import { mix, type SvgScene } from '@molecular-motion/svg';
import { asInk, between, clear, inkMaterial, instanced, solid, type Kit } from './kit';
import { tube } from './tube';

/** How far the bilayer and the regions run on past the figure on each side. */
const OVERSCAN = 380;
const PITCH = 9.6;
const ROWS = 18;
const ROW_DEPTH = 8.4;
const HALF_THICKNESS = 12.5;

/** What stands behind the actors: membranes as lipid bilayers, and the regions of other compartments. */
export class Backdrop {
  readonly group = new THREE.Group();
  /** Lipids at the cut, with the x of each instance, so they can make way for a protein. */
  private front: { meshes: THREE.InstancedMesh[]; x: number[] }[] = [];
  private drawn = ''; private open = '';

  constructor(private readonly kit: Kit) {}

  draw(scene: SvgScene) {
    const key = JSON.stringify([scene.membranes, scene.regions, scene.width, this.kit.dark]); if (key === this.drawn) return;
    this.drawn = key; this.open = ''; this.front = []; clear(this.group);
    for (const membrane of scene.membranes) this.drawMembrane(membrane.y, scene.width);
    for (const region of scene.regions) this.drawRegion(region, scene.width);
  }

  private drawMembrane(y: number, width: number) {
    const { kit } = this; const [head, tail, core] = kit.dark ? ['#c9745f', '#a8764f', '#5a4636'] : ['#e8937c', '#cf9b72', '#f3d9b0'];
    const back: THREE.Matrix4[] = []; const heads: THREE.Matrix4[] = []; const tails: THREE.Matrix4[] = []; const headX: number[] = []; const tailX: number[] = [];
    for (let row = 0; row < ROWS; row++) for (let i = 0; i * PITCH < width + OVERSCAN * 2; i++) for (const side of [-1, 1]) {
      const noise = Math.sin(row * 91.7 + i * 37.3 + side) * .9; const x = -OVERSCAN + i * PITCH + (row % 2) * PITCH / 2 + noise * .5; const z = 13 - row * ROW_DEPTH; const at = y + side * (HALF_THICKNESS + noise * .6);
      const matrix = new THREE.Matrix4().makeScale(4.7, 4.7, 4.7).setPosition(x, -at, z);
      if (z > -14) { heads.push(matrix); headX.push(x); } else back.push(matrix);
      if (row < 2) for (const leg of [-1.9, 1.9]) { tails.push(between({ x: x + leg, y: at, z }, { x: x + leg * 1.2 + noise, y: y + side, z }, 1.15)); tailX.push(x); }
    }
    const far = instanced(kit.pebble, solid({ color: head, roughness: .5 }), back);
    const near = instanced(kit.pebble, solid({ color: head, roughness: .5 }), heads); const outline = asInk(instanced(kit.pebble, inkMaterial(kit.inkOf(head!), .16), heads));
    const legs = instanced(kit.rod, solid({ color: tail }), tails);
    far.receiveShadow = near.receiveShadow = legs.receiveShadow = near.castShadow = legs.castShadow = true;
    const depth = ROWS * ROW_DEPTH - 18;
    const filler = new THREE.Mesh(kit.box, solid({ color: core, roughness: 1 })); filler.scale.set(width + OVERSCAN * 2, HALF_THICKNESS * 2 - 2, depth); filler.position.set(width / 2, -y, -depth / 2 - 7); filler.receiveShadow = true;
    this.front.push({ meshes: [near, outline], x: headX }, { meshes: [legs], x: tailX });
    for (const mesh of [near, outline, legs]) mesh.userData.rest = mesh.instanceMatrix.array.slice();
    this.group.add(far, near, outline, legs, filler);
  }

  private drawRegion(region: SvgScene['regions'][number], width: number) {
    const { kit } = this; const accent = kit.color('--mm-accent'); const depth = -150; const height = region.height + 260; const reach = 600;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width + reach * 2 + 200, height), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: kit.dark ? .12 : .085, depthWrite: false }));
    floor.position.set(width / 2, -(region.y + height / 2), depth);
    const points = Array.from({ length: 120 }, (_, i) => ({ x: -reach + i * (width + reach * 2) / 119, y: region.y, z: depth })); const color = new THREE.Color(mix(accent, kit.dark ? '#0e1422' : '#f5f7fb', .5));
    const edge = new THREE.Mesh(tube(points, points.map(() => color), 2.4), solid({ vertexColors: true }));
    floor.userData.owned = edge.userData.owned = true; this.group.add(floor, edge);
  }

  /** Lipids at the cut make room for whatever crosses the bilayer at `spans`. */
  makeRoom(spans: readonly number[]) {
    const key = spans.map(at => at.toFixed(1)).join(); if (key === this.open) return; this.open = key;
    for (const { meshes, x } of this.front) for (const mesh of meshes) {
      const rest = mesh.userData.rest as Float32Array; const live = mesh.instanceMatrix.array;
      x.forEach((at, index) => { const closed = spans.some(span => Math.abs(span - at) < 10.5); for (let k = 0; k < 12; k++) live[index * 16 + k] = closed ? 0 : rest[index * 16 + k]!; });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  dispose() { clear(this.group); }
}
