// @vitest-environment happy-dom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileMechanism } from '../../core/src/index';
import { parseMechanism } from '../../core/src/yaml';
import { buildSvgScene, mechanismReservation, type SvgScene } from '../../svg/src/index';

const renderSpy = vi.fn();
const disposeSpy = vi.fn();
const forceContextLossSpy = vi.fn();
const setAnimationLoopSpy = vi.fn();

vi.mock('three', async importOriginal => {
  const actual = await importOriginal<typeof import('three')>();
  class MockWebGLRenderer {
    readonly domElement = document.createElement('canvas');
    toneMapping = 0;
    shadowMap = { enabled: false, type: 0 };
    setPixelRatio = vi.fn();
    setSize = vi.fn((w: number, h: number) => {
      this.domElement.width = w;
      this.domElement.height = h;
    });
    setAnimationLoop = setAnimationLoopSpy;
    render = renderSpy;
    dispose = disposeSpy;
    forceContextLoss = forceContextLossSpy;
  }
  return { ...actual, WebGLRenderer: MockWebGLRenderer };
});

import { ThreeStage } from '../src/index';

const YAML = `
schemaVersion: 7
mechanism: { id: test, name: Selection test }
actors:
  - id: dna
    type: dna
    nucleic: { length: 40 }
    sites: [{ id: site, type: binding, at: 20 }]
  - { id: p, type: protein, label: Protein P, color: "#3b82f6" }
  - { id: q, type: protein, label: Protein Q, color: "#10b981" }
steps:
  - { id: s1, title: Step one, actions: [{ type: show, actor: p }] }
  - { id: s2, title: Step two, actions: [{ type: bind, actor: p, target: dna.site }, { type: show, actor: q }] }
`;

function makeScenes(): SvgScene[] {
  const mechanism = compileMechanism(parseMechanism(YAML));
  const reservation = mechanismReservation(mechanism);
  return [
    buildSvgScene(mechanism.at(0), { reservation, ghosts: ['q'] }),
    buildSvgScene(mechanism.at(1), { reservation }),
  ];
}

function fakeContext2D() {
  return {
    createRadialGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    fillText: () => {},
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
  };
}

/** Project a world point to client coordinates inside the mocked 800x450 canvas. */
function projectToClient(stage: ThreeStage, worldPos: THREE.Vector3): { x: number; y: number } {
  const camera = stage['camera'];
  camera.updateMatrixWorld();
  const ndc = worldPos.clone().project(camera);
  return { x: ((ndc.x + 1) / 2) * 800, y: ((1 - ndc.y) / 2) * 450 };
}

function pointer(type: string, x: number, y: number, overrides: Partial<PointerEventInit> = {}) {
  return new PointerEvent(type, {
    bubbles: true,
    button: 0,
    isPrimary: true,
    pointerId: 1,
    clientX: x,
    clientY: y,
    ...overrides,
  });
}

let host: HTMLDivElement;

beforeEach(() => {
  renderSpy.mockClear();
  disposeSpy.mockClear();
  forceContextLossSpy.mockClear();
  setAnimationLoopSpy.mockClear();

  host = document.createElement('div');
  document.body.replaceChildren(host);

  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((type: string) =>
    type === '2d' ? fakeContext2D() : null) as unknown as HTMLCanvasElement['getContext']);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, right: 800, bottom: 450, width: 800, height: 450, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation((type = 'image/png') => `data:${type};base64,AAAA`);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb, type = 'image/png') => {
    cb(new Blob(['png-bytes'], { type }));
  });
});

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function sizeStage(stage: ThreeStage) {
  Object.defineProperty(stage.element, 'clientWidth', { configurable: true, value: 800 });
  Object.defineProperty(stage.element, 'clientHeight', { configurable: true, value: 450 });
  stage['resize']();
}

