import * as THREE from 'three';
import { actorParticles, mix, THEME_TOKENS, type SceneActor } from '@molecular-motion/svg';
import type { P3 } from './strands';
import { proteinBody, type Body } from './surface';

export type Theme = 'light' | 'dark';

/** What the drawings of one stage share: colours, unit shapes, textures and protein bodies. Freed with the stage. */
export class Kit {
  readonly sphere = new THREE.SphereGeometry(1, 28, 20);
  readonly pebble = new THREE.SphereGeometry(1, 12, 8);
  readonly rod = new THREE.CylinderGeometry(1, 1, 1, 12);
  readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly bodies = new Map<string, Body>();
  private readonly textures = new Map<string, THREE.CanvasTexture>();
  private tokens: Record<string, string> = {};
  dark = false;

  constructor(theme: Theme) { this.setTheme(theme); }
  setTheme(theme: Theme) {
    this.dark = theme === 'dark';
    this.tokens = Object.fromEntries(THEME_TOKENS[theme].split(';').map(item => item.split(':')));
  }
  /** A theme colour of the SVG renderer, such as `--mm-dna`. */
  color(token: string): string { return this.tokens[token] ?? '#888888'; }
  /** The outline colour that goes with a fill. */
  inkOf(fill: string): string { return this.dark ? mix(fill, '#05080f', .62) : mix(fill, '#15213b', .58); }

  body(actor: SceneActor, fill: string): Body {
    const { actor: id, type, radius, molecule, visual, membrane } = actor;
    return this.remember([id, type, radius, molecule, visual, membrane, fill], () => proteinBody(actorParticles(id, type, radius, molecule, visual, membrane), radius, fill, !!membrane));
  }
  remember(key: unknown, make: () => Body): Body {
    const id = JSON.stringify(key); let body = this.bodies.get(id);
    if (!body) this.bodies.set(id, body = make());
    return body;
  }

  glow(color: string, size: number, opacity: number): THREE.Sprite {
    const map = this.texture('glow', context => {
      const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, 'rgba(255,255,255,1)'); gradient.addColorStop(.45, 'rgba(255,255,255,.45)'); gradient.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
    });
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, opacity, depthWrite: false }));
    sprite.scale.setScalar(size); sprite.userData.opacity = opacity;
    return sprite;
  }
  letter(text: string, size: number): THREE.Sprite {
    const map = this.texture(`letter ${text}`, context => {
      context.fillStyle = '#17213b'; context.font = `800 ${text.length > 1 ? 58 : 84}px system-ui,sans-serif`; context.textAlign = 'center'; context.textBaseline = 'middle';
      context.fillText(text, 64, 69);
    });
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    sprite.scale.setScalar(size); sprite.userData.opacity = 1;
    return sprite;
  }
  private texture(key: string, draw: (context: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    let texture = this.textures.get(key);
    if (!texture) {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128; draw(canvas.getContext('2d')!);
      texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; this.textures.set(key, texture);
    }
    return texture;
  }

  dispose() {
    for (const shape of [this.sphere, this.pebble, this.rod, this.box]) shape.dispose();
    for (const body of this.bodies.values()) body.mesh.dispose();
    for (const texture of this.textures.values()) texture.dispose();
    this.bodies.clear(); this.textures.clear();
  }
}

export const solid = (options: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: .62, metalness: 0, ...options });

/** The ink line of the 2D figures: the same shape again, pushed out along its normals and seen from behind. */
export function inkMaterial(color: string, width: number): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, transparent: true });
  material.onBeforeCompile = shader => { shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${width.toFixed(4)};`); };
  material.customProgramCacheKey = () => `ink${width.toFixed(4)}`;
  return material;
}
/** Marks a mesh as outline: it casts no shadow, and goes when its shape is faint. */
export function asInk<T extends THREE.Mesh>(mesh: T): T { mesh.userData.ink = true; return mesh; }

/** The matrix that stretches a unit rod from `a` to `b`, both in canvas coordinates. */
export function between(a: P3, b: P3, thickness: number): THREE.Matrix4 {
  const from = new THREE.Vector3(a.x, -a.y, a.z); const to = new THREE.Vector3(b.x, -b.y, b.z);
  const direction = to.clone().sub(from); const length = direction.length() || .001;
  return new THREE.Matrix4().compose(from.add(to).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()), new THREE.Vector3(thickness, length, thickness));
}

export function instanced(shape: THREE.BufferGeometry, material: THREE.Material, matrices: readonly THREE.Matrix4[], colors?: readonly THREE.Color[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(shape, material, matrices.length);
  matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
  colors?.forEach((color, index) => mesh.setColorAt(index, color));
  mesh.frustumCulled = false;
  return mesh;
}

export interface Ball extends P3 { r: number; color: string }
/** Outlined spheres, in canvas coordinates. */
export function balls(kit: Kit, group: THREE.Group, items: readonly Ball[], outline = .8) {
  if (!items.length) return;
  const matrices = items.map(item => new THREE.Matrix4().makeScale(item.r, item.r, item.r).setPosition(item.x, -item.y, item.z));
  const mesh = instanced(kit.sphere, solid({ roughness: .4 }), matrices, items.map(item => new THREE.Color(item.color))); mesh.receiveShadow = true;
  const mean = items.reduce((sum, item) => sum + item.r, 0) / items.length;
  group.add(mesh, asInk(instanced(kit.sphere, inkMaterial(kit.inkOf(items[0]!.color), outline / mean), matrices)));
}

/** Empty `group` and free what only it used. Shapes a mesh owns are marked `userData.owned`; the rest belong to the kit. */
export function clear(group: THREE.Object3D) {
  group.traverse(child => {
    if (!(child instanceof THREE.Mesh || child instanceof THREE.Sprite)) return;
    (child.material as THREE.Material).dispose();
    if (child instanceof THREE.InstancedMesh) child.dispose();
    if (child.userData.owned) child.geometry.dispose();
  });
  group.clear();
}
