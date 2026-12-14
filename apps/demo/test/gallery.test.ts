import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { compileMechanism } from '@molecular-motion/core';
import { buildSvgScene, exportSvg, mechanismReservation } from '@molecular-motion/svg';
import { catalogue, EXAMPLES } from '../src/examples';
import { examplePages, EXAMPLE_PAGES, QUICK_START } from '../src/site/pages';
import { escapeHtml, renderSite } from '../src/site/render';

const root = new URL('../../../', import.meta.url);
const files = new Map(renderSite({ css: '/site.css', gallery: '/gallery.js', player: '/embed.js' })
  .map(file => [file.path, file.content]));
const gallery = files.get('examples/index.html')!;

it('discovers every YAML file exactly once and publishes a matching gallery entry', () => {
  const sources = readdirSync(new URL('examples/', root)).filter(name => name.endsWith('.yaml'));
  expect(EXAMPLES.map(item => item.id + '.yaml').sort()).toEqual(sources.sort());
  expect(gallery.match(/data-play=/g)).toHaveLength(sources.length);
  expect(gallery).not.toContain('src="/embed.js"');
  expect(gallery).not.toContain('<iframe');
  expect(gallery).toContain('issues/new?template=mechanism.yml');
  const template = parse(readFileSync(new URL('.github/ISSUE_TEMPLATE/mechanism.yml', root), 'utf8'));
  expect(template.body).toContainEqual(expect.objectContaining({ id: 'sources', validations: { required: true } }));
});

it.each(EXAMPLES)('renders every step of $id and publishes its preview, credit, sources and original YAML', item => {
  const compiled = compileMechanism(item.definition);
  const reservation = mechanismReservation(compiled);
  for (const step of item.definition.steps) {
    const scene = buildSvgScene(compiled.at(step.id), { reservation, proteinVisuals: item.proteinVisuals });
    expect(exportSvg(scene), item.id + '/' + step.id).toContain('<svg ');
  }
  const path = 'examples/' + EXAMPLE_PAGES.find(page => page.mechanism === item.id)!.slug + '/';
  const page = files.get(path + 'index.html')!;
  expect(page).toContain('id="references"');
  expect(page).toContain('data-step="' + item.poster + '"');
  expect(gallery).toContain('data-play="' + item.id + '"');
  expect(gallery).toContain('src="/' + path + 'preview.svg"');
  expect(files.get(path + 'preview.svg')).toContain('<svg ');
  for (const html of [gallery, page]) {
    expect(html).toContain('By ' + escapeHtml(item.author));
    expect(html).toContain('data-embed="/embed/#/' + item.id + '/' + item.poster + '"');
    expect(html).toContain('href="/' + path + item.id + '.yaml"');
  }
  expect(files.get(path + item.id + '.yaml')).toBe(readFileSync(new URL('examples/' + item.id + '.yaml', root), 'utf8'));
});

const header = '# @author A. Reviewer\n# @category DNA repair\n# @poster damage\n';
const source = header + QUICK_START + '\nreferences:\n  - { id: paper, url: https://example.test/paper }\n';
const load = (text: string, id = 'nick-repair') => catalogue({ ['examples/' + id + '.yaml']: text });

it('builds a page for a single new YAML file without a walkthrough or registry edit', () => {
  const entries = load(source);
  expect(entries[0]).toMatchObject({ author: 'A. Reviewer', category: 'DNA repair', source });
  expect(examplePages(entries)[0]).toMatchObject({ slug: 'nick-repair', heading: 'Repair of a nick', poster: 'damage' });
});

it.each([
  [source.replace('@author', 'author'), /@author/],
  ['# @category Other\n' + source, /@category/],
  [source.replace('@poster damage', '@poster unknown'), /Unknown @poster/],
  [source.replace('id: repair', 'id: bad#step'), /URL-safe/],
  [source.replace('nick-repair', 'other'), /filename/],
  [header + QUICK_START, /scientific reference/],
  [source.replace('type: protein', 'type: protein\n    color: url(example)'), /colour/],
  ['invalid: [', /examples\/nick-repair.yaml/],
] as const)('rejects invalid gallery contribution %#', (text, error) => {
  expect(() => load(text)).toThrow(error);
});

it('protects existing walkthrough and embed routes', () => {
  expect(() => load(source.replace('nick-repair', 'share'), 'share')).toThrow(/reserves/);
  const conflict = load(source.replace('nick-repair', 'dna-repair'), 'dna-repair');
  expect(() => examplePages([...EXAMPLES, ...conflict])).toThrow(/Duplicate gallery URL/);
});