describe('ThreeStage zoom', () => {
  it('disables zoom by default and enables bounded zoom when zoom: true', () => {
    const [scene] = makeScenes();
    const defaultStage = new ThreeStage(host, { drift: false });
    sizeStage(defaultStage);
    defaultStage.show(scene!, { animate: false });
    expect(defaultStage['controls'].enableZoom).toBe(false);
    defaultStage.dispose();

    const zoomStage = new ThreeStage(host, { drift: false, zoom: true });
    sizeStage(zoomStage);
    zoomStage.show(scene!, { animate: false });
    const controls = zoomStage['controls'];
    const away = zoomStage['camera'].position.distanceTo(controls.target);
    expect(controls.enableZoom).toBe(true);
    expect(controls.minDistance).toBeGreaterThanOrEqual(320);
    expect(controls.minDistance).toBeLessThan(away);
    expect(controls.maxDistance).toBeGreaterThan(away);
    expect(controls.maxDistance).toBeLessThanOrEqual(zoomStage['camera'].far * 0.75);

    // Zooming out keeps aerial-perspective fog behind the focal plane.
    const dir = zoomStage['camera'].position.clone().sub(controls.target).normalize();
    zoomStage['camera'].position.copy(controls.target).addScaledVector(dir, away * 1.8);
    zoomStage['draw']();
    expect(zoomStage['fog'].near).toBeCloseTo(away * 1.8 + 5, 1);
    expect(zoomStage['fog'].far).toBeCloseTo(away * 1.8 + 330, 1);

    // resetView returns to the default framing distance.
    zoomStage.resetView();
    expect(zoomStage['camera'].position.distanceTo(controls.target)).toBeCloseTo(away, 1);
    zoomStage.dispose();
  });
});

