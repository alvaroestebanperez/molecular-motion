// @vitest-environment happy-dom
import axe from 'axe-core';
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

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

function setValue(textarea: HTMLTextAreaElement, value: string, caret = value.length) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, value);
    textarea.setSelectionRange(caret, caret);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function keyDown(target: HTMLElement, init: KeyboardEventInit) {
  let event!: KeyboardEvent;
  act(() => {
    event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
  });
  return event;
}

it('opens schema-aware suggestions with Ctrl+Space, navigates with keyboard, inserts selection and passes axe', async () => {
  const editor = await openPlayground();
  editor.focus();

  const snippet = `${editor.value.trimEnd()}\n      - type: bi`;
  setValue(editor, snippet);

  // Prefix typing inside action.type auto-opens the suggestion listbox
  const listbox = document.querySelector<HTMLUListElement>('[role="listbox"]');
  expect(listbox).not.toBeNull();
  expect(editor.getAttribute('aria-controls')).toBe(listbox!.id);
  expect(editor.getAttribute('aria-activedescendant')).toBe(`${listbox!.id}-opt-0`);

  const options = [...listbox!.querySelectorAll('[role="option"]')];
  expect(options[0]?.textContent).toContain('bind');

  // Verify accessible DOM with open suggestions
  const axeOpen = await axe.run(document.querySelector('.editor')!, { rules: { 'color-contrast': { enabled: false } } });
  expect(axeOpen.violations).toEqual([]);

  // Accept suggestion with Enter
  keyDown(editor, { key: 'Enter' });
  expect(editor.value.endsWith('- type: bind')).toBe(true);
  expect(document.querySelector('[role="listbox"]')).toBeNull();

  // Trigger suggestions manually with Ctrl+Space on the next line to inspect bind fields
  const nextLine = `${editor.value}\n        `;
  setValue(editor, nextLine);
  keyDown(editor, { key: ' ', code: 'Space', ctrlKey: true });
  const fieldList = document.querySelector<HTMLUListElement>('[role="listbox"]');
  expect(fieldList).not.toBeNull();
  const firstId = editor.getAttribute('aria-activedescendant');
  keyDown(editor, { key: 'ArrowDown' });
  expect(editor.getAttribute('aria-activedescendant')).not.toBe(firstId);
  keyDown(editor, { key: 'ArrowUp' });
  expect(editor.getAttribute('aria-activedescendant')).toBe(firstId);

  // Escape closes suggestions without changing the document
  keyDown(editor, { key: 'Escape' });
  expect(document.querySelector('[role="listbox"]')).toBeNull();

  // Suggest button toggles suggestions and chains key -> dynamic actor value suggestions
  const suggestBtn = document.querySelector<HTMLButtonElement>('.editor__assist-btn')!;
  act(() => { suggestBtn.click(); });
  const keyOptions = [...document.querySelectorAll<HTMLLIElement>('[role="option"]')];
  expect(keyOptions[0]?.textContent).toContain('actor');
  keyDown(editor, { key: 'Tab' });
  expect(editor.value.endsWith('        actor: ')).toBe(true);
  // Value suggestions for `actor:` stay open immediately with declared document actors
  const actorOptions = [...document.querySelectorAll<HTMLLIElement>('[role="option"]')].map(el => el.querySelector('code')?.textContent);
  expect(actorOptions).toContain('parp1');
  expect(actorOptions).toContain('dna');
});

it('indents with Tab and releases Tab focus after Escape without trapping the keyboard', async () => {
  const editor = await openPlayground();
  editor.focus();
  setValue(editor, 'schemaVersion: 7\nmechanism:', 17);

  // Tab inserts 2 spaces
  const tabEvent = keyDown(editor, { key: 'Tab' });
  expect(tabEvent.defaultPrevented).toBe(true);
  expect(editor.value).toBe('schemaVersion: 7\n  mechanism:');
  expect(editor.selectionStart).toBe(19);

  // Shift+Tab outdents 2 spaces
  const shiftTabEvent = keyDown(editor, { key: 'Tab', shiftKey: true });
  expect(shiftTabEvent.defaultPrevented).toBe(true);
  expect(editor.value).toBe('schemaVersion: 7\nmechanism:');

  // Escape enables leaving the textarea on the next Tab press
  keyDown(editor, { key: 'Escape' });
  expect(document.querySelector('.editor__shortcut')?.textContent).toContain('Tab now moves focus');
  const leaveEvent = keyDown(editor, { key: 'Tab' });
  expect(leaveEvent.defaultPrevented).toBe(false);
});

it('shows clickable line-numbered diagnostics and jumps focus/selection to the offending line', async () => {
  const editor = await openPlayground();
  const broken = editor.value.replace('label: PARP1', 'label: 123');
  const expectedLine = broken.split('\n').findIndex(line => line.includes('label: 123')) + 1;
  setValue(editor, broken, 0);

  expect(document.querySelector('.editor__bar i')?.textContent).toBe('Invalid');
  expect(editor.getAttribute('aria-invalid')).toBe('true');

  const alert = document.querySelector<HTMLElement>('[role="alert"]');
  expect(alert).not.toBeNull();
  const button = alert!.querySelector<HTMLButtonElement>('.diagnostics__item');
  expect(button).not.toBeNull();
  expect(button!.textContent).toContain(`Line ${expectedLine}`);
  expect(button!.textContent).toContain('.label must be a string');

  // Verify accessible DOM for diagnostics panel
  const axeDiag = await axe.run(alert!, { rules: { 'color-contrast': { enabled: false } } });
  expect(axeDiag.violations).toEqual([]);

  // Clicking the diagnostic focuses the textarea and selects `123` on the exact line
  act(() => { button!.click(); });
  expect(document.activeElement).toBe(editor);
  expect(editor.value.slice(editor.selectionStart, editor.selectionEnd)).toBe('123');
  expect(document.querySelector('.editor__cursor')?.textContent).toContain(`Ln ${expectedLine}`);
});
