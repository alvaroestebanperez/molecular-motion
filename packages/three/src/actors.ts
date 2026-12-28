import * as THREE from 'three';
import { actorChainGeometry, actorParticles, actorRepeatedMarker, mix, MOLECULE_ACTOR_SCALE, moleculeTopology, smallMoleculeGeometry, type SceneActor } from '@molecular-motion/svg';
import { asInk, balls, between, inkMaterial, instanced, solid, type Kit } from './kit';
import type { P3 } from './strands';
import { proteinBody, volumes, type Body } from './surface';

/** Size of an actor that is announced but not present yet, against its real size. */
const GHOST_SCALE = .62;
const ELEMENTS: Record<string, string> = { c: '#8d99ad', n: '#4f84d4', o: '#e75d67', p: '#eaaa38', h: '#dfe5ee' };

/** An actor in its own frame, centred on the origin. */
export function drawActor(kit: Kit, actor: SceneActor): THREE.Group {
  const group = new THREE.Group(); const body = new THREE.Group(); group.add(body);
  if (actor.mirrored) body.scale.x = -1;
  if (actor.ghost) body.scale.multiplyScalar(GHOST_SCALE);
  const fill = actor.activity === 'inhibited' ? mix(actor.color, '#8a93a3', .45) : actor.color;
  let shape: Body | undefined;
  if (actor.type === 'molecule') drawMolecule(kit, actor, body); else drawBody(kit, shape = kit.body(actor, fill), fill, body);
  const front = (x: number, y: number) => shape?.field.front(x, -y) ?? 0;
  // Active actors glow in their own colour and inhibited ones in red, as in the SVG.
  if (actor.activity === 'active' || actor.activity === 'inhibited') {
    const halo = kit.glow(actor.activity === 'active' ? actor.color : '#e5484d', actor.radius * 3.4, kit.dark ? .42 : .5); halo.position.z = -actor.radius; group.add(halo);
  }
  if (actor.chain) drawChain(kit, actor, group);
  for (const tag of actor.tags ?? []) drawTag(kit, group, { x: tag.x, y: tag.y, z: front(tag.x, tag.y) }, tag.r + 1, tag.fill, tag.label);
  // A state shown by a tag at its residue is not repeated as a badge.
  const tagged = new Set((actor.tags ?? []).map(tag => tag.id));
  actor.badges.filter(badge => !tagged.has(badge.id)).forEach((badge, index) => {
    const angle = -2.4 + index * .5; const [x, y] = [Math.cos(angle) * actor.radius * .8, Math.sin(angle) * actor.radius * .8];
    drawTag(kit, group, { x, y, z: Math.max(0, front(x, y)) }, 8, '#f7c85c', badge.label);
  });
  return group;
}

/** Show `group` at opacity `alpha`. */
export function fade(group: THREE.Group, alpha: number, ghost: boolean) {
  group.traverse(child => {
    if (child instanceof THREE.Sprite) { child.material.opacity = (child.userData.opacity ?? 1) * (ghost ? 0 : alpha); return; }
    if (!(child instanceof THREE.Mesh)) return;
    const material = child.material as THREE.Material; const ink = child.userData.ink === true; const transparent = alpha < .995;
    // An opaque material is compiled without alpha, so the switch needs another program.
    if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; }
    material.opacity = alpha; child.castShadow = !ink && alpha > .6; child.visible = !ink || alpha > .5;
  });
}

/** Apply or clear a subtle visual highlight on a selected actor's 3D group. */
export function highlightActor(kit: Kit, group: THREE.Group, actor: SceneActor, selected: boolean) {
  const active = selected && !actor.ghost;
  const previous = group.children.filter(child => child.userData.selection === true);
  for (const child of previous) {
    group.remove(child);
    if (child instanceof THREE.Sprite) child.material.dispose();
  }
  group.traverse(child => {
    if (!(child instanceof THREE.Mesh) || child.userData.ink === true) return;
    const material = child.material;
    if (!(material instanceof THREE.MeshStandardMaterial)) return;
    if (active) {
      material.emissive.set(actor.color);
      material.emissiveIntensity = kit.dark ? .26 : .18;
    } else {
      material.emissive.set(0x000000);
      material.emissiveIntensity = 0;
    }
  });
  if (active) {
    const halo = kit.glow(kit.dark ? '#6ea0ff' : '#2563eb', Math.max(actor.radius * 3.6, 56), kit.dark ? .48 : .38);
    halo.position.z = -actor.radius * .9;
    halo.userData.selection = true;
    group.add(halo);
  }
}

function drawBody(kit: Kit, shape: Body, fill: string, group: THREE.Group) {
  const mesh = new THREE.Mesh(shape.mesh, solid({ vertexColors: true, roughness: .55 })); mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh, asInk(new THREE.Mesh(shape.mesh, inkMaterial(kit.inkOf(fill), 1.15))));
}
function sticks(kit: Kit, group: THREE.Group, links: readonly (readonly [P3, P3])[], thickness: number, color: string) {
  if (links.length) group.add(instanced(kit.rod, solid({ color }), links.map(([a, b]) => between(a, b, thickness))));
}

