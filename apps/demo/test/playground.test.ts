// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); });

it('keeps the playground route and draft on skip, then recovers from an invalid label', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.location.hash = '#/playground';
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => { await import('../src/main'); });
  const editor = document.querySelector('textarea')!;
  const edit = (value: string) => act(() => {
    // Use the browser setter so React receives the change as user input.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor, value);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const draft = editor.value + '\n# My draft';
  edit(draft);
  act(() => document.querySelector<HTMLAnchorElement>('.skip-link')!.click());
  expect(window.location.hash).toBe('#/playground');
  expect(document.activeElement).toBe(document.getElementById('content'));
  expect(document.querySelector('textarea')?.value).toBe(draft);

  const invalid = draft.replace('label: PARP1', 'label: 123');
  edit(invalid);
  expect(document.querySelector('[role=alert]')?.textContent).toContain('.label must be a string');
  expect(document.querySelector('textarea')?.value).toBe(invalid);
  edit(draft);
  expect(document.querySelector('[role=alert]')).toBeNull();
  expect(document.querySelector('.mm-stage svg')).toBeTruthy();
});
