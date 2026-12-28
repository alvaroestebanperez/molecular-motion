import { compileMechanism, instanceDefinition, MechanismValidationError, type CompiledMechanism } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';
import { buildSvgScene, mechanismReservation, renderSvg, type LayoutReservation } from '@molecular-motion/svg';
import { actorAt, canvasFor, createFigure, firstAppearances, ICON_PATHS, prefersReducedMotion, STEP_DURATION, stepIndexOf, stepTime, textScaleFor, upcomingActors, type Figure } from '@molecular-motion/svg/dom';
import { elementCss, tokenCss, type Theme } from './styles';
import { hasThreeRenderer, loadThreeRenderer, onThreeRendererChange, type ThreeRendererModule, type ThreeStageLike, type ViewMode } from './three';

/** A mechanism with what is worked out once for all its steps. */
interface Loaded { mechanism: CompiledMechanism; appearances: Map<string, number>; reservation: LayoutReservation }

const icon = (name: keyof typeof ICON_PATHS) => {
  const filled = name === 'play' || name === 'pause';
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}"${filled ? '' : ' stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true" focusable="false"><path d="${ICON_PATHS[name]}"/></svg>`;
};

const SHELL = `<style>${elementCss}</style><style></style>
<section class="mm-player">
<header class="mm-player__header" aria-atomic="true">
<div class="mm-player__bar"><p class="mm-player__eyebrow"></p><div class="mm-view-switch" hidden><div class="mm-segmented" role="group" aria-label="Figure view"><button type="button" data-view="2d" aria-pressed="true">2D</button><button type="button" data-view="3d" aria-pressed="false">3D</button></div><span class="mm-view-switch__status" role="status"></span></div></div>
<p class="mm-player__title"></p><p class="mm-player__summary"></p>
</header>
<div class="mm-stage" tabindex="0" role="group" aria-roledescription="mechanism viewer" aria-keyshortcuts="ArrowLeft ArrowRight Home End Space"><div class="mm-stage__svg"></div><div class="mm-stage__three" hidden></div></div>
<p class="mm-note" role="status"></p>
<div class="mm-controls" role="group" aria-label="Playback">
<button type="button" class="mm-controls__play"></button>
<button type="button" class="mm-icon-button" data-go="-1" aria-label="Previous step">${icon('previous')}</button>
<button type="button" class="mm-icon-button" data-go="1" aria-label="Next step">${icon('next')}</button>
<div class="mm-scrubber"><span class="mm-scrubber__count" aria-hidden="true"></span><ol class="mm-scrubber__track" aria-label="Steps"></ol></div>
</div>
<div class="mm-error" role="alert"></div>
</section>`;

const YAML_SCRIPT = 'script[type*="yaml"],script[type*="json"]';
let figures = 0;

// The module also loads where there is no DOM, as in a site rendered on a server; the element does nothing there.
const Base = (typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement;

/**
 * `<molecular-motion>`: an animated, keyboard-accessible figure of a mechanism written in YAML or JSON,
 * given inline or by URL. Attributes: `src`, `step`, `theme`, `controls`, `autoplay`, `loop`, `step-duration`, `view`.
 */
export class MolecularMotionElement extends Base {
  static readonly observedAttributes = ['src', 'step', 'theme', 'controls', 'autoplay', 'loop', 'step-duration', 'view'];

  readonly #idPrefix = `mme${++figures}`;
  readonly #root: ShadowRoot;
  readonly #figure: Figure;
  #loaded?: Loaded;
  /** The document on show or on its way, so moving the element in the page does not load it again. */
  #source?: string;
  #step = 0;
  #playing = false;
  #selected: string | null = null;
  #room = Infinity;
  #theme: Theme = 'light';
  #wantedView: ViewMode = '2d';
  #initializedView = false;
  #threeModule?: ThreeRendererModule;
  #threeStage?: ThreeStageLike;
  #threeLoading = false;
  #threeError = '';
  #threeToken = 0;
  #timer?: ReturnType<typeof setTimeout>;
  #request?: AbortController;
  /** Aborted on the way out of the page: it takes the listeners and observers with it. */
  #connection?: AbortController;

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: 'open' });
    this.#root.innerHTML = SHELL;
    const stage = this.#part('.mm-stage');
    const svgStage = this.#part('.mm-stage__svg');
    this.#figure = createFigure(svgStage, this.#idPrefix);
    this.#part('.mm-player').hidden = true;
    svgStage.addEventListener('click', event => this.#select(actorAt(event.target)));
    stage.addEventListener('keydown', event => this.#onKey(event));
    this.#part('.mm-controls').addEventListener('click', event => this.#onControl(event));
    this.#part('.mm-view-switch').addEventListener('click', event => this.#onViewClick(event));
  }

  connectedCallback(): void {
    const connection = this.#connection = new AbortController();
    const { signal } = connection;
    const until = (observer: { disconnect(): void }) => signal.addEventListener('abort', () => observer.disconnect());

    const theme = new MutationObserver(() => this.#applyTheme());
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the walk up the tree starts at the element
    for (let node: HTMLElement | null = this; node; node = node.parentElement) theme.observe(node, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    until(theme);
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => this.#applyTheme(), { signal });
    if (typeof ResizeObserver !== 'undefined') {
      const resize = new ResizeObserver(() => this.#measure());
      resize.observe(this.#part('.mm-stage'));
      until(resize);
    }
    const content = new MutationObserver(() => this.#load());
    content.observe(this, { childList: true, characterData: true, subtree: true });
    until(content);
    const stopRegistry = onThreeRendererChange(() => this.#onRendererChange());
    signal.addEventListener('abort', stopRegistry);

    if (!this.#initializedView) {
      this.#wantedView = this.#requestedView();
      this.#initializedView = true;
    }

    this.#applyTheme();
    // While the page is being parsed the element may be here before its text is.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => this.#load(), { signal });
    // Back in the page, or moved in it: go on from where it was.
    if (this.#wantedView === '3d') this.#activateThree(false);
    this.#draw(false);
    this.#schedule();
    this.#load();
  }

  disconnectedCallback(): void {
    this.#connection?.abort();
    this.#connection = undefined;
    this.#threeToken++;
    this.#threeLoading = false;
    this.#disposeThree();
    // An unfinished download starts again if the element comes back.
    if (this.#request) this.#source = undefined;
    this.#request?.abort();
    this.#request = undefined;
    clearTimeout(this.#timer);
    this.#figure.stop();
  }

  attributeChangedCallback(name: string, before: string | null, after: string | null): void {
    if (!this.#connection) return;
    // Also when it is given the value it had: the reader may have moved on since.
    if (name === 'step') this.#goTo(this.#initialStep());
    else if (name === 'view') this.#setView(this.#requestedView(), false);
    else if (before === after) return;
    else if (name === 'src') this.#load();
    else if (name === 'theme') this.#applyTheme();
    else if (name === 'autoplay') this.#setPlaying(this.#startsPlaying());
    else if (name === 'controls') this.#update();
    else this.#schedule();
  }

  #part<T extends HTMLElement>(selector: string): T { return this.#root.querySelector<T>(selector)!; }

  /** A boolean attribute, off also as `="false"`: some frameworks write it that way. */
  #has(name: string) { return this.hasAttribute(name) && this.getAttribute(name) !== 'false'; }

  #requestedView(): ViewMode { return this.getAttribute('view') === '3d' ? '3d' : '2d'; }

  // ---- The document ----

  #load(): void {
    const src = this.getAttribute('src')?.trim();
    if (!src && document.readyState === 'loading') return;
    const text = src ? '' : this.querySelector(YAML_SCRIPT)?.textContent ?? this.textContent ?? '';
    const source = src ? `src ${src}` : `text ${text}`;
    if (source === this.#source) return;
    this.#source = source;
    this.#request?.abort();
    this.#request = undefined;
    if (src) void this.#fetch(src);
    else if (text.trim()) this.#show(text);
    else this.#fail('There is no mechanism to show', ['Write its YAML inside <molecular-motion>, or give its URL in the src attribute.']);
  }

  async #fetch(src: string): Promise<void> {
    const request = this.#request = new AbortController();
    let text = '';
    let problem: string | undefined;
    try {
      const response = await fetch(src, { signal: request.signal });
      if (response.ok) text = await response.text();
      else problem = `${src}: the server answered ${`${response.status} ${response.statusText}`.trim()}.`;
    } catch (error) {
      problem = `${src}: ${error instanceof Error ? error.message : 'the request failed'}`;
    }
    // Another document was asked for meanwhile, or the element left the page.
    if (request.signal.aborted) return;
    this.#request = undefined;
    if (problem) this.#fail('The mechanism could not be loaded', [problem]);
    else this.#show(text);
  }

  #show(text: string): void {
    try {
      const mechanism = compileMechanism(parseMechanism(text));
      this.#loaded = { mechanism, appearances: firstAppearances(mechanism), reservation: mechanismReservation(mechanism) };
      this.#step = this.#initialStep();
      this.#selected = null;
      this.#threeStage?.selectActor?.(null);
      this.#playing = this.#startsPlaying();
      const { name } = mechanism.definition.mechanism;
      this.#part('.mm-player').setAttribute('aria-label', name);
      this.#part('.mm-stage').setAttribute('aria-label', name);
      this.#part('.mm-scrubber__track').replaceChildren(...mechanism.definition.steps.map((step, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.step = String(index);
        button.setAttribute('aria-label', `Step ${index + 1}: ${step.title}`);
        const item = document.createElement('li');
        item.append(button);
        return item;
      }));
      this.#update();
      this.#measure();
      this.#draw(false);
    } catch (error) {
      this.#fail('The mechanism is not valid', error instanceof MechanismValidationError ? error.issues : [error instanceof Error ? error.message : String(error)]);
    }
  }

  #fail(title: string, issues: readonly string[]): void {
    this.#loaded = undefined;
    this.#playing = false;
    this.#disposeThree();
    const heading = document.createElement('strong');
    heading.textContent = title;
    const list = document.createElement('ul');
    list.append(...issues.map(issue => { const item = document.createElement('li'); item.textContent = issue.trim(); return item; }));
    this.#update();
    this.#part('.mm-player').removeAttribute('aria-label');
    // Filled once it is on show, so assistive technology announces it.
    this.#part('.mm-error').replaceChildren(heading, list);
  }

  // ---- View (2D / 3D) ----

  #onViewClick(event: Event): void {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-view]') : null;
    if (!button) return;
    this.#setView(button.dataset.view === '3d' ? '3d' : '2d', true);
  }

  #setView(next: ViewMode, explicit: boolean): void {
    if (next === '2d') {
      this.#wantedView = '2d';
      this.#threeToken++;
      this.#threeLoading = false;
      this.#threeError = '';
      this.#disposeThree();
      this.#update();
      this.#draw(false);
      return;
    }
    this.#wantedView = '3d';
    this.#threeError = '';
    if (this.#threeStage) {
      this.#update();
      return;
    }
    this.#activateThree(explicit);
  }

  #onRendererChange(): void {
    this.#threeModule = undefined;
    if (this.#threeStage) {
      this.#disposeThree();
      if (hasThreeRenderer()) this.#activateThree(false);
      else {
        this.#wantedView = '2d';
        this.#update();
        this.#draw(false);
      }
      return;
    }
    if (hasThreeRenderer() && this.#requestedView() === '3d' && this.#wantedView !== '3d') {
      this.#setView('3d', false);
      return;
    }
    this.#update();
  }

  #activateThree(explicit: boolean): void {
    const token = ++this.#threeToken;
    this.#threeLoading = true;
    this.#update();
    void loadThreeRenderer().then(
      module => {
        if (token !== this.#threeToken || !this.#connection || this.#wantedView !== '3d') return;
        this.#threeLoading = false;
        if (!module.isWebGLAvailable()) {
          this.#fallbackToSvg(explicit ? '3D is unavailable (WebGL 2 is not supported).' : '');
          return;
        }
        this.#threeModule = module;
        if (this.#loaded) this.#mountThree(explicit);
        else this.#update();
      },
      () => {
        if (token !== this.#threeToken || !this.#connection || this.#wantedView !== '3d') return;
        this.#threeLoading = false;
        this.#fallbackToSvg(explicit ? '3D renderer is unavailable.' : '');
      },
    );
  }

  #mountThree(explicit: boolean): void {
    if (!this.#threeModule || !this.#loaded || !this.#connection || this.#threeStage) return;
    const threeHost = this.#part('.mm-stage__three');
    const svgStage = this.#part('.mm-stage__svg');
    this.#figure.stop();
    svgStage.hidden = true;
    threeHost.hidden = false;
    try {
      this.#threeStage = new this.#threeModule.ThreeStage(threeHost, {
        theme: this.#theme,
        onSelectActor: actorId => this.#setSelected(actorId),
      });
    } catch {
      this.#fallbackToSvg(explicit ? '3D could not be started in this browser.' : '');
      return;
    }
    this.#drawThree(false);
    if (this.#selected !== null) this.#threeStage.selectActor?.(this.#selected);
    this.#update();
  }

  #fallbackToSvg(message: string): void {
    this.#disposeThree();
    this.#wantedView = '2d';
    this.#threeLoading = false;
    this.#threeError = message;
    this.#update();
    this.#draw(false);
  }

  #disposeThree(): void {
    this.#threeStage?.dispose();
    this.#threeStage = undefined;
    const threeHost = this.#part('.mm-stage__three');
    threeHost.replaceChildren();
    threeHost.hidden = true;
    this.#part('.mm-stage__svg').hidden = false;
  }

  // ---- Playback ----

  /** The `step` attribute: an id, or an index counted from 0. */
  #initialStep(): number {
    const value = this.getAttribute('step');
    if (value === null || !this.#loaded) return 0;
    const { mechanism } = this.#loaded;
    const isId = mechanism.definition.steps.some(step => step.id === value);
    return stepIndexOf(mechanism, !isId && /^\s*\d+\s*$/.test(value) ? Number(value) : value);
  }

  #startsPlaying() { return this.#has('autoplay') && !prefersReducedMotion(); }

  #goTo(index: number): void {
    if (!this.#loaded) return;
    const step = Math.max(0, Math.min(this.#loaded.mechanism.length - 1, index));
    if (step === this.#step) return;
    this.#step = step;
    this.#update();
    this.#draw();
  }

  /** A step chosen by the reader, who then takes over from playback. */
  #visit(index: number): void { this.#setPlaying(false); this.#goTo(index); }

  #setPlaying(playing: boolean): void {
    if (!this.#loaded) return;
    this.#playing = playing;
    this.#update();
  }

  #togglePlaying(): void {
    if (!this.#playing && this.#step === this.#loaded!.mechanism.length - 1) this.#goTo(0);
    this.#setPlaying(!this.#playing);
  }

  #schedule(): void {
    clearTimeout(this.#timer);
    if (!this.#playing || !this.#loaded || !this.#connection) return;
    const { mechanism } = this.#loaded;
    const asked = Number(this.getAttribute('step-duration'));
    this.#timer = setTimeout(() => {
      if (this.#step < mechanism.length - 1) this.#goTo(this.#step + 1);
      else if (this.#has('loop') && mechanism.length > 1) this.#goTo(0);
      else this.#setPlaying(false);
    }, stepTime(mechanism.at(this.#step), asked > 0 ? asked : STEP_DURATION));
  }

  #select(actor: string | null): void {
    const selected = actor === this.#selected ? null : actor;
    this.#setSelected(selected, true);
  }

  #setSelected(actor: string | null, syncThree = false): void {
    if (actor === this.#selected || !this.#loaded) return;
    this.#selected = actor;
    if (syncThree) this.#threeStage?.selectActor?.(actor);
    this.#update();
    if (!this.#threeStage) this.#draw();
  }

  #onControl(event: Event): void {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (!button || !this.#loaded) return;
    if (button.dataset.step) this.#visit(Number(button.dataset.step));
    else if (button.dataset.go) this.#visit(this.#step + Number(button.dataset.go));
    else this.#togglePlaying();
  }

  #onKey(event: KeyboardEvent): void {
    if (!this.#loaded || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const actor = actorAt(event.target);
    if (event.key === 'ArrowRight') this.#visit(this.#step + 1);
    else if (event.key === 'ArrowLeft') this.#visit(this.#step - 1);
    else if (event.key === 'Home') this.#visit(0);
    else if (event.key === 'End') this.#visit(this.#loaded.mechanism.length - 1);
    else if (event.key === 'Escape') this.#select(null);
    else if (event.key === 'Enter' && actor) this.#select(actor);
    else if (event.key === ' ') { if (actor) this.#select(actor); else this.#togglePlaying(); }
    else return;
    event.preventDefault();
  }

  // ---- Drawing ----

  #applyTheme(): void {
    const asked = this.getAttribute('theme');
    const near = this.closest('[data-theme=dark],[data-theme=light],.mm-theme-dark');
    const theme: Theme = asked === 'dark' || asked === 'light' ? asked
      : near ? (near.getAttribute('data-theme') === 'light' ? 'light' : 'dark')
      : window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    this.#theme = theme;
    const tokens = this.#root.querySelectorAll('style')[1]!;
    const css = tokenCss(theme);
    if (tokens.textContent !== css) tokens.textContent = css;
    this.#part('.mm-player').classList.toggle('mm-theme-dark', theme === 'dark');
    this.#threeStage?.setTheme(theme);
  }

  /** The room the figure has decides its canvas and how large its small text is drawn. */
  #measure(): void {
    const stage = this.#part('.mm-stage');
    // Not laid out yet, or in a closed tab or fold.
    const room = stage.clientWidth || this.#room;
    if (room === this.#room) return;
    const resized = canvasFor(room) !== canvasFor(this.#room);
    this.#room = room;
    stage.style.setProperty('--mm-text-scale', String(textScaleFor(room)));
    if (resized && !this.#threeStage && this.#part('.mm-stage__svg').firstElementChild) this.#draw();
  }

  #draw(animate = true): void {
    if (!this.#loaded) return;
    if (this.#wantedView === '3d' && this.#threeModule) {
      if (!this.#threeStage) this.#mountThree(false);
      else this.#drawThree(animate);
      return;
    }
    const { mechanism, appearances, reservation } = this.#loaded;
    const { width, height } = canvasFor(this.#room);
    const scene = buildSvgScene(mechanism.at(this.#step), { width, height, ghosts: upcomingActors(appearances, this.#step), reservation });
    this.#figure.draw(scene, renderSvg(scene, { idPrefix: this.#idPrefix, selectedActor: this.#selected, groupIdenticalCopies: true }));
  }

  #drawThree(animate: boolean): void {
    if (!this.#loaded || !this.#threeStage) return;
    const { mechanism, appearances, reservation } = this.#loaded;
    const scene = buildSvgScene(mechanism.at(this.#step), { ghosts: upcomingActors(appearances, this.#step), reservation });
    this.#threeStage.show(scene, { animate });
  }

  /** Everything around the figure, from the current state. */
  #update(): void {
    this.#part('.mm-player').hidden = false;
    for (const part of ['.mm-player__header', '.mm-stage', '.mm-note']) this.#part(part).hidden = !this.#loaded;
    this.#part('.mm-controls').hidden = !this.#loaded || this.getAttribute('controls') === 'false';
    this.#part('.mm-error').hidden = !!this.#loaded;
    this.#schedule();
    if (!this.#loaded) return;

    this.#part('.mm-error').replaceChildren();
    const { mechanism } = this.#loaded;
    const last = mechanism.length - 1;
    const { step, definition } = mechanism.at(this.#step);
    const summary = step.summary ?? step.description ?? '';
    // Steps the reader asks for are announced; during playback that would be a constant interruption.
    this.#part('.mm-player__header').setAttribute('aria-live', this.#playing ? 'off' : 'polite');
    this.#text('.mm-player__eyebrow', `Step ${this.#step + 1}/${mechanism.length}`);
    this.#text('.mm-player__title', step.title);
    this.#text('.mm-player__summary', summary);
    this.#part('.mm-player__summary').hidden = !summary;

    const showSwitch = hasThreeRenderer() || this.#threeModule !== undefined || this.getAttribute('view') === '3d';
    this.#part('.mm-view-switch').hidden = !showSwitch;
    const wanted3d = this.#wantedView === '3d';
    this.#part('[data-view="2d"]').setAttribute('aria-pressed', String(!wanted3d));
    const btn3d = this.#part('[data-view="3d"]');
    btn3d.setAttribute('aria-pressed', String(wanted3d));
    btn3d.setAttribute('aria-busy', String(this.#threeLoading));
    this.#text('.mm-view-switch__status', this.#threeLoading ? 'Loading 3D…' : this.#threeError);

    const actor = this.#selected ? instanceDefinition(definition, this.#selected) : undefined;
    const label = document.createElement('strong');
    label.textContent = actor ? actor.label ?? actor.id : '';
    this.#part('.mm-note').replaceChildren(...(actor ? [label, actor.description ? ` — ${actor.description}` : ''] : []));

    const play = this.#part('.mm-controls__play');
    const action = this.#playing ? 'Pause' : 'Play';
    if (play.getAttribute('aria-label') !== action) {
      play.setAttribute('aria-label', action);
      play.innerHTML = icon(this.#playing ? 'pause' : 'play');
    }
    // `aria-disabled`, not `disabled`: at either end the button keeps the focus it has instead of dropping it.
    this.#part('[data-go="-1"]').setAttribute('aria-disabled', String(this.#step === 0));
    this.#part('[data-go="1"]').setAttribute('aria-disabled', String(this.#step === last));
    this.#text('.mm-scrubber__count', `${this.#step + 1} / ${mechanism.length}`);
    for (const [index, button] of this.#root.querySelectorAll('.mm-scrubber__track button').entries()) {
      button.className = index === this.#step ? 'is-active' : index < this.#step ? 'is-past' : '';
      if (index === this.#step) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
    }
  }

  /** Written only when it changes, so a live region says nothing twice. */
  #text(selector: string, text: string): void {
    const part = this.#part(selector);
    if (part.textContent !== text) part.textContent = text;
  }
}
