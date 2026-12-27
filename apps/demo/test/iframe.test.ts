import { expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { frameOptions, frameUrl, openFrame } from '../src/iframe';
import { shareUrl } from '../src/share';

const base = 'https://example.test/app/?private=1#/playground';
const defaults = { theme: 'auto', view: '3d', controls: true, autoplay: false } as const;

it.each(EXAMPLES)('embeds $id at the first or the selected step', async example => {
  const { definition, source, id } = example;
  const stepIndex = definition.steps.length - 1;
  const step = definition.steps[stepIndex]!.id;
  expect((await openFrame('#/' + id, EXAMPLES)).stepIndex).toBe(0);
  const link = await shareUrl({ source, stepIndex }, EXAMPLES, base);
  const url = new URL(frameUrl(link, defaults));
  expect(url.href).toBe('https://example.test/embed/#/' + id + '/' + step);
  expect(await openFrame(url.hash, EXAMPLES)).toEqual({
    definition, stepIndex, edit: '/app/#/playground/example/' + id + '/' + step,
  });
});

it('keeps edited YAML in the fragment, separate from the display settings', async () => {
  const definition = EXAMPLES[0]!.definition;
  const source = EXAMPLES[0]!.source + '\n# Local notes 🧬';
  const link = await shareUrl({ source, stepIndex: 2 }, EXAMPLES, base);
  const options = { theme: 'dark', view: '2d', controls: false, autoplay: true } as const;
  const url = new URL(frameUrl(link, options));
  expect(url.pathname + url.search).toBe('/embed/?theme=dark&view=2d&autoplay=1&controls=0');
  expect(frameOptions(url.search)).toEqual(options);
  expect(url.hash).toBe(new URL(link).hash.replace('/playground', ''));
  const opened = await openFrame(url.hash, []);
  expect(opened.definition).toEqual(definition);
  expect(opened.stepIndex).toBe(2);
  expect(new URL(opened.edit, base).href).toBe(link);
});

it('defaults to the host colour scheme, 3D view and manual playback', () => {
  expect(frameOptions('')).toEqual(defaults);
  expect(frameOptions('?theme=x&view=x&autoplay=no&controls=unknown')).toEqual(defaults);
  expect(frameOptions('?theme=light&view=2d')).toEqual({ ...defaults, theme: 'light', view: '2d' });
});

it.each(['', '#/unknown', '#/gene-expression/', '#/gene-expression/unknown', '#/gene-expression/elongation/x',
  '#/share/v1/broken', '#/share/v2/invalid'])('rejects invalid iframe path %s', async hash => {
  await expect(openFrame(hash, EXAMPLES)).rejects.toThrow();
});
