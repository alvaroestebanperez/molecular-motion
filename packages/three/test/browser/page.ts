/// <reference lib="dom" />
// Runs in Chrome, bundled by scripts/browser-check-three.mjs: looks at the meshes and labels as drawn.
import * as THREE from 'three';
import { compileMechanism } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';
import { buildSvgScene, mechanismReservation, type SvgScene } from '@molecular-motion/svg';
import type { P2 } from '../../src/callouts';
import { ThreeStage, type ThreeStageOptions } from '../../src/index';
import { pieces } from '../../src/surface';

declare const EXAMPLES: Record<string, string>;
const scenes: Record<string, SvgScene[]> = Object.fromEntries(Object.entries(EXAMPLES).map(([name, source]) => {
  const mechanism = compileMechanism(parseMechanism(source)); const reservation = mechanismReservation(mechanism);
  return [name, Array.from({ length: mechanism.length }, (_, step) => buildSvgScene(mechanism.at(step), { reservation }))];
}));
const all = Object.entries(scenes).flatMap(([name, list]) => list.map((scene, step) => ({ name: `${name} ${step + 1}`, scene })));
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const frame = () => new Promise<number>(requestAnimationFrame);

function open(width: number, height: number, options?: ThreeStageOptions) {
  document.body.innerHTML = `<div id="host" style="width:${width}px;height:${height}px"></div>`;
  return new ThreeStage(document.getElementById('host')!, options);
}

/** What is wrong with the figure on show, found by casting rays at its meshes rather than from the circles the layout works with. */
function audit(stage: ThreeStage): { arrows: number; issues: string[] } {
  const { clientWidth: width, clientHeight: height } = stage.element; const placed = stage['placed']; const { callouts } = stage['labels']; const issues: string[] = [];
  stage['world'].updateMatrixWorld(); const ray = new THREE.Raycaster();
  const meshes = new Map([...placed].map(([id, { group }]) => { const list: THREE.Mesh[] = []; group.traverse(child => { if (child instanceof THREE.Mesh && !child.userData.ink) list.push(child); }); return [id, list]; }));
  const hits = (p: P2, ids: Iterable<string>) => { ray.setFromCamera(new THREE.Vector2(p.x / width * 2 - 1, 1 - p.y / height * 2), stage['camera']); return [...ids].some(id => ray.intersectObjects(meshes.get(id) ?? [], false).length > 0); };
  const solid = [...placed.values()].filter(({ actor }) => !actor.ghost).map(({ actor }) => actor.id);
  const bounds = stage.element.getBoundingClientRect(); const rects = callouts.map(item => item.element.getBoundingClientRect());
  let arrows = 0;
  callouts.forEach((item, index) => {
    const rect = rects[index]!; const say = (what: string) => issues.push(`${item.key}: ${what}`);
    if (rect.left < bounds.left || rect.right > bounds.right || rect.top < bounds.top || rect.bottom > bounds.bottom) say('label out of frame');
    rects.slice(index + 1).forEach((other, offset) => { if (rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top) say(`label over ${callouts[index + 1 + offset]!.key}`); });
    const centre = { x: rect.left - bounds.left + rect.width / 2, y: rect.top - bounds.top + rect.height / 2 };
    if (!item.plain && [-.45, 0, .45].some(t => hits({ x: centre.x + rect.width * t, y: centre.y }, solid))) say('label on a body');
    if (!item.paths) return;
    arrows++; if (!item.tip) { say('no arrow'); return; }
    const { line } = item.paths; const length = line.getTotalLength(); const own = item.source.flatMap(source => source.id ?? []);
    const [a, b] = [line.getPointAtLength(Math.max(0, length - 4)), item.tip]; const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    if (own.length && ![2, 4, 6].some(px => hits({ x: b.x + (b.x - a.x) / d * px, y: b.y + (b.y - a.y) / d * px }, own))) say('tip misses its body');
    const foreign = solid.filter(id => !own.includes(id));
    if (foreign.length && [.15, .35, .55, .75, .95].some(t => hits(line.getPointAtLength(length * t), foreign))) say('arrow crosses another body');
  });
  return { arrows, issues };
}

