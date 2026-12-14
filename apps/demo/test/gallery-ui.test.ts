// @vitest-environment happy-dom
import { beforeAll, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { renderSite } from '../src/site/render';

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const visible = () => document.querySelectorAll('[data-search]:not([hidden])');

beforeAll(async () => {
  history.replaceState(null, '', '/examples/?category=DNA+repair&q=alvaro+parp1');
  const html = renderSite({ css: '/site.css', gallery: '/gallery.js', player: '/embed.js' })
    .find(file => file.path === 'examples/index.html')!.content;
  document.body.innerHTML = html.match(/<main[^>]*>([\s\S]+?)<\/main>/)![1]!;
  await import('../src/gallery');
});

it('restores a filtered URL, combines search and category, and clears an empty result', () => {
  expect(find('[data-filter="DNA repair"]').getAttribute('aria-pressed')).toBe('true');
  expect(find('[data-search]:not([hidden]) [data-play]').dataset.play).toBe('parp1-ssb-repair');
  const input = find<HTMLInputElement>('input');
  input.value = 'egfr';
  input.dispatchEvent(new Event('input'));
  expect(visible()).toHaveLength(0);
  expect(find('.gallery-empty').hidden).toBe(false);
  find('[data-filter="Cell signalling"]').click();
  expect(new URLSearchParams(location.search).get('category')).toBe('Cell signalling');
  expect(find('[data-search]:not([hidden]) [data-play]').dataset.play).toBe('egfr-dimerization');
  find('[data-filter="DNA repair"]').click();
  find('.gallery-empty button').click();
  expect(location.search).toBe('');
  expect(visible()).toHaveLength(EXAMPLES.length);
  expect(document.activeElement).toBe(input);
});

it('shares the page URL and embeds the poster step without carrying over the gallery filters', () => {
  const dialog = find<HTMLDialogElement>('dialog');
  const field = find<HTMLTextAreaElement>('dialog textarea');
  find('[data-path="/examples/dna-repair/"] [data-action="share"]').click();
  expect(field.value).toBe(location.origin + '/examples/dna-repair/');
  dialog.close();
  find('[data-path="/examples/dna-repair/"] [data-action="embed"]').click();
  expect(field.value).toContain('src="' + location.origin + '/embed/#/parp1-ssb-repair/parylation"');
  dialog.close();
});
