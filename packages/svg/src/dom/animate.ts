import { interpolateGeometry, type GeometryFrame } from '../frame';
import { nucleicLayerMarkup } from '../render';

/**
 * Drives the nucleic layers of a rendered figure from one geometry to another (ADR 0001). It knows two
 * frames and a clock: nothing about steps or the actions between them. Each frame is drawn onto the
 * elements already in the document, so a strand that grows is the same `<path>` getting longer.
 */

/** Layers the animator owns while a transition runs; `patchSvg` leaves them alone meanwhile. */
export const NUCLEIC_LAYERS = ['acids', 'pairings', 'joins'] as const;

const SVG_NS = 'http://www.w3.org/2000/svg';
const layerOf = (svg: Element, name: string) => Array.from(svg.children).find(child => child.getAttribute('data-layer') === name);
const signature = (element: Element) => `${element.tagName}|${element.getAttribute('data-key') ?? element.getAttribute('class') ?? ''}`;

/** Make `target`'s children those of `source`, reusing every element that plays the same role. */
function syncChildren(target: Element, source: Element): void {
  const spare = Array.from(target.children);
  let cursor: Element | null = null;
  for (const incoming of Array.from(source.children)) {
    const index = spare.findIndex(candidate => signature(candidate) === signature(incoming));
    let element: Element;
    if (index >= 0) {
      [element] = spare.splice(index, 1) as [Element];
      for (const { name } of Array.from(element.attributes)) if (!incoming.hasAttribute(name)) element.removeAttribute(name);
      for (const { name, value } of Array.from(incoming.attributes)) if (element.getAttribute(name) !== value) element.setAttribute(name, value);
      if (incoming.children.length || element.children.length) syncChildren(element, incoming);
      else if (element.textContent !== incoming.textContent) element.textContent = incoming.textContent;
    } else element = document.importNode(incoming, true);
    const reference: ChildNode | null = cursor ? cursor.nextSibling : target.firstChild;
    if (reference !== element) target.insertBefore(element, reference);
    cursor = element;
  }
  for (const stale of spare) stale.remove();
}

/** Draw a frame onto the nucleic layers of `svg`, in place. */
export function applyGeometryFrame(svg: Element, frame: GeometryFrame, idPrefix: string): void {
  const markup = nucleicLayerMarkup(frame, idPrefix);
  const template = document.createElement('template');
  // Parsed inside an <svg> so the elements are SVG elements.
  template.innerHTML = `<svg xmlns="${SVG_NS}">${NUCLEIC_LAYERS.map(name => `<g class="mm-layer" data-layer="${name}">${markup[name]}</g>`).join('')}</svg>`;
  const parsed = template.content.firstElementChild!;
  for (const name of NUCLEIC_LAYERS) {
    const source = layerOf(parsed, name)!;
    let target = layerOf(svg, name);
    if (!target) {
      // A layer only some steps have (pairings, joins): put it where a clean render has it, right after the
      // nearest nucleic layer that comes before it.
      if (!source.children.length) continue;
      target = document.importNode(source, false);
      const before = NUCLEIC_LAYERS.slice(0, NUCLEIC_LAYERS.indexOf(name)).map(other => layerOf(svg, other)).filter(Boolean).at(-1);
      svg.insertBefore(target, before ? before.nextSibling : svg.firstChild);
    }
    syncChildren(target, source);
  }
}

// ---- Clock ----

export interface Timing { duration: number; ease(t: number): number }

const KEYWORDS: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1], ease: [.25, .1, .25, 1], 'ease-in': [.42, 0, 1, 1], 'ease-out': [0, 0, .58, 1], 'ease-in-out': [.42, 0, .58, 1],
};

/** A CSS `cubic-bezier(x1, y1, x2, y2)` as a function of time. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const curve = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  return t => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let [low, high] = [0, 1];
    for (let round = 0; round < 24; round += 1) { const middle = (low + high) / 2; if (curve(x1, x2, middle) < t) low = middle; else high = middle; }
    return curve(y1, y2, (low + high) / 2);
  };
}

/**
 * How long things take to move and with which easing, read from the stylesheet (the nucleic layer
 * carries the same transition as actors), so strands and proteins start and end together. A duration
 * of 0, as under `prefers-reduced-motion`, means no animation.
 */
