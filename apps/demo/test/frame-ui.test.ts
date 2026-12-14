// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { frameCode } from '../src/iframe';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('serializes a title as a single attribute and preserves query parameters', () => {
  const title = 'A & B "quoted" <example>';
  const url = 'https://example.test/embed/?theme=dark&controls=0#/gene-expression';
  const host = document.createElement('div');
  host.innerHTML = frameCode(url, title);
  const frame = host.querySelector('iframe')!;
  expect(frame.title).toBe(title);
  expect(frame.src).toBe(url);
  expect(frame.getAttribute('loading')).toBe('lazy');
  expect(frame.width).toBe('100%');
});

it('respects reduced motion, navigates the frame, and recovers after an invalid hash', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  vi.spyOn(media, 'matches', 'get').mockReturnValue(true);
  vi.spyOn(window, 'matchMedia').mockReturnValue(media);
  history.replaceState(null, '', '/embed/?theme=dark&autoplay=1#/gene-expression/elongation');
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => { await import('../src/frame'); });
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(document.querySelector('h1')?.textContent).toBe('Elongation');
  expect(document.querySelector('button[aria-label="Play"]')).toBeTruthy();
  expect(document.querySelector('footer a')?.textContent).toBe('Made with Molecular Motion');
  act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Next step"]')!.click());
  expect(document.querySelector('h1')?.textContent).toBe('Release');

  const navigate = (hash: string) => act(async () => {
    location.hash = hash;
    await new Promise<void>(resolve => window.addEventListener('hashchange', () => resolve(), { once: true }));
  });
  await navigate('#/unknown');
  expect(document.querySelector('[role=alert]')?.textContent).toContain('unavailable');
  expect(document.querySelector('.mm-stage')).toBeNull();
  await navigate('#/parp1-ssb-repair/parylation');
  expect(document.querySelector('h1')?.textContent).toBe('PARylation');
});
