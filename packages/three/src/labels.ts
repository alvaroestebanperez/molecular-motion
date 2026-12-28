import * as THREE from 'three';
import { areaLabels, calloutText, geometryFrame, LESION_LABELS, type SceneActor, type SvgScene } from '@molecular-motion/svg';
import { bodyDiscs, chainDiscs, type LocalDisc } from './actors';
import { aim, arrow, place, type Callout, type Disc, type P2 } from './callouts';
import { brokenEnds } from './marks';
import { nucleicGeometry } from './strands';

/** Where an actor is drawn now, and where the running step takes it. */
export interface Whereabouts { group: THREE.Object3D; at: THREE.Vector3; to: THREE.Vector3 }
/** Spheres that belong together; with `id` they move with that actor. */
interface Source { id?: string; owner: string; discs: LocalDisc[]; faint?: boolean }
/** Text with a fixed place: strand ends and compartment names. */
interface Fixed { element: HTMLElement; anchor: THREE.Vector3; align: 'start' | 'middle'; size: Size; pin?: 'left' | 'right'; clampY?: boolean }
interface Size { w: number; h: number }
/** Text the solver places beside its body, usually with an arrow. Offsets are from the body's anchor, so labels travel with it. */
interface PlacedCallout {
  key: string; element: HTMLElement; source: Source[]; pill: boolean; bowed: boolean; plain: boolean; size: Size;
  offset: P2; goal: P2; before?: P2; target: number; tip?: P2; paths?: Record<'halo' | 'line' | 'head', SVGPathElement>;
}

const at = (x: number, y: number, z = 0) => new THREE.Vector3(x, -y, z);

/** Labels are HTML over the canvas, so their text stays crisp at any size and follows the page's font. */
export class LabelLayer {
  readonly element = document.createElement('div');
  readonly callouts: PlacedCallout[] = [];
  private readonly leaders = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly discCache = new Map<string, LocalDisc[]>();
  private fixed: Fixed[] = []; private bodies: Source[] = [];
  /** Points along everything flat that a label should not cover: strands, base pairs and lipids. */
  private strands: THREE.Vector3[] = [];
  private selectedActor: string | null = null;
  private width = 0; private height = 0;

  constructor(private readonly placed: ReadonlyMap<string, Whereabouts>) {
    this.element.className = 'mm-three__labels'; this.element.setAttribute('aria-hidden', 'true'); this.leaders.setAttribute('class', 'mm-three__leaders');
    this.element.append(this.leaders);
  }

  set shown(opacity: number) { this.element.style.setProperty('--shown', opacity.toFixed(3)); }