describe('ThreeStage actor selection', () => {
  it('selects an actor on click, toggles on second click, and ignores drags', () => {
    const [scene] = makeScenes();
    const onSelectActor = vi.fn();
    const stage = new ThreeStage(host, { drift: false, onSelectActor });
    sizeStage(stage);
    stage.show(scene!, { animate: false });

    const canvas = stage.element.querySelector('canvas')!;
    const pPlaced = stage['placed'].get('p')!;
    const pPoint = projectToClient(stage, pPlaced.at);

    // Dragging more than CLICK_SLOP is ignored (OrbitControls turn, not a click).
    canvas.dispatchEvent(pointer('pointerdown', pPoint.x, pPoint.y));
    canvas.dispatchEvent(pointer('pointerup', pPoint.x + 24, pPoint.y));
    expect(onSelectActor).not.toHaveBeenCalled();
    expect(stage.selectedActor).toBeNull();

    // Clicking on actor 'p' selects it and highlights both mesh and label.
    canvas.dispatchEvent(pointer('pointerdown', pPoint.x, pPoint.y));
    canvas.dispatchEvent(pointer('pointerup', pPoint.x + 1, pPoint.y - 1));
    expect(onSelectActor).toHaveBeenCalledExactlyOnceWith('p');
    expect(stage.selectedActor).toBe('p');
    expect(stage.element.getAttribute('data-selected-actor')).toBe('p');
    expect(pPlaced.group.children.some(child => child.userData.selection === true)).toBe(true);
    expect(stage.element.querySelector('.mm-three__tag--selected')?.textContent).toContain('Protein P');

    // Clicking 'p' again toggles selection off.
    canvas.dispatchEvent(pointer('pointerdown', pPoint.x, pPoint.y));
    canvas.dispatchEvent(pointer('pointerup', pPoint.x, pPoint.y));
    expect(onSelectActor).toHaveBeenLastCalledWith(null);
    expect(stage.selectedActor).toBeNull();
    expect(stage.element.hasAttribute('data-selected-actor')).toBe(false);
    expect(pPlaced.group.children.some(child => child.userData.selection === true)).toBe(false);
    expect(stage.element.querySelector('.mm-three__tag--selected')).toBeNull();

    stage.dispose();
  });

  it('ignores ghost actors and deselects on empty canvas click or Escape', () => {
    const [scene] = makeScenes();
    const onSelectActor = vi.fn();
    const stage = new ThreeStage(host, { drift: false, onSelectActor });
    sizeStage(stage);
    stage.show(scene!, { animate: false });

    const canvas = stage.element.querySelector('canvas')!;
    const ghostPlaced = stage['placed'].get('q')!;
    expect(ghostPlaced.actor.ghost).toBe(true);
    const ghostPoint = projectToClient(stage, ghostPlaced.at);

    // Clicking a ghost actor does not select it.
    canvas.dispatchEvent(pointer('pointerdown', ghostPoint.x, ghostPoint.y));
    canvas.dispatchEvent(pointer('pointerup', ghostPoint.x, ghostPoint.y));
    expect(stage.selectedActor).toBeNull();
    expect(onSelectActor).not.toHaveBeenCalled();

    // Programmatic selectActor updates state and highlight without firing onSelectActor.
    stage.selectActor('p');
    expect(stage.selectedActor).toBe('p');
    expect(onSelectActor).not.toHaveBeenCalled();

    // Clicking empty corner deselects and notifies callback.
    canvas.dispatchEvent(pointer('pointerdown', 4, 4));
    canvas.dispatchEvent(pointer('pointerup', 4, 4));
    expect(stage.selectedActor).toBeNull();
    expect(onSelectActor).toHaveBeenCalledExactlyOnceWith(null);

    // Escape clears selection too.
    stage.selectActor('p');
    stage.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(stage.selectedActor).toBeNull();
    expect(onSelectActor).toHaveBeenCalledTimes(2);
    expect(onSelectActor).toHaveBeenLastCalledWith(null);

    stage.dispose();
  });

  it('selects an actor when clicking its pill label and preserves highlight across theme/step changes', () => {
    const [scene1, scene2] = makeScenes();
    const onSelectActor = vi.fn();
    const stage = new ThreeStage(host, { drift: false, onSelectActor });
    sizeStage(stage);
    stage.show(scene1!, { animate: false });

    const pill = stage.element.querySelector<HTMLElement>('.mm-three__tag--pill:not(.mm-three__tag--ghost)')!;
    vi.spyOn(pill, 'getBoundingClientRect').mockReturnValue({
      left: 10, top: 10, right: 90, bottom: 34, width: 80, height: 24, x: 10, y: 10, toJSON: () => ({}),
    } as DOMRect);

    const canvas = stage.element.querySelector('canvas')!;
    canvas.dispatchEvent(pointer('pointerdown', 40, 20));
    canvas.dispatchEvent(pointer('pointerup', 40, 20));
    expect(stage.selectedActor).toBe('p');
    expect(onSelectActor).toHaveBeenCalledWith('p');

    // Theme change rebuilds actor groups and keeps the selection highlight.
    stage.setTheme('dark');
    expect(stage.element.classList.contains('mm-three--dark')).toBe(true);
    expect(stage['placed'].get('p')!.group.children.some(child => child.userData.selection === true)).toBe(true);
    expect(stage.element.querySelector('.mm-three__tag--selected')?.textContent).toContain('Protein P');

    // Moving to step 2 preserves selection on 'p'.
    stage.show(scene2!, { animate: false });
    expect(stage['placed'].get('p')!.group.children.some(child => child.userData.selection === true)).toBe(true);
    expect(stage.element.querySelector('.mm-three__tag--selected')?.textContent).toContain('Protein P');

    // Disposing removes listeners and prevents further callbacks.
    stage.dispose();
    stage.dispose(); // idempotent
    onSelectActor.mockClear();
    canvas.dispatchEvent(pointer('pointerdown', 40, 20));
    canvas.dispatchEvent(pointer('pointerup', 40, 20));
    expect(onSelectActor).not.toHaveBeenCalled();
    expect(disposeSpy).toHaveBeenCalledOnce();
  });
});

describe('ThreeStage image capture', () => {
  it('renders right before toDataURL and capturePng, and rejects after dispose', async () => {
    const [scene] = makeScenes();
    const stage = new ThreeStage(host, { drift: false });
    sizeStage(stage);
    stage.show(scene!, { animate: false });
    renderSpy.mockClear();

    const url = stage.toDataURL();
    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(url).toBe('data:image/png;base64,AAAA');

    const webp = stage.toDataURL('image/webp', 0.8);
    expect(renderSpy).toHaveBeenCalledTimes(2);
    expect(webp).toBe('data:image/webp;base64,AAAA');

    const blob = await stage.capturePng();
    expect(renderSpy).toHaveBeenCalledTimes(3);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('image/png');

    stage.dispose();
    expect(() => stage.toDataURL()).toThrow(/disposed/);
    await expect(stage.capturePng()).rejects.toThrow(/disposed/);
  });
});
