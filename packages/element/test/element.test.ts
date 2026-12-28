// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defineMolecularMotionElement,
  hasThreeRenderer,
  MolecularMotionElement,
  registerThreeRenderer,
  type ThreeRendererModule,
  type ThreeStageLike,
  type ThreeStageLikeOptions,
} from '../src/index';

/** Three steps: a protein appears, binds the DNA at its site, and leaves. */
const YAML = `
schemaVersion: 7
mechanism: { id: demo, name: A demo mechanism }
actors:
  - id: dna
    type: dna
    nucleic: { length: 40 }
    sites: [{ id: site, type: binding, at: 20 }]
  - { id: p, type: protein, label: Protein P, description: It binds DNA. }
steps:
  - { id: free, title: Free protein, summary: Nothing is bound., actions: [{ type: show, actor: p }] }
  - { id: bound, title: Bound protein, actions: [{ type: bind, actor: p, target: dna.site }] }
  - { id: gone, title: Protein leaves, duration: 900, actions: [{ type: hide, actor: p }] }
`;

let reducedMotion = false;
let dark = false;
let schemeListeners: (() => void)[] = [];

const mount = (attributes = '', content = `<script type="text/yaml">${YAML}</script>`) => {
  // Parsed apart and then put in the page, as a browser does with `innerHTML`; happy-dom would connect it still empty.
  const template = document.createElement('div');
  template.innerHTML = `<molecular-motion ${attributes}>${content}</molecular-motion>`;
  const element = template.firstElementChild as MolecularMotionElement;
  document.body.replaceChildren(element);
  return element;
};
const find = <T extends HTMLElement>(element: Element, selector: string) => element.shadowRoot!.querySelector<T>(selector)!;
const title = (element: Element) => find(element, '.mm-player__title').textContent;
const button = (element: Element, label: string) => find<HTMLButtonElement>(element, `.mm-controls [aria-label="${label}"]`);
const press = (element: Element, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  find(element, '.mm-stage').dispatchEvent(event);
  return event;
};
const failure = (element: Element) => find(element, '.mm-error').hidden ? null : find(element, '.mm-error').textContent;
/** Lets promises and mutation observers run, without moving the playback clock. */
const settle = () => vi.advanceTimersByTimeAsync(0);
const answer = (body: string, init?: ResponseInit) => new Response(body, init);

defineMolecularMotionElement();

beforeEach(() => {
  vi.useFakeTimers();
  reducedMotion = dark = false;
  schemeListeners = [];
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return query.includes('reduced-motion') ? reducedMotion : dark; },
    addEventListener: (_: string, listener: () => void, { signal }: { signal: AbortSignal }) => {
      schemeListeners.push(listener);
      signal.addEventListener('abort', () => { schemeListeners = schemeListeners.filter(item => item !== listener); });
    },
  }));
});
afterEach(() => {
  registerThreeRenderer(null);
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the mechanism', () => {
  it('is read from a YAML script, and drawn in the shadow tree', () => {
    const element = mount();
    expect(title(element)).toBe('Free protein');
    expect(find(element, '.mm-player__summary').textContent).toBe('Nothing is bound.');
    expect(find(element, '.mm-player').getAttribute('aria-label')).toBe('A demo mechanism');
    expect(find(element, '.mm-stage svg [data-actor="p"]')).toBeTruthy();
    expect(failure(element)).toBeNull();
    // Styles stay inside: the page gets none.
    expect(document.head.querySelector('style')).toBeNull();
  });

  it('is read from the text of the element, and from JSON', () => {
    expect(title(mount('', YAML))).toBe('Free protein');
    const json = JSON.stringify({ schemaVersion: 7, mechanism: { id: 'j', name: 'J' }, actors: [{ id: 'p', type: 'protein' }], steps: [{ id: 's', title: 'From JSON', actions: [] }] });
    expect(title(mount('', `<script type="application/json">${json}</script>`))).toBe('From JSON');
  });

  it('is drawn again when its text changes', async () => {
    const element = mount();
    element.textContent = YAML.replace('Free protein', 'A new title');
    await settle();
    expect(title(element)).toBe('A new title');
  });

  it('waits for its text while the page is being parsed', () => {
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const element = mount('', '');
    // Neither a figure nor an error yet.
    expect(find(element, '.mm-player').hidden).toBe(true);
    element.append(YAML);
    state.mockRestore();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(title(element)).toBe('Free protein');
  });

  it('is fetched from `src`, which wins over the text', async () => {
    const fetch = vi.fn(async () => answer(YAML.replace('Free protein', 'Fetched')));
    vi.stubGlobal('fetch', fetch);
    const element = mount('src="/demo.yaml"');
    await settle();
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/demo.yaml', expect.anything());
    expect(title(element)).toBe('Fetched');
  });

  it('is the last one asked for, whatever order the answers arrive in', async () => {
    const answers = new Map<string, (response: Response) => void>();
    // A server that answers although the request was dropped.
    vi.stubGlobal('fetch', (url: string) => new Promise<Response>(resolve => answers.set(url, resolve)));
    const element = mount('src="/first.yaml"');
    element.setAttribute('src', '/second.yaml');
    answers.get('/second.yaml')!(answer(YAML.replace('Free protein', 'Second')));
    await settle();
    answers.get('/first.yaml')!(answer(YAML.replace('Free protein', 'First')));
    await settle();
    expect(title(element)).toBe('Second');
  });
});

