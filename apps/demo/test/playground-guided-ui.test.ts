// @vitest-environment happy-dom
import { builtinRegistry } from '@molecular-motion/core';
import axe from 'axe-core';
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { buildAiPrompt } from '../src/ai-prompt';
import { PLAYGROUND_TEMPLATES } from '../src/playground-templates';

const listeners: EventListenerOrEventListenerObject[] = [];
const originalAddListener = window.addEventListener.bind(window);

async function openPlayground() {
  vi.resetModules();
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    if (type === 'hashchange' && listener) listeners.push(listener);
    return originalAddListener(type, listener, options);
  });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.location.hash = '#/playground';
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => { await import('../src/main'); });
  return document.querySelector<HTMLTextAreaElement>('.playground textarea')!;
}

afterEach(() => {
  while (listeners.length) window.removeEventListener('hashchange', listeners.pop()!);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setInputValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  act(() => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    if (el instanceof HTMLInputElement) {
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
}

it('starts from a biological template via the accessible template dialog', async () => {
  const editor = await openPlayground();

  const templateBtn = document.querySelector<HTMLButtonElement>('.template-btn')!;
  expect(templateBtn.textContent).toBe('New from template');

  act(() => { templateBtn.click(); });
  const dialog = document.querySelector<HTMLDialogElement>('dialog.template-dialog');
  expect(dialog).not.toBeNull();

  const cards = [...dialog!.querySelectorAll<HTMLButtonElement>('.template-card')];
  expect(cards).toHaveLength(4);
  expect(cards.map(c => c.querySelector('strong')?.textContent)).toEqual(PLAYGROUND_TEMPLATES.map(t => t.title));

  const axeDialog = await axe.run(dialog!, { rules: { 'color-contrast': { enabled: false } } });
  expect(axeDialog.violations).toEqual([]);

  // Pick Transcription / RNA pairing
  act(() => { cards[3]!.click(); });
  expect(document.querySelector('dialog.template-dialog')).toBeNull();
  expect(editor.value).toBe(PLAYGROUND_TEMPLATES[3]!.source);
  expect(document.querySelector('.editor__bar i')?.textContent).toBe('Valid');
  expect(document.querySelector('.mm-stage svg')).not.toBeNull();
});

it('builds actors, steps, and dynamic actions directly into YAML with accessible forms', async () => {
  const editor = await openPlayground();

  // Start from Protein–DNA binding template
  act(() => { document.querySelector<HTMLButtonElement>('.template-btn')!.click(); });
  act(() => { document.querySelectorAll<HTMLButtonElement>('.template-card')[0]!.click(); });

  const triggers = () => [...document.querySelectorAll<HTMLButtonElement>('.guided__btn')];
  expect(triggers().map(b => b.textContent)).toEqual(['+ Actor', '+ Step', '+ Action']);

  // 1. + Actor
  act(() => { triggers()[0]!.click(); });
  const actorPanel = document.querySelector<HTMLElement>('.guided__panel')!;
  const axeActor = await axe.run(document.querySelector('.editor')!, { rules: { 'color-contrast': { enabled: false } } });
  expect(axeActor.violations).toEqual([]);

  const actorLabel = actorPanel.querySelector<HTMLInputElement>('input[placeholder*="Kinase"]')!;
  const actorId = actorPanel.querySelector<HTMLInputElement>('input[placeholder*="kinase-x"]')!;
  const actorComp = actorPanel.querySelectorAll<HTMLSelectElement>('select')[1]!;
  setInputValue(actorLabel, 'Mediator');
  expect(actorId.value).toBe('mediator');
  setInputValue(actorComp, 'cytoplasm');
  act(() => { actorPanel.querySelector<HTMLFormElement>('form')!.requestSubmit(); });

  expect(editor.value).toContain('- id: mediator');
  expect(editor.value).toContain('compartments: [nucleus, cytoplasm]');
  expect(document.querySelector('.editor__bar i')?.textContent).toBe('Valid');
  expect(document.querySelector('.guided__status')?.textContent).toContain('mediator');

  // 2. + Step
  act(() => { triggers()[1]!.click(); });
  const stepPanel = document.querySelector<HTMLElement>('.guided__panel')!;
  const axeStep = await axe.run(stepPanel, { rules: { 'color-contrast': { enabled: false } } });
  expect(axeStep.violations).toEqual([]);

  const stepTitle = stepPanel.querySelector<HTMLInputElement>('input[placeholder*="dissociation"]')!;
  const stepId = stepPanel.querySelector<HTMLInputElement>('input[placeholder*="auto-generated"]')!;
  const stepSummary = stepPanel.querySelector<HTMLInputElement>('input[placeholder*="summary"]')!;
  setInputValue(stepTitle, 'Nuclear export');
  expect(stepId.value).toBe('nuclear-export');
  setInputValue(stepSummary, 'Factor moves back to the cytoplasm');
  act(() => { stepPanel.querySelector<HTMLFormElement>('form')!.requestSubmit(); });

  expect(editor.value).toContain('- id: nuclear-export');
  expect(editor.value.slice(editor.selectionStart - 1, editor.selectionStart + 1)).toBe('[]');
  expect(document.querySelector('.editor__bar i')?.textContent).toBe('Valid');

  // 3. + Action into the newly created step
  act(() => { triggers()[2]!.click(); });
  const actionPanel = document.querySelector<HTMLElement>('.guided__panel')!;
  expect(actionPanel.querySelector('.guided__form-head')?.textContent).toContain('Nuclear export');

  const typeSelect = actionPanel.querySelector<HTMLSelectElement>('select')!;
  const optionValues = [...typeSelect.querySelectorAll('option')].map(o => o.value);
  expect(optionValues).toHaveLength(builtinRegistry.list().length);
  expect(optionValues).toContain('translocate');

  setInputValue(typeSelect, 'translocate');
  const axeAction = await axe.run(actionPanel, { rules: { 'color-contrast': { enabled: false } } });
  expect(axeAction.violations).toEqual([]);

  const selects = [...actionPanel.querySelectorAll<HTMLSelectElement>('select')];
  const actorSelect = selects[1]!;
  const toSelect = selects[2]!;
  expect([...actorSelect.querySelectorAll('option')].map(o => o.value)).toContain('mediator');
  expect([...toSelect.querySelectorAll('option')].map(o => o.value)).toContain('cytoplasm');

  setInputValue(actorSelect, 'factor');
  setInputValue(toSelect, 'cytoplasm');
  act(() => { actionPanel.querySelector<HTMLFormElement>('form')!.requestSubmit(); });

  expect(editor.value).toContain('- type: translocate');
  expect(editor.value).toContain('actor: factor');
  expect(editor.value).toContain('to: cytoplasm');
  expect(document.querySelector('.editor__bar i')?.textContent).toBe('Valid');
});

it('copies the AI prompt to clipboard and falls back to an accessible selectable dialog when clipboard fails', async () => {
  await openPlayground();

  const copyBtn = document.querySelector<HTMLButtonElement>('.ai-prompt-btn')!;
  expect(copyBtn.textContent).toBe('Copy AI prompt');

  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  await act(async () => { copyBtn.click(); });
  expect(write).toHaveBeenCalledWith(buildAiPrompt());
  expect(document.querySelector('.ai-prompt__status')?.textContent).toBe('AI prompt copied.');

  const axeHeader = await axe.run(document.querySelector('.playground__heading')!, { rules: { 'color-contrast': { enabled: false } } });
  expect(axeHeader.violations).toEqual([]);

  // Fallback when clipboard rejects
  write.mockRejectedValue(new Error('Permission denied'));
  await act(async () => { copyBtn.click(); });
  const fallbackDialog = document.querySelector<HTMLDialogElement>('dialog.ai-prompt-dialog');
  expect(fallbackDialog).not.toBeNull();
  const promptField = fallbackDialog!.querySelector<HTMLTextAreaElement>('textarea')!;
  expect(promptField.value).toBe(buildAiPrompt());
  expect(document.activeElement).toBe(promptField);
  expect(fallbackDialog!.querySelector('[role="status"]')?.textContent).toContain('manually');

  const axeFallback = await axe.run(fallbackDialog!, { rules: { 'color-contrast': { enabled: false } } });
  expect(axeFallback.violations).toEqual([]);
});