  /** Make the labels of `scene`. They have no place until `solve`. */
  draw(scene: SvgScene) {
    const before = new Map(this.callouts.map(item => [item.key, item.offset]));
    this.fixed = []; this.callouts.length = 0; this.leaders.replaceChildren(); this.element.replaceChildren(this.leaders);
    this.bodies = scene.actors.flatMap(actor => [
      { id: actor.id, owner: actor.actor, discs: this.discsOfBody(actor), ...(actor.ghost && { faint: true }) },
      ...(actor.chain && !actor.ghost ? [{ id: actor.id, owner: `${actor.actor}:chain`, discs: chainDiscs(actor) }] : []),
    ]);
    for (const area of areaLabels(scene)) this.fix(this.tag(['area', area.role], area.text), at(area.x, area.y - 4), { align: 'start', pin: 'left', clampY: true });
    this.drawEnds(scene);
    this.strands.push(...scene.membranes.flatMap(membrane => Array.from({ length: Math.ceil(scene.width / 14) }, (_, i) => [-12, 0, 12].map(dy => at(i * 14, membrane.y + dy))).flat()));

    const add = (
      key: string,
      kind: 'pill' | 'alert' | 'chain' | 'annotation-note' | 'annotation-alert',
      text: string,
      source: Source[],
      options: { color?: string; plain?: boolean; dataTarget?: string } = {},
    ) => {
      const plain = options.plain ?? false;
      const isAnnotation = kind === 'annotation-note' || kind === 'annotation-alert';
      const classes = isAnnotation ? ['annotation', kind] : plain ? [kind, 'ghost'] : [kind];
      const element = this.tag(classes, text);
      if (options.color) element.style.setProperty('--actor', options.color);
      if (options.dataTarget) element.dataset.target = options.dataTarget;
      if (isAnnotation) element.dataset.annotation = key.replace(/^annotation:/, '');
      this.callouts.push({
        key, element, source, plain, pill: kind === 'pill', bowed: kind === 'pill' || isAnnotation, size: { w: 0, h: 0 }, offset: { x: 0, y: 0 }, goal: { x: 0, y: 0 }, target: -1, before: before.get(key),
        ...(!plain && { paths: { halo: this.path('mm-three__halo'), line: this.path(`mm-three__line mm-three__line--${kind}`), head: this.path(`mm-three__head mm-three__head--${kind}`) } }),
      });
    };
    for (const lesion of scene.lesions) {
      const ends = brokenEnds(scene, lesion);
      add(`lesion:${lesion.target}`, 'alert', LESION_LABELS[lesion.type], [{ owner: 'lesion', discs: ends.length ? ends.map(p => ({ x: p.x, y: -p.y, z: p.z, r: 7 })) : [{ x: lesion.x, y: -lesion.y, z: 0, r: 9 }] }]);
    }
    for (const actor of scene.actors) {
      if (actor.group?.lead !== false) {
        // One label for all visible copies: its arrow may point at whichever is easiest to reach.
        const members = scene.actors.filter(item => item === actor || actor.group && item.actor === actor.actor && item.ghost === actor.ghost && item.group);
        add(`actor:${actor.id}`, 'pill', calloutText(actor), members.map(item => ({ id: item.id, owner: item.actor, discs: this.discsOfBody(item) })), { color: actor.color, plain: actor.ghost });
      }
      if (actor.chain && !actor.ghost) add(`chain:${actor.id}`, 'chain', actor.chain.label, [{ id: actor.id, owner: `${actor.actor}:chain`, discs: chainDiscs(actor) }]);
    }
    for (const annotation of scene.annotations ?? []) {
      const [actorId, siteId] = annotation.target.split('.');
      const actor = scene.actors.find(item => item.id === actorId);
      const source: Source[] = actor
        ? [{
            id: actor.id,
            owner: actor.actor,
            discs: siteId
              ? [{ x: annotation.anchor.x - actor.x, y: -(annotation.anchor.y - actor.y), z: 0, r: 8 }]
              : this.discsOfBody(actor),
          }]
        : [{ owner: `annotation:${annotation.key}`, discs: [{ x: annotation.anchor.x, y: -annotation.anchor.y, z: 0, r: 9 }] }];
      add(
        `annotation:${annotation.key}`,
        annotation.emphasis === 'alert' ? 'annotation-alert' : 'annotation-note',
        annotation.text,
        source,
        { dataTarget: annotation.target },
      );
    }
    this.applySelected();
    this.measure();
  }

  /** Highlight the label and leader of `actorId`, or clear the highlight with `null`. */
  setSelected(actorId: string | null) {
    this.selectedActor = actorId;
    this.applySelected();
  }