const checks = {
  /** Every step of every example, from one angle. */
  arrows(width: number, height: number, azimuth: number) {
    const stage = open(width, height, { drift: false }); let arrows = 0; const issues: string[] = [];
    for (const { name, scene } of all) {
      stage.show(scene, { animate: false }); if (azimuth) { stage['turnTo'](azimuth, .15); stage['solveLabels'](true); } stage['draw']();
      const found = audit(stage); arrows += found.arrows; issues.push(...found.issues.map(issue => `${name}: ${issue}`));
    }
    stage.dispose(); return { arrows, issues };
  },
  /** Walk an example with its transitions, twice: frames keep their pace, and the second walk leaves nothing behind. */
  async motion(name: string) {
    const stage = open(728, 440); const { info } = stage['renderer']; const list = scenes[name]!; const issues: string[] = []; const gaps: number[] = []; const shows: number[] = []; const memory: number[] = [];
    for (let walk = 0; walk < 2; walk++) for (const scene of [...list, list[0]!]) {
      const start = performance.now(); stage.show(scene); shows.push(performance.now() - start);
      let last = await frame(); for (const until = last + (walk ? 1080 : 120); last < until;) { const now = await frame(); gaps.push(now - last); last = now; }
      if (scene === list[0] && stage['placed'].size !== scene.actors.length) { await wait(900); if (stage['placed'].size !== scene.actors.length) issues.push('actors of another step stayed'); }
      memory.push(info.memory.geometries);
    }
    if (memory.at(-1)! > memory[list.length]! + 2) issues.push(`shapes in GPU memory grew from ${memory[list.length]} to ${memory.at(-1)}`);
    // three keeps one square for all sprites, which is not the stage's to free.
    stage.dispose(); new THREE.Sprite().geometry.dispose(); if (info.memory.geometries || info.memory.textures > 1) issues.push(`dispose left ${info.memory.geometries} shapes and ${info.memory.textures} textures`);
    if (document.querySelector('.mm-three')) issues.push('dispose left the element');
    gaps.sort((a, b) => a - b); shows.sort((a, b) => a - b);
    return { issues, median: gaps[gaps.length >> 1]!, p95: gaps[Math.floor(gaps.length * .95)]!, slowestShow: shows.at(-1)! };
  },
  async behaviour() {
    const issues: string[] = []; const expect = (ok: boolean, what: string) => { if (!ok) issues.push(what); }; const { scene } = all[2]!;
    const stage = open(728, 440, { drift: false }); const { info } = stage['renderer'];
    stage.show(scene); await wait(400); const before = info.render.frame; await wait(400);
    expect(before > 0, 'nothing was drawn'); expect(info.render.frame === before, `redrawn ${info.render.frame - before} times at rest without drift`);
    expect(stage.element.getAttribute('role') === 'img' && !!stage.element.getAttribute('aria-label')?.includes(scene.title), 'no accessible name');
    const dark = () => stage.element.classList.contains('mm-three--dark');
    expect(!dark(), 'dark on a light page'); document.documentElement.dataset.theme = 'dark'; await wait(50); expect(dark(), 'did not follow data-theme');
    stage.setTheme('light'); expect(!dark(), 'theme light not honoured'); delete document.documentElement.dataset.theme;
    stage['turnTo'](.8, .15); stage.resetView(); expect(Math.abs(stage['controls'].getAzimuthalAngle()) < .01, 'resetView kept the angle');
    const host = document.getElementById('host')!; host.style.width = '360px'; await wait(100); expect(stage.element.querySelector('canvas')!.clientWidth === 360, 'did not resize');
    host.style.height = 'auto'; await wait(100); expect(Math.abs(stage.element.clientHeight - 360 * 9 / 16) < 2, `no height of its own: ${stage.element.clientHeight}`);
    stage.dispose(); return { issues };
  },
  show(name: string, step: number, width: number, height: number, options: ThreeStageOptions = {}, azimuth = 0) {
    const stage = open(width, height, { drift: false, ...options }); stage.show(scenes[name]![step]!, { animate: false }); if (azimuth) { stage['turnTo'](azimuth, .15); stage['solveLabels'](true); }
  },
  names: Object.keys(scenes),
};
Object.assign(window, { checks });
