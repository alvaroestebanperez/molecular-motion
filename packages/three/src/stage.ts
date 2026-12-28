import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { describeScene, geometryFrame, interpolateGeometry, type GeometryFrame, type SceneActor, type SvgScene } from '@molecular-motion/svg';
import { drawActor, fade, highlightActor } from './actors';
import { Backdrop } from './backdrop';
import { frameScene, type View } from './framing';
import { clear, Kit, type Theme } from './kit';
import { LabelLayer, type Whereabouts } from './labels';
import { drawMarks } from './marks';
import { NucleicMesh } from './nucleic';
import { nucleicGeometry } from './strands';
import { stageCss } from './styles';

export type { Theme };
export interface ThreeStageOptions {
  /** `auto` (default) follows `[data-theme]` or `.mm-theme-dark` on an ancestor, else the OS preference. */
  theme?: Theme | 'auto';
  /** A few degrees of idle movement, on by default. Off, the figure is only redrawn when something changes. */
  drift?: boolean;
  /** Allow zooming with wheel / pinch within safe bounds. Off by default. */
  zoom?: boolean;
  /** Called when the reader selects an actor by clicking it, or clears selection by clicking empty space. */
  onSelectActor?: (actorId: string | null) => void;
}
export interface ShowOptions { /** Move there from the scene on show; on by default. */ animate?: boolean }

const STEP_MS = 900;
const VIEW_MS = 1035;
const ELEVATION = .15;
const CLICK_SLOP = 6;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const smooth = (t: number) => t * t * (3 - 2 * t);

interface Placed extends Whereabouts { group: THREE.Group; actor: SceneActor; signature: string; from: THREE.Vector3; alphaFrom: number; alphaTo: number; alpha: number; leaving: boolean }

/**
 * Draws scenes of `buildSvgScene` with three.js inside `container`. Canvas coordinates are kept: x right,
 * y down, one unit per SVG pixel, with depth added towards the reader. Browser only, and needs WebGL 2:
 * ask `isWebGLAvailable()` first and fall back to `exportSvg`.
 */
export class ThreeStage {
  /** The element the figure lives in, added to the container. */
  readonly element = document.createElement('div');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly world = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(20, 1, 100, 9000);
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly key = new THREE.DirectionalLight('#ffffff', 2.1);
  private readonly fill = new THREE.HemisphereLight('#ffffff', '#aab6d8', 2.5);
  private readonly rim = new THREE.DirectionalLight('#bcd2ff', 1.3);
  private readonly fog = new THREE.Fog('#eef2f9', 1, 2);
  private readonly kit = new Kit('light');
  private readonly placed = new Map<string, Placed>();
  private readonly labels = new LabelLayer(this.placed);
  private readonly backdrop = new Backdrop(this.kit);
  private readonly nucleic = new NucleicMesh(this.kit);
  private readonly marks = new THREE.Group();
  private readonly stillness = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly scheme = matchMedia('(prefers-color-scheme: dark)');
  private readonly observers: { disconnect(): void }[];
  private readonly drift: boolean;
  private readonly zoom: boolean;
  private readonly onSelectActor?: (actorId: string | null) => void;
  private theme: Theme | 'auto';
  private scene?: SvgScene;
  /** Nucleic acids as drawn now, and as they were when the running step began. */
  private frame?: GeometryFrame; private origin?: GeometryFrame; private started = -1;
  private view: View = { x0: 0, y0: 0, x1: 960, y1: 540 }; private viewFrom = this.view; private viewTo = this.view; private viewStarted = -1;
  private selectedActorId: string | null = null;
  private pointerDown?: { id: number; x: number; y: number };
  private visible = true; private dirty = true; private resting = 0; private disposed = false;