describe('errors', () => {
  it('lists what is wrong with an invalid document, as text', () => {
    const element = mount('', YAML.replace('target: dna.site', 'target: "dna.<b>nowhere</b>"').replaceAll('<', '&lt;'));
    expect(failure(element)).toContain('The mechanism is not valid');
    expect(failure(element)).toContain('nowhere');
    expect(find(element, '.mm-error').getAttribute('role')).toBe('alert');
    expect(find(element, '.mm-error b')).toBeNull();
    expect(find(element, '.mm-stage').hidden).toBe(true);
    expect(find(element, '.mm-controls').hidden).toBe(true);
  });

  it('explains text that is not YAML, and an element with nothing in it', () => {
    expect(failure(mount('', 'actors: ['))).toContain('The mechanism is not valid');
    expect(failure(mount('', ' \n '))).toContain('There is no mechanism to show');
  });

  it('says why a file could not be loaded', async () => {
    vi.stubGlobal('fetch', async () => answer('', { status: 404, statusText: 'Not Found' }));
    const element = mount('src="/missing.yaml"');
    await settle();
    expect(failure(element)).toContain('/missing.yaml: the server answered 404 Not Found.');
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    element.setAttribute('src', '/offline.yaml');
    await settle();
    expect(failure(element)).toContain('/offline.yaml: Failed to fetch');
  });

  it('goes away once the document is corrected', async () => {
    const element = mount('', 'actors: [');
    element.textContent = YAML;
    await settle();
    expect(failure(element)).toBeNull();
    expect(find(element, '.mm-stage').hidden).toBe(false);
    expect(title(element)).toBe('Free protein');
  });
});

