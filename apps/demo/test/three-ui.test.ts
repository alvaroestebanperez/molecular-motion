// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const three = {
  available: true,
  refuse: false,
  open: 0,
  scenes: [] as string[],
  resets: 0,
  selected: [] as (string | null)[],
  onSelect: undefined as ((actorId: string | null) => void) | undefined,
};
const renderer = () => ({
  isWebGLAvailable: () => three.available,
  ThreeStage: class {
    constructor(private readonly host: HTMLElement, options?: { onSelectActor?: (actorId: string | null) => void }) {
      if (three.refuse) throw new Error('Error creating WebGL context.');
      three.open++;
      three.onSelect = options?.onSelectActor;
      host.innerHTML = '<div class="mm-three"></div>';
    }
    show(scene: { title: string }) { three.scenes.push(scene.title); }
    selectActor(actorId: string | null) { three.selected.push(actorId); }
    resetView() { three.resets++; }
    dispose() { three.open--; this.host.innerHTML = ''; }
  },
});

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const click = (selector: string) => act(async () => { find(selector).click(); });
const button = (view: '2D' | '3D') => `.view-switch button:${view === '2D' ? 'first' : 'last'}-child`;
const step = () => find('.viewer__caption > p').textContent;

/** The page is a fresh module each time, as on a reload. */
async function open(hash = '#/mechanisms/gene-expression') {
  vi.resetModules();
  vi.doMock('@molecular-motion/three', renderer);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.location.hash = hash;
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => { await import('../src/main'); });
}

const listeners: EventListenerOrEventListenerObject[] = [];
const listen = window.addEventListener.bind(window);

beforeEach(() => {
  localStorage.clear();
  Object.assign(three, { available: true, refuse: false, open: 0, scenes: [], resets: 0, selected: [], onSelect: undefined });
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    if (type === 'hashchange' && listener) listeners.push(listener);
    return listen(type, listener, options);
  });
});
afterEach(() => {
  while (listeners.length) window.removeEventListener('hashchange', listeners.pop()!);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('starts in 3D by default, follows the player, switches to 2D and back', async () => {
  await open();
  expect(find('.viewer__canvas')).toBeNull();
  expect(find('.viewer__three .mm-three')).not.toBeNull();
  expect(three.open).toBe(1);
  await click('[aria-label="Next step"]');

  const figure = find('.viewer__three');
  const press = (target: HTMLElement, key: string) => act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
  await press(figure, 'ArrowRight');
  expect(step()).toBe('Step 3/7');
  expect(three.scenes.at(-1)).not.toBe(three.scenes[0]);
  await press(find('.viewer__three button'), 'ArrowRight');
  expect(step()).toBe('Step 3/7');
  await click('.viewer__three button');
  expect(three.resets).toBe(1);

  await act(async () => { three.onSelect?.('pol2'); });
  expect(three.selected.at(-1)).toBe('pol2');
  await click('[aria-label="Next step"]');
  expect(three.selected.at(-1)).toBeNull();

  await click(button('2D'));
  expect(find('.viewer__canvas svg')).not.toBeNull();
  expect(step()).toBe('Step 4/7');
  expect(three.open).toBe(0);

  await click(button('3D'));
  expect(find('.viewer__canvas')).toBeNull();
  expect(find('.viewer__three .mm-three')).not.toBeNull();
  expect(three.open).toBe(1);
});

it('remembers the choice', async () => {
  await open();
  await click(button('2D'));
  expect(localStorage.getItem('molecular-motion:view')).toBe('2d');
  await click(button('3D'));
  // `npm run check:browser` reloads the page: Vitest does not mock a module that StrictMode asks for twice at once.
  expect(localStorage.getItem('molecular-motion:view')).toBe('3d');
});

it.each([['WebGL is missing', { available: false }], ['the browser refuses a context', { refuse: true }]])('falls back quietly on load and explains why on explicit 3D click when %s', async (_, state) => {
  Object.assign(three, state);
  await open();
  expect(find('.viewer__canvas svg')).not.toBeNull();
  expect(find('.view-switch [role=status]').textContent).toBe('');
  expect(find(button('2D')).getAttribute('aria-pressed')).toBe('true');

  await click(button('3D'));
  expect(find('.viewer__canvas svg')).not.toBeNull();
  expect(find('.view-switch [role=status]').textContent).toContain('WebGL 2 is unavailable');
  expect(find(button('2D')).getAttribute('aria-pressed')).toBe('true');
});

it('opens the playground in 3D by default and switches cleanly to 2D', async () => {
  await open('#/playground');
  expect(find('.playground__preview .viewer__three .mm-three')).not.toBeNull();
  expect(three.open).toBe(1);
  await click('.playground__preview ' + button('2D'));
  expect(find('.playground__preview .mm-stage svg')).not.toBeNull();
  expect(three.open).toBe(0);
});

it('hydrates static site figures in 3D by default with a 2D switch', async () => {
  vi.resetModules();
  vi.doMock('@molecular-motion/three', renderer);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const { renderSite } = await import('../src/site/render');
  const html = renderSite({ css: '/site.css', player: '/embed.js', gallery: '/gallery.js' })
    .find(file => file.path === 'examples/dna-repair/index.html')!.content;
  document.body.innerHTML = html.match(/<main[^>]*>([\s\S]+?)<\/main>/)![1]!;
  await act(async () => { await import('../src/embed'); });
  expect(find('[data-player] .viewer__three .mm-three')).not.toBeNull();
  expect(three.open).toBe(1);
  await click('[data-player] ' + button('2D'));
  expect(find('[data-player] .mm-stage svg')).not.toBeNull();
  expect(three.open).toBe(0);
});

it('opens /embed/ in 3D by default and honours ?view=2d', async () => {
  vi.resetModules();
  vi.doMock('@molecular-motion/three', renderer);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  history.replaceState(null, '', '/embed/#/gene-expression/elongation');
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => { await import('../src/frame'); });
  expect(find('.viewer__three .mm-three')).not.toBeNull();
  expect(three.open).toBe(1);
  await act(async () => { three.onSelect?.('pol2'); });
  expect(find('main > [role="status"]').textContent).toContain('RNA polymerase II');
  await click(button('2D'));
  expect(find('.mm-stage svg')).not.toBeNull();
  expect(three.open).toBe(0);

  vi.resetModules();
  vi.doMock('@molecular-motion/three', renderer);
  history.replaceState(null, '', '/embed/?view=2d#/gene-expression/elongation');
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => { await import('../src/frame'); });
  expect(find('.mm-stage svg')).not.toBeNull();
  expect(three.open).toBe(0);
});