  constructor(container: HTMLElement, options: ThreeStageOptions = {}) {
    this.theme = options.theme ?? 'auto';
    this.drift = options.drift ?? true;
    this.zoom = options.zoom ?? false;
    this.onSelectActor = options.onSelectActor;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.element.className = 'mm-three'; this.element.setAttribute('role', 'img');
    const style = document.createElement('style'); style.textContent = stageCss;
    this.element.append(style, this.renderer.domElement, this.labels.element); container.append(this.element);

    this.key.castShadow = true; this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.radius = 5; this.key.shadow.bias = -.0004; this.key.shadow.normalBias = 1.2;
    Object.assign(this.key.shadow.camera, { left: -620, right: 620, top: 420, bottom: -420, near: 10, far: 2400 });
    this.world.add(this.fill, this.key, this.key.target, this.rim, this.rim.target, this.backdrop.group, this.nucleic.group, this.marks); this.world.fog = this.fog;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableZoom: this.zoom, enablePan: false, enableDamping: true, dampingFactor: .08, rotateSpeed: .6, minAzimuthAngle: -1.15, maxAzimuthAngle: 1.15, minPolarAngle: .75, maxPolarAngle: 2.1 });
    // A vertical swipe scrolls the page; only a sideways one turns the figure.
    this.renderer.domElement.style.touchAction = 'pan-y';
    this.controls.addEventListener('end', () => { clearTimeout(this.resting); this.resting = window.setTimeout(() => this.solveLabels(false), 260); });
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerCancel);
    this.element.addEventListener('keydown', this.onKeyDown);

    const resize = new ResizeObserver(() => this.resize()); resize.observe(this.element);
    const sight = new IntersectionObserver(entries => { this.visible = entries.at(-1)?.isIntersecting ?? true; this.dirty = true; }); sight.observe(this.element);
    const themes = new MutationObserver(this.followTheme);
    for (let node: HTMLElement | null = container; node; node = node.parentElement ?? (node.getRootNode() instanceof ShadowRoot ? (node.getRootNode() as ShadowRoot).host as HTMLElement : null)) {
      themes.observe(node, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    }
    this.observers = [resize, sight, themes]; this.scheme.addEventListener('change', this.followTheme);

    this.applyTheme(this.resolveTheme()); this.turnTo(0, ELEVATION); this.resize();
    this.renderer.setAnimationLoop(now => this.tick(now));
  }

  /** The currently selected actor id, or `null` if none is selected. */
  get selectedActor(): string | null { return this.selectedActorId; }

  /** Draw `scene`, moving there from the one on show and closing in on what it contains. */
  show(scene: SvgScene, { animate = true }: ShowOptions = {}) {
    if (this.disposed) return;
    const first = !this.scene; const moving = animate && !first && !this.stillness.matches;
    this.followTheme();
    this.element.setAttribute('aria-label', [scene.title, scene.description, describeScene(scene)].filter(Boolean).join('. '));
    this.origin = moving ? this.frame : undefined; this.scene = scene;
    this.viewFrom = this.view; this.viewTo = frameScene(scene); this.viewStarted = -1; if (!moving) this.view = this.viewTo;
    this.fit();
    this.backdrop.draw(scene); this.placeActors(scene); drawMarks(this.kit, this.marks, scene);
    // The clock starts once everything is built, so a step with new proteins still moves from its beginning.
    this.started = this.viewStarted = moving ? performance.now() : -1;
    this.labels.draw(scene); this.solveLabels(true); this.advance(moving ? 0 : 1);
  }

  /** Highlight `actorId` in the 3D scene and on its label, or clear selection with `null`. */
  selectActor(actorId: string | null) {
    if (this.disposed) return;
    const previous = this.selectedActorId;
    this.selectedActorId = actorId;
    if (actorId === null) this.element.removeAttribute('data-selected-actor');
    else this.element.setAttribute('data-selected-actor', actorId);
    if (previous && previous !== actorId) {
      const item = this.placed.get(previous);
      if (item) { highlightActor(this.kit, item.group, item.actor, false); fade(item.group, item.alpha, !!item.actor.ghost); }
    }
    if (actorId) {
      const item = this.placed.get(actorId);
      if (item && !item.leaving) { highlightActor(this.kit, item.group, item.actor, true); fade(item.group, item.alpha, !!item.actor.ghost); }
    }
    this.labels.setSelected(actorId);
    this.dirty = true;
  }

  /** Back to the front view, after the reader has turned or zoomed the figure. */
  resetView() { if (this.disposed) return; this.turnTo(0, ELEVATION); this.solveLabels(false); }

  setTheme(theme: Theme | 'auto') { if (this.disposed) return; this.theme = theme; this.followTheme(); }

  /** Render the current frame and return the WebGL canvas encoded as a data URL. */
  toDataURL(type = 'image/png', quality?: number): string {
    if (this.disposed) throw new Error('Cannot capture a disposed ThreeStage');
    this.draw();
    return this.renderer.domElement.toDataURL(type, quality);
  }

  /** Render the current frame and return the WebGL canvas encoded as a PNG `Blob`. */
  capturePng(): Promise<Blob> {
    if (this.disposed) return Promise.reject(new Error('Cannot capture a disposed ThreeStage'));
    this.draw();
    return new Promise<Blob>((resolve, reject) => {
      if (typeof this.renderer.domElement.toBlob !== 'function') {
        reject(new Error('Canvas toBlob is not available'));
        return;
      }
      this.renderer.domElement.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('Could not capture PNG from WebGL canvas'));
      }, 'image/png');
    });
  }

  /** Remove the figure and free its GPU memory. The stage cannot be used again. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null); clearTimeout(this.resting);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.onPointerCancel);
    this.element.removeEventListener('keydown', this.onKeyDown);
    this.controls.dispose();
    for (const observer of this.observers) observer.disconnect();
    this.scheme.removeEventListener('change', this.followTheme);
    for (const { group } of this.placed.values()) clear(group);
    clear(this.marks); this.backdrop.dispose(); this.nucleic.dispose(); this.kit.dispose(); this.key.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.element.remove();
  }

  // ---- Selection ----
  private readonly onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    this.pointerDown = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  private readonly onPointerCancel = (event: PointerEvent) => {
    if (this.pointerDown?.id === event.pointerId) this.pointerDown = undefined;
  };
  private readonly onPointerUp = (event: PointerEvent) => {
    const down = this.pointerDown;
    if (!down || down.id !== event.pointerId) return;
    this.pointerDown = undefined;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_SLOP) return;
    const hit = this.pickActor(event.clientX, event.clientY);
    const next = hit !== null && hit === this.selectedActorId ? null : hit;
    if (next === this.selectedActorId) return;
    this.selectActor(next);
    this.onSelectActor?.(next);
  };
  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || this.selectedActorId === null) return;
    this.selectActor(null);
    this.onSelectActor?.(null);
  };
  private pickActor(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2);
      this.world.updateMatrixWorld();
      this.camera.updateMatrixWorld();
      this.raycaster.setFromCamera(ndc, this.camera);
      const meshes: THREE.Object3D[] = [];
      const owner = new Map<THREE.Object3D, string>();
      for (const [id, item] of this.placed) {
        if (item.actor.ghost || item.leaving) continue;
        item.group.traverse(child => {
          if (child instanceof THREE.Mesh && !child.userData.ink) {
            meshes.push(child);
            owner.set(child, id);
          }
        });
      }
      if (meshes.length) {
        const [hit] = this.raycaster.intersectObjects(meshes, false);
        if (hit) return owner.get(hit.object) ?? null;
      }
    }
    return this.labels.actorAt(clientX, clientY);
  }

  // ---- Theme ----
  private resolveTheme(): Theme {
    if (this.theme !== 'auto') return this.theme;
    return getComputedStyle(this.element).getPropertyValue('--mm-three-theme').trim() === 'dark' ? 'dark' : 'light';
  }
  private readonly followTheme = () => {
    const theme = this.resolveTheme(); if ((theme === 'dark') === this.kit.dark) return;
    this.applyTheme(theme);
    for (const { group } of this.placed.values()) { this.world.remove(group); clear(group); }
    this.placed.clear(); if (this.scene) this.show(this.scene, { animate: false });
  };
  private applyTheme(theme: Theme) {
    this.kit.setTheme(theme); this.element.classList.toggle('mm-three--dark', this.kit.dark);
    this.fill.intensity = this.kit.dark ? 1.7 : 2.5; this.fog.color.set(this.kit.dark ? '#121a2b' : '#eef2f9'); this.dirty = true;
  }

  // ---- Camera ----
  /** Look at the middle of the view from an angle, in radians: `azimuth` to the side, `elevation` from above. */
  private turnTo(azimuth: number, elevation: number) {
    this.controls.target.copy(this.middle(this.view));
    this.camera.position.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).add(this.controls.target);
    this.fit(); this.controls.update();
  }
  private middle(view: View) { return new THREE.Vector3((view.x0 + view.x1) / 2, -(view.y0 + view.y1) / 2, 0); }
  private distance(view: View) {
    const half = Math.tan(this.camera.fov * Math.PI / 360);
    return Math.max((view.y1 - view.y0) / 2 / half, (view.x1 - view.x0) / 2 / half / this.camera.aspect);
  }
  /** Put `camera` where all of `view` fits, at the angle the reader chose. */
  private aimAt(camera: THREE.PerspectiveCamera, view: View) {
    const direction = this.camera.position.clone().sub(this.controls.target).normalize(); const target = this.middle(view);
    camera.position.copy(target).addScaledVector(direction, this.distance(view)); camera.lookAt(target); camera.updateMatrixWorld();
    return target;
  }
  private fit() {
    const target = this.aimAt(this.camera, this.view); this.controls.target.copy(target); const { x, y } = target; const away = this.distance(this.view);
    this.controls.minDistance = Math.max(320, away * .45);
    this.controls.maxDistance = Math.min(this.camera.far * .75, away * 2.2);
    // Aerial perspective: what lies behind the plane of the figure recedes into the background.
    this.fog.near = away + 5; this.fog.far = away + 330;
    this.key.position.set(x - 330, y + 760, 620); this.key.target.position.set(x, y, 0); this.rim.position.set(x + 500, y - 120, -700); this.rim.target.position.set(x, y, 0);
    this.dirty = true;
  }
  private resize() {
    const { clientWidth: width, clientHeight: height } = this.element; if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio)); this.renderer.setSize(width, height);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix(); this.fit();
    this.labels.resize(width, height); this.solveLabels(true); this.draw();
  }
  /** Place labels for the view the camera is heading to, so they do not chase it. */
  private solveLabels(jump: boolean) {
    const camera = this.camera.clone();
    if (this.viewStarted >= 0) this.aimAt(camera, this.viewTo);
    else camera.updateMatrixWorld();
    this.labels.solve(camera, jump); this.dirty = true;
  }

  // ---- Actors ----
  private placeActors(scene: SvgScene) {
    const seen = new Set(scene.actors.map(actor => actor.id));
    for (const actor of scene.actors) {
      const signature = JSON.stringify([actor.actor, actor.type, actor.radius, actor.color, actor.activity, actor.molecule, actor.membrane, actor.chain, actor.tags, actor.badges, actor.mirrored, actor.visual, actor.ghost]);
      const previous = this.placed.get(actor.id); const to = new THREE.Vector3(actor.x, -actor.y, actor.ghost ? -50 : 0); const alphaTo = actor.ghost ? .16 : 1;
      if (previous?.signature === signature) {
        Object.assign(previous, { actor, from: previous.at.clone(), to, alphaFrom: previous.alpha, alphaTo, leaving: false });
        highlightActor(this.kit, previous.group, actor, actor.id === this.selectedActorId);
        continue;
      }
      if (previous) { this.world.remove(previous.group); clear(previous.group); }
      const group = drawActor(this.kit, actor);
      if (actor.id === this.selectedActorId) highlightActor(this.kit, group, actor, true);
      this.world.add(group); const at = previous?.at ?? to.clone(); const alpha = previous?.alpha ?? 0;
      this.placed.set(actor.id, { group, actor, signature, from: at.clone(), to, at, alphaFrom: alpha, alphaTo, alpha, leaving: false });
    }
    for (const [id, item] of this.placed) if (!seen.has(id)) {
      highlightActor(this.kit, item.group, item.actor, false);
      Object.assign(item, { from: item.at.clone(), to: item.at.clone().add(new THREE.Vector3(0, 26, 0)), alphaFrom: item.alpha, alphaTo: 0, leaving: true });
    }
  }

  // ---- Per frame ----
  /** Everything that a step moves, at `t` of the way from 0 to 1. */
  private advance(t: number) {
    if (!this.scene) return;
    const target = geometryFrame(this.scene); this.frame = this.origin ? interpolateGeometry(this.origin, target, t) : target;
    this.nucleic.draw(nucleicGeometry(this.frame));
    for (const [id, item] of this.placed) {
      if (item.leaving && t >= 1) { this.world.remove(item.group); clear(item.group); this.placed.delete(id); continue; }
      item.at.lerpVectors(item.from, item.to, t); item.alpha = item.alphaFrom + (item.alphaTo - item.alphaFrom) * t;
      item.group.position.copy(item.at); fade(item.group, item.alpha, !!item.actor.ghost);
    }
    this.backdrop.makeRoom([...this.placed.values()].filter(({ actor }) => actor.membrane && !actor.ghost).map(({ at }) => at.x));
    this.labels.shown = Math.max(0, t * 2 - 1); this.dirty = true;
  }
  private tick(now: number) {
    if (!this.visible) return;
    if (this.started >= 0) { const t = Math.min(1, Math.max(0, now - this.started) / STEP_MS); if (t >= 1) this.started = -1; this.advance(easeOut(t)); }
    if (this.viewStarted >= 0) {
      const t = Math.min(1, Math.max(0, now - this.viewStarted) / VIEW_MS); const s = smooth(t); const [a, b] = [this.viewFrom, this.viewTo]; const mid = (k: keyof View) => a[k] + (b[k] - a[k]) * s;
      this.view = { x0: mid('x0'), y0: mid('y0'), x1: mid('x1'), y1: mid('y1') }; if (t >= 1) this.viewStarted = -1; this.fit();
    }
    const drifting = this.drift && !this.stillness.matches; this.sway(drifting ? now / 1000 : undefined);
    if (this.controls.update() || drifting || this.dirty) this.draw();
  }
  /** A few degrees of thermal drift, never enough to break a contact. */
  private sway(seconds: number | undefined) {
    let index = 0;
    for (const { group, actor } of this.placed.values()) {
      if (seconds === undefined) { group.rotation.set(0, 0, 0); continue; }
      const phase = seconds + index++ * 1.7; const loose = actor.membrane ? .25 : 1;
      group.rotation.set(Math.sin(phase * .7) * .035 * loose, Math.sin(phase * .9) * .06 * loose, Math.sin(phase * .5) * .008 * loose);
    }
    for (const mark of this.marks.children) if (mark instanceof THREE.Sprite) mark.material.opacity = mark.userData.opacity * (seconds === undefined ? 1 : .8 + .2 * Math.sin(seconds * 2.4));
  }
  private draw() {
    if (this.zoom) {
      const away = this.camera.position.distanceTo(this.controls.target);
      this.fog.near = away + 5; this.fog.far = away + 330;
    }
    this.dirty = this.labels.update(this.camera);
    this.renderer.render(this.world, this.camera);
  }
}

/** Whether this browser can draw a `ThreeStage`. False where there is no DOM. */
export function isWebGLAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const context = document.createElement('canvas').getContext('webgl2'); context?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!context;
  } catch { return false; }
}