describe('attributes', () => {
  it.each([['bound', 'Bound protein'], ['2', 'Protein leaves'], ['99', 'Protein leaves'], ['unknown', 'Free protein'], ['-1', 'Free protein']])('starts at step="%s"', (step, expected) => {
    expect(title(mount(`step="${step}"`))).toBe(expected);
  });

  it('moves when `step` changes', () => {
    const element = mount();
    element.setAttribute('step', 'gone');
    expect(title(element)).toBe('Protein leaves');
    // Given again, it brings back a reader who moved on.
    button(element, 'Previous step').click();
    element.setAttribute('step', 'gone');
    expect(title(element)).toBe('Protein leaves');
  });

  it('shows the controls unless they are "false"', () => {
    const element = mount();
    expect(find(element, '.mm-controls').hidden).toBe(false);
    element.setAttribute('controls', 'false');
    expect(find(element, '.mm-controls').hidden).toBe(true);
    element.setAttribute('controls', '');
    expect(find(element, '.mm-controls').hidden).toBe(false);
  });

  it('follows the theme of the page, then of the system, unless it is given one', async () => {
    const element = mount();
    const isDark = () => find(element, '.mm-player').classList.contains('mm-theme-dark');
    expect(isDark()).toBe(false);
    dark = true;
    schemeListeners.forEach(listener => listener());
    expect(isDark()).toBe(true);
    document.documentElement.setAttribute('data-theme', 'light');
    await settle();
    expect(isDark()).toBe(false);
    element.setAttribute('theme', 'dark');
    expect(isDark()).toBe(true);
    // Colours are declared on the host, where a rule of the page can override them.
    expect(element.shadowRoot!.querySelectorAll('style')[1]!.textContent).toMatch(/^:host\{color-scheme:dark;.*--mm-ui-accent:.*--mm-dna:/);
  });

  it('plays with `autoplay`, stops at the end, and starts again with `loop`', async () => {
    const element = mount('autoplay step-duration="5000"');
    expect(button(element, 'Pause')).toBeTruthy();
    await vi.advanceTimersByTimeAsync(4900);
    expect(title(element)).toBe('Free protein');
    await vi.advanceTimersByTimeAsync(200);
    expect(title(element)).toBe('Bound protein');
    await vi.advanceTimersByTimeAsync(5000);
    expect(title(element)).toBe('Protein leaves');
    element.setAttribute('loop', '');
    // The step says how long it lasts.
    await vi.advanceTimersByTimeAsync(900);
    expect(title(element)).toBe('Free protein');
    element.removeAttribute('loop');
    await vi.advanceTimersByTimeAsync(20000);
    expect(title(element)).toBe('Protein leaves');
    expect(button(element, 'Play')).toBeTruthy();
  });

  it('does not play by itself with `autoplay="false"` or for a reader who prefers reduced motion', () => {
    expect(button(mount('autoplay="false"'), 'Play')).toBeTruthy();
    reducedMotion = true;
    const element = mount('autoplay');
    expect(button(element, 'Play')).toBeTruthy();
    // It is still theirs to start.
    button(element, 'Play').click();
    expect(button(element, 'Pause')).toBeTruthy();
  });
});

describe('navigation', () => {
  it('goes through the steps with the buttons, and stops at both ends', () => {
    const element = mount();
    const [previous, next] = [button(element, 'Previous step'), button(element, 'Next step')];
    expect(previous.getAttribute('aria-disabled')).toBe('true');
    previous.click();
    expect(title(element)).toBe('Free protein');
    next.click();
    expect(title(element)).toBe('Bound protein');
    expect(find(element, '.mm-scrubber__count').textContent).toBe('2 / 3');
    next.click();
    next.click();
    expect(title(element)).toBe('Protein leaves');
    expect(next.getAttribute('aria-disabled')).toBe('true');
    button(element, 'Step 1: Free protein').click();
    expect(title(element)).toBe('Free protein');
    expect(button(element, 'Step 1: Free protein').getAttribute('aria-current')).toBe('step');
    expect(element.shadowRoot!.querySelectorAll('[aria-current]')).toHaveLength(1);
  });

  it('keeps the same nodes from step to step, so they can move', () => {
    const element = mount();
    const protein = find(element, '[data-key="actor:p"]');
    button(element, 'Next step').click();
    expect(find(element, '[data-key="actor:p"]')).toBe(protein);
  });

  it('answers the keyboard, and leaves the browser its shortcuts', () => {
    const element = mount();
    expect(press(element, 'ArrowRight').defaultPrevented).toBe(true);
    expect(title(element)).toBe('Bound protein');
    press(element, 'ArrowLeft');
    expect(title(element)).toBe('Free protein');
    press(element, 'End');
    expect(title(element)).toBe('Protein leaves');
    press(element, 'Home');
    expect(title(element)).toBe('Free protein');
    press(element, ' ');
    expect(button(element, 'Pause')).toBeTruthy();
    expect(press(element, 'ArrowRight', { altKey: true }).defaultPrevented).toBe(false);
    expect(press(element, 'a').defaultPrevented).toBe(false);
    expect(title(element)).toBe('Free protein');
  });

  it('announces the steps the reader asks for, not those of playback', () => {
    const element = mount();
    const live = () => find(element, '.mm-player__header').getAttribute('aria-live');
    expect(live()).toBe('polite');
    button(element, 'Play').click();
    expect(live()).toBe('off');
    button(element, 'Next step').click();
    expect(live()).toBe('polite');
    expect(button(element, 'Play')).toBeTruthy();
  });

  it('plays again from the start after the last step', () => {
    const element = mount('step="gone"');
    button(element, 'Play').click();
    expect(title(element)).toBe('Free protein');
  });

  it('describes the actor the reader selects', () => {
    const element = mount();
    const protein = find(element, '[data-actor="p"][role=button]');
    protein.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(find(element, '.mm-note').textContent).toBe('Protein P — It binds DNA.');
    press(element, 'Escape');
    expect(find(element, '.mm-note').textContent).toBe('');
  });
});

describe('leaving the page', () => {
  it('stops playback, listening and downloading', async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => { signals.push(signal!); return new Promise(() => {}); });
    const loading = mount('src="/slow.yaml"');
    loading.remove();
    expect(signals[0]!.aborted).toBe(true);
    document.body.append(loading);
    expect(signals).toHaveLength(2);
    loading.remove();

    const playing = mount('autoplay');
    playing.remove();
    expect(schemeListeners).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(60000);
    expect(vi.getTimerCount()).toBe(0);
    expect(title(playing)).toBe('Free protein');
  });

  it('goes on from the same step when it comes back, without loading again', async () => {
    const fetch = vi.fn(async () => answer(YAML));
    vi.stubGlobal('fetch', fetch);
    const element = mount('src="/demo.yaml"');
    await settle();
    button(element, 'Next step').click();
    button(element, 'Play').click();
    const elsewhere = document.createElement('div');
    document.body.append(elsewhere);
    elsewhere.append(element);
    await settle();
    expect(fetch).toHaveBeenCalledOnce();
    expect(title(element)).toBe('Bound protein');
    await vi.advanceTimersByTimeAsync(10000);
    expect(title(element)).toBe('Protein leaves');
  });
});