export function motionTiming(svg: Element): Timing {
  const layer = layerOf(svg, 'acids');
  const style = layer && typeof window.getComputedStyle === 'function' ? window.getComputedStyle(layer) : undefined;
  const first = (value: string | undefined) => (value ?? '').split(/,(?![^(]*\))/)[0]!.trim();
  const duration = first(style?.transitionDuration);
  const easing = first(style?.transitionTimingFunction);
  const numbers = /cubic-bezier\(([^)]+)\)/.exec(easing)?.[1]?.split(',').map(Number) as [number, number, number, number] | undefined;
  const [x1, y1, x2, y2] = numbers?.length === 4 && numbers.every(Number.isFinite) ? numbers : KEYWORDS[easing] ?? KEYWORDS.linear!;
  return { duration: (duration.endsWith('ms') ? parseFloat(duration) : parseFloat(duration) * 1000) || 0, ease: cubicBezier(x1, y1, x2, y2) };
}

export interface GeometryAnimation {
  /** The frame on screen now: the origin of whatever comes next. */
  frame(): GeometryFrame;
  cancel(): void;
}

/** Animate the nucleic layers from `from` to `to`. `onDone` runs after the last frame, unless cancelled. */
export function animateGeometry(svg: Element, from: GeometryFrame, to: GeometryFrame, idPrefix: string, timing: Timing, onDone: () => void): GeometryAnimation {
  let shown = from;
  let handle = 0;
  let start: number | undefined;
  const tick = (now: number) => {
    start ??= now;
    const t = Math.min(1, (now - start) / timing.duration);
    shown = interpolateGeometry(from, to, timing.ease(t));
    applyGeometryFrame(svg, shown, idPrefix);
    if (t < 1) handle = requestAnimationFrame(tick);
    else onDone();
  };
  handle = requestAnimationFrame(tick);
  return { frame: () => shown, cancel: () => cancelAnimationFrame(handle) };
}

// ---- Camera viewBox animation (ADR 0006 D4) ----

export type ViewBox = readonly [x: number, y: number, width: number, height: number];

const roundBox = (value: number) => Math.round(value * 10) / 10;

export function parseViewBox(value: string | null | undefined): ViewBox | undefined {
  if (!value) return undefined;
  const parts = value.trim().split(/\s+/).map(Number);
  if (parts.length !== 4 || !parts.every(Number.isFinite)) return undefined;
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

export function formatViewBox(box: ViewBox): string {
  return `${roundBox(box[0])} ${roundBox(box[1])} ${roundBox(box[2])} ${roundBox(box[3])}`;
}

export function interpolateViewBox(from: ViewBox, to: ViewBox, t: number): ViewBox {
  return [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
    from[2] + (to[2] - from[2]) * t,
    from[3] + (to[3] - from[3]) * t,
  ];
}

export function viewBoxEqual(a: ViewBox, b: ViewBox): boolean {
  return Math.abs(a[0] - b[0]) < 0.05 && Math.abs(a[1] - b[1]) < 0.05 && Math.abs(a[2] - b[2]) < 0.05 && Math.abs(a[3] - b[3]) < 0.05;
}

export interface ViewBoxAnimation {
  /** The viewBox currently shown on screen: the origin of any interrupting transition. */
  box(): ViewBox;
  cancel(): void;
}

/** Smoothly interpolate an `<svg>` element's `viewBox` from `from` to `to` with `timing`. */
export function animateViewBox(svg: Element, from: ViewBox, to: ViewBox, timing: Timing, onDone: () => void): ViewBoxAnimation {
  let shown: ViewBox = from;
  let handle = 0;
  let start: number | undefined;
  const tick = (now: number) => {
    start ??= now;
    const t = Math.min(1, (now - start) / timing.duration);
    shown = t >= 1 ? to : interpolateViewBox(from, to, timing.ease(t));
    svg.setAttribute('viewBox', formatViewBox(shown));
    if (t < 1) handle = requestAnimationFrame(tick);
    else onDone();
  };
  handle = requestAnimationFrame(tick);
  return { box: () => shown, cancel: () => cancelAnimationFrame(handle) };
}
