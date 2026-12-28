// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileMechanism, type MechanismInput } from '@molecular-motion/core';
import { buildSvgScene, renderSvg } from '../../src/index';
import { createFigure, parseViewBox } from '../../src/dom';

const DOC: MechanismInput = {
  schemaVersion: 8,
  mechanism: { id: 'dom-focus', name: 'DOM viewBox animation test' },
  compartments: ['nucleus'],
  actors: [
    {
      id: 'dna',
      type: 'dna',
      compartment: 'nucleus',
      nucleic: { length: 100 },
      sites: [{ id: 'nick', at: 20, strand: 'top' }],
    },
    { id: 'sensor', type: 'protein', label: 'Sensor', compartment: 'nucleus' },
  ],
  steps: [
    {
      id: 'wide',
      title: 'Wide view',
      actions: [{ type: 'show', actor: 'sensor' }],
    },
    {
      id: 'zoomed',
      title: 'Zoomed on nick',
      focus: { target: 'dna', span: [10, 30] },
      annotations: [{ id: 'n1', target: 'dna.nick', text: 'Break site', emphasis: 'alert' }],
      actions: [{ type: 'cleave', target: 'dna.nick', lesion: 'nick' }],
    },
  ],
};

describe('createFigure smooth viewBox interpolation (ADR 0006 D4)', () => {
  const mechanism = compileMechanism(DOC);
  const wideScene = buildSvgScene(mechanism.at(0));
  const zoomedScene = buildSvgScene(mechanism.at(1));
  const wideMarkup = renderSvg(wideScene, { idPrefix: 'f' });
  const zoomedMarkup = renderSvg(zoomedScene, { idPrefix: 'f' });

  let container: HTMLDivElement;
  let reducedMotion = false;
  const originalGetComputedStyle = window.getComputedStyle;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.useFakeTimers();
    reducedMotion = false;
    container = document.createElement('div');
    document.body.append(container);
    window.getComputedStyle = (() => ({
      transitionDuration: '800ms',
      transitionTimingFunction: 'linear',
    })) as unknown as typeof window.getComputedStyle;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    vi.useRealTimers();
    container.remove();
    window.getComputedStyle = originalGetComputedStyle;
    window.matchMedia = originalMatchMedia;
  });

  it('interpolates viewBox smoothly while keeping the SVG and persistent actor nodes intact', () => {
    const figure = createFigure(container, 'f');
    figure.draw(wideScene, wideMarkup);
    const svg = container.firstElementChild!;
    const sensor = svg.querySelector('[data-key="actor:sensor"]');
    expect(parseViewBox(svg.getAttribute('viewBox'))).toEqual([0, 0, 960, 540]);

    figure.draw(zoomedScene, zoomedMarkup);
    // Same SVG root and persistent actor node (no DOM replacement).
    expect(container.firstElementChild).toBe(svg);
    expect(svg.querySelector('[data-key="actor:sensor"]')).toBe(sensor);
    // Annotation layer is patched in right away.
    expect(svg.querySelector('[data-key="annotation:n1"]')).not.toBeNull();

    // Midway through the 800ms linear transition, viewBox width is strictly between 960 and focusBox.width.
    vi.advanceTimersByTime(400);
    const mid = parseViewBox(svg.getAttribute('viewBox'))!;
    expect(mid[2]).toBeLessThan(960);
    expect(mid[2]).toBeGreaterThan(zoomedScene.focusBox!.width);

    // At completion, viewBox settles cleanly at the target focusBox.
    vi.advanceTimersByTime(600);
    const end = parseViewBox(svg.getAttribute('viewBox'))!;
    expect(end).toEqual([
      zoomedScene.focusBox!.x,
      zoomedScene.focusBox!.y,
      zoomedScene.focusBox!.width,
      zoomedScene.focusBox!.height,
    ]);
  });

  it('starts an interrupting transition from the currently visible intermediate viewBox', () => {
    const figure = createFigure(container, 'f');
    figure.draw(wideScene, wideMarkup);
    const svg = container.firstElementChild!;
    figure.draw(zoomedScene, zoomedMarkup);
    vi.advanceTimersByTime(400);
    const interruptedWidth = parseViewBox(svg.getAttribute('viewBox'))![2];
    expect(interruptedWidth).toBeLessThan(960);

    // Reverse back to wide view mid-flight: first frame stays near interruptedWidth and smoothly widens back to 960.
    figure.draw(wideScene, wideMarkup);
    vi.advanceTimersToNextFrame();
    const firstBackWidth = parseViewBox(svg.getAttribute('viewBox'))![2];
    expect(Math.abs(firstBackWidth - interruptedWidth)).toBeLessThan(5);

    vi.advanceTimersByTime(900);
    expect(parseViewBox(svg.getAttribute('viewBox'))).toEqual([0, 0, 960, 540]);
  });

  it('jumps immediately to the target viewBox under prefers-reduced-motion', () => {
    reducedMotion = true;
    const figure = createFigure(container, 'f');
    figure.draw(wideScene, wideMarkup);
    const svg = container.firstElementChild!;
    figure.draw(zoomedScene, zoomedMarkup);
    expect(parseViewBox(svg.getAttribute('viewBox'))).toEqual([
      zoomedScene.focusBox!.x,
      zoomedScene.focusBox!.y,
      zoomedScene.focusBox!.width,
      zoomedScene.focusBox!.height,
    ]);
  });
});