it.each(['packages/element/README.md', 'docs/wiki/Embed-Web-Component.md'])('draws the example of %s', file => {
  const [, attributes, content] = /<molecular-motion([^>]*)>\n(\s*<script type="text\/yaml">[^]*?<\/script>)/.exec(readFileSync(file, 'utf8'))!;
  const element = mount(attributes, content);
  expect(failure(element)).toBeNull();
  expect(title(element)).toBe(attributes ? 'Bound protein' : 'Free protein');
});

it('registers the tag from the `define` entry, once', async () => {
  await import('../src/define');
  expect(() => defineMolecularMotionElement()).not.toThrow();
  expect(customElements.get('molecular-motion')).toBe(MolecularMotionElement);
});

describe('optional 3D view', () => {
  interface MockStageRecord {
    container: HTMLElement;
    options?: ThreeStageLikeOptions;
    stage: ThreeStageLike & {
      show: ReturnType<typeof vi.fn>;
      resetView: ReturnType<typeof vi.fn>;
      setTheme: ReturnType<typeof vi.fn>;
      selectActor: ReturnType<typeof vi.fn>;
      dispose: ReturnType<typeof vi.fn>;
    };
  }

  function createMockThree(config: { webgl?: boolean; throwOnConstruct?: boolean } = {}) {
    const instances: MockStageRecord[] = [];
    const isWebGLAvailable = vi.fn(() => config.webgl ?? true);
    class MockThreeStage implements ThreeStageLike {
      readonly element = document.createElement('div');
      readonly show = vi.fn();
      readonly resetView = vi.fn();
      readonly setTheme = vi.fn();
      readonly selectActor = vi.fn();
      readonly dispose = vi.fn(() => { this.element.remove(); });
      constructor(container: HTMLElement, options?: ThreeStageLikeOptions) {
        if (config.throwOnConstruct) throw new Error('WebGL context refused');
        this.element.className = 'mm-three';
        container.append(this.element);
        instances.push({ container, options, stage: this });
      }
    }
    const module: ThreeRendererModule = { ThreeStage: MockThreeStage, isWebGLAvailable };
    return { module, instances, isWebGLAvailable };
  }

  it('keeps the 2D/3D switch hidden by default and never loads 3D unless requested', () => {
    const element = mount();
    expect(hasThreeRenderer()).toBe(false);
    expect(find(element, '.mm-view-switch').hidden).toBe(true);
    expect(find(element, '.mm-stage__svg').hidden).toBe(false);
    expect(find(element, '.mm-stage__three').hidden).toBe(true);
  });

  it('shows the 2D/3D switch when a lazy loader is registered and only loads 3D when activated', async () => {
    const { module, instances } = createMockThree();
    const loader = vi.fn(async () => module);
    registerThreeRenderer(loader);
    expect(hasThreeRenderer()).toBe(true);

    const element = mount();
    expect(find(element, '.mm-view-switch').hidden).toBe(false);
    expect(find(element, '[data-view="2d"]').getAttribute('aria-pressed')).toBe('true');
    expect(find(element, '[data-view="3d"]').getAttribute('aria-pressed')).toBe('false');
    // Lazy loader is not called while staying in 2D.
    expect(loader).not.toHaveBeenCalled();

    // Clicking 3D loads the renderer, mounts ThreeStage inside Shadow DOM, and hides SVG.
    find<HTMLButtonElement>(element, '[data-view="3d"]').click();
    await settle();
    expect(loader).toHaveBeenCalledOnce();
    expect(instances).toHaveLength(1);
    expect(find(element, '.mm-stage__three').hidden).toBe(false);
    expect(find(element, '.mm-stage__svg').hidden).toBe(true);
    expect(find(element, '.mm-stage__three .mm-three')).toBeTruthy();
    expect(find(element, '[data-view="3d"]').getAttribute('aria-pressed')).toBe('true');
    expect(instances[0]!.stage.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Free protein' }), { animate: false });

    // Stepping updates the 3D stage with animation.
    button(element, 'Next step').click();
    expect(instances[0]!.stage.show).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Bound protein' }), { animate: true });

    // Switching back to 2D disposes ThreeStage and restores SVG.
    find<HTMLButtonElement>(element, '[data-view="2d"]').click();
    expect(instances[0]!.stage.dispose).toHaveBeenCalledOnce();
    expect(find(element, '.mm-stage__three').hidden).toBe(true);
    expect(find(element, '.mm-stage__svg').hidden).toBe(false);
    expect(find(element, '.mm-stage svg [data-actor="p"]')).toBeTruthy();
  });

  it('starts in 3D with view="3d", syncs theme, actor selection and disposes on disconnect', async () => {
    const { module, instances } = createMockThree();
    registerThreeRenderer(module);

    const element = mount('view="3d" theme="dark"');
    await settle();
    expect(instances).toHaveLength(1);
    const { options, stage } = instances[0]!;
    expect(options?.theme).toBe('dark');

    // Theme changes forward to ThreeStage.
    element.setAttribute('theme', 'light');
    expect(stage.setTheme).toHaveBeenCalledWith('light');

    // Actor selection from ThreeStage updates the player note without triggering SVG click clearing.
    options?.onSelectActor?.('p');
    expect(find(element, '.mm-note').textContent).toBe('Protein P — It binds DNA.');
    // Clicking the 3D host does not clear the 3D selection.
    stage.element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(find(element, '.mm-note').textContent).toBe('Protein P — It binds DNA.');

    // Pressing Escape clears selection in both player and ThreeStage.
    press(element, 'Escape');
    expect(find(element, '.mm-note').textContent).toBe('');
    expect(stage.selectActor).toHaveBeenCalledWith(null);

    // Disconnecting disposes ThreeStage cleanly; reconnecting remounts it.
    element.remove();
    expect(stage.dispose).toHaveBeenCalledOnce();
    document.body.append(element);
    await settle();
    expect(instances).toHaveLength(2);
  });

  it('falls back cleanly to SVG when WebGL 2 is unavailable or ThreeStage fails to construct', async () => {
    const noWebgl = createMockThree({ webgl: false });
    registerThreeRenderer(noWebgl.module);

    // Automatic fallback on view="3d" stays silent and renders SVG.
    const element = mount('view="3d"');
    await settle();
    expect(noWebgl.isWebGLAvailable).toHaveBeenCalled();
    expect(noWebgl.instances).toHaveLength(0);
    expect(find(element, '.mm-stage__svg').hidden).toBe(false);
    expect(find(element, '.mm-stage svg [data-actor="p"]')).toBeTruthy();
    expect(find(element, '[data-view="2d"]').getAttribute('aria-pressed')).toBe('true');
    expect(find(element, '.mm-view-switch__status').textContent).toBe('');

    // Explicit click on 3D explains why 3D is unavailable.
    find<HTMLButtonElement>(element, '[data-view="3d"]').click();
    await settle();
    expect(find(element, '.mm-view-switch__status').textContent).toContain('WebGL 2');
    expect(find(element, '[data-view="2d"]').getAttribute('aria-pressed')).toBe('true');

    // Constructor throw also falls back cleanly to SVG.
    const broken = createMockThree({ webgl: true, throwOnConstruct: true });
    registerThreeRenderer(broken.module);
    find<HTMLButtonElement>(element, '[data-view="3d"]').click();
    await settle();
    expect(find(element, '.mm-stage__svg').hidden).toBe(false);
    expect(find(element, '[data-view="2d"]').getAttribute('aria-pressed')).toBe('true');
    expect(find(element, '.mm-view-switch__status').textContent).toContain('3D');
  });

  it('falls back cleanly to SVG when no renderer is available or the loader rejects', async () => {
    const failing = vi.fn(async () => { throw new Error('Network error'); });
    registerThreeRenderer(failing);

    const element = mount('view="3d"');
    await settle();
    expect(failing).toHaveBeenCalledOnce();
    expect(find(element, '.mm-stage__svg').hidden).toBe(false);
    expect(find(element, '.mm-stage svg [data-actor="p"]')).toBeTruthy();
    expect(find(element, '[data-view="2d"]').getAttribute('aria-pressed')).toBe('true');

    // Late registration activates 3D on an element that asked for view="3d".
    const { module, instances } = createMockThree();
    registerThreeRenderer(module);
    await settle();
    expect(instances).toHaveLength(1);
    expect(find(element, '.mm-stage__three').hidden).toBe(false);
  });

  it('handles view="3d" without a registered renderer by falling back cleanly when unavailable', async () => {
    vi.useRealTimers();
    // No registerThreeRenderer call: attempts dynamic import of @molecular-motion/three; in happy-dom
    // without WebGL 2 (or if the module cannot be imported), falls back cleanly to SVG.
    const element = mount('view="3d"');
    await vi.waitFor(() => {
      expect(find(element, '[data-view="3d"]').getAttribute('aria-busy')).toBe('false');
      expect(find(element, '[data-view="2d"]').getAttribute('aria-pressed')).toBe('true');
    });
    expect(find(element, '.mm-view-switch').hidden).toBe(false);
    expect(find(element, '.mm-stage__svg').hidden).toBe(false);
    expect(find(element, '.mm-stage svg [data-actor="p"]')).toBeTruthy();
  });
});
