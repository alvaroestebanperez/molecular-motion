import type { CompiledMechanism } from '@molecular-motion/core';
import {
  buildSvgScene, exportSvg, geometryFrame, interpolateGeometry, mechanismReservation, nucleicLayerMarkup,
  type GeometryFrame, type ProteinActorVisuals,
} from '@molecular-motion/svg';

export interface Clip {
  first: number;
  last: number;
  seconds: number;
  captions: boolean;
  theme: 'dark' | 'light';
}

interface Drawing {
  prefix: string;
  svg: string;
  geometry: GeometryFrame;
}

// Keep one camera for the whole clip, even when a label extends beyond the usual viewBox.
export async function prepare(mechanism: CompiledMechanism, clip: Clip, visuals: ProteinActorVisuals | undefined, signal: AbortSignal) {
  const reservation = mechanismReservation(mechanism);
  const drawings: Drawing[] = [];
  let left = 0, top = 0, right = 0, bottom = 0;
  for (let index = clip.first; index <= clip.last; index++) {
    signal.throwIfAborted();
    const prefix = 'frame' + index;
    const scene = buildSvgScene(mechanism.at(index), { reservation, proteinVisuals: visuals });
    const svg = exportSvg(scene, { idPrefix: prefix, theme: clip.theme, background: false });
    const [x, y, w, h] = svg.match(/viewBox="([^"]+)"/)![1]!.split(' ').map(Number) as [number, number, number, number];
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + w);
    bottom = Math.max(bottom, y + h);
    drawings.push({ prefix, svg, geometry: geometryFrame(scene) });
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  const width = right - left;
  const height = bottom - top;
  return { drawings, camera: { viewBox: [left, top, width, height].join(' '), width, height } };
}

const parse = (drawing: Drawing) => new DOMParser().parseFromString(drawing.svg, 'image/svg+xml').documentElement;
const keyed = (svg: Element) => new Map(Array.from(svg.querySelectorAll<SVGElement>('[data-layer] > [data-key]'),
  node => [node.getAttribute('data-key')!, node]));
const position = (node: SVGElement) => /translate\(([-.\d]+)px,\s*([-.\d]+)px\)/.exec(node.style.transform);
const strands = ['acids', 'pairings', 'joins'] as const;

/** Seek between two settled SVGs without mounting a player or relying on wall-clock CSS transitions. */
export function transition(from: Drawing, to: Drawing) {
  const before = parse(from);
  const svg = parse(to);
  const updates: Array<(t: number) => void> = [];
  // The renderer owns strand geometry, including junction fades and nascent strands.
  const connections = svg.querySelector('[data-layer="connections"]')!;
  const layers = strands.map(name => {
    before.querySelector(`[data-layer="${name}"]`)?.remove();
    svg.querySelector(`[data-layer="${name}"]`)?.remove();
    const group = svg.ownerDocument.createElementNS(svg.namespaceURI, 'g');
    group.setAttribute('class', 'mm-layer');
    group.setAttribute('data-layer', name);
    svg.insertBefore(group, connections);
    return group;
  });
  const previous = keyed(before);
  for (const [key, node] of keyed(svg)) {
    const old = previous.get(key);
    previous.delete(key);
    if (!old) {
      updates.push(t => { node.style.opacity = String(t); });
      continue;
    }
    const a = position(old);
    const b = position(node);
    if (a && b && a[0] !== b[0]) {
      const target = node.style.transform;
      updates.push(t => {
        const x = Number(a[1]) * (1 - t) + Number(b[1]) * t;
        const y = Number(a[2]) * (1 - t) + Number(b[2]) * t;
        node.style.transform = target.replace(b[0], `translate(${x}px,${y}px)`);
      });
    }
    if (!old.querySelector('.mm-chain')) {
      const beads = node.querySelectorAll<SVGElement>('.mm-chain circle');
      beads.forEach((bead, index) => updates.push(t => { bead.style.opacity = String(Math.max(0, Math.min(1, t * beads.length - index))); }));
    }
  }
  // Old actors can still reference their own gradients while fading out.
  svg.prepend(before.querySelector('defs')!);
  for (const old of previous.values()) {
    const layer = old.parentElement?.getAttribute('data-layer');
    if (!layer) continue;
    const target = svg.querySelector(`[data-layer="${layer}"]`);
    if (target) {
      target.prepend(old);
      updates.push(t => { old.style.opacity = String(1 - t); });
    }
  }
  return (progress: number) => {
    const t = 1 - (1 - progress) ** 3;
    const markup = nucleicLayerMarkup(interpolateGeometry(from.geometry, to.geometry, t), to.prefix);
    layers.forEach((group, i) => { group.innerHTML = markup[strands[i]!]; });
    for (const update of updates) update(t);
    return svg.outerHTML;
  };
}

// A single long sample represents the pause at each step. Only movement needs new pixels.
export function* samples(count: number, seconds: number, fps: number) {
  const frames = seconds * fps;
  const moving = Math.round(Math.min(seconds / 2, 0.8) * fps);
  for (let index = 0; index < count; index++) {
    const steps = index === 0 ? 0 : moving;
    for (let i = 0; i <= steps; i++) {
      yield {
        index, progress: i === steps ? 1 : (i + 1) / (steps + 1),
        start: index * frames + i, length: i === steps ? frames - steps : 1,
      };
    }
  }
}
