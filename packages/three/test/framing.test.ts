import { expect, it } from 'vitest';
import { frameScene } from '../src/framing';
import { isWebGLAvailable, ThreeStage } from '../src/index';
import { scenes } from './scenes';

it.each(scenes.map(({ name, scene }) => [name, scene] as const))('%s: the view holds every body on show', (_, scene) => {
  const { x0, y0, x1, y1 } = frameScene(scene);
  expect(x1 - x0).toBeGreaterThanOrEqual(560); expect(y1 - y0).toBeGreaterThanOrEqual(270); expect(y0).toBeGreaterThanOrEqual(0); expect(y1).toBeLessThanOrEqual(scene.height);
  for (const actor of scene.actors.filter(item => !item.ghost)) {
    expect(actor.x - actor.radius).toBeGreaterThanOrEqual(Math.min(x0, 0)); expect(actor.x).toBeGreaterThan(x0); expect(actor.x).toBeLessThan(x1); expect(actor.y).toBeGreaterThan(y0); expect(actor.y).toBeLessThan(y1);
  }
});

it('loads without a DOM, where it reports no WebGL', () => { expect(typeof document).toBe('undefined'); expect(isWebGLAvailable()).toBe(false); expect(typeof ThreeStage).toBe('function'); });
