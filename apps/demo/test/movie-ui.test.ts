// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { exportMovie, videoFormat } from '../src/movie/encode';

vi.mock('../src/movie/encode', async importOriginal => ({
  ...await importOriginal<typeof import('../src/movie/encode')>(),
  videoFormat: vi.fn(),
  exportMovie: vi.fn(),
}));

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const click = (selector: string) => act(async () => { find(selector).click(); });
const select = (index: number, value: string) => act(() => {
  const field = document.querySelectorAll<HTMLSelectElement>('dialog select')[index]!;
  field.value = value;
  field.dispatchEvent(new Event('change', { bubbles: true }));
});

it('exports the chosen range, cancels cleanly and lets the user retry a failed export', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(videoFormat).mockResolvedValue('webm');
  window.location.hash = '#/mechanisms/gene-expression';
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => { await import('../src/main'); });
  await click('button.movie');
  await click('dialog .segmented button:last-child');
  select(0, '2');
  select(1, '4');
  select(2, '3');
  select(3, 'light');
  await click('dialog input[type=checkbox]');
  expect(find('dialog p').textContent).toContain('9 s');

  const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.mocked(exportMovie).mockImplementationOnce(async (_, __, ___, ____, signal, progress) => {
    progress(.5);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  });
  const action = 'dialog .share-dialog__link button';
  await click(action);
  expect(find('dialog [role=status]').textContent).toContain('50%');
  expect(find<HTMLFieldSetElement>('fieldset').disabled).toBe(true);
  await click(action);
  expect(find('dialog [role=alert]')).toBeNull();
  expect(save).not.toHaveBeenCalled();

  vi.mocked(exportMovie).mockRejectedValueOnce(new Error('Encoding failed'));
  await click(action);
  expect(find('dialog [role=alert]').textContent).toBe('Encoding failed');
  expect(find<HTMLFieldSetElement>('fieldset').disabled).toBe(false);

  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:movie');
  vi.mocked(exportMovie).mockResolvedValueOnce(new Blob(['movie']));
  await click(action);
  expect(exportMovie).toHaveBeenLastCalledWith(expect.anything(), undefined,
    { first: 2, last: 4, seconds: 3, theme: 'light', captions: false }, 'webm', expect.anything(), expect.any(Function));
  expect(save).toHaveBeenCalledOnce();
  expect(find('dialog [role=status]').textContent).toContain('gene-expression-3-5.webm');
  expect(find('.viewer__caption > p').textContent).toBe('Step 1/7');
});
