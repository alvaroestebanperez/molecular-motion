// @vitest-environment happy-dom
import { act, StrictMode, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { validateMechanism, type MechanismDefinition } from '@molecular-motion/core';
import { useMechanismPlayer } from '../src/player';
import { MolecularMechanism } from '../src/MolecularMechanism';

const definition = (length: number) => validateMechanism({
  schemaVersion: 7, mechanism: { id: 'demo', name: 'Demo' }, actors: [{ id: 'p', type: 'protein' }],
  steps: Array.from({ length }, (_, i) => ({ id: 's' + i, title: 'Step ' + i, actions: [] })),
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('keeps selectable actors reachable and the playback switch named on mobile', () => {
  const doc = definition(2);
  doc.steps[0]!.actions = [{ type: 'show', actor: 'p' }];
  act(() => root.render(<MolecularMechanism definition={doc} />));
  expect(container.querySelector('svg[role="group"] [data-actor][role="button"]')).toBeTruthy();
  expect(container.querySelector('[role="switch"]')?.getAttribute('aria-label')).toBe('Auto-play');
});

it.each([false, true])('reports a step once when a callback updates parent state (new definition: %s)', recreate => {
  const calls: string[] = [];
  const doc = definition(2);
  function Parent() {
    const [count, setCount] = useState(0);
    const player = useMechanismPlayer(recreate ? definition(2) : doc, {
      onStepChange: snapshot => {
        calls.push(count + ':' + snapshot.step.id);
        if (count < 3) setCount(count + 1);
      },
    });
    return <button onClick={player.next}>Next</button>;
  }
  act(() => root.render(<StrictMode><Parent /></StrictMode>));
  expect(calls).toEqual(['0:s0']);
  act(() => container.querySelector('button')!.click());
  expect(calls).toEqual(['0:s0', '1:s1']);
});

it('reports a new mechanism or a renamed step even at the same index', () => {
  const calls: string[] = [];
  function Player({ id, step }: { id: string; step: string }) {
    const doc = definition(1);
    doc.mechanism.id = id;
    doc.steps[0]!.id = step;
    useMechanismPlayer(doc, { onStepChange: s => calls.push(s.definition.mechanism.id + '/' + s.step.id) });
    return null;
  }
  act(() => root.render(<Player id="one" step="start" />));
  act(() => root.render(<Player id="two" step="start" />));
  act(() => root.render(<Player id="two" step="begin" />));
  expect(calls).toEqual(['one/start', 'two/start', 'two/begin']);
});

it('moves back immediately after a definition shrinks and keeps the new index when it grows', () => {
  function Player({ doc }: { doc: MechanismDefinition }) {
    const player = useMechanismPlayer(doc, { initialStep: 6 });
    return <button onClick={player.previous}>{player.snapshot.step.id}</button>;
  }
  const render = (length: number) => act(() => root.render(<Player doc={definition(length)} />));
  render(7);
  expect(container.textContent).toBe('s6');
  render(3);
  expect(container.textContent).toBe('s2');
  act(() => container.querySelector('button')!.click());
  expect(container.textContent).toBe('s1');
  render(7);
  expect(container.textContent).toBe('s1');
});
