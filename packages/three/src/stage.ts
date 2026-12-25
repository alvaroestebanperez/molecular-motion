import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { describeScene, geometryFrame, interpolateGeometry, type GeometryFrame, type SceneActor, type SvgScene } from '@molecular-motion/svg';
import { drawActor, fade } from './actors';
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
}
export interface ShowOptions { /** Move there from the scene on show; on by default. */ animate?: boolean }

const STEP_MS = 900;
const VIEW_MS = 1035;
const ELEVATION = .15;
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
  private theme: Theme | 'auto';
  private scene?: SvgScene;
  /** Nucleic acids as drawn now, and as they were when the running step began. */
  private frame?: GeometryFrame; private origin?: GeometryFrame; private started = -1;
  private view: View = { x0: 0, y0: 0, x1: 960, y1: 540 }; private viewFrom = this.view; private viewTo = this.view; private viewStarted = -1;
  private visible = true; private dirty = true; private resting = 0;

  constructor(container: HTMLElement, options: ThreeStageOptions = {}) {
    this.theme = options.theme ?? 'auto'; this.drift = options.drift ?? true;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.element.className = 'mm-three'; this.element.setAttribute('role', 'img');
    const style = document.createElement('style'); style.textContent = stageCss;
    this.element.append(style, this.renderer.domElement, this.labels.element); container.append(this.element);

    this.key.castShadow = true; this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.radius = 5; this.key.shadow.bias = -.0004; this.key.shadow.normalBias = 1.2;
    Object.assign(this.key.shadow.camera, { left: -620, right: 620, top: 420, bottom: -420, near: 10, far: 2400 });
    this.world.add(this.fill, this.key, this.key.target, this.rim, this.rim.target, this.backdrop.group, this.nucleic.group, this.marks); this.world.fog = this.fog;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableZoom: false, enablePan: false, enableDamping: true, dampingFactor: .08, rotateSpeed: .6, minAzimuthAngle: -1.15, maxAzimuthAngle: 1.15, minPolarAngle: .75, maxPolarAngle: 2.1 });
    // A vertical swipe scrolls the page; only a sideways one turns the figure.
    this.renderer.domElement.style.touchAction = 'pan-y';
    this.controls.addEventListener('end', () => { clearTimeout(this.resting); this.resting = window.setTimeout(() => this.solveLabels(false), 260); });

    const resize = new ResizeObserver(() => this.resize()); resize.observe(this.element);
    const sight = new IntersectionObserver(entries => { this.visible = entries.at(-1)?.isIntersecting ?? true; this.dirty = true; }); sight.observe(this.element);
    const themes = new MutationObserver(this.followTheme);
    for (let node: HTMLElement | null = container; node; node = node.parentElement) themes.observe(node, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    this.observers = [resize, sight, themes]; this.scheme.addEventListener('change', this.followTheme);

    this.applyTheme(this.resolveTheme()); this.turnTo(0, ELEVATION); this.resize();
    this.renderer.setAnimationLoop(now => this.tick(now));
  }

  /** Draw `scene`, moving there from the one on show and closing in on what it contains. */
  show(scene: SvgScene, { animate = true }: ShowOptions = {}) {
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

  /** Back to the front view, after the reader has turned the figure. */
  resetView() { this.turnTo(0, ELEVATION); this.solveLabels(false); }

  setTheme(theme: Theme | 'auto') { this.theme = theme; this.followTheme(); }

  /** Remove the figure and free its GPU memory. The stage cannot be used again. */
  dispose() {
    this.renderer.setAnimationLoop(null); clearTimeout(this.resting); this.controls.dispose();
    for (const observer of this.observers) observer.disconnect();
    this.scheme.removeEventListener('change', this.followTheme);
    for (const { group } of this.placed.values()) clear(group);
    clear(this.marks); this.backdrop.dispose(); this.nucleic.dispose(); this.kit.dispose(); this.key.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.element.remove();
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
    const camera = this.camera.clone(); this.aimAt(camera, this.viewStarted >= 0 ? this.viewTo : this.view);
    this.labels.solve(camera, jump); this.dirty = true;
  }

  // ---- Actors ----
  private placeActors(scene: SvgScene) {
    const seen = new Set(scene.actors.map(actor => actor.id));
    for (const actor of scene.actors) {
      const signature = JSON.stringify([actor.actor, actor.type, actor.radius, actor.color, actor.activity, actor.molecule, actor.membrane, actor.chain, actor.tags, actor.badges, actor.mirrored, actor.visual, actor.ghost]);
      const previous = this.placed.get(actor.id); const to = new THREE.Vector3(actor.x, -actor.y, actor.ghost ? -50 : 0); const alphaTo = actor.ghost ? .16 : 1;
      if (previous?.signature === signature) { Object.assign(previous, { actor, from: previous.at.clone(), to, alphaFrom: previous.alpha, alphaTo, leaving: false }); continue; }
      if (previous) { this.world.remove(previous.group); clear(previous.group); }
      const group = drawActor(this.kit, actor); this.world.add(group); const at = previous?.at ?? to.clone(); const alpha = previous?.alpha ?? 0;
      this.placed.set(actor.id, { group, actor, signature, from: at.clone(), to, at, alphaFrom: alpha, alphaTo, alpha, leaving: false });
    }
    for (const [id, item] of this.placed) if (!seen.has(id)) Object.assign(item, { from: item.at.clone(), to: item.at.clone().add(new THREE.Vector3(0, 26, 0)), alphaFrom: item.alpha, alphaTo: 0, leaving: true });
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
  private draw() { this.dirty = this.labels.update(this.camera); this.renderer.render(this.world, this.camera); }
}

/** Whether this browser can draw a `ThreeStage`. False where there is no DOM. */
export function isWebGLAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const context = document.createElement('canvas').getContext('webgl2'); context?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!context;
  } catch { return false; }
}
