import * as THREE from 'three';
import { HELIX, mix } from '@molecular-motion/svg';
import { asInk, inkMaterial, solid, type Kit } from './kit';
import type { NucleicGeometry } from './strands';
import { tube } from './tube';

/** The nucleic acids of the figure. `draw` runs on every frame of a transition, so materials outlive it. */
export class NucleicMesh {
  readonly group = new THREE.Group();
  private readonly strand = solid({ vertexColors: true, roughness: .45 });
  private readonly plate = solid({ roughness: .75 });
  private readonly ink = inkMaterial('#000000', .9);
  /** One per strand that is part way through appearing. */
  private readonly faint: THREE.MeshStandardMaterial[] = [];
  private readonly tubes = new THREE.Group();
  private slabs?: THREE.InstancedMesh;

  constructor(private readonly kit: Kit) { this.group.add(this.tubes); }

  draw(geometry: NucleicGeometry) {
    const { kit } = this; const dna = kit.color('--mm-dna');
    const pairOf = (hex: string): [THREE.Color, THREE.Color] => {
      const base = kit.dark ? hex : mix(hex, '#ffffff', .1);
      return [new THREE.Color(base), new THREE.Color(mix(base, kit.dark ? '#c9d6ff' : '#b9c8f2', .58))];
    };
    const base = kit.dark ? dna : mix(dna, '#ffffff', .1);
    // Colour follows strand identity and molecule origin (ADR 0005 D2), not which strand happens to be in front.
    const strands = pairOf(dna);
    const originColor = (hex: string | undefined, strand: 0 | 1) => hex ? pairOf(hex)[strand]! : strands[strand]!;
    const fresh = new THREE.Color(kit.color('--mm-dna-new')); const alert = new THREE.Color(kit.color('--mm-alert')); const pale = new THREE.Color(kit.dark ? '#9db0e6' : '#ffffff');
    this.ink.color.set(kit.inkOf(base));
    this.clearTubes();
    let faint = 0;
    for (const run of geometry.runs) {
      if (run.points.length < 2) continue;
      const startColor = originColor(run.color, run.strand);
      const finishColor = 'endColor' in run ? originColor(run.endColor, run.strand) : startColor;
      const dual = 'endColor' in run;
      const last = run.points.length - 1;
      const colors = run.nascent.map((is, index) => is ? fresh : dual ? startColor.clone().lerp(finishColor, index / Math.max(1, last)) : startColor);
      const shape = tube(run.points, colors, HELIX.tube / 2); const opacity = run.opacity ?? 1;
      let material = this.strand;
      if (opacity < 1) { material = this.faint[faint++] ??= solid({ vertexColors: true, roughness: .45, transparent: true }); material.opacity = opacity; }
      const mesh = new THREE.Mesh(shape, material); mesh.castShadow = mesh.receiveShadow = true;
      const outline = asInk(new THREE.Mesh(shape, this.ink)); outline.visible = opacity >= 1; mesh.frustumCulled = outline.frustumCulled = false;
      this.tubes.add(mesh, outline);
    }
    const plates = geometry.slabs.flatMap(slab => {
      const from = new THREE.Vector3(slab.from.x, -slab.from.y, slab.from.z); const to = new THREE.Vector3(slab.to.x, -slab.to.y, slab.to.z);
      const along = to.clone().sub(from); const length = along.length(); if (length < 3) return []; along.normalize();
      // Base pairs are flat plates across the axis: thin along the helix, wide around it.
      const thin = new THREE.Vector3(1, 0, 0).addScaledVector(along, -along.x).normalize(); const wide = thin.clone().cross(along);
      const matrix = new THREE.Matrix4().makeBasis(thin.multiplyScalar(4), along.multiplyScalar(length - .7), wide.multiplyScalar(9.5)).setPosition(from.add(to).multiplyScalar(.5));
      return [{ matrix, color: slab.damaged ? alert : (slab.nascent ? fresh : originColor(slab.color, slab.strand)).clone().lerp(pale, kit.dark ? .18 : .5) }];
    });
    const mesh = this.slabsFor(plates.length);
    plates.forEach(({ matrix, color }, index) => { mesh.setMatrixAt(index, matrix); mesh.setColorAt(index, color); });
    mesh.count = plates.length; mesh.visible = plates.length > 0; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private slabsFor(count: number): THREE.InstancedMesh {
    if (this.slabs && this.slabs.instanceMatrix.count >= count) return this.slabs;
    if (this.slabs) { this.group.remove(this.slabs); this.slabs.dispose(); }
    const mesh = this.slabs = new THREE.InstancedMesh(this.kit.box, this.plate, Math.max(64, Math.ceil(count * 1.5)));
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.group.add(mesh);
    return mesh;
  }
  private clearTubes() {
    // A strand and its outline share one shape.
    for (const child of this.tubes.children) if (!child.userData.ink) (child as THREE.Mesh).geometry.dispose();
    this.tubes.clear();
  }
  dispose() { this.clearTubes(); this.slabs?.dispose(); for (const material of [this.strand, this.plate, this.ink, ...this.faint]) material.dispose(); }
}
