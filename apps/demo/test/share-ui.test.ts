// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const editor = () => find<HTMLTextAreaElement>('textarea');
const link = () => find<HTMLInputElement>('dialog input')?.value;
const click = (selector: string) => act(() => find(selector).click());
const edit = (value: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor(), value);
  editor().dispatchEvent(new Event('input', { bubbles: true }));
});
const navigate = async (hash: string) => {
  await act(async () => {
    window.location.hash = hash;
    await new Promise<void>(resolve => window.addEventListener('hashchange', () => resolve(), { once: true }));
  });
};
const share = async () => {
  await act(async () => { find('button.share').click(); });
  await vi.waitFor(() => expect(link()).toBeTruthy());
  return link();
};

it('shares a step, edits a copy and keeps independent drafts across hash navigation', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.location.hash = '#/mechanisms/gene-expression';
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => { await import('../src/main'); });
  click('.mm-scrubber__track li:nth-child(3) button');
  const short = await share();
  expect(short).toMatch(/#\/playground\/example\/gene-expression\/elongation$/);
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  await act(async () => { find('.share-dialog__link button').click(); });
  expect(write).toHaveBeenCalledWith(short);
  expect(find('dialog [role=status]').textContent).toBe('Link copied.');
  click('dialog .segmented button:last-child');
  const code = () => find<HTMLTextAreaElement>('dialog textarea').value;
  expect(code()).toContain('/embed/#/gene-expression/elongation');
  await act(async () => {
    const select = find<HTMLSelectElement>('dialog select');
    select.value = '3';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  click('dialog input[type=checkbox]');
  expect(code()).toContain('/embed/?controls=0#/gene-expression/release');
  await act(async () => { find('.share-dialog__link button').click(); });
  expect(write).toHaveBeenLastCalledWith(code());
  expect(find('dialog [role=status]').textContent).toBe('Code copied.');
  await act(async () => { find('dialog .segmented button:first-child').click(); });
  expect(link()).toBe(short);

  await navigate('#/playground');
  click('.mm-scrubber__track li:nth-child(3) button');
  click('.segmented [aria-pressed=true]');
  expect(find('.mm-player__eyebrow').textContent).toMatch(/^Step 1\//);
  const original = editor().value + '\n# Local notes';
  edit(original);
  click('.mm-scrubber__track li:nth-child(2) button');
  await navigate(new URL(short).hash);
  expect(find('.mm-player__eyebrow').textContent).toBe('Step 3/7');
  const modified = editor().value + '\n# My copy 🧬';
  edit(modified);
  const custom = await share();
  expect(custom).toMatch(/#\/playground\/share\/v1\//);
  expect(location.hash).toBe(new URL(short).hash);
  write.mockRejectedValue(new Error('Clipboard unavailable'));
  await act(async () => { find('.share-dialog__link button').click(); });
  expect(find('dialog [role=status]').textContent).toContain('manually');
  expect(document.activeElement).toBe(find('dialog input'));
  click('dialog .segmented button:last-child');
  expect(code()).toContain('/embed/#/share/v1/');
  await act(async () => { find('.share-dialog__link button').click(); });
  expect(document.activeElement).toBe(find('dialog textarea'));

  await navigate(new URL(custom).hash);
  await vi.waitFor(() => expect(editor()?.value).toBe(modified));
  expect(find('.mm-player__eyebrow').textContent).toBe('Step 3/7');
  edit('invalid');
  expect(find<HTMLButtonElement>('button.share').disabled).toBe(true);
  await navigate('#/playground/share/v1/broken');
  await vi.waitFor(() => expect(find('[role=alert]')?.textContent).toContain('damaged'));
  await navigate('#/playground');
  expect(editor().value).toBe(original);
  expect(find('.mm-player__eyebrow').textContent).toMatch(/^Step 2\//);
});