  /** Return the non-ghost actor id whose pill label covers `(clientX, clientY)`, if any. */
  actorAt(clientX: number, clientY: number): string | null {
    for (const item of this.callouts) {
      if (!item.pill || item.plain) continue;
      const rect = item.element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return item.source[0]?.id ?? null;
      }
    }
    return null;
  }

  private applySelected() {
    for (const item of this.callouts) {
      const selected = item.pill && !item.plain && this.selectedActor !== null && item.source.some(source => source.id === this.selectedActor);
      item.element.classList.toggle('mm-three__tag--selected', selected);
      if (item.paths) {
        item.paths.line.classList.toggle('mm-three__line--selected', selected);
        item.paths.head.classList.toggle('mm-three__head--selected', selected);
      }
    }
  }

  private drawEnds(scene: SvgScene) {
    const geometry = nucleicGeometry(geometryFrame(scene));
    this.strands = geometry.runs.flatMap(run => run.points.filter((_, index) => index % 3 === 0).map(p => at(p.x, p.y, p.z)));
    // Between two paired strands is still inside the molecule.
    for (const { from, to } of geometry.slabs) this.strands.push(at((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2), at(to.x, to.y, to.z));
    const covered = (x: number, y: number) => scene.actors.some(actor => !actor.ghost && Math.hypot(actor.x - x, actor.y - y) < actor.radius + 6);
    for (const { x, y: lane, text, edge } of geometry.ends) {
      let y = lane;
      // An inner label moves to the other side of its strand when a body lies on it, and goes when both sides are taken.
      if (!edge && covered(x, y)) {
        const [acid] = [...scene.nucleicAcids].sort((a, b) => Math.abs(a.y - lane) - Math.abs(b.y - lane)); if (acid) y = acid.y + (lane < acid.y ? 8 : -8);
        if (covered(x, y)) continue;
      }
      this.fix(this.tag(['end'], text), at(x, y), { align: 'middle', ...(edge && { pin: edge < 0 ? 'left' : 'right' }) });
    }
  }
  private fix(element: HTMLElement, anchor: THREE.Vector3, options: Pick<Fixed, 'align' | 'pin' | 'clampY'>) { this.fixed.push({ element, anchor, size: { w: 0, h: 0 }, ...options }); }
  private tag(kinds: string[], text: string): HTMLElement {
    const element = document.createElement('span'); element.className = ['mm-three__tag', ...kinds.map(kind => `mm-three__tag--${kind}`)].join(' '); element.textContent = text;
    this.element.append(element); return element;
  }
  private path(name: string): SVGPathElement {
    const element = document.createElementNS('http://www.w3.org/2000/svg', 'path'); element.setAttribute('class', name); this.leaders.append(element); return element;
  }
  private discsOfBody(actor: SceneActor): LocalDisc[] {
    const key = JSON.stringify([actor.actor, actor.type, actor.radius, actor.molecule, actor.visual, actor.membrane, actor.mirrored, actor.ghost]); let discs = this.discCache.get(key);
    if (!discs) this.discCache.set(key, discs = bodyDiscs(actor));
    return discs;
  }

  /** The figure changed size, and with it perhaps the size of the text. */
  resize(width: number, height: number) { this.width = width; this.height = height; this.measure(); }
  private measure() { for (const { element, size } of [...this.fixed, ...this.callouts]) { size.w = element.offsetWidth; size.h = element.offsetHeight; } for (const item of this.callouts) if (!item.bowed) item.size.w += 8; }

  private screen(camera: THREE.Camera) {
    const v = new THREE.Vector3();
    return (p: THREE.Vector3): P2 => { v.copy(p).project(camera); return { x: (v.x + 1) / 2 * this.width, y: (1 - v.y) / 2 * this.height }; };
  }
  /** Circles of `sources` on screen, where they are now or, `settled`, where the running step takes them. */
  private discsOf(sources: readonly Source[], camera: THREE.PerspectiveCamera, settled: boolean): Disc[] {
    const screen = this.screen(camera); const v = new THREE.Vector3(); const focal = this.height / 2 / Math.tan(camera.fov * Math.PI / 360);
    return sources.flatMap(({ id, owner, discs, faint }) => {
      const placed = id === undefined ? undefined : this.placed.get(id);
      return discs.map(disc => {
        v.set(disc.x, disc.y, disc.z); if (placed) { if (!settled) v.applyEuler(placed.group.rotation); v.add(settled ? placed.to : placed.at); }
        return { ...screen(v), r: disc.r * focal / camera.position.distanceTo(v), owner, ...(faint && { faint }) };
      });
    });
  }
  private anchorOf({ source }: PlacedCallout, camera: THREE.Camera, settled: boolean): P2 {
    const { id, discs } = source[0]!; const placed = id === undefined ? undefined : this.placed.get(id); const [first] = discs;
    return this.screen(camera)(placed ? settled ? placed.to : placed.at : new THREE.Vector3(first?.x, first?.y, first?.z));
  }
  /** The middle of every fixed label. An inner strand end steps aside for one pinned to the edge. */
  private fixedPlaces(screen: (p: THREE.Vector3) => P2): P2[] {
    const places = this.fixed.map(({ anchor, pin, align, clampY, size }) => {
      const p = screen(anchor); const half = align === 'start' ? size.w / 2 : 0;
      return { x: pin === 'left' ? half ? 14 + half : 16 : pin === 'right' ? this.width - 16 : p.x + half, y: clampY ? Math.max(16, Math.min(this.height - 16, p.y)) : p.y };
    });
    this.fixed.forEach((label, index) => {
      const p = places[index]!; if (label.pin) return;
      this.fixed.forEach((other, at) => {
        const q = places[at]!; const apart = (label.size.w + other.size.w) / 2 + 4;
        if (other.pin && Math.abs(p.x - q.x) < apart && Math.abs(p.y - q.y) < (label.size.h + other.size.h) / 2) p.x = q.x + (other.pin === 'left' ? apart : -apart);
      });
    });
    return places;
  }

  /** Choose where labels go as seen by `camera`, the one the figure is heading to; `jump` puts them there at once. */
  solve(camera: THREE.PerspectiveCamera, jump: boolean) {
    const { width, height } = this; if (!width || !height) return;
    const screen = this.screen(camera); const inside = (p: P2) => p.x > -30 && p.x < width + 30 && p.y > -30 && p.y < height + 30;
    const boxes = this.fixedPlaces(screen).map((p, index) => ({ ...this.fixed[index]!.size, ...p }));
    const anchors = this.callouts.map(item => this.anchorOf(item, camera, true));
    const labels = this.callouts.map((item, index): Callout => ({
      owner: item.source[0]!.owner, ...item.size, discs: this.discsOf(item.source, camera, true), plain: item.plain,
      ...(item.before && { before: { x: anchors[index]!.x + item.before.x, y: anchors[index]!.y + item.before.y } }),
    }));
    place(labels, { discs: this.discsOf(this.bodies, camera, true).filter(inside), strands: this.strands.map(screen).filter(inside), boxes, width, height }).forEach((box, index) => {
      const item = this.callouts[index]!; item.goal = { x: box.x - anchors[index]!.x, y: box.y - anchors[index]!.y }; item.before = item.goal;
      if (jump) { item.offset = { ...item.goal }; item.target = -1; }
    });
  }

  /** Put every label where it belongs in this frame. True while some are still on their way. */
  update(camera: THREE.PerspectiveCamera): boolean {
    const { width, height } = this; if (!width || !height) return false;
    const screen = this.screen(camera); let moving = false;
    this.fixedPlaces(screen).forEach(({ x, y }, index) => { this.fixed[index]!.element.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; });
    for (const item of this.callouts) {
      const [dx, dy] = [item.goal.x - item.offset.x, item.goal.y - item.offset.y]; item.offset.x += dx * .16; item.offset.y += dy * .16; moving ||= Math.abs(dx) + Math.abs(dy) > .2;
      const anchor = this.anchorOf(item, camera, false); const { w, h } = item.size;
      const box = { w, h, x: Math.max(w / 2 + 8, Math.min(width - w / 2 - 8, anchor.x + item.offset.x)), y: Math.max(h / 2 + 8, Math.min(height - h / 2 - 8, anchor.y + item.offset.y)) };
      item.element.style.transform = `translate(${box.x.toFixed(1)}px,${box.y.toFixed(1)}px) translate(-50%,-50%)`;
      if (!item.paths) continue;
      const discs = this.discsOf(item.source, camera, false); item.target = aim(box, discs, item.target);
      const target = discs[item.target]; const drawn = target && arrow(box, target, item.bowed); item.tip = drawn?.tip;
      for (const name of ['halo', 'line'] as const) item.paths[name].setAttribute('d', drawn?.line ?? '');
      item.paths.head.setAttribute('d', drawn?.head ?? '');
    }
    return moving;
  }
}
