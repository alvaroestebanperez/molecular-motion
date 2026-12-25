import * as THREE from 'three';
import { geometryFrame, HELIX, type SvgScene } from '@molecular-motion/svg';
import { balls, clear, type Kit } from './kit';
import { BREAK_HALF_GAP, nucleicGeometry, type P3 } from './strands';

/** Where the strand really stops on each side of a break; empty for other lesions, or when no strand is drawn there. */
export function brokenEnds(scene: SvgScene, lesion: SvgScene['lesions'][number]): P3[] {
  const half = BREAK_HALF_GAP[lesion.type]; const acid = half ? scene.nucleicAcids.find(item => item.id === lesion.target.split('.')[0]) : undefined;
  if (!half || !acid) return [];
  return nucleicGeometry(geometryFrame({ ...scene, nucleicAcids: [acid], pairings: [], joins: [] })).runs
    .flatMap(run => [run.points[0]!, run.points.at(-1)!]).filter(p => Math.abs(Math.abs(p.x - lesion.x) - half) < 1);
}

/** Lesions, occupied footprints and dotted relations. */
export function drawMarks(kit: Kit, group: THREE.Group, scene: SvgScene) {
  clear(group); const alert = kit.color('--mm-alert');
  for (const lesion of scene.lesions) {
    const mark = kit.glow(alert, lesion.type === 'double-strand-break' ? 120 : 92, .6); mark.position.set(lesion.x, -lesion.y, -HELIX.amplitude - 8); group.add(mark);
    balls(kit, group, brokenEnds(scene, lesion).map(p => ({ ...p, r: 6.6, color: alert })));
  }
  for (const mark of scene.footprints) {
    const box = new THREE.Mesh(kit.box, new THREE.MeshBasicMaterial({ color: mark.color, transparent: true, opacity: .16, depthWrite: false }));
    box.scale.set(mark.width, mark.height, HELIX.amplitude * 2 + 14); box.position.set(mark.x + mark.width / 2, -(mark.y + mark.height / 2), 0); group.add(box);
  }
  for (const { from, to } of scene.connections.filter(item => item.kind === 'relation')) {
    const count = Math.max(2, Math.floor(Math.hypot(to.x - from.x, to.y - from.y) / 9)); const at = (i: number) => i / (count - 1);
    balls(kit, group, Array.from({ length: count }, (_, i) => ({ x: from.x + (to.x - from.x) * at(i), y: from.y + (to.y - from.y) * at(i), z: 0, r: 1.8, color: kit.color('--mm-muted') })), .3);
  }
}