function drawMolecule(kit: Kit, actor: SceneActor, group: THREE.Group) {
  const topology = moleculeTopology(actor.molecule);
  if (topology && topology.kind !== 'ion') {
    const { atoms, bonds } = smallMoleculeGeometry(topology, MOLECULE_ACTOR_SCALE);
    // The glyph is flat; a little depth per atom keeps it from vanishing edge-on. Bonds follow their atoms.
    const depth = atoms.map((_, index) => Math.sin(index * 2.4) * 1.6);
    const lift = (p: { x: number; y: number }): P3 => ({ ...p, z: depth[atoms.findIndex(atom => Math.hypot(atom.x - p.x, atom.y - p.y) < .5)] ?? 0 });
    sticks(kit, group, bonds.map(([a, b]) => [lift(a), lift(b)]), 1, '#9aa6b8');
    balls(kit, group, atoms.map((atom, index) => ({ x: atom.x, y: atom.y, z: depth[index]!, r: atom.r * 1.45, color: ELEMENTS[atom.element ?? 'c']! })), .5);
    return;
  }
  const atoms = actorParticles(actor.actor, 'molecule', actor.radius, actor.molecule).map((atom, index) => ({ x: atom.x, y: atom.y, z: topology ? 0 : Math.sin(index * 1.9) * actor.radius * .3, r: atom.r * 1.12, color: actor.color }));
  sticks(kit, group, atoms.slice(1).map((atom, index) => [atoms[index]!, atom]), 3, mix(actor.color, '#333c50', .3)); balls(kit, group, atoms);
}

function drawChain(kit: Kit, actor: SceneActor, group: THREE.Group) {
  const repeated = actorRepeatedMarker(actor); const { beads, links } = actorChainGeometry(actor);
  const color = repeated?.profile.fill ?? kit.color('--mm-chain'); const depth = (x: number, y: number) => Math.sin(Math.hypot(x, y) / 21) * 7;
  const at = (p: { x: number; y: number }): P3 => ({ x: p.x, y: p.y, z: depth(p.x, p.y) });
  sticks(kit, group, links.map(([a, b]) => [at(a), at(b)]), 1.9, mix(color, '#ffffff', .15));
  if (repeated?.profile.marker !== 'protein-surface') { balls(kit, group, beads.map(bead => ({ ...at(bead), r: bead.r, color }))); return; }
  const [first] = repeated.units; const { profile } = repeated;
  if (!first) return;
  const unit = repeated.particles.slice(0, repeated.particles.length / repeated.units.length).map(p => ({ ...p, x: p.x - first.x, y: p.y - first.y }));
  const shape = kit.remember(['unit', profile.seed, profile.radius, color], () => proteinBody(unit, profile.radius, color, true));
  for (const place of repeated.units) { const part = new THREE.Group(); part.position.set(place.x, -place.y, depth(place.x, place.y)); drawBody(kit, shape, color, part); group.add(part); }
}

function drawTag(kit: Kit, group: THREE.Group, at: P3, r: number, color: string, text: string) {
  balls(kit, group, [{ x: at.x, y: at.y, z: at.z + r * .55, r, color }]);
  const letter = kit.letter(text, r * 1.75); letter.position.set(at.x, -at.y, at.z + r * 1.75); group.add(letter);
}

/** A sphere in the frame of what it belongs to, three.js axes. */
export interface LocalDisc { x: number; y: number; z: number; r: number }

/** The body as spheres, for the label layout. Long ellipses become a row of them, so none reaches past the shape. */
export function bodyDiscs(actor: SceneActor): LocalDisc[] {
  const scale = actor.ghost ? GHOST_SCALE : 1; const flip = actor.mirrored ? -1 : 1;
  const particles = actorParticles(actor.actor, actor.type, actor.radius, actor.molecule, actor.visual, actor.membrane);
  // The depth the mesh gives each lobe, so an arrow still meets it when the figure is turned.
  const depth = actor.type === 'molecule' ? [] : volumes(particles, actor.radius, !!actor.membrane).map(volume => volume.z);
  return particles.flatMap((p, index) => {
    const [major, minor, turn] = p.rx >= p.ry ? [p.rx, p.ry, p.rotation] : [p.ry, p.rx, p.rotation + 90];
    const count = Math.max(1, Math.ceil((major - minor) / minor * 1.5) + 1); const angle = turn * Math.PI / 180;
    return Array.from({ length: count }, (_, i) => {
      const along = count === 1 ? 0 : (i / (count - 1) * 2 - 1) * (major - minor);
      return { x: (p.x + Math.cos(angle) * along) * scale * flip, y: -(p.y + Math.sin(angle) * along) * scale, z: (depth[index] ?? 0) * scale, r: minor * scale };
    });
  });
}
export const chainDiscs = (actor: SceneActor): LocalDisc[] => actorChainGeometry(actor).beads.map(p => ({ x: p.x, y: -p.y, z: 0, r: p.r }));
