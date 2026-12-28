import type { SvgScene } from '@molecular-motion/svg';
import type { Theme } from './styles';

export type ViewMode = '2d' | '3d';

export interface ThreeStageLikeOptions {
  theme?: Theme | 'auto';
  drift?: boolean;
  zoom?: boolean;
  onSelectActor?: (actorId: string | null) => void;
}

export interface ThreeStageLike {
  readonly element: HTMLElement;
  show(scene: SvgScene, options?: { animate?: boolean }): void;
  resetView(): void;
  setTheme(theme: Theme | 'auto'): void;
  selectActor?(actorId: string | null): void;
  dispose(): void;
}

export interface ThreeRendererModule {
  ThreeStage: new (container: HTMLElement, options?: ThreeStageLikeOptions) => ThreeStageLike;
  isWebGLAvailable(): boolean;
}

export type ThreeRendererLoader = () => Promise<ThreeRendererModule>;

declare const __MM_STANDALONE__: boolean | undefined;

type Registered = ThreeRendererModule | ThreeRendererLoader;

let registered: Registered | null = null;
let cached: Promise<ThreeRendererModule> | null = null;
const listeners = new Set<() => void>();

/**
 * Connect `@molecular-motion/three` (or a lazy loader `() => import('@molecular-motion/three')`) to every
 * `<molecular-motion>` element on the page. Pass `null` to unregister.
 */
export function registerThreeRenderer(renderer: ThreeRendererModule | ThreeRendererLoader | null): void {
  registered = renderer;
  cached = null;
  for (const listener of listeners) listener();
}

/** Whether a 3D renderer or loader has been registered via `registerThreeRenderer`. */
export function hasThreeRenderer(): boolean {
  return registered !== null;
}

/** @internal */
export function onThreeRendererChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function defaultImport(): Promise<ThreeRendererModule> {
  if (typeof __MM_STANDALONE__ !== 'undefined' && __MM_STANDALONE__) {
    return Promise.reject(new Error('No 3D renderer registered. Call registerThreeRenderer() first.'));
  } else {
    const specifier = ['@molecular-motion', 'three'].join('/');
    return import(/* @vite-ignore */ specifier) as Promise<ThreeRendererModule>;
  }
}

/** @internal Resolve the registered renderer, or fall back to dynamically importing `@molecular-motion/three`. */
export function loadThreeRenderer(): Promise<ThreeRendererModule> {
  if (cached) return cached;
  const loader: ThreeRendererLoader = registered === null
    ? defaultImport
    : typeof registered === 'function'
      ? registered
      : () => Promise.resolve(registered as ThreeRendererModule);
  const promise = Promise.resolve().then(loader).then(
    module => {
      if (!module || typeof module.ThreeStage !== 'function' || typeof module.isWebGLAvailable !== 'function') {
        throw new Error('Invalid 3D renderer module: expected ThreeStage and isWebGLAvailable exports.');
      }
      return module;
    },
    error => {
      if (cached === promise) cached = null;
      throw error;
    },
  );
  cached = promise;
  return promise;
}
