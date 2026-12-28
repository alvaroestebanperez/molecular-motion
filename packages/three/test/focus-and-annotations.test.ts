// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileMechanism } from '../../core/src/index';
import { parseMechanism } from '../../core/src/yaml';
import { buildSvgScene, mechanismReservation } from '../../svg/src/index';
import { frameScene } from '../src/framing';
import { stageCss } from '../src/styles';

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
    setAnimationLoop = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
    forceContextLoss = vi.fn();
  }
  return { ...actual, WebGLRenderer: MockWebGLRenderer };
});

import { ThreeStage } from '../src/index';

const YAML = `
schemaVersion: 8
mechanism: { id: focus-3d, name: 3D focus and annotations }
compartments: [nucleus]
actors:
  - id: dna
    type: dna
    compartment: nucleus
    nucleic: { length: 80 }
    sites:
      - { id: break-site, at: 20, strand: top }
  - { id: sensor, type: protein, label: Sensor, color: "#5aa9a0", compartment: nucleus }
steps:
  - id: wide
    title: Overview
    actions:
      - { type: show, actor: sensor }
  - id: zoomed
    title: Break focus
    focus:
      target: dna
      span: [10, 30]
      actors: [sensor]
    annotations:
      - { id: break-alert, target: dna.break-site, text: Exposed break ends, emphasis: alert }
      - { id: sensor-note, target: sensor, text: Sensor docked, emphasis: note }
    actions:
      - { type: cleave, target: dna.break-site, lesion: nick }
      - { type: recruit, actor: sensor, target: dna.break-site }
`;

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

describe('Three.js focus framing and 3D annotations (ADR 0006 D5)', () => {
  const mechanism = compileMechanism(parseMechanism(YAML));
  const reservation = mechanismReservation(mechanism);
  const wideScene = buildSvgScene(mechanism.at(0), { reservation });
  const focusedScene = buildSvgScene(mechanism.at(1), { reservation });

  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.replaceChildren(host);
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((type: string) =>
      type === '2d' ? fakeContext2D() : null) as unknown as HTMLCanvasElement['getContext']);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('frameScene uses scene.focusBox directly when present', () => {
    expect(wideScene.focusBox).toBeUndefined();
    expect(focusedScene.focusBox).toBeDefined();
    const box = focusedScene.focusBox!;
    expect(frameScene(focusedScene)).toEqual({
      x0: box.x,
      y0: box.y,
      x1: box.x + box.width,
      y1: box.y + box.height,
    });
  });

  it('ThreeStage frames focused steps and projects note and alert annotations with leaders', () => {
    const stage = new ThreeStage(host, { drift: false });
    Object.defineProperty(stage.element, 'clientWidth', { configurable: true, value: 800 });
    Object.defineProperty(stage.element, 'clientHeight', { configurable: true, value: 450 });
    stage['resize']();

    stage.show(wideScene, { animate: false });
    expect(stage.element.querySelectorAll('.mm-three__tag--annotation')).toHaveLength(0);

    stage.show(focusedScene, { animate: false });
    const box = focusedScene.focusBox!;
    expect(stage['view']).toEqual({
      x0: box.x,
      y0: box.y,
      x1: box.x + box.width,
      y1: box.y + box.height,
    });

    const alertTag = stage.element.querySelector<HTMLElement>('.mm-three__tag--annotation-alert');
    const noteTag = stage.element.querySelector<HTMLElement>('.mm-three__tag--annotation-note');
    expect(alertTag?.textContent).toBe('Exposed break ends');
    expect(alertTag?.dataset.target).toBe('dna.break-site');
    expect(noteTag?.textContent).toBe('Sensor docked');
    expect(noteTag?.dataset.target).toBe('sensor');

    expect(stage.element.querySelector('.mm-three__line--annotation-alert')).not.toBeNull();
    expect(stage.element.querySelector('.mm-three__line--annotation-note')).not.toBeNull();
    expect(stageCss).toContain('.mm-three__tag--annotation-note');
    expect(stageCss).toContain('.mm-three__tag--annotation-alert');

    stage.dispose();
  });
});
