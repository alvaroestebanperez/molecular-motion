// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const three = { available: true, refuse: false, open: 0, scenes: [] as string[], resets: 0 };
const renderer = () => ({
  isWebGLAvailable: () => three.available,
  ThreeStage: class {
    constructor(private readonly host: HTMLElement) {
      if (three.refuse) throw new Error('Error creating WebGL context.');
      three.open++; host.innerHTML = '<div class="mm-three"></div>';
    }
    show(scene: { title: string }) { three.scenes.push(scene.title); }
    resetView() { three.resets++; }
    dispose() { three.open--; this.host.innerHTML = ''; }
  },
});

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const click = (selector: string) => act(async () => { find(selector).click(); });
const button = (view: '2D' | '3D') => `.view-switch button:${view === '2D' ? 'first' : 'last'}-child`;
const step = () => find('.viewer__caption > p').textContent;

/** The page is a fresh module each time, as on a reload. */
async function open() {
  vi.resetModules();
  vi.doMock('@molecular-motion/three', renderer);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.location.hash = '#/mechanisms/gene-expression';
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => { await import('../src/main'); });
}

beforeEach(() => { localStorage.clear(); Object.assign(three, { available: true, refuse: false, open: 0, scenes: [], resets: 0 }); });
afterEach(() => { vi.unstubAllGlobals(); });

it('draws the same step in 3D, follows the player and goes back to the SVG', async () => {
  await open();
  expect(find('.viewer__canvas svg')).not.toBeNull();
  await click('[aria-label="Next step"]');
  await click(button('3D'));
  expect(find('.viewer__canvas')).toBeNull();
  expect(find('.viewer__three .mm-three')).not.toBeNull();
  expect(three.open).toBe(1);

  const figure = find('.viewer__three');
  const press = (target: HTMLElement, key: string) => act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
  await press(figure, 'ArrowRight');
  expect(step()).toBe('Step 3/7');
  expect(three.scenes.at(-1)).not.toBe(three.scenes[0]);
  await press(find('.viewer__three button'), 'ArrowRight');
  expect(step()).toBe('Step 3/7');
  await click('.viewer__three button');
  expect(three.resets).toBe(1);

  await click(button('2D'));
  expect(find('.viewer__canvas svg')).not.toBeNull();
  expect(step()).toBe('Step 3/7');
  expect(three.open).toBe(0);
});

it('remembers the choice', async () => {
  await open();
  await click(button('3D'));
  // `npm run check:browser` reloads the page: Vitest does not mock a module that StrictMode asks for twice at once.
  expect(localStorage.getItem('molecular-motion:view')).toBe('3d');
  await click(button('2D'));
  expect(localStorage.getItem('molecular-motion:view')).toBe('2d');
});

it.each([['WebGL is missing', { available: false }], ['the browser refuses a context', { refuse: true }]])('keeps the SVG and says why when %s', async (_, state) => {
  Object.assign(three, state);
  await open();
  await click(button('3D'));
  expect(find('.viewer__canvas svg')).not.toBeNull();
  expect(find('.view-switch [role=status]').textContent).toContain('WebGL 2 is unavailable');
  expect(find(button('2D')).getAttribute('aria-pressed')).toBe('true');
});
